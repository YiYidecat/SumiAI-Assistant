"""测试 RAG 知识库引用资料模型与数据抽取 (TDD)"""

import json
from datetime import datetime
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from langchain_core.messages.ai import AIMessageChunk

from app.schemas.chat import SourceDocument, StreamChunk, MessageResponse, SendMessageRequest
from app.api.chat import send_message_stream
from app.agent.streaming import docs_to_source_documents


class TestRAGSources:
    """测试 RAG 引用源数据模型"""

    def test_source_document_schema(self):
        """测试 SourceDocument 模型序列化与反序列化"""
        doc = SourceDocument(
            doc_title="Resolution 130 (Rev. Bucharest, 2022)",
            category="resolutions",
            source_file="PP22_Resolution_130.pdf",
            chunk_index=2,
            score=0.912,
            section_path="RESOLUTION 130 (REV. BUCHAREST, 2022) > resolves > 2",
            heading_level=3,
            page=278,
        )
        assert doc.doc_title == "Resolution 130 (Rev. Bucharest, 2022)"
        assert doc.category == "resolutions"
        assert doc.source_file == "PP22_Resolution_130.pdf"
        assert doc.chunk_index == 2
        assert doc.score == 0.912
        assert doc.section_path == "RESOLUTION 130 (REV. BUCHAREST, 2022) > resolves > 2"
        assert doc.heading_level == 3
        assert doc.page == 278

    def test_source_document_new_fields_default(self):
        """测试旧数据缺省新字段时的默认值（向后兼容）"""
        doc = SourceDocument(doc_title="Legacy chunk")
        assert doc.section_path == ""
        assert doc.heading_level == 0
        assert doc.page is None

    def test_stream_chunk_with_sources(self):
        """测试 StreamChunk 在结束时携带 sources 数据"""
        sources = [
            SourceDocument(
                doc_title="ITU Constitution Article 1",
                category="constitution",
                source_file="Constitution_EN.pdf",
                chunk_index=0,
                score=0.88,
            )
        ]
        chunk = StreamChunk(
            id="test-msg-123",
            content="",
            done=True,
            sources=sources,
        )
        data_dict = chunk.model_dump()
        assert data_dict["done"] is True
        assert data_dict["sources"] is not None
        assert len(data_dict["sources"]) == 1
        assert data_dict["sources"][0]["doc_title"] == "ITU Constitution Article 1"

    def test_stream_chunk_without_sources(self):
        """测试通用/Direct 回答时 sources 缺省为 None"""
        chunk = StreamChunk(
            id="test-msg-124",
            content="Hello",
            done=False,
        )
        assert chunk.sources is None


class TestDocsToSourceDocuments:
    """docs_to_source_documents：去重、缺字段容错、score 取舍（R5 显式 state 通道）"""

    def _doc(self, **kw):
        base = {
            "text": "t", "doc_title": "Doc A", "category": "resolutions",
            "source_file": "a.pdf", "chunk_index": 0, "score": 0.8767,
            "section_path": "P > s", "heading_level": 2, "page": 12,
        }
        base.update(kw)
        return base

    def test_maps_fields_and_rounds_score(self):
        sources = docs_to_source_documents([self._doc()])
        assert len(sources) == 1
        s = sources[0]
        assert s.doc_title == "Doc A"
        assert s.score == 0.877  # round(..., 3)
        assert s.section_path == "P > s"
        assert s.page == 12

    def test_dedupes_by_identity_key(self):
        docs = [self._doc(), self._doc(), self._doc(chunk_index=1)]
        sources = docs_to_source_documents(docs)
        assert len(sources) == 2

    def test_skips_docs_without_title(self):
        sources = docs_to_source_documents([self._doc(doc_title=None), self._doc()])
        assert len(sources) == 1

    def test_missing_optional_fields_default(self):
        sources = docs_to_source_documents([{"doc_title": "Only title"}])
        assert sources[0].score is None
        assert sources[0].section_path == ""
        assert sources[0].page is None

    def test_empty_input(self):
        assert docs_to_source_documents([]) == []


class _StubGraph:
    """模拟编译后 LangGraph：astream 双模式输出（messages tokens + values state）"""

    def __init__(self, docs: list[dict], tokens: list[tuple[str, str]]):
        self._docs = docs
        self._tokens = tokens  # [(node_name, content), ...]

    async def astream(self, agent_input, stream_mode=None):
        assert stream_mode == ["messages", "values"]
        yield ("values", {"messages": [], "retrieved_docs": [], "category": None})
        for node, content in self._tokens:
            yield ("messages", (AIMessageChunk(content=content), {"langgraph_node": node}))
        yield ("values", {"messages": [], "retrieved_docs": self._docs})


def _patch_chat_deps(docs: list[dict], tokens: list[tuple[str, str]]):
    """打桩 chat 端点依赖：DB/Redis/鉴权/graph 全部 mock"""
    session = MagicMock()
    session.id = "sess-1"
    saved = MagicMock()
    saved.id = "msg-user-1"

    crud_patches = {
        "get_session": AsyncMock(return_value=session),
        "create_message": AsyncMock(return_value=saved),
        "update_session_timestamp": AsyncMock(),
        "get_session_messages": AsyncMock(return_value=[]),
    }
    patchers = [patch(f"app.api.chat.crud.{name}", mock) for name, mock in crud_patches.items()]
    patchers.append(patch("app.api.chat.get_agent_graph", return_value=_StubGraph(docs, tokens)))
    return patchers


async def _collect_sse(response) -> list[dict]:
    events = []
    async for raw in response.body_iterator:
        payload = raw.removeprefix("data: ").strip()
        if payload:
            events.append(json.loads(payload))
    return events


class TestStreamExplicitStateChannel:
    """SSE 流式：sources 从最终 state（显式通道）提取，不再依赖 astream_events v2 内部 key"""

    @pytest.mark.asyncio
    async def test_tokens_streamed_and_sources_from_final_state(self):
        docs = [
            {
                "text": "t", "doc_title": "Res 130", "category": "resolutions",
                "source_file": "r130.pdf", "chunk_index": 3, "score": 0.9,
                "section_path": "R130 > resolves", "heading_level": 3, "page": 278,
            }
        ]
        tokens = [("generate_rag", "Hel"), ("other_node", "IGNORED"), ("generate_rag", "lo")]
        patchers = _patch_chat_deps(docs, tokens)
        for p in patchers:
            p.start()

        try:
            response = await send_message_stream(
                session_id="sess-1",
                request=SendMessageRequest(content="What is Res 130?"),
                db=MagicMock(), current_user=MagicMock(), redis=MagicMock(),
            )
            events = await _collect_sse(response)
        finally:
            for p in patchers:
                p.stop()

        # token 事件：仅 generate_* 节点的内容被转发，顺序拼接
        contents = [e["content"] for e in events if not e["done"]]
        assert contents == ["Hel", "lo"]

        # done 事件携带来自最终 state 的 sources
        done = events[-1]
        assert done["done"] is True
        assert done["error"] is None
        assert len(done["sources"]) == 1
        assert done["sources"][0]["doc_title"] == "Res 130"
        assert done["sources"][0]["page"] == 278

    @pytest.mark.asyncio
    async def test_direct_route_no_sources(self):
        """direct 路由（retrieved_docs 为空）：sources 为 None"""
        patchers = _patch_chat_deps([], [("generate_direct", "Hi!")])
        for p in patchers:
            p.start()

        try:
            response = await send_message_stream(
                session_id="sess-1",
                request=SendMessageRequest(content="Hello"),
                db=MagicMock(), current_user=MagicMock(), redis=MagicMock(),
            )
            events = await _collect_sse(response)
        finally:
            for p in patchers:
                p.stop()

        done = events[-1]
        assert done["done"] is True
        assert done["sources"] is None

    @pytest.mark.asyncio
    async def test_assistant_saved_before_done_chunk(self):
        """回归：assistant 写库必须先于 done chunk 发出。

        客户端收到 done 即断开；若写库在 done 之后，uvicorn 取消会中断 flush，
        中止事务的连接被复用后后续请求 500（R5 E2E 实发缺陷）。
        """
        order: list[str] = []
        docs = [{"text": "t", "doc_title": "D", "category": "resolutions",
                 "source_file": "d.pdf", "chunk_index": 0, "score": 0.5}]

        patchers = _patch_chat_deps(docs, [("generate_rag", "Hi")])

        async def _record_save(*a, **kw):
            order.append("db-save")
            saved = MagicMock()
            saved.id = "msg-asst-1"
            return saved

        for p in patchers:
            p.start()
        with patch("app.api.chat.crud.create_message", AsyncMock(side_effect=_record_save)):
            try:
                response = await send_message_stream(
                    session_id="sess-1",
                    request=SendMessageRequest(content="q"),
                    db=MagicMock(), current_user=MagicMock(), redis=MagicMock(),
                )
                async for raw in response.body_iterator:
                    payload = raw.removeprefix("data: ").strip()
                    if payload and json.loads(payload).get("done"):
                        order.append("sse-done")
            finally:
                for p in patchers:
                    p.stop()

        assert order.index("db-save") < order.index("sse-done")


class TestResolveCategory:
    """category 会话级持久化（候选 6）：重开会话后不带 category 时回落到会话值"""

    @pytest.mark.asyncio
    async def test_explicit_category_persists_to_session(self):
        from app.api.chat import _resolve_category

        redis = MagicMock()
        redis.set = AsyncMock()
        result = await _resolve_category(redis, "s1", "resolutions")
        assert result == "resolutions"
        redis.set.assert_awaited_once()
        assert redis.set.await_args.args[0] == "session:s1:category"

    @pytest.mark.asyncio
    async def test_missing_category_falls_back_to_session_value(self):
        from app.api.chat import _resolve_category

        redis = MagicMock()
        redis.set = AsyncMock()
        redis.get = AsyncMock(return_value="convention")
        result = await _resolve_category(redis, "s1", None)
        assert result == "convention"
        redis.set.assert_not_awaited()

    @pytest.mark.asyncio
    async def test_no_category_anywhere_returns_none(self):
        from app.api.chat import _resolve_category

        redis = MagicMock()
        redis.set = AsyncMock()
        redis.get = AsyncMock(return_value=None)
        assert await _resolve_category(redis, "s1", None) is None

    @pytest.mark.asyncio
    async def test_redis_failure_degrades_graciously(self):
        """Redis 故障不得阻塞对话：回落到请求自带值（None）"""
        from app.api.chat import _resolve_category

        redis = MagicMock()
        redis.set = AsyncMock(side_effect=RuntimeError("redis down"))
        result = await _resolve_category(redis, "s1", "resolutions")
        assert result == "resolutions"

    @pytest.mark.asyncio
    async def test_explicit_category_overwrites_session_value(self):
        """用户切换分类筛选时，新值覆盖会话值"""
        from app.api.chat import _resolve_category

        redis = MagicMock()
        redis.set = AsyncMock()
        result = await _resolve_category(redis, "s1", "constitution")
        assert result == "constitution"
        redis.set.assert_awaited_once()

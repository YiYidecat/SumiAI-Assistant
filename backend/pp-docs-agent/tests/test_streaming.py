"""AgentStreamRunner 模块级契约测试（架构评审候选 2）

钉住深模块的窄接口契约：token 过滤、sources 取自最终 state、
写库先于 done chunk 的时序不变式、异常路径 error chunk。
"""

from unittest.mock import AsyncMock

import pytest
from langchain_core.messages.ai import AIMessageChunk

from app.agent.streaming import AgentStreamRunner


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


class _ExplodingGraph:
    async def astream(self, agent_input, stream_mode=None):
        yield ("values", {"messages": []})
        raise RuntimeError("graph exploded")


def _doc(**kw):
    base = {
        "text": "t", "doc_title": "Doc A", "category": "resolutions",
        "source_file": "a.pdf", "chunk_index": 0, "score": 0.9,
        "section_path": "P > s", "heading_level": 2, "page": 12,
    }
    base.update(kw)
    return base


async def _collect(runner: AgentStreamRunner):
    return [chunk async for chunk in runner.stream({"messages": []})]


class TestTokenFiltering:
    @pytest.mark.asyncio
    async def test_only_generate_node_tokens_forwarded(self):
        runner = AgentStreamRunner(
            _StubGraph([], [("generate_rag", "Hel"), ("router", "IGNORED"), ("generate_direct", "lo")]),
            msg_id="m1",
            persist_assistant=AsyncMock(),
        )
        chunks = await _collect(runner)
        contents = [c.content for c in chunks if not c.done]
        assert contents == ["Hel", "lo"]
        assert all(c.id == "m1" for c in chunks)
        assert chunks[-1].done is True

    @pytest.mark.asyncio
    async def test_sources_from_final_state(self):
        runner = AgentStreamRunner(
            _StubGraph([_doc()], [("generate_rag", "Hi")]),
            msg_id="m1",
            persist_assistant=AsyncMock(),
        )
        chunks = await _collect(runner)
        done = chunks[-1]
        assert done.done is True
        assert done.error is None
        assert done.sources is not None
        assert len(done.sources) == 1
        assert done.sources[0].doc_title == "Doc A"
        assert done.sources[0].page == 12

    @pytest.mark.asyncio
    async def test_empty_retrieval_sources_none(self):
        runner = AgentStreamRunner(
            _StubGraph([], [("generate_direct", "Hi")]),
            msg_id="m1",
            persist_assistant=AsyncMock(),
        )
        chunks = await _collect(runner)
        assert chunks[-1].sources is None


class TestPersistBeforeDoneInvariant:
    """R5 回归不变式：写库必须先于 done chunk（客户端收到 done 即断开）"""

    @pytest.mark.asyncio
    async def test_persist_called_once_before_done(self):
        order: list[str] = []

        async def _persist(text: str) -> None:
            order.append(f"persist:{text}")

        runner = AgentStreamRunner(
            _StubGraph([_doc()], [("generate_rag", "Hel"), ("generate_rag", "lo")]),
            msg_id="m1",
            persist_assistant=_persist,
        )
        async for chunk in runner.stream({"messages": []}):
            if chunk.done:
                order.append("done")

        assert order == ["persist:Hello", "done"]

    @pytest.mark.asyncio
    async def test_empty_response_skips_persist(self):
        persist = AsyncMock()
        runner = AgentStreamRunner(
            _StubGraph([], []),
            msg_id="m1",
            persist_assistant=persist,
        )
        chunks = await _collect(runner)
        persist.assert_not_awaited()
        assert chunks[-1].done is True
        assert chunks[-1].error is None


class TestErrorPath:
    @pytest.mark.asyncio
    async def test_graph_error_yields_error_chunk_and_skips_persist(self):
        persist = AsyncMock()
        runner = AgentStreamRunner(
            _ExplodingGraph(),
            msg_id="m1",
            persist_assistant=persist,
        )
        chunks = await _collect(runner)
        done = chunks[-1]
        assert done.done is True
        assert done.error is not None
        assert "graph exploded" in done.error
        persist.assert_not_awaited()

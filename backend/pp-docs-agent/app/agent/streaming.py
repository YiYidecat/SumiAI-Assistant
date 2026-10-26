"""SSE 流式编排深模块 —— graph → StreamChunk 事件流 + 落库时序契约

窄接口：进 = agent input + graph + 持久化回调；出 = StreamChunk 异步迭代器。
SSE 序列化（data: ...\\n\\n）留在 HTTP 壳（app/api/chat.py）。

模块内不变式：assistant 写库必须先于 done chunk 发出。客户端收到 done 即断开，
写库若在其后会被 uvicorn 取消（CancelledError 中断 flush，并毒化连接池复用）
——R5 E2E 实发缺陷，由本模块自己的测试钉住，不再依赖 reviewer 记得。
"""

import logging
from collections.abc import AsyncIterator, Awaitable, Callable

from app.schemas.chat import SourceDocument, StreamChunk

logger = logging.getLogger(__name__)

# 只有生成节点的 LLM token 才转发给客户端（router/retrieve 等中间节点不透出）
_GENERATE_NODES = ("generate_rag", "generate_direct")


def docs_to_source_documents(docs: list[dict]) -> list[SourceDocument]:
    """将检索文档列表转为 SourceDocument 列表（按身份键去重，跳过无标题文档）"""
    seen_keys = set()
    sources: list[SourceDocument] = []
    for doc in docs:
        key = (doc.get("doc_title"), doc.get("source_file"), doc.get("chunk_index"))
        if key in seen_keys or not doc.get("doc_title"):
            continue
        seen_keys.add(key)
        sources.append(
            SourceDocument(
                doc_title=doc.get("doc_title", ""),
                category=doc.get("category", ""),
                source_file=doc.get("source_file", ""),
                chunk_index=doc.get("chunk_index", 0),
                score=round(doc.get("score", 0.0), 3) if doc.get("score") is not None else None,
                section_path=doc.get("section_path", ""),
                heading_level=doc.get("heading_level", 0),
                page=doc.get("page"),
            )
        )
    return sources


class AgentStreamRunner:
    """LangGraph 双模式流式编排：messages 产 token，values 追踪最终 state。

    时序契约：token chunks → 持久化完整回答 → done chunk（携带 sources）。
    """

    def __init__(
        self,
        graph,
        *,
        msg_id: str,
        persist_assistant: Callable[[str], Awaitable[None]],
    ):
        self._graph = graph
        self._msg_id = msg_id
        self._persist_assistant = persist_assistant

    async def stream(self, agent_input: dict) -> AsyncIterator[StreamChunk]:
        """消费 graph 流，按契约产出 StreamChunk 序列"""
        full_response = ""
        final_state: dict = {}

        try:
            # 双模式流式：messages 产出 LLM token，values 产出每步完整 state
            #（显式 state 通道取 sources，不依赖 astream_events v2 内部 metadata key）
            async for mode, payload in self._graph.astream(
                agent_input,
                stream_mode=["messages", "values"],
            ):
                if mode == "values":
                    final_state = payload
                    continue

                # mode == "messages": payload 为 (chunk, metadata) 元组
                chunk, metadata = payload
                if metadata.get("langgraph_node") in _GENERATE_NODES:
                    chunk_content = chunk.content
                    if chunk_content:
                        full_response += chunk_content
                        yield StreamChunk(
                            id=self._msg_id,
                            content=chunk_content,
                            done=False,
                        )

            # 保存完整的 assistant 回复：必须先于 done chunk（见模块 docstring）
            if full_response:
                await self._persist_assistant(full_response)

            # 结束标记（sources 取自最终 state 的 retrieved_docs）
            sources = docs_to_source_documents(final_state.get("retrieved_docs", []))
            yield StreamChunk(
                id=self._msg_id,
                content="",
                done=True,
                sources=sources if sources else None,
            )

        except Exception as e:
            logger.exception("[agent stream] error during graph streaming")
            yield StreamChunk(
                id=self._msg_id,
                content="",
                done=True,
                error=str(e),
            )

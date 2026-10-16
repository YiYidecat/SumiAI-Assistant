"""查询改写器 —— LLM 将口语化问题改写为语义检索 query（ADR 0001 / BRRag 结论）

稠密向量路使用改写后的语义 query；BM25 稀疏路必须使用用户原始 query
（精确命中决议编号/术语），故改写结果只喂给稠密路。
超时或任何异常都降级为原始 query —— 降级是硬保证，绝不向外抛异常。
"""

import asyncio
import logging

from langchain_core.messages import HumanMessage, SystemMessage

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

REWRITE_SYSTEM_PROMPT = (
    "You are a search query rewriter for an ITU document retrieval system. "
    "Rewrite the user's question into a concise semantic search query that "
    "captures the underlying information need, including relevant ITU terms, "
    "resolution/article numbers, and synonyms. "
    "Output ONLY the rewritten query text, with no explanations, quotes, or punctuation wrapping."
)


async def rewrite_query(query: str, llm, timeout: float | None = None) -> str:
    """改写用户 query 为语义检索 query；失败/超时一律返回原始 query。

    Args:
        query: 用户原始问题。
        llm: LangChain chat model（ainvoke 接口）。
        timeout: 秒；None 时使用 settings.query_rewrite_timeout（默认 3s）。

    Returns:
        改写后的 query；任何失败路径都返回原始 query。
    """
    if timeout is None:
        timeout = settings.query_rewrite_timeout
    try:
        response = await asyncio.wait_for(_ainvoke(llm, query), timeout=timeout)
        rewritten = str(response.content).strip().strip('"').strip("'").strip()
        return rewritten or query
    except Exception:
        logger.warning("query rewrite failed, falling back to original query", exc_info=True)
        return query


async def _ainvoke(llm, query: str):
    return await llm.ainvoke([
        SystemMessage(content=REWRITE_SYSTEM_PROMPT),
        HumanMessage(content=query),
    ])

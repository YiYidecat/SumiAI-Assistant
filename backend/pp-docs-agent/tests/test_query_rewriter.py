"""测试查询改写器 —— LLM 语义改写，超时/异常降级为原始 query（全程 mock，不调真实 LLM）"""

import asyncio

import pytest
from langchain_core.messages import AIMessage

from app.rag.query_rewriter import REWRITE_SYSTEM_PROMPT, rewrite_query


def _mock_llm(content: str):
    from unittest.mock import AsyncMock, MagicMock

    llm = MagicMock()
    llm.ainvoke = AsyncMock(return_value=AIMessage(content=content))
    return llm


class TestRewriteQuery:
    @pytest.mark.asyncio
    async def test_returns_rewritten_query(self):
        llm = _mock_llm("ITU Resolution 130 Bucharest 2022 provisions")
        result = await rewrite_query(
            "What does Resolution 130 cover?", llm, timeout=5.0
        )
        assert result == "ITU Resolution 130 Bucharest 2022 provisions"
        # 验证调用时带了 system prompt 且用户消息为原始 query
        call_messages = llm.ainvoke.call_args[0][0]
        assert call_messages[0].content == REWRITE_SYSTEM_PROMPT
        assert call_messages[1].content == "What does Resolution 130 cover?"

    @pytest.mark.asyncio
    async def test_strips_whitespace_and_quotes(self):
        llm = _mock_llm('  "semantic version of the question"  ')
        result = await rewrite_query("raw question", llm, timeout=5.0)
        assert result == "semantic version of the question"

    @pytest.mark.asyncio
    async def test_llm_exception_falls_back_to_original(self):
        from unittest.mock import AsyncMock, MagicMock

        llm = MagicMock()
        llm.ainvoke = AsyncMock(side_effect=RuntimeError("API down"))
        result = await rewrite_query("original question", llm, timeout=5.0)
        assert result == "original question"

    @pytest.mark.asyncio
    async def test_timeout_falls_back_to_original(self):
        from unittest.mock import AsyncMock, MagicMock

        async def _hang(*args, **kwargs):
            await asyncio.sleep(10)
            return AIMessage(content="too late")

        llm = MagicMock()
        llm.ainvoke = AsyncMock(side_effect=_hang)
        result = await rewrite_query("original question", llm, timeout=0.1)
        assert result == "original question"

    @pytest.mark.asyncio
    async def test_empty_rewrite_falls_back_to_original(self):
        llm = _mock_llm("   ")
        result = await rewrite_query("original question", llm, timeout=5.0)
        assert result == "original question"

    @pytest.mark.asyncio
    async def test_rewrite_failure_does_not_raise(self):
        """任何异常路径都不允许向外抛 —— 降级是硬保证"""
        from unittest.mock import AsyncMock, MagicMock

        llm = MagicMock()
        llm.ainvoke = AsyncMock(side_effect=Exception("anything"))
        result = await rewrite_query("safe question", llm, timeout=5.0)
        assert result == "safe question"

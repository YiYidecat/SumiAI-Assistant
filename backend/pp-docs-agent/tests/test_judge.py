"""测试 LLM-as-a-Judge 的解析与容错（纯函数 + mock LLM，不调真实模型）"""

import pytest
from langchain_core.messages import AIMessage

from benchmarks.judge import JudgeResult, mean_or_none, parse_scores


class TestParseScores:
    def test_plain_json(self):
        r = parse_scores('{"faithfulness": 5, "relevance": 4, "completeness": 3}')
        assert r == JudgeResult(faithfulness=5, relevance=4, completeness=3)

    def test_json_with_markdown_fence(self):
        r = parse_scores('```json\n{"faithfulness": 4, "relevance": 5, "completeness": 2}\n```')
        assert r.faithfulness == 4 and r.completeness == 2

    def test_partial_scores_accepted(self):
        r = parse_scores('{"faithfulness": 3, "relevance": 4}')
        assert r.faithfulness == 3 and r.completeness is None

    def test_single_score_rejected(self):
        """只有一个维度解析出来 → 视为失败（至少两个维度）"""
        assert parse_scores('{"faithfulness": 5}') is None

    def test_garbage_rejected(self):
        assert parse_scores("I cannot score this.") is None
        assert parse_scores("") is None

    def test_score_out_of_range_still_parsed(self):
        """1-5 越界值原样解析（由 prompt 约束，解析层不裁决）"""
        r = parse_scores('{"faithfulness": 9, "relevance": 1, "completeness": 5}')
        assert r.faithfulness == 9


class TestMeanOrNone:
    def test_ignores_none(self):
        assert mean_or_none([5, None, 3, None]) == 4.0

    def test_all_none(self):
        assert mean_or_none([None, None]) is None

    def test_empty(self):
        assert mean_or_none([]) is None


class TestJudgeAnswer:
    @pytest.mark.asyncio
    async def test_success(self):
        from unittest.mock import AsyncMock, MagicMock

        llm = MagicMock()
        llm.ainvoke = AsyncMock(return_value=AIMessage(
            content='{"faithfulness": 5, "relevance": 4, "completeness": 4}'
        ))
        r = await __import__("benchmarks.judge", fromlist=["judge_answer"]).judge_answer(
            llm, "q", "ctx", "ref", "ans"
        )
        assert r.faithfulness == 5

    @pytest.mark.asyncio
    async def test_llm_failure_returns_none_result(self):
        from unittest.mock import AsyncMock, MagicMock

        llm = MagicMock()
        llm.ainvoke = AsyncMock(side_effect=RuntimeError("down"))
        r = await __import__("benchmarks.judge", fromlist=["judge_answer"]).judge_answer(
            llm, "q", "ctx", "ref", "ans"
        )
        assert r == JudgeResult()

    @pytest.mark.asyncio
    async def test_retry_on_garbage_then_success(self):
        from unittest.mock import AsyncMock, MagicMock

        llm = MagicMock()
        llm.ainvoke = AsyncMock(side_effect=[
            AIMessage(content="not json"),
            AIMessage(content='{"faithfulness": 2, "relevance": 3, "completeness": 1}'),
        ])
        r = await __import__("benchmarks.judge", fromlist=["judge_answer"]).judge_answer(
            llm, "q", "ctx", "ref", "ans"
        )
        assert r.completeness == 1

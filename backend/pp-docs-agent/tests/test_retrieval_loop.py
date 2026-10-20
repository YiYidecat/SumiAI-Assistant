"""检索自检回路集成测试 (TDD) —— graph 级：Retrieve → Grade → 条件边（重试/生成）

全部 mock：LLM、混合检索器，不调真实模型/向量库。
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from langchain_core.messages import AIMessage, HumanMessage

from app.agent.graph import build_agent_graph
from app.agent.state import AgentState


def _make_llm(content: str = "answer") -> MagicMock:
    llm = MagicMock()
    llm.ainvoke = AsyncMock(return_value=AIMessage(content=content))
    return llm


def _make_hybrid(scored_docs: list[dict]) -> MagicMock:
    hybrid = MagicMock()
    hybrid.retrieve = AsyncMock(return_value=scored_docs)
    hybrid.set_rewriter = MagicMock()
    return hybrid


def _input_state(content: str = "What is Resolution 130?") -> dict:
    return {
        "messages": [HumanMessage(content=content)],
        "category": None,
        "retrieved_docs": [],
        "uploaded_files": [],
        "route_decision": "",
        "retrieval_attempts": 0,
        "retrieval_grade": None,
    }


class TestGraphStructure:
    """编译后的图结构：grade 节点与回路边存在"""

    def test_graph_contains_grade_node(self):
        graph = build_agent_graph()
        assert "grade_retrieval" in graph.get_graph().nodes

    def test_graph_edges_form_loop(self):
        graph = build_agent_graph()
        edges = {(e.source, e.target) for e in graph.get_graph().edges}
        assert ("retrieve", "grade_retrieval") in edges
        # 条件边展开为 grade → retrieve（重试）与 grade → generate_rag（通过/达上限）
        assert ("grade_retrieval", "retrieve") in edges
        assert ("grade_retrieval", "generate_rag") in edges


class TestSelfCheckLoop:
    """回路行为：高分一次通过；低分重试至上限；无 score fail-open 不重试"""

    @pytest.mark.asyncio
    async def test_high_score_single_pass_no_retry(self):
        docs = [{"text": "relevant", "doc_title": "Res 130", "category": "resolutions", "score": 0.9}]
        hybrid = _make_hybrid(docs)
        llm = _make_llm()

        with (
            patch("app.agent.nodes.get_hybrid_retriever", return_value=hybrid),
            patch("app.agent.nodes.get_llm", return_value=llm),
        ):
            graph = build_agent_graph()
            final = await graph.ainvoke(_input_state())

        assert hybrid.retrieve.await_count == 1
        assert final["retrieval_grade"]["passed"] is True
        assert final["retrieval_grade"]["top_score"] == 0.9
        assert final["retrieval_attempts"] == 1
        # 一次性通过时 generate 收到的 prompt 不含低置信提示
        system_msg = llm.ainvoke.await_args_list[-1].args[0][0].content
        assert "low confidence" not in system_msg

    @pytest.mark.asyncio
    async def test_low_score_retries_until_max_attempts(self):
        docs = [{"text": "irrelevant", "doc_title": "X", "category": "resolutions", "score": -5.0}]
        hybrid = _make_hybrid(docs)
        llm = _make_llm()

        with (
            patch("app.agent.nodes.get_hybrid_retriever", return_value=hybrid),
            patch("app.agent.nodes.get_llm", return_value=llm),
        ):
            graph = build_agent_graph()
            final = await graph.ainvoke(_input_state())

        assert hybrid.retrieve.await_count == 2  # 首次 + 1 次重试（max_attempts=2）
        assert final["retrieval_attempts"] == 2
        assert final["retrieval_grade"]["passed"] is False
        assert final["retrieval_grade"]["reason"] == "low_score"
        # 达到上限仍生成，且 prompt 附带低置信提示
        system_msg = llm.ainvoke.await_args_list[-1].args[0][0].content
        assert "low confidence" in system_msg

    @pytest.mark.asyncio
    async def test_retry_second_attempt_passes_rewrite_false(self):
        """重试语义改为调用参数：首次 rewrite=True，重试 rewrite=False；
        全程不得触碰 set_rewriter（共享单例的可变状态，并发会话会互相踩踏）"""
        hybrid = _make_hybrid([{"text": "x", "doc_title": "X", "category": "resolutions", "score": -1.0}])
        llm = _make_llm()

        with (
            patch("app.agent.nodes.get_hybrid_retriever", return_value=hybrid),
            patch("app.agent.nodes.get_llm", return_value=llm),
        ):
            graph = build_agent_graph()
            await graph.ainvoke(_input_state())

        calls = hybrid.retrieve.await_args_list
        assert calls[0].kwargs["rewrite"] is True
        assert calls[1].kwargs["rewrite"] is False
        hybrid.set_rewriter.assert_not_called()

    @pytest.mark.asyncio
    async def test_no_scores_fails_open_without_retry(self):
        """精排降级（无 score）：fail-open，不触发重试"""
        hybrid = _make_hybrid([{"text": "x", "doc_title": "X", "category": "resolutions"}])  # 无 score
        llm = _make_llm()

        with (
            patch("app.agent.nodes.get_hybrid_retriever", return_value=hybrid),
            patch("app.agent.nodes.get_llm", return_value=llm),
        ):
            graph = build_agent_graph()
            final = await graph.ainvoke(_input_state())

        assert hybrid.retrieve.await_count == 1
        assert final["retrieval_grade"]["reason"] == "no_scores"
        assert final["retrieval_grade"]["passed"] is True

    @pytest.mark.asyncio
    async def test_retry_recovers_on_second_attempt(self):
        """首次低分、重试拿到高分：以重试结果为准，不再第 3 次检索"""
        first = [{"text": "bad", "doc_title": "X", "category": "resolutions", "score": -3.0}]
        second = [{"text": "good", "doc_title": "Y", "category": "resolutions", "score": 0.7}]
        hybrid = MagicMock()
        hybrid.retrieve = AsyncMock(side_effect=[first, second])
        hybrid.set_rewriter = MagicMock()
        llm = _make_llm()

        with (
            patch("app.agent.nodes.get_hybrid_retriever", return_value=hybrid),
            patch("app.agent.nodes.get_llm", return_value=llm),
        ):
            graph = build_agent_graph()
            final = await graph.ainvoke(_input_state())

        assert hybrid.retrieve.await_count == 2
        assert final["retrieval_grade"]["passed"] is True
        assert final["retrieval_grade"]["top_score"] == 0.7
        assert final["retrieved_docs"] == second


class TestRouterDirectRegression:
    """route_decision 显式声明后，direct 路由必须真正生效（R5 修复的隐藏 bug）"""

    @pytest.mark.asyncio
    async def test_direct_route_skips_retrieval(self):
        llm = _make_llm("Hello! How can I help?")
        llm.ainvoke = AsyncMock(return_value=AIMessage(content="direct"))
        hybrid = _make_hybrid([])

        with (
            patch("app.agent.nodes.get_hybrid_retriever", return_value=hybrid),
            patch("app.agent.nodes.get_llm", return_value=llm),
        ):
            graph = build_agent_graph()
            final = await graph.ainvoke(_input_state(content="Hello"))

        assert final["route_decision"] == "direct"
        assert hybrid.retrieve.await_count == 0
        assert "retrieval_grade" not in final or final["retrieval_grade"] is None
        # 最后一次 LLM 调用走 direct prompt
        system_msg = llm.ainvoke.await_args_list[-1].args[0][0].content
        assert "does not require document retrieval" in system_msg

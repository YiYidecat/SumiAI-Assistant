"""条件边直测（架构评审候选 5）：grade_decision 三态 + route_decision 两态"""

from types import SimpleNamespace

import pytest

from app.agent import graph as graph_module
from app.agent.graph import grade_decision, route_decision


@pytest.fixture(autouse=True)
def _max_attempts(monkeypatch):
    """固定重试上限为 2，隔离环境配置差异"""
    monkeypatch.setattr(
        graph_module, "settings", SimpleNamespace(retrieval_max_attempts=2)
    )


class TestGradeDecision:
    @pytest.mark.parametrize(
        "state, expected",
        [
            # 通过 → 生成
            ({"retrieval_grade": {"passed": True}, "retrieval_attempts": 0}, "generate_rag"),
            # 未通过且未达上限 → 重试
            ({"retrieval_grade": {"passed": False}, "retrieval_attempts": 0}, "retrieve"),
            ({"retrieval_grade": {"passed": False}, "retrieval_attempts": 1}, "retrieve"),
            # 未通过且已达上限 → 仍生成（generate_rag 附低置信提示）
            ({"retrieval_grade": {"passed": False}, "retrieval_attempts": 2}, "generate_rag"),
            # 缺 grade / None → fail-open 生成
            ({"retrieval_attempts": 1}, "generate_rag"),
            ({"retrieval_grade": None, "retrieval_attempts": 1}, "generate_rag"),
        ],
    )
    def test_three_state_decision(self, state, expected):
        assert grade_decision(state) == expected


class TestRouteDecision:
    @pytest.mark.parametrize(
        "state, expected",
        [
            ({"route_decision": "direct"}, "generate_direct"),
            ({"route_decision": "retrieve"}, "retrieve"),
            # 缺省安全降级为检索
            ({}, "retrieve"),
        ],
    )
    def test_route_decision(self, state, expected):
        assert route_decision(state) == expected

"""测试检索质量评分器 grade_retrieval —— 确定性、零 LLM 调用"""

import pytest

from app.agent.grader import grade_retrieval


class TestGradeRetrieval:
    """评分器规则：空列表 fail；有 score 按 top1 阈值；无 score fail-open"""

    def test_empty_docs_fails(self):
        result = grade_retrieval([], threshold=0.0)
        assert result["passed"] is False
        assert result["reason"] == "empty"
        assert result["top_score"] is None

    def test_top_score_above_threshold_passes(self):
        docs = [
            {"text": "a", "score": 0.5},
            {"text": "b", "score": -1.0},
        ]
        result = grade_retrieval(docs, threshold=0.0)
        assert result["passed"] is True
        assert result["top_score"] == 0.5

    def test_top_score_below_threshold_fails(self):
        docs = [
            {"text": "a", "score": -2.5},
            {"text": "b", "score": -3.0},
        ]
        result = grade_retrieval(docs, threshold=0.0)
        assert result["passed"] is False
        assert result["top_score"] == -2.5
        assert result["reason"] == "low_score"

    def test_score_exactly_at_threshold_passes(self):
        """边界：score == threshold 判通过（>= 语义）"""
        result = grade_retrieval([{"text": "a", "score": 0.0}], threshold=0.0)
        assert result["passed"] is True

    def test_no_scores_fails_open(self):
        """降级路径（精排不可用）无 score：fail-open 判通过，不阻塞生成"""
        docs = [{"text": "a"}, {"text": "b"}]
        result = grade_retrieval(docs, threshold=0.0)
        assert result["passed"] is True
        assert result["reason"] == "no_scores"
        assert result["top_score"] is None

    def test_mixed_docs_uses_available_scores(self):
        """部分 doc 有 score：取有分数者的最高分（rerank 正常路径应全部有分，此为例外容错）"""
        docs = [{"text": "a"}, {"text": "b", "score": 0.8}]
        result = grade_retrieval(docs, threshold=0.0)
        assert result["passed"] is True
        assert result["top_score"] == 0.8

    def test_result_keys_shape(self):
        """返回结构必须是 {"passed", "top_score", "reason"}（graph state 契约）"""
        result = grade_retrieval([{"text": "a", "score": 1.0}], threshold=0.0)
        assert set(result.keys()) == {"passed", "top_score", "reason"}

    @pytest.mark.parametrize("bad_score", ["high", None, [1.0]])
    def test_non_numeric_scores_ignored(self, bad_score):
        """非数值 score 视为无效，不参与评分"""
        docs = [{"text": "a", "score": bad_score}]
        result = grade_retrieval(docs, threshold=0.0)
        assert result["passed"] is True
        assert result["reason"] == "no_scores"

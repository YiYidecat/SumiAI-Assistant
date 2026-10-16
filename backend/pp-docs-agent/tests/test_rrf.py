"""测试 RRF（Reciprocal Rank Fusion）倒数排名融合 —— 纯函数，无外部依赖"""

from app.rag.rrf import reciprocal_rank_fusion


class TestReciprocalRankFusion:
    def test_single_list_preserves_order(self):
        """单路排名：输出顺序与输入一致"""
        result = reciprocal_rank_fusion([["a", "b", "c"]], k=60)
        assert result == ["a", "b", "c"]

    def test_empty_input_returns_empty(self):
        assert reciprocal_rank_fusion([], k=60) == []
        assert reciprocal_rank_fusion([[]], k=60) == []

    def test_merge_dedup_and_rank(self):
        """两路结果去重合并；两路都靠前的文档应排在只一路靠前的文档前面"""
        dense = ["a", "b", "c", "d"]
        sparse = ["b", "a", "e"]
        result = reciprocal_rank_fusion([dense, sparse], k=60)
        # a、b 两路都出现，应领先于只出现一路的 c/d/e
        assert result[:2] == ["a", "b"] or set(result[:2]) == {"a", "b"}
        assert set(result) == {"a", "b", "c", "d", "e"}
        assert len(result) == 5  # 去重

    def test_both_first_beats_single_first(self):
        """两路均第 1 的文档，RRF 得分必须高于单路第 1 + 另一路缺失的文档"""
        lists = [
            ["x", "y"],
            ["x"],
        ]
        result = reciprocal_rank_fusion(lists, k=60)
        assert result[0] == "x"

    def test_k_parameter_affects_scores(self):
        """k 越小头部权重越大；k 变化不应改变元素集合"""
        dense = ["a", "b"]
        sparse = ["c", "a"]
        small_k = reciprocal_rank_fusion([dense, sparse], k=10)
        large_k = reciprocal_rank_fusion([dense, sparse], k=100)
        assert set(small_k) == set(large_k) == {"a", "b", "c"}
        # a 在两路都出现，任何 k 下都应第一
        assert small_k[0] == large_k[0] == "a"

    def test_doc_only_in_one_list_is_included(self):
        result = reciprocal_rank_fusion([["a", "b"], ["c"]], k=60)
        assert "c" in result

    def test_input_lists_not_mutated(self):
        dense = ["a", "b"]
        sparse = ["b", "c"]
        reciprocal_rank_fusion([dense, sparse], k=60)
        assert dense == ["a", "b"]
        assert sparse == ["b", "c"]

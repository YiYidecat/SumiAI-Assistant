"""测试评测指标与黄金数据集 schema（纯函数，无 IO）"""

import pytest

from benchmarks.metrics import (
    dcg_at_k,
    hit_at_k,
    mean,
    ndcg_at_k,
    recall_at_k,
    reciprocal_rank_at_k,
)
from benchmarks.golden import validate_dataset, validate_item


class TestMetrics:
    def test_hit_at_k(self):
        assert hit_at_k(["a", "b", "c"], {"b"}, k=2) == 1.0
        assert hit_at_k(["a", "b", "c"], {"c"}, k=2) == 0.0
        assert hit_at_k([], {"a"}, k=10) == 0.0

    def test_recall_at_k(self):
        gold = {"a", "b", "c"}
        assert recall_at_k(["a", "x", "b"], gold, k=3) == pytest.approx(2 / 3)
        assert recall_at_k(["a", "b", "c"], gold, k=10) == 1.0
        assert recall_at_k(["x"], gold, k=10) == 0.0
        assert recall_at_k(["a"], set(), k=10) == 0.0  # gold 为空不除零

    def test_reciprocal_rank(self):
        assert reciprocal_rank_at_k(["x", "gold"], {"gold"}, k=10) == 0.5
        assert reciprocal_rank_at_k(["gold"], {"gold"}, k=10) == 1.0
        assert reciprocal_rank_at_k(["x"] * 20, {"gold"}, k=10) == 0.0
        assert reciprocal_rank_at_k(["g1", "g2"], {"g1", "g2"}, k=10) == 1.0  # 取首个 gold

    def test_ndcg_at_k(self):
        gold = {"a", "b"}
        # 完美排序 → 1.0
        assert ndcg_at_k(["a", "b", "c"], gold, k=10) == 1.0
        # gold={a,b}，top1 只有 b：DCG=1.0，IDCG=1+1/log2(3) → 1/1.6309...
        assert ndcg_at_k(["b", "c"], gold, k=10) == pytest.approx(1 / (1 + 1 / 1.584962500721156))
        assert ndcg_at_k(["x", "y"], gold, k=10) == 0.0
        assert ndcg_at_k(["a"], set(), k=10) == 0.0  # gold 为空不除零

    def test_dcg_discount(self):
        # rank1=1.0, rank2=1/log2(3), rank3=1/log2(4)=0.5
        assert dcg_at_k([True, True, True], k=3) == pytest.approx(1 + 0.63092975 + 0.5)

    def test_mean(self):
        assert mean([1.0, 0.0, 0.5]) == pytest.approx(0.5)
        assert mean([]) == 0.0


def _valid_item(**overrides):
    item = {
        "id": "gd-001",
        "split": "tune",
        "category": "resolutions",
        "question_type": "exact_lookup",
        "question": "What does Resolution 130 cover?",
        "gold_chunk_ids": [123],
        "gold_section_paths": ["RESOLUTION 130 > resolves > 1"],
        "reference_answer": "Cybersecurity.",
    }
    item.update(overrides)
    return item


class TestGoldenSchema:
    def test_valid_item_passes(self):
        assert validate_item(_valid_item(), set()) == []

    def test_missing_fields_flagged(self):
        problems = validate_item({"id": "x"}, set())
        assert any("split" in p for p in problems)
        assert any("gold_chunk_ids" in p for p in problems)

    def test_duplicate_id_flagged(self):
        assert validate_item(_valid_item(), {"gd-001"})

    def test_invalid_enum_flagged(self):
        assert validate_item(_valid_item(split="train"), set())
        assert validate_item(_valid_item(question_type="random"), set())

    def test_dataset_requires_both_splits(self):
        assert validate_dataset([_valid_item()])  # 只有 tune，缺 holdout
        assert validate_dataset([_valid_item(), _valid_item(id="gd-002", split="holdout")]) == []

    def test_empty_question_flagged(self):
        assert validate_item(_valid_item(question="  "), set())

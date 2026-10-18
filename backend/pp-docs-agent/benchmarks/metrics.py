"""评测指标纯函数 —— 检索侧（MRR / Recall@k / NDCG@k / Hit@k）

纯函数、无 IO，供 benchmarks/retrieval_eval.py 与单测共用。
相关度定义：二值（doc_key ∈ gold_keys）。
"""


def hit_at_k(ranked_keys: list, gold_keys: set, k: int = 10) -> float:
    """top-k 内是否命中任一 gold（1.0 / 0.0）"""
    return 1.0 if any(key in gold_keys for key in ranked_keys[:k]) else 0.0


def recall_at_k(ranked_keys: list, gold_keys: set, k: int = 10) -> float:
    """top-k 命中的 gold 占全部 gold 的比例；gold 为空时返回 0"""
    if not gold_keys:
        return 0.0
    hits = sum(1 for key in ranked_keys[:k] if key in gold_keys)
    return hits / len(gold_keys)


def reciprocal_rank_at_k(ranked_keys: list, gold_keys: set, k: int = 10) -> float:
    """第一个 gold 的倒数排名（1-based）；top-k 内无 gold 返回 0"""
    for rank, key in enumerate(ranked_keys[:k], start=1):
        if key in gold_keys:
            return 1.0 / rank
    return 0.0


def dcg_at_k(relevances: list, k: int = 10) -> float:
    """DCG@k，二值相关度，折扣因子 log2(rank+1)"""
    import math

    return sum((1.0 if rel else 0.0) / math.log2(rank + 1) for rank, rel in enumerate(relevances[:k], start=1))


def ndcg_at_k(ranked_keys: list, gold_keys: set, k: int = 10) -> float:
    """NDCG@k = DCG / IDCG；gold 为空时返回 0"""
    if not gold_keys:
        return 0.0
    relevances = [key in gold_keys for key in ranked_keys]
    ideal = [True] * min(len(gold_keys), k)
    idcg = dcg_at_k(ideal, k)
    if idcg == 0.0:
        return 0.0
    return dcg_at_k(relevances, k) / idcg


def mean(values: list[float]) -> float:
    """均值；空列表返回 0.0"""
    return sum(values) / len(values) if values else 0.0

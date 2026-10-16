"""RRF（Reciprocal Rank Fusion）倒数排名融合 —— 纯函数，无外部依赖

ADR 0001：稠密路与稀疏路各自召回后，按排名（而非分数）融合，
避免两路分值尺度不可比的问题。score(doc) = Σ 1/(k + rank_i)。
"""


def reciprocal_rank_fusion(rank_lists: list[list], k: int = 60) -> list:
    """融合多路排名列表，返回按 RRF 得分降序的去重 key 列表。

    Args:
        rank_lists: 多路有序列表，每路按相关度降序排列。
        k: RRF 平滑因子，越大则头部与尾部差距越小（常用 60）。

    Returns:
        去重后的融合排序列表（不改变输入列表）。
    """
    scores: dict = {}
    for rank_list in rank_lists:
        for rank, key in enumerate(rank_list, start=1):
            scores[key] = scores.get(key, 0.0) + 1.0 / (k + rank)
    return sorted(scores, key=lambda key: scores[key], reverse=True)

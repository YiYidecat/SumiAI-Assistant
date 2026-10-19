"""检索质量评分器 —— 确定性、零 LLM 调用（ADR 0003 检索自检回路）

评分依据：精排分数（bge-reranker-v2-m3 输出的 logit，见 RerankerClient）。
设计约定：
- 空检索结果 → fail（无上下文可生成）
- 任一文档带数值 score → top1 >= threshold 判通过
- 全无 score（精排降级路径）→ fail-open 判通过：不阻塞生成，维持既有行为
"""

import logging
from numbers import Real

logger = logging.getLogger(__name__)


def grade_retrieval(docs: list[dict], threshold: float) -> dict:
    """对检索结果打分，返回 {"passed": bool, "top_score": float | None, "reason": str}

    Args:
        docs: 混合检索返回的文档列表（正常路径带 "score" 精排分）
        threshold: 通过阈值（bge-reranker-v2-m3 logit，>= 阈值判通过）
    """
    if not docs:
        return {"passed": False, "top_score": None, "reason": "empty"}

    scores = [
        float(d["score"])
        for d in docs
        if isinstance(d.get("score"), Real) and not isinstance(d.get("score"), bool)
    ]
    if not scores:
        logger.warning("retrieval grade: no numeric scores (rerank degraded?), fail-open")
        return {"passed": True, "top_score": None, "reason": "no_scores"}

    top_score = max(scores)
    passed = top_score >= threshold
    return {
        "passed": passed,
        "top_score": top_score,
        "reason": "ok" if passed else "low_score",
    }

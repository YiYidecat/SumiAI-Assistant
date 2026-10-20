"""检索自检回路评测 —— 基线（单趟）vs 回路（评分 → 重试）对比

口径与 benchmarks/retrieval_eval.py 一致（真实混合检索管道、ranked keys 对齐 gold），
额外模拟 R5 回路语义：
- attempt1：挂载 query 改写器（与 retrieve_node 一致）
- grade：grade_retrieval（精排分数阈值，settings.retrieval_pass_threshold）
- 未通过且未达上限：禁用改写重试（retrieve_node 的重试策略）
- 最终指标按"回路实际送给生成的文档"计算

用法（需 Qdrant + 黄金数据集已冻结）：
    .venv/Scripts/python -m benchmarks.retrieval_loop_eval
    .venv/Scripts/python -m benchmarks.retrieval_loop_eval --split holdout

注意：query 改写会调 LLM（每题至多 1 次，3s 超时降级原 query），Kimi RPM=3 全程串行。
"""

import argparse
import asyncio
import json
import time
from collections import defaultdict
from pathlib import Path

from qdrant_client import QdrantClient

from app.config import get_settings
from app.agent.grader import grade_retrieval
from app.agent.nodes import get_llm
from app.rag.hybrid_retriever import get_hybrid_retriever, _doc_key
from app.rag.query_rewriter import rewrite_query
from benchmarks.golden import load_golden
from benchmarks.metrics import (
    hit_at_k,
    mean,
    ndcg_at_k,
    recall_at_k,
    reciprocal_rank_at_k,
)

K = 10


def _point_key_map(client: QdrantClient, collection: str) -> dict:
    """point_id → (source_file, chunk_index) 全量映射（与 retrieval_eval 同口径）"""
    keymap = {}
    offset = None
    while True:
        points, offset = client.scroll(
            collection_name=collection, limit=256, offset=offset,
            with_payload=True, with_vectors=False,
        )
        for p in points:
            pl = p.payload or {}
            keymap[p.id] = (pl.get("source_file", ""), pl.get("chunk_index", 0))
        if offset is None:
            break
    return keymap


async def run(split: str | None, verbose: bool = False) -> dict:
    settings = get_settings()
    items = load_golden()
    if split:
        items = [i for i in items if i["split"] == split]

    client = QdrantClient(host=settings.qdrant_host, port=settings.qdrant_port)
    keymap = _point_key_map(client, settings.qdrant_collection)
    hybrid = get_hybrid_retriever()
    llm = get_llm()

    per_split: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    t0 = time.perf_counter()
    for n, item in enumerate(items, 1):
        gold_keys = {keymap[cid] for cid in item["gold_chunk_ids"] if cid in keymap}

        # attempt 1：改写 + 混合检索（与 retrieve_node 一致；改写器装配期挂载一次）
        if settings.enable_query_rewrite and hybrid.rewriter is None:
            hybrid.set_rewriter(lambda q: rewrite_query(q, llm))
        baseline_docs = await hybrid.retrieve(
            user_query=item["question"], category=None, rewrite=True
        )
        grade = grade_retrieval(baseline_docs, threshold=settings.retrieval_pass_threshold)
        final_docs = baseline_docs
        attempts = 1

        # 未通过且未达上限：禁用改写重试
        while not grade["passed"] and attempts < settings.retrieval_max_attempts:
            final_docs = await hybrid.retrieve(
                user_query=item["question"], category=None, rewrite=False
            )
            attempts += 1
            grade = grade_retrieval(final_docs, threshold=settings.retrieval_pass_threshold)

        bucket = per_split[item["split"]]
        bucket["retried"].append(1.0 if attempts > 1 else 0.0)
        bucket["top_scores"].append(grade["top_score"] if grade["top_score"] is not None else 0.0)
        for prefix, docs in (("baseline", baseline_docs), ("loop", final_docs)):
            ranked_keys = [_doc_key(d) for d in docs]
            bucket[f"{prefix}_hit"].append(hit_at_k(ranked_keys, gold_keys, K))
            bucket[f"{prefix}_recall"].append(recall_at_k(ranked_keys, gold_keys, K))
            bucket[f"{prefix}_mrr"].append(reciprocal_rank_at_k(ranked_keys, gold_keys, K))
            bucket[f"{prefix}_ndcg"].append(ndcg_at_k(ranked_keys, gold_keys, K))
        if verbose:
            print(f"[{n}/{len(items)}] {item['id']} attempts={attempts} "
                  f"grade={grade['passed']} top={grade['top_score']}")

    elapsed = time.perf_counter() - t0

    report = {
        "k": K,
        "n_queries": len(items),
        "elapsed_s": round(elapsed, 1),
        "pass_threshold": settings.retrieval_pass_threshold,
        "max_attempts": settings.retrieval_max_attempts,
        "splits": {},
    }
    for sp, bucket in per_split.items():
        scores = sorted(bucket["top_scores"])
        report["splits"][sp] = {
            "n": len(bucket["retried"]),
            "retry_rate": round(mean(bucket["retried"]), 4),
            "top_score_min": round(scores[0], 3) if scores else None,
            "top_score_median": round(scores[len(scores) // 2], 3) if scores else None,
            "top_score_max": round(scores[-1], 3) if scores else None,
            "baseline": {
                "hit_at_10": round(mean(bucket["baseline_hit"]), 4),
                "recall_at_10": round(mean(bucket["baseline_recall"]), 4),
                "mrr_at_10": round(mean(bucket["baseline_mrr"]), 4),
                "ndcg_at_10": round(mean(bucket["baseline_ndcg"]), 4),
            },
            "loop": {
                "hit_at_10": round(mean(bucket["loop_hit"]), 4),
                "recall_at_10": round(mean(bucket["loop_recall"]), 4),
                "mrr_at_10": round(mean(bucket["loop_mrr"]), 4),
                "ndcg_at_10": round(mean(bucket["loop_ndcg"]), 4),
            },
        }
    return report


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--split", choices=["tune", "holdout"], default="holdout")
    parser.add_argument("--verbose", action="store_true")
    parser.add_argument("--output", default=None,
                        help="默认 benchmarks/results/retrieval_loop_eval_<split>.json")
    args = parser.parse_args()

    report = asyncio.run(run(args.split, args.verbose))

    out = Path(args.output or f"benchmarks/results/retrieval_loop_eval_{args.split}.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\n=== 检索自检回路评测（k={K}，{report['n_queries']} queries，"
          f"{report['elapsed_s']}s，threshold={report['pass_threshold']}）===")
    for sp, r in report["splits"].items():
        print(f"  [{sp}] n={r['n']} retry_rate={r['retry_rate']:.3f} "
              f"top_score(med)={r['top_score_median']}")
        for side in ("baseline", "loop"):
            m = r[side]
            print(f"    {side:8s} Hit@10={m['hit_at_10']:.3f} Recall@10={m['recall_at_10']:.3f} "
                  f"MRR@10={m['mrr_at_10']:.3f} NDCG@10={m['ndcg_at_10']:.3f}")
    print(f"→ {out.resolve()}")


if __name__ == "__main__":
    main()

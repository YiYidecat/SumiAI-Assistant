"""检索侧评测 —— 对黄金数据集跑混合检索，计算 MRR/Recall@10/NDCG@10/Hit@10

用法（需 Qdrant + 黄金数据集已冻结）：
    .venv/Scripts/python -m benchmarks.retrieval_eval
    .venv/Scripts/python -m benchmarks.retrieval_eval --split holdout   # 对外只报这组

评测口径：
- 走真实管道 get_hybrid_retriever()（含 query 改写与精排），不打桩
- ranked keys = (source_file, chunk_index)，与 gold_chunk_ids 对应的 point id 对齐
- 注意：query 改写会调 LLM（每题一次），Holdout 组 30 题约 1~2 分钟
"""

import argparse
import asyncio
import json
import time
from collections import defaultdict
from pathlib import Path

from qdrant_client import QdrantClient

from app.config import get_settings
from app.rag.hybrid_retriever import get_hybrid_retriever, _doc_key
from benchmarks.golden import GOLDEN_PATH, load_golden
from benchmarks.metrics import (
    hit_at_k,
    mean,
    ndcg_at_k,
    recall_at_k,
    reciprocal_rank_at_k,
)

K = 10


def _point_key_map(client: QdrantClient, collection: str) -> dict:
    """point_id → (source_file, chunk_index) 全量映射"""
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
    hybrid = get_hybrid_retriever()  # 真实管道：改写 + 双路召回 + RRF + 精排

    per_split: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    t0 = time.perf_counter()
    for n, item in enumerate(items, 1):
        docs = await hybrid.retrieve(user_query=item["question"], category=None)
        ranked_keys = [_doc_key(d) for d in docs]
        gold_keys = {keymap[cid] for cid in item["gold_chunk_ids"] if cid in keymap}
        missing = [cid for cid in item["gold_chunk_ids"] if cid not in keymap]
        if missing:
            print(f"[WARN] {item['id']} 有 {len(missing)} 个 gold id 不在库中（ingest 漂移？）")

        bucket = per_split[item["split"]]
        bucket["hit"].append(hit_at_k(ranked_keys, gold_keys, K))
        bucket["recall"].append(recall_at_k(ranked_keys, gold_keys, K))
        bucket["mrr"].append(reciprocal_rank_at_k(ranked_keys, gold_keys, K))
        bucket["ndcg"].append(ndcg_at_k(ranked_keys, gold_keys, K))
        if verbose:
            print(f"[{n}/{len(items)}] {item['id']} hit={bucket['hit'][-1]:.0f} "
                  f"recall={bucket['recall'][-1]:.2f} gold_in_lib={len(gold_keys)}")

    elapsed = time.perf_counter() - t0

    report = {"k": K, "n_queries": len(items), "elapsed_s": round(elapsed, 1), "splits": {}}
    for sp, bucket in per_split.items():
        report["splits"][sp] = {
            "n": len(bucket["hit"]),
            "hit_at_10": round(mean(bucket["hit"]), 4),
            "recall_at_10": round(mean(bucket["recall"]), 4),
            "mrr_at_10": round(mean(bucket["mrr"]), 4),
            "ndcg_at_10": round(mean(bucket["ndcg"]), 4),
        }
    return report


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--split", choices=["tune", "holdout"], default=None)
    parser.add_argument("--verbose", action="store_true")
    parser.add_argument("--output", default="benchmarks/results/retrieval_eval.json")
    args = parser.parse_args()

    report = asyncio.run(run(args.split, args.verbose))

    out = Path(args.output)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\n=== 检索侧评测（k={K}，{report['n_queries']} queries，{report['elapsed_s']}s）===")
    for sp, r in report["splits"].items():
        print(f"  [{sp}] n={r['n']} Hit@10={r['hit_at_10']:.3f} Recall@10={r['recall_at_10']:.3f} "
              f"MRR@10={r['mrr_at_10']:.3f} NDCG@10={r['ndcg_at_10']:.3f}")
    print(f"→ {out.resolve()}")


if __name__ == "__main__":
    main()

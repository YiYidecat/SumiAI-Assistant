"""延迟探针 —— 测量混合检索各阶段耗时（ADR 0001 R3 验收基准）

用法（在 backend/pp-docs-agent 下，需 Qdrant 已启动且数据已入库）：
    .venv/Scripts/python -m benchmarks.latency_probe
    .venv/Scripts/python -m benchmarks.latency_probe --category resolutions --repeat 3

输出各阶段 P50 耗时：稠密召回 / BM25 召回 / RRF 融合 / 精排（含降级状态）。
RERANK_MODEL 指向本地目录即测 local 后端；模型缺失时验证降级路径耗时。
"""

import argparse
import asyncio
import statistics
import time

from app.config import get_settings
from app.rag.hybrid_retriever import BM25CorpusIndex, HybridRetriever, _doc_key
from app.rag.reranker import RerankerClient
from app.rag.retriever import QdrantRetriever
from app.rag.rrf import reciprocal_rank_fusion

QUERIES = [
    "What does Resolution 130 concern?",
    "How often shall the Plenipotentiary Conference be convened?",
    "What are the provisions on cybersecurity in the Constitution?",
    "Contributions of member states to the ITU budget",
]


async def probe(args) -> None:
    s = get_settings()
    dense = QdrantRetriever()
    corpus = BM25CorpusIndex.from_qdrant(dense.client, s.qdrant_collection)
    reranker = RerankerClient()
    hybrid = HybridRetriever(dense=dense, corpus=corpus, reranker=reranker)

    queries = QUERIES[: args.repeat_queries] if args.repeat_queries else QUERIES
    stage_times: dict[str, list[float]] = {
        "dense": [], "sparse": [], "fusion": [], "rerank": [],
    }

    for q in queries:
        # 稠密路
        t0 = time.perf_counter()
        dense_hits = await dense.retrieve(query=q, category=args.category, top_k=s.hybrid_dense_top_k)
        stage_times["dense"].append(time.perf_counter() - t0)

        # 稀疏路
        t0 = time.perf_counter()
        sparse_hits = corpus.search(q, category=args.category, top_k=s.hybrid_sparse_top_k)
        stage_times["sparse"].append(time.perf_counter() - t0)

        # RRF 融合
        t0 = time.perf_counter()
        keys = reciprocal_rank_fusion(
            [[_doc_key(d) for d in dense_hits], [_doc_key(d) for d in sparse_hits]],
            k=s.rrf_k,
        )
        candidates = keys[: s.rerank_top_k]
        stage_times["fusion"].append(time.perf_counter() - t0)

        # 精排（真实计时；模型缺失走降级路径）
        t0 = time.perf_counter()
        reranker.rerank(q, [{"text": ""}] * 0 + dense_hits[: s.rerank_top_k], top_n=s.final_top_k)
        stage_times["rerank"].append(time.perf_counter() - t0)

    print(f"\n=== 混合检索延迟探针（category={args.category or 'all'}）===")
    print(f"语料：{len(corpus.docs)} chunks | 精排后端：{reranker.backend} | 模型：{reranker.model}")
    total = 0.0
    for stage, times in stage_times.items():
        p50 = statistics.median(times) * 1000
        total += p50
        print(f"  {stage:8s} P50 = {p50:7.1f} ms")
    print(f"  {'TOTAL':8s} P50 = {total:7.1f} ms（不含 LLM 生成）")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--category", default=None, help="resolutions/constitution/... 或省略=全库")
    parser.add_argument("--repeat", type=int, default=1, help="预留：每 query 重复次数")
    parser.add_argument("--repeat-queries", type=int, default=0, help="只跑前 N 个内置 query")
    args = parser.parse_args()
    asyncio.run(probe(args))

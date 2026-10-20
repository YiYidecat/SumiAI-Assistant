"""混合检索器 —— 稠密 + BM25 双路召回、RRF 融合、Cross-Encoder 精排（ADR 0001）

职责分离（BRRag 已验证结论）：
- 稠密路：语义召回，使用改写后的 query（如有 query_rewriter）
- 稀疏路：BM25，**必须用用户原始 query**（精确命中决议编号/术语）
- 融合：RRF（rank-based，两路分值尺度不可比）
- 精排：RerankerClient 交叉打分取 top-N；失败降级为融合顺序

BM25 索引为应用层实现（rank-bm25），语料来自 Qdrant 全量 scroll，
首次使用时构建并缓存；ingest 重建数据后应调用 refresh_corpus()。
"""

import logging
import re
from collections.abc import Awaitable, Callable

from qdrant_client import QdrantClient
from rank_bm25 import BM25Okapi

from app.config import get_settings
from app.rag.retriever import get_retriever
from app.rag.reranker import RerankerClient
from app.rag.rrf import reciprocal_rank_fusion

logger = logging.getLogger(__name__)
settings = get_settings()

_TOKEN_RE = re.compile(r"[a-z0-9]+")


def _tokenize(text: str) -> list[str]:
    return _TOKEN_RE.findall(text.lower())


def _doc_key(doc: dict) -> tuple:
    """融合去重键：同一份 chunk 在两路中的身份"""
    return (doc.get("source_file", ""), doc.get("chunk_index", 0))


class BM25CorpusIndex:
    """应用层 BM25 索引（rank-bm25），语料为 chunk 字典列表"""

    def __init__(self, docs: list[dict]):
        self.docs = docs
        self._tokens = [_tokenize(d.get("text", "")) for d in docs]
        self._bm25 = BM25Okapi(self._tokens) if docs else None

    @classmethod
    def from_docs(cls, docs: list[dict]) -> "BM25CorpusIndex":
        return cls(docs)

    @classmethod
    def from_qdrant(cls, client: QdrantClient, collection_name: str) -> "BM25CorpusIndex":
        """从 Qdrant 全量加载语料（scroll 分页）"""
        docs: list[dict] = []
        offset = None
        while True:
            points, offset = client.scroll(
                collection_name=collection_name,
                limit=256,
                offset=offset,
                with_payload=True,
                with_vectors=False,
            )
            for p in points:
                pl = p.payload or {}
                docs.append({
                    "text": pl.get("text", ""),
                    "category": pl.get("category", ""),
                    "doc_title": pl.get("doc_title", ""),
                    "source_file": pl.get("source_file", ""),
                    "chunk_index": pl.get("chunk_index", 0),
                    "section_path": pl.get("section_path"),
                    "heading_level": pl.get("heading_level"),
                    "page": pl.get("page"),
                })
            if offset is None:
                break
        logger.info("BM25 corpus built: %d chunks", len(docs))
        return cls(docs)

    def search(self, query: str, category: str | None = None, top_k: int = 20) -> list[dict]:
        """BM25 关键词检索；category 为 None/'all'/'' 时不过滤"""
        if self._bm25 is None:
            return []
        scores = self._bm25.get_scores(_tokenize(query))
        want_filter = category not in (None, "", "all")
        ranked = sorted(
            (
                (s, i)
                for i, s in enumerate(scores)
                if not want_filter or self.docs[i].get("category") == category
            ),
            key=lambda x: x[0],
            reverse=True,
        )[:top_k]
        return [dict(self.docs[i]) for _, i in ranked]


class HybridRetriever:
    """两阶段混合检索：双路召回 → RRF 融合 → 精排（ADR 0001）"""

    def __init__(
        self,
        dense,
        corpus: BM25CorpusIndex,
        reranker: RerankerClient,
        rewrite_fn: Callable[[str], Awaitable[str]] | None = None,
        rrf_k: int | None = None,
        dense_top_k: int | None = None,
        sparse_top_k: int | None = None,
        rerank_top_k: int | None = None,
        final_top_k: int | None = None,
    ):
        s = get_settings()
        self.dense = dense
        self.corpus = corpus
        self.reranker = reranker
        self._rewrite_fn = rewrite_fn
        self._rrf_k = rrf_k if rrf_k is not None else s.rrf_k
        self._dense_top_k = dense_top_k if dense_top_k is not None else s.hybrid_dense_top_k
        self._sparse_top_k = sparse_top_k if sparse_top_k is not None else s.hybrid_sparse_top_k
        self._rerank_top_k = rerank_top_k if rerank_top_k is not None else s.rerank_top_k
        self._final_top_k = final_top_k if final_top_k is not None else s.final_top_k

    def set_rewriter(self, rewrite_fn: Callable[[str], Awaitable[str]] | None) -> None:
        """装配期挂载/卸载 query 改写函数（组合点专用，如 benchmarks 接线）。

        运行时的"本次是否改写"语义不得用本方法表达——它是共享单例上的可变全局
        状态，并发会话互相踩踏（候选 1）。运行时用 retrieve(..., rewrite=...)。
        """
        self._rewrite_fn = rewrite_fn

    @property
    def rewriter(self) -> Callable[[str], Awaitable[str]] | None:
        """当前装配的改写函数（只读视图，供装配幂等检查）"""
        return self._rewrite_fn

    async def retrieve(
        self,
        user_query: str,
        category: str | None = None,
        rewrite: bool = True,
    ) -> list[dict]:
        """混合检索主入口，返回精排后的 top final_top_k 文档。

        Args:
            rewrite: 本次调用是否使用装配的 query 改写器（默认 True）。
                自检回路重试传 False——稠密路回退原始 query。按调用隔离，
                无共享状态，并发安全。
        """
        # 稠密路用语义改写 query；稀疏路必须用原始 query
        dense_query = user_query
        if rewrite and self._rewrite_fn is not None:
            try:
                rewritten = await self._rewrite_fn(user_query)
                if rewritten:
                    dense_query = rewritten
            except Exception:
                logger.warning("rewrite_fn raised, dense path uses raw query", exc_info=True)

        dense_hits = await self.dense.retrieve(
            query=dense_query, category=category, top_k=self._dense_top_k
        )
        sparse_hits = self.corpus.search(user_query, category=category, top_k=self._sparse_top_k)

        # RRF 融合（按 key 去重；同 key 稠密路元数据优先——含 score/向量侧信息）
        dense_map = {_doc_key(d): d for d in dense_hits}
        sparse_map = {_doc_key(d): d for d in sparse_hits}
        fused_keys = reciprocal_rank_fusion(
            [list(dense_map.keys()), list(sparse_map.keys())], k=self._rrf_k
        )
        candidates = [
            dense_map.get(k) or sparse_map.get(k)
            for k in fused_keys
            if dense_map.get(k) or sparse_map.get(k)
        ][: self._rerank_top_k]

        try:
            return self.reranker.rerank(user_query, candidates, top_n=self._final_top_k)
        except Exception:
            logger.warning("reranker raised, falling back to fused order", exc_info=True)
            return candidates[: self._final_top_k]


# ── 模块级单例（语料与模型均懒加载）──────────────────────────────────────────

_hybrid: HybridRetriever | None = None


def get_hybrid_retriever() -> HybridRetriever:
    """获取混合检索器单例（首次使用构建 BM25 语料索引）"""
    global _hybrid
    if _hybrid is None:
        dense = get_retriever()
        client = QdrantClient(host=settings.qdrant_host, port=settings.qdrant_port)
        corpus = BM25CorpusIndex.from_qdrant(client, settings.qdrant_collection)
        _hybrid = HybridRetriever(
            dense=dense,
            corpus=corpus,
            reranker=RerankerClient(),
        )
    return _hybrid


def refresh_corpus() -> None:
    """ingest 重建数据后调用：强制下次使用重建 BM25 索引"""
    global _hybrid
    if _hybrid is not None:
        client = QdrantClient(host=settings.qdrant_host, port=settings.qdrant_port)
        _hybrid.corpus = BM25CorpusIndex.from_qdrant(client, settings.qdrant_collection)

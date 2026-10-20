"""测试混合检索器 —— 稠密 + BM25 双路召回、RRF 融合、精排（全程 fake 依赖，不触 Qdrant/真实模型）"""

import pytest

from app.rag.hybrid_retriever import BM25CorpusIndex, HybridRetriever


def _doc(text, chunk_index, category="resolutions", source_file="a.pdf", **kw):
    d = {
        "text": text,
        "category": category,
        "doc_title": "Doc",
        "source_file": source_file,
        "chunk_index": chunk_index,
        "score": 0.5,
    }
    d.update(kw)
    return d


class _FakeDense:
    """记录调用参数，返回预置结果"""

    def __init__(self, docs):
        self.docs = docs
        self.calls = []

    async def retrieve(self, query, category=None, top_k=20):
        self.calls.append({"query": query, "category": category, "top_k": top_k})
        return self.docs


class _FakeReranker:
    def __init__(self):
        self.calls = []

    def rerank(self, query, docs, top_n):
        self.calls.append({"query": query, "n": len(docs), "top_n": top_n})
        return docs[:top_n]  # 恒等精排


class _IdentityRewriter:
    """记录 dense query 的改写函数"""

    def __init__(self, rewritten):
        self.rewritten = rewritten
        self.seen = []

    async def __call__(self, query):
        self.seen.append(query)
        return self.rewritten


def _make_hybrid(dense_docs, corpus_docs, rewriter=None, **overrides):
    kw = dict(
        dense=_FakeDense(dense_docs),
        corpus=BM25CorpusIndex.from_docs(corpus_docs),
        reranker=_FakeReranker(),
        rewrite_fn=rewriter,
        rrf_k=60,
        dense_top_k=20,
        sparse_top_k=20,
        rerank_top_k=10,
        final_top_k=5,
    )
    kw.update(overrides)
    return HybridRetriever(**kw)


class TestBM25CorpusIndex:
    def test_exact_keyword_ranks_first(self):
        docs = [
            _doc("general background about conferences", 0),
            _doc("Resolution 130 (Rev. Bucharest, 2022) concern ITU contributions", 1),
            _doc("unrelated finance and budget notes", 2),
        ]
        index = BM25CorpusIndex.from_docs(docs)
        hits = index.search("Resolution 130", top_k=2)
        assert hits[0]["chunk_index"] == 1

    def test_category_filter(self):
        docs = [
            _doc("Resolution 130 text here", 0, category="resolutions"),
            _doc("Resolution 130 in constitution context", 1, category="constitution"),
        ]
        index = BM25CorpusIndex.from_docs(docs)
        hits = index.search("Resolution 130", category="constitution", top_k=5)
        assert len(hits) == 1
        assert hits[0]["category"] == "constitution"

    def test_all_or_none_category_means_no_filter(self):
        docs = [
            _doc("Resolution 130 a", 0, category="resolutions"),
            _doc("Resolution 130 b", 1, category="constitution"),
        ]
        index = BM25CorpusIndex.from_docs(docs)
        for cat in (None, "all", ""):
            hits = index.search("Resolution 130", category=cat, top_k=5)
            assert len(hits) == 2

    def test_empty_corpus_search_returns_empty(self):
        index = BM25CorpusIndex.from_docs([])
        assert index.search("anything") == []


class TestHybridRetriever:
    @pytest.mark.asyncio
    async def test_sparse_uses_raw_query_dense_uses_rewritten(self):
        """核心契约：稀疏路必须用用户原始 query，稠密路用语义改写 query"""
        dense_docs = [_doc("dense hit about articles", 0)]
        corpus_docs = [_doc("sparse hit Resolution 130 clause", 1)]
        rewriter = _IdentityRewriter("rewritten semantic query")
        h = _make_hybrid(dense_docs, corpus_docs, rewriter=rewriter)

        await h.retrieve("What does Resolution 130 cover?", category=None)

        assert rewriter.seen == ["What does Resolution 130 cover?"]
        assert h.dense.calls[0]["query"] == "rewritten semantic query"

    @pytest.mark.asyncio
    async def test_without_rewriter_dense_uses_raw_query(self):
        dense_docs = [_doc("dense hit", 0)]
        corpus_docs = [_doc("sparse hit", 1)]
        h = _make_hybrid(dense_docs, corpus_docs, rewriter=None)

        await h.retrieve("raw question")

        assert h.dense.calls[0]["query"] == "raw question"

    @pytest.mark.asyncio
    async def test_rewrite_false_skips_mounted_rewriter(self):
        """候选 1（并发踩踏修复）：改写开关是每次调用的参数，rewrite=False 时
        即使装配期挂载了改写器也不得调用——并发会话互不影响。"""
        dense_docs = [_doc("dense hit", 0)]
        corpus_docs = [_doc("sparse hit", 1)]
        rewriter = _IdentityRewriter("rewritten query")
        h = _make_hybrid(dense_docs, corpus_docs, rewriter=rewriter)

        await h.retrieve("raw question", rewrite=False)

        assert rewriter.seen == []
        assert h.dense.calls[0]["query"] == "raw question"

    @pytest.mark.asyncio
    async def test_rewrite_true_uses_mounted_rewriter(self):
        dense_docs = [_doc("dense hit", 0)]
        corpus_docs = [_doc("sparse hit", 1)]
        rewriter = _IdentityRewriter("rewritten query")
        h = _make_hybrid(dense_docs, corpus_docs, rewriter=rewriter)

        await h.retrieve("raw question", rewrite=True)

        assert rewriter.seen == ["raw question"]
        assert h.dense.calls[0]["query"] == "rewritten query"

    @pytest.mark.asyncio
    async def test_fusion_dedups_and_prefers_dense_metadata(self):
        """同 (source_file, chunk_index) 的文档只出现一次，稠密路元数据优先"""
        shared = _doc("shared doc", 7, section_path="RES 1 > resolves")
        dense_docs = [shared, _doc("dense only", 1)]
        sparse_hit = dict(shared)
        sparse_hit["score"] = 9.9  # 稀疏路高分不应覆盖稠密路元数据
        h = _make_hybrid(dense_docs, [], rewriter=None)

        # 手工注入稀疏命中：monkey 方式 —— 直接构造 corpus 搜索结果
        h.corpus.search = lambda q, category=None, top_k=20: [sparse_hit]

        result = await h.retrieve("q")
        keys = [(d["source_file"], d["chunk_index"]) for d in result]
        assert keys.count(("a.pdf", 7)) == 1
        merged = next(d for d in result if d["chunk_index"] == 7)
        assert merged["section_path"] == "RES 1 > resolves"

    @pytest.mark.asyncio
    async def test_reranker_receives_fused_candidates_and_limits(self):
        dense_docs = [_doc(f"dense {i}", i) for i in range(8)]
        corpus_docs = [_doc(f"sparse {i}", 100 + i) for i in range(8)]
        h = _make_hybrid(dense_docs, corpus_docs, rewriter=None,
                         rerank_top_k=6, final_top_k=3)

        result = await h.retrieve("q")

        assert h.reranker.calls[0]["n"] == 6  # rerank_top_k 截断后送入精排
        assert len(result) == 3  # final_top_k

    @pytest.mark.asyncio
    async def test_category_passed_to_both_paths(self):
        dense_docs = [_doc("x", 0)]
        corpus_docs = [_doc("y", 1)]
        h = _make_hybrid(dense_docs, corpus_docs, rewriter=None)

        await h.retrieve("q", category="resolutions")

        assert h.dense.calls[0]["category"] == "resolutions"

    @pytest.mark.asyncio
    async def test_sparse_only_doc_survives_to_output(self):
        """只被 BM25 命中、稠密路缺失的精确编号文档应保留（混合检索的核心价值）"""
        corpus_docs = [_doc("Resolution 130 (Rev. Bucharest, 2022) clause 2 text", 42)]
        h = _make_hybrid([], corpus_docs, rewriter=None, final_top_k=5)

        result = await h.retrieve("Resolution 130")

        assert any(d["chunk_index"] == 42 for d in result)

    @pytest.mark.asyncio
    async def test_reranker_failure_keeps_fused_order(self):
        """精排整体失败（如模型缺失）时不应丢文档、不抛异常"""
        class _DeadReranker:
            def rerank(self, query, docs, top_n):
                raise RuntimeError("boom")

        dense_docs = [_doc(f"d{i}", i) for i in range(4)]
        h = _make_hybrid(dense_docs, [], rewriter=None, reranker=_DeadReranker())

        result = await h.retrieve("q")
        assert len(result) == 4

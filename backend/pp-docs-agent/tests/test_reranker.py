"""测试 RerankerClient —— cross-encoder 精排，双后端（local/vLLM）+ 失败降级（全程 mock）"""

import pytest

from app.rag.reranker import RerankerClient


class _FakeCrossEncoder:
    """按关键词打分：含 'alpha' 的文档得 1.0，其余 0.0"""

    def __init__(self, *args, **kwargs):
        pass

    def predict(self, pairs):
        return [1.0 if "alpha" in doc.lower() else 0.0 for _, doc in pairs]


class _BrokenCrossEncoder:
    def __init__(self, *args, **kwargs):
        raise RuntimeError("model files not found")


class TestLocalBackend:
    def test_reranks_by_score(self, monkeypatch):
        import sentence_transformers

        monkeypatch.setattr(sentence_transformers, "CrossEncoder", _FakeCrossEncoder)
        client = RerankerClient(backend="local", model="fake-model")
        docs = [
            {"text": "beta doc", "chunk_index": 1},
            {"text": "alpha doc", "chunk_index": 2},
            {"text": "gamma", "chunk_index": 3},
        ]
        result = client.rerank("q", docs, top_n=3)
        # alpha 得分最高应排第一
        assert result[0]["chunk_index"] == 2
        assert len(result) == 3

    def test_scores_attached_to_returned_docs(self, monkeypatch):
        """正常精排路径：返回文档必须附带精排 score（R5 检索自检回路的评分依据）"""
        import sentence_transformers

        monkeypatch.setattr(sentence_transformers, "CrossEncoder", _FakeCrossEncoder)
        client = RerankerClient(backend="local", model="fake-model")
        docs = [
            {"text": "beta doc", "chunk_index": 1},
            {"text": "alpha doc", "chunk_index": 2},
        ]
        result = client.rerank("q", docs, top_n=2)
        assert result[0]["score"] == 1.0
        assert result[1]["score"] == 0.0

    def test_degraded_path_has_no_score(self, monkeypatch):
        """降级路径（模型不可用）：文档无 score，评分器据此 fail-open"""
        import sentence_transformers

        monkeypatch.setattr(sentence_transformers, "CrossEncoder", _BrokenCrossEncoder)
        client = RerankerClient(backend="local", model="missing-model")
        docs = [{"text": "b", "chunk_index": 1}, {"text": "a", "chunk_index": 0}]
        result = client.rerank("q", docs, top_n=2)
        assert all("score" not in d for d in result)

    def test_disabled_backend_has_no_score(self):
        """backend=none：直通无 score"""
        client = RerankerClient(backend="none")
        docs = [{"text": "a"}]
        result = client.rerank("q", docs, top_n=5)
        assert all("score" not in d for d in result)

    def test_top_n_limits_results(self, monkeypatch):
        import sentence_transformers

        monkeypatch.setattr(sentence_transformers, "CrossEncoder", _FakeCrossEncoder)
        client = RerankerClient(backend="local", model="fake-model")
        docs = [{"text": f"doc {i}"} for i in range(10)]
        result = client.rerank("q", docs, top_n=4)
        assert len(result) == 4

    def test_model_load_failure_degrades_to_input_order(self, monkeypatch):
        import sentence_transformers

        monkeypatch.setattr(sentence_transformers, "CrossEncoder", _BrokenCrossEncoder)
        client = RerankerClient(backend="local", model="missing-model")
        docs = [{"text": "b", "chunk_index": 1}, {"text": "a", "chunk_index": 0}]
        result = client.rerank("q", docs, top_n=2)
        # 降级：保持输入（融合）顺序，不丢文档
        assert [d["chunk_index"] for d in result] == [1, 0]

    def test_pairs_truncated_to_rerank_max_chars(self, monkeypatch):
        import sentence_transformers

        captured = {}

        class _RecordingEncoder:
            def __init__(self, *a, **k):
                pass

            def predict(self, pairs):
                captured["pairs"] = pairs
                return [0.5] * len(pairs)

        monkeypatch.setattr(sentence_transformers, "CrossEncoder", _RecordingEncoder)
        client = RerankerClient(backend="local", model="fake-model")
        client.rerank("q", [{"text": "x" * 2000}], top_n=1)
        assert len(captured["pairs"][0][1]) == 512

    def test_score_exception_degrades(self, monkeypatch):
        import sentence_transformers

        class _ExplodingEncoder:
            def __init__(self, *a, **k):
                pass

            def predict(self, pairs):
                raise RuntimeError("CUDA OOM")

        monkeypatch.setattr(sentence_transformers, "CrossEncoder", _ExplodingEncoder)
        client = RerankerClient(backend="local", model="fake-model")
        docs = [{"text": "x", "chunk_index": 7}]
        result = client.rerank("q", docs, top_n=1)
        assert [d["chunk_index"] for d in result] == [7]


class TestVllmBackend:
    def _fake_post(self, scores):
        class _Resp:
            def __init__(self, s):
                self.status_code = 200
                self._json = {"results": [{"index": i, "relevance_score": v} for i, v in enumerate(s)]}

            def json(self):
                return self._json

            def raise_for_status(self):
                pass

        return _Resp(scores)

    def test_vllm_scores_reorder_docs(self, monkeypatch):
        scores = [0.1, 0.9, 0.5]  # 第 2 个文档最相关
        monkeypatch.setattr(
            "app.rag.reranker.httpx.post", lambda *a, **k: self._fake_post(scores)
        )
        client = RerankerClient(backend="vllm", vllm_url="http://fake:9000/rerank")
        docs = [{"text": "d0"}, {"text": "d1"}, {"text": "d2"}]
        result = client.rerank("q", docs, top_n=3)
        assert result[0]["text"] == "d1"

    def test_vllm_failure_falls_back_to_local(self, monkeypatch):
        import sentence_transformers

        monkeypatch.setattr(sentence_transformers, "CrossEncoder", _FakeCrossEncoder)
        monkeypatch.setattr(
            "app.rag.reranker.httpx.post",
            lambda *a, **k: (_ for _ in ()).throw(RuntimeError("vllm down")),
        )
        client = RerankerClient(
            backend="vllm",
            vllm_url="http://fake:9000/rerank",
            fallback_model="fake-model",
        )
        docs = [{"text": "no keyword"}, {"text": "alpha hits"}]
        result = client.rerank("q", docs, top_n=2)
        assert result[0]["text"] == "alpha hits"

    def test_vllm_failure_without_local_model_degrades(self, monkeypatch):
        import sentence_transformers

        monkeypatch.setattr(sentence_transformers, "CrossEncoder", _BrokenCrossEncoder)
        monkeypatch.setattr(
            "app.rag.reranker.httpx.post",
            lambda *a, **k: (_ for _ in ()).throw(RuntimeError("vllm down")),
        )
        client = RerankerClient(
            backend="vllm", vllm_url="http://fake:9000/rerank", fallback_model="missing"
        )
        docs = [{"text": "a"}, {"text": "b"}]
        result = client.rerank("q", docs, top_n=2)
        assert [d["text"] for d in result] == ["a", "b"]


class TestEdgeCases:
    def test_empty_docs(self):
        client = RerankerClient(backend="local", model="fake-model")
        assert client.rerank("q", [], top_n=5) == []

    def test_disabled_rerank_returns_input(self):
        client = RerankerClient(backend="none")
        docs = [{"text": "a"}, {"text": "b"}]
        assert client.rerank("q", docs, top_n=5) == docs

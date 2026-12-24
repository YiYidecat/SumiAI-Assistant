"""VPS 远程推理客户端测试（mock HTTP，验证安全错误文本与绝不回退本地模型）"""

import pytest

from app.config import Settings
from app.rag import embeddings as emb_mod
from app.rag.embeddings import RemoteInferenceEmbeddings, get_embeddings
from app.rag.remote_inference import PUBLIC_INFERENCE_ERROR_MESSAGE, RemoteInferenceError
from app.rag.reranker import RerankerClient


class _Resp:
    def __init__(self, payload, status_code=200):
        self._payload = payload
        self.status_code = status_code

    def json(self):
        return self._payload

    def raise_for_status(self):
        if self.status_code >= 400:
            import httpx

            raise httpx.HTTPStatusError("http error", request=None, response=None)


class TestRemoteEmbeddings:
    def test_batches_and_restores_index_order(self, monkeypatch):
        calls = []

        def fake_post(url, headers=None, json=None, timeout=None):
            calls.append((url, headers, json, timeout))
            batch = json["input"]
            # 故意打乱 data 顺序，客户端应按 index 恢复
            data = [
                {"object": "embedding", "index": i, "embedding": [float(i), len(t)]}
                for i, t in enumerate(batch)
            ]
            return _Resp({"data": list(reversed(data))})

        monkeypatch.setattr(emb_mod.httpx, "post", fake_post)
        client = RemoteInferenceEmbeddings(
            base_url="http://100.64.1.2:18081/v1/",
            api_key="secret-token",
            model="bge-m3",
            batch_size=2,
            timeout=7.0,
        )
        out = client.embed_documents(["a", "bb", "ccc", "dddd", "eeeee"])
        assert len(out) == 5
        assert [v[1] for v in out] == [1, 2, 3, 4, 5]
        assert [len(c[2]["input"]) for c in calls] == [2, 2, 1]
        assert all(c[0] == "http://100.64.1.2:18081/v1/embeddings" for c in calls)
        assert all(c[1] == {"Authorization": "Bearer secret-token"} for c in calls)
        assert all(c[3] == 7.0 for c in calls)

    @pytest.mark.asyncio
    async def test_async_query_returns_vector(self, monkeypatch):
        def fake_post(*a, **k):
            return _Resp({"data": [{"index": 0, "embedding": [0.5, 0.5]}]})

        monkeypatch.setattr(emb_mod.httpx, "post", fake_post)
        client = RemoteInferenceEmbeddings("http://100.64.1.2:18081", "k" * 32)
        vec = await client.aembed_query("hello")
        assert vec == [0.5, 0.5]
        assert client.embed_documents([]) == []

    def test_error_message_never_leaks_url_ip_or_token(self, monkeypatch):
        def failing_post(*a, **k):
            raise RuntimeError("dial tcp 100.88.99.77:18081 failed with token super-secret")

        monkeypatch.setattr(emb_mod.httpx, "post", failing_post)
        client = RemoteInferenceEmbeddings(
            "http://100.88.99.77:18081", "super-secret-token-value-123456"
        )
        with pytest.raises(RemoteInferenceError) as exc_info:
            client.embed_query("hello")
        msg = str(exc_info.value)
        assert msg == PUBLIC_INFERENCE_ERROR_MESSAGE
        assert "100.88.99.77" not in msg
        assert "super-secret" not in msg

    def test_factory_selects_remote_and_normalizes_v1(self, monkeypatch):
        s = Settings(
            _env_file=None,
            app_env="dev",
            jwt_secret_key="s" * 32,
            embedding_backend="remote",
            embedding_model="BAAI/bge-m3",
            inference_base_url="http://100.64.1.2:18081/v1",
            inference_api_key="k" * 32,
        )
        monkeypatch.setattr(emb_mod, "get_settings", lambda: s)
        monkeypatch.setattr(emb_mod, "_embeddings", None)
        try:
            inst = get_embeddings()
            assert isinstance(inst, RemoteInferenceEmbeddings)
            assert inst.url == "http://100.64.1.2:18081/v1/embeddings"
        finally:
            monkeypatch.setattr(emb_mod, "_embeddings", None)

    def test_factory_remote_requires_base_url(self):
        with pytest.raises(ValueError):
            RemoteInferenceEmbeddings(base_url="", api_key="k" * 32)


class TestRemoteReranker:
    def test_remote_rerank_reorders_and_truncates(self, monkeypatch):
        captured = {}

        def fake_post(url, headers=None, json=None, timeout=None):
            captured.update(url=url, headers=headers, json=json, timeout=timeout)
            return _Resp(
                {
                    "results": [
                        {"index": 0, "relevance_score": 0.1},
                        {"index": 1, "relevance_score": 0.95},
                    ]
                }
            )

        monkeypatch.setattr("app.rag.reranker.httpx.post", fake_post)
        client = RerankerClient(
            backend="remote",
            model="bge-reranker-v2-m3",
            inference_base_url="http://100.64.1.2:18081/v1",
            inference_api_key="k" * 32,
            inference_timeout=12.0,
        )
        docs = [{"text": "bad" + "x" * 1000, "chunk_index": 0}, {"text": "alpha", "chunk_index": 1}]
        out = client.rerank("query", docs, top_n=2)
        assert out[0]["chunk_index"] == 1 and out[0]["score"] == 0.95
        assert captured["url"] == "http://100.64.1.2:18081/v1/rerank"
        assert captured["headers"] == {"Authorization": "Bearer " + "k" * 32}
        assert captured["timeout"] == 12.0
        assert len(captured["json"]["documents"][0]) == 512
        assert captured["json"]["documents"][1] == "alpha"

    def test_remote_failure_never_loads_local_model(self, monkeypatch):
        def failing_post(*a, **k):
            raise RuntimeError("tailnet peer offline")

        def forbidden_local_load(*a, **k):
            raise AssertionError("remote failure must NOT load local CrossEncoder on VPS")

        monkeypatch.setattr("app.rag.reranker.httpx.post", failing_post)
        client = RerankerClient(
            backend="remote",
            inference_base_url="http://100.64.1.2:18081",
            inference_api_key="k" * 32,
        )
        monkeypatch.setattr(client, "_load_encoder", forbidden_local_load)
        docs = [{"text": "a", "chunk_index": 0}, {"text": "b", "chunk_index": 1}]
        out = client.rerank("q", docs, top_n=2)
        assert [d["chunk_index"] for d in out] == [0, 1]
        assert all("score" not in d for d in out)

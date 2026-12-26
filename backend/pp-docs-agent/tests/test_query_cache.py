"""Query Embedding Redis 缓存与远程客户端集成测试（全程 mock，不加载模型）"""

from unittest.mock import MagicMock

import pytest

from app.config import Settings
from app.rag import embeddings as emb_mod
from app.rag import query_cache as qc


class _FakeSyncRedis:
    def __init__(self):
        self.store: dict[str, str] = {}
        self.ttls: dict[str, int] = {}
        self.get_calls = 0

    def get(self, key):
        self.get_calls += 1
        return self.store.get(key)

    def set(self, key, value, ex=None):
        self.store[key] = value
        if ex is not None:
            self.ttls[key] = ex
        return True


def _settings(**kw):
    base = {
        "embedding_model": "BAAI/bge-m3",
        "embedding_backend": "remote",
        "inference_base_url": "http://100.64.1.2:18081",
        "inference_api_key": "k" * 32,
        "enable_embedding_cache": True,
        "embedding_cache_ttl_seconds": 1800,
        "embedding_cache_max_query_chars": 256,
    }
    base.update(kw)
    return Settings(_env_file=None, **base)


class TestQueryCacheUnit:
    def test_hit_avoids_second_write(self, monkeypatch):
        fake = _FakeSyncRedis()
        monkeypatch.setattr(qc, "_sync_redis", fake)
        monkeypatch.setattr(qc, "get_settings", lambda: _settings())

        assert qc.get_cached_query_embedding("resolution 130") is None
        qc.set_cached_query_embedding("resolution 130", [0.1234567] * 4)
        cached = qc.get_cached_query_embedding("resolution 130")
        assert cached == [0.123457] * 4
        assert all(60 <= v <= 1800 for v in fake.ttls.values())

    def test_whitespace_normalized_same_key(self, monkeypatch):
        fake = _FakeSyncRedis()
        monkeypatch.setattr(qc, "_sync_redis", fake)
        monkeypatch.setattr(qc, "get_settings", lambda: _settings())
        qc.set_cached_query_embedding("hello   world", [0.5, 0.25])
        assert qc.get_cached_query_embedding("  hello world\n") == [0.5, 0.25]

    def test_long_query_not_cached(self, monkeypatch):
        fake = _FakeSyncRedis()
        monkeypatch.setattr(qc, "_sync_redis", fake)
        monkeypatch.setattr(qc, "get_settings", lambda: _settings(embedding_cache_max_query_chars=10))
        qc.set_cached_query_embedding("x" * 50, [0.1, 0.2])
        assert fake.store == {}
        assert qc.get_cached_query_embedding("x" * 50) is None

    def test_disabled_cache_bypasses_redis(self, monkeypatch):
        fake = _FakeSyncRedis()
        monkeypatch.setattr(qc, "_sync_redis", fake)
        monkeypatch.setattr(qc, "get_settings", lambda: _settings(enable_embedding_cache=False))
        qc.set_cached_query_embedding("q", [0.1])
        assert qc.get_cached_query_embedding("q") is None
        assert fake.get_calls == 0

    def test_redis_failure_degrades_gracefully(self, monkeypatch):
        class _BrokenRedis:
            def get(self, k):
                raise ConnectionError("redis down")

            def set(self, k, v, ex=None):
                raise ConnectionError("redis down")

        monkeypatch.setattr(qc, "_sync_redis", _BrokenRedis())
        monkeypatch.setattr(qc, "get_settings", lambda: _settings())
        assert qc.get_cached_query_embedding("q") is None
        qc.set_cached_query_embedding("q", [0.1])  # 不抛异常


class TestRemoteEmbeddingsCacheIntegration:
    def test_second_query_hits_cache_and_skips_http(self, monkeypatch):
        fake = _FakeSyncRedis()
        monkeypatch.setattr(qc, "_sync_redis", fake)
        s = _settings()
        monkeypatch.setattr(qc, "get_settings", lambda: s)
        monkeypatch.setattr(emb_mod, "get_settings", lambda: s)
        monkeypatch.setattr(emb_mod, "_embeddings", None)

        calls = []

        class _Resp:
            def raise_for_status(self):
                pass

            def json(self):
                return {"data": [{"index": 0, "embedding": [0.25] * 1024}]}

        def fake_post(url, headers=None, json=None, timeout=None):
            calls.append((url, json))
            return _Resp()

        monkeypatch.setattr(emb_mod.httpx, "post", fake_post)

        client = emb_mod.get_embeddings()
        assert isinstance(client, emb_mod.RemoteInferenceEmbeddings)
        v1 = client.embed_query("resolution 170")
        v2 = client.embed_query("resolution 170")
        assert v1 == v2 and len(v1) == 1024
        assert len(calls) == 1

        # embed_documents 不走进缓存，仍会调用 HTTP
        client.embed_documents(["doc text"])
        assert len(calls) == 2

    @pytest.mark.asyncio
    async def test_aembed_query_uses_cache(self, monkeypatch):
        fake = _FakeSyncRedis()
        monkeypatch.setattr(qc, "_sync_redis", fake)
        monkeypatch.setattr(qc, "get_settings", lambda: _settings())
        client = emb_mod.RemoteInferenceEmbeddings(
            base_url="http://100.64.1.2:18081", api_key="k" * 32, model="bge-m3"
        )
        calls = 0

        def fake_batch(texts):
            nonlocal calls
            calls += 1
            return [[0.75] * 8 for _ in texts]

        monkeypatch.setattr(client, "_post_batch", fake_batch)
        r1 = await client.aembed_query("cache me query")
        r2 = await client.aembed_query("cache me query")
        assert r1 == r2 == [0.75] * 8
        assert calls == 1

    @pytest.mark.asyncio
    async def test_cache_write_failure_does_not_break_embedding(self, monkeypatch):
        fake = MagicMock()
        fake.get.return_value = None
        fake.set.side_effect = RuntimeError("readonly replica")
        monkeypatch.setattr(qc, "_sync_redis", fake)
        monkeypatch.setattr(qc, "get_settings", lambda: _settings())
        client = emb_mod.RemoteInferenceEmbeddings(
            base_url="http://100.64.1.2:18081", api_key="k" * 32
        )
        monkeypatch.setattr(client, "_post_batch", lambda texts: [[0.3, 0.4]])
        assert await client.aembed_query("resilient query") == [0.3, 0.4]

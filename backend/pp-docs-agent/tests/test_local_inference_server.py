"""本地推理服务安全边界测试（mock 模型与 Tailscale CLI，不加载真实模型）"""

import asyncio
import subprocess
import threading
import time

import httpx
import pytest

from scripts import local_inference_server as lis

TOKEN = "t" * 64


class _FakeEmbedder:
    def __init__(self, delay: float = 0.0):
        self.delay = delay
        self.active = 0
        self.max_active = 0
        self.lock = threading.Lock()

    def encode(self, texts: list[str]) -> list[list[float]]:
        with self.lock:
            self.active += 1
            self.max_active = max(self.max_active, self.active)
        try:
            if self.delay:
                time.sleep(self.delay)
            return [[0.1, float(i), float(len(t))] for i, t in enumerate(texts)]
        finally:
            with self.lock:
                self.active -= 1


class _FakeReranker:
    def __init__(self):
        self.last_docs: list[str] | None = None

    def score(self, query: str, docs: list[str]) -> list[float]:
        self.last_docs = docs
        return [1.0 if "good" in d else 0.1 for d in docs]


class _ExplodingEmbedder:
    def encode(self, texts: list[str]) -> list[list[float]]:
        raise RuntimeError("secret internal model path C:/private/models failed")


def _client(app) -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


def _auth() -> dict[str, str]:
    return {"Authorization": f"Bearer {TOKEN}"}


@pytest.fixture
def fake_parts():
    return _FakeEmbedder(), _FakeReranker()


class TestInferenceAuthAndValidation:
    @pytest.mark.asyncio
    async def test_requires_valid_bearer_token(self, fake_parts):
        emb, rr = fake_parts
        app = lis.create_inference_app(TOKEN, emb, rr)
        async with _client(app) as client:
            assert (await client.get("/health")).status_code == 200
            r1 = await client.post("/v1/embeddings", json={"input": "hi"})
            assert r1.status_code == 401
            r2 = await client.post(
                "/v1/embeddings",
                json={"input": "hi"},
                headers={"Authorization": "Bearer wrong-token-12345678901234567890"},
            )
            assert r2.status_code == 401
            r3 = await client.post("/v1/rerank", json={"query": "q", "documents": ["d"]})
            assert r3.status_code == 401

    @pytest.mark.asyncio
    async def test_embeddings_single_and_batch(self, fake_parts):
        emb, rr = fake_parts
        app = lis.create_inference_app(TOKEN, emb, rr)
        async with _client(app) as client:
            r = await client.post("/v1/embeddings", json={"input": "abcd"}, headers=_auth())
            assert r.status_code == 200
            body = r.json()
            assert body["data"][0]["index"] == 0
            assert body["data"][0]["embedding"] == [0.1, 0.0, 4.0]

            r2 = await client.post(
                "/v1/embeddings", json={"input": ["aa", "bbb"]}, headers=_auth()
            )
            assert [d["embedding"][-1] for d in r2.json()["data"]] == [2.0, 3.0]

    @pytest.mark.asyncio
    async def test_input_limits_rejected(self, fake_parts):
        emb, rr = fake_parts
        app = lis.create_inference_app(TOKEN, emb, rr)
        async with _client(app) as client:
            too_many = await client.post(
                "/v1/embeddings",
                json={"input": ["x"] * (lis.MAX_TEXTS_PER_REQUEST + 1)},
                headers=_auth(),
            )
            assert too_many.status_code == 400
            too_long = await client.post(
                "/v1/embeddings",
                json={"input": "x" * (lis.MAX_TEXT_CHARS + 1)},
                headers=_auth(),
            )
            assert too_long.status_code == 400
            blank = await client.post(
                "/v1/embeddings", json={"input": "   "}, headers=_auth()
            )
            assert blank.status_code == 400

    @pytest.mark.asyncio
    async def test_rerank_truncates_docs_and_returns_scores(self, fake_parts):
        emb, rr = fake_parts
        app = lis.create_inference_app(TOKEN, emb, rr, max_doc_chars=512)
        async with _client(app) as client:
            r = await client.post(
                "/v1/rerank",
                json={"query": "q", "documents": ["good " + "x" * 2000, "bad doc"]},
                headers=_auth(),
            )
            assert r.status_code == 200
            results = r.json()["results"]
            assert results[0]["index"] == 0
            assert results[0]["relevance_score"] == 1.0
            assert results[1]["relevance_score"] == 0.1
            assert len(rr.last_docs[0]) == 512
            assert rr.last_docs[1] == "bad doc"

    @pytest.mark.asyncio
    async def test_internal_error_does_not_leak_paths(self):
        app = lis.create_inference_app(TOKEN, _ExplodingEmbedder(), _FakeReranker())
        async with _client(app) as client:
            r = await client.post("/v1/embeddings", json={"input": "hi"}, headers=_auth())
            assert r.status_code == 503
            assert "C:/private" not in r.text

    def test_short_token_rejected(self, fake_parts):
        emb, rr = fake_parts
        with pytest.raises(ValueError):
            lis.create_inference_app("short", emb, rr)


class TestConcurrencyAndStartupHelpers:
    @pytest.mark.asyncio
    async def test_concurrency_limited_to_one(self):
        emb = _FakeEmbedder(delay=0.06)
        app = lis.create_inference_app(TOKEN, emb, _FakeReranker())
        async with _client(app) as client:
            await asyncio.gather(
                *(client.post("/v1/embeddings", json={"input": "x"}, headers=_auth()) for _ in range(4))
            )
        assert emb.max_active == 1

    def test_ensure_api_key_idempotent_preserves_existing_env(self, tmp_path):
        env_file = tmp_path / ".env"
        env_file.write_text("KIMI_API_KEY=dummy-placeholder-line\nJWT_SECRET_KEY=abc\n", encoding="utf-8")
        t1 = lis.ensure_inference_api_key(env_file)
        assert len(t1) == 64
        text = env_file.read_text(encoding="utf-8")
        assert "KIMI_API_KEY=dummy-placeholder-line\n" in text
        assert "JWT_SECRET_KEY=abc\n" in text
        t2 = lis.ensure_inference_api_key(env_file)
        assert t1 == t2
        assert text.count("INFERENCE_API_KEY=") == 1

    def test_ensure_api_key_replaces_weak_existing_value(self, tmp_path):
        env_file = tmp_path / ".env"
        env_file.write_text("INFERENCE_API_KEY=short\n", encoding="utf-8")
        t = lis.ensure_inference_api_key(env_file)
        assert len(t) == 64
        assert env_file.read_text(encoding="utf-8").count("INFERENCE_API_KEY=") == 1

    def test_resolve_bind_host_rejects_wildcard(self):
        for bad in ("0.0.0.0", "::", "*"):
            with pytest.raises(ValueError):
                lis.resolve_bind_host(bad)

    def test_resolve_bind_host_accepts_explicit_ips(self):
        assert lis.resolve_bind_host("100.101.2.3") == "100.101.2.3"
        assert lis.resolve_bind_host("127.0.0.1") == "127.0.0.1"

    def test_cli_path_from_custom_service_config(self):
        out = "SERVICE_NAME: Tailscale\n        BINARY_PATH_NAME   : D:\\TailScale\\tailscaled.exe\n"
        found = lis._cli_path_from_service_config(out)
        assert found is not None and found.replace("/", "\\").endswith("TailScale\\tailscale.exe")
        assert lis._cli_path_from_service_config("no binary line") is None

    def test_resolve_bind_host_auto_uses_tailscale_cli(self, monkeypatch):
        monkeypatch.setattr(lis, "_find_tailscale_cli", lambda: "tailscale")
        monkeypatch.setattr(
            lis.subprocess,
            "run",
            lambda *a, **k: subprocess.CompletedProcess(a[0], 0, stdout="100.64.5.6\n", stderr=""),
        )
        assert lis.resolve_bind_host("auto") == "100.64.5.6"

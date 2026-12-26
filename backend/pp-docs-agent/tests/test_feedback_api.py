"""用户反馈接口测试：校验、入库、限流与可选 JWT（HTTP ASGI 级 + 直接调用，mock DB/Redis）"""

import uuid
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest
from pydantic import ValidationError

from app.db.models import User
from app.dependencies import get_db, get_redis
from app.main import create_app
from app.rate_limit import check_rate_limit, get_client_ip
from app.schemas.feedback import FeedbackCreateRequest


class _FakePipeline:
    def __init__(self, store):
        self.store = store
        self.count = 0

    def incr(self, key):
        self.store[key] = self.store.get(key, 0) + 1
        self._last = key
        return self

    def expire(self, key, seconds, nx=True):
        self.store.setdefault(("ttl", key), seconds)
        return self

    async def execute(self):
        return [self.store[self._last], True]


class _FakeRedis:
    def __init__(self):
        self.store = {}

    def pipeline(self):
        return _FakePipeline(self.store)

    async def ttl(self, key):
        return 600


def _make_app(redis_client=None):
    app = create_app()
    fake_db = MagicMock()
    fake_db.commit = AsyncMock()
    fake_db.rollback = AsyncMock()

    async def _override_db():
        yield fake_db

    async def _override_redis():
        return redis_client or _FakeRedis()

    app.dependency_overrides[get_db] = _override_db
    app.dependency_overrides[get_redis] = _override_redis
    return app, fake_db


class TestFeedbackValidation:
    def test_requires_tags_or_text(self):
        with pytest.raises(ValidationError):
            FeedbackCreateRequest(tags=[], text="   ")

    def test_cleans_and_dedupes_tags_and_strips_text(self):
        req = FeedbackCreateRequest(tags=[" ui ", "ui", ""], text="  hello  ", page="/ai-agent")
        assert req.tags == ["ui"]
        assert req.text == "hello"
        assert req.page == "/ai-agent"

    def test_rejects_too_long_text_and_tags(self):
        with pytest.raises(ValidationError):
            FeedbackCreateRequest(text="x" * 2001)
        with pytest.raises(ValidationError):
            FeedbackCreateRequest(tags=["t" * 65])
        with pytest.raises(ValidationError):
            FeedbackCreateRequest(tags=["t"] * 21)


class TestFeedbackEndpointHttp:
    @pytest.mark.asyncio
    async def test_guest_submit_returns_201_and_persists(self):
        app, _ = _make_app(redis_client=_FakeRedis())
        fake_item = SimpleNamespace(id=uuid.uuid4(), created_at=datetime.now(timezone.utc))
        with patch("app.api.feedback.crud.create_feedback", AsyncMock(return_value=fake_item)) as m:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client:
                resp = await client.post(
                    "/api/v1/feedback",
                    json={"tags": ["ui-bug"], "text": "layout overlap", "page": "/ai-agent"},
                    headers={"User-Agent": "pytest-agent", "X-Forwarded-For": "203.0.113.10"},
                )
        assert resp.status_code == 201
        body = resp.json()
        assert body["id"] == str(fake_item.id)
        assert "created_at" in body
        kwargs = m.await_args.kwargs
        assert kwargs["user_id"] is None
        assert kwargs["tags"] == ["ui-bug"]
        assert kwargs["text"] == "layout overlap"
        assert kwargs["user_agent"] == "pytest-agent"

    @pytest.mark.asyncio
    async def test_empty_payload_422_and_text_only_201(self):
        app, _ = _make_app(redis_client=_FakeRedis())
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            r1 = await client.post("/api/v1/feedback", json={"tags": [], "text": "  "})
            assert r1.status_code == 422
            fake_item = SimpleNamespace(id=uuid.uuid4(), created_at=datetime.now(timezone.utc))
            with patch("app.api.feedback.crud.create_feedback", AsyncMock(return_value=fake_item)):
                r2 = await client.post("/api/v1/feedback", json={"text": "only text"})
        assert r2.status_code == 201

    @pytest.mark.asyncio
    async def test_authenticated_user_links_user_id(self):
        app, _ = _make_app(redis_client=_FakeRedis())
        user_uuid = uuid.uuid4()
        fake_user = MagicMock(spec=User)
        fake_user.id = user_uuid
        fake_user.is_active = True
        fake_item = SimpleNamespace(id=uuid.uuid4(), created_at=datetime.now(timezone.utc))
        with (
            patch("app.dependencies.verify_token", return_value={"sub": str(user_uuid)}),
            patch("app.db.crud.get_user_by_id", AsyncMock(return_value=fake_user)),
            patch("app.api.feedback.crud.create_feedback", AsyncMock(return_value=fake_item)) as m,
        ):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client:
                resp = await client.post(
                    "/api/v1/feedback",
                    json={"text": "from logged in user"},
                    headers={"Authorization": "Bearer unit-test-token"},
                )
        assert resp.status_code == 201
        assert m.await_args.kwargs["user_id"] == user_uuid

    @pytest.mark.asyncio
    async def test_invalid_bearer_treated_as_guest_not_401(self):
        app, _ = _make_app(redis_client=_FakeRedis())
        fake_item = SimpleNamespace(id=uuid.uuid4(), created_at=datetime.now(timezone.utc))
        with (
            patch("app.dependencies.verify_token", return_value=None),
            patch("app.api.feedback.crud.create_feedback", AsyncMock(return_value=fake_item)),
        ):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client:
                resp = await client.post(
                    "/api/v1/feedback",
                    json={"text": "guest with bad token"},
                    headers={"Authorization": "Bearer invalid-token"},
                )
        assert resp.status_code == 201

    @pytest.mark.asyncio
    async def test_rate_limit_returns_429_with_retry_after(self):
        redis = _FakeRedis()
        app, _ = _make_app(redis_client=redis)
        fake_item = SimpleNamespace(id=uuid.uuid4(), created_at=datetime.now(timezone.utc))
        with patch("app.api.feedback.crud.create_feedback", AsyncMock(return_value=fake_item)):
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app), base_url="http://test"
            ) as client:
                for i in range(5):
                    r = await client.post(
                        "/api/v1/feedback",
                        json={"text": f"msg {i}"},
                        headers={"X-Forwarded-For": "203.0.113.99"},
                    )
                    assert r.status_code == 201
                r6 = await client.post(
                    "/api/v1/feedback",
                    json={"text": "one too many"},
                    headers={"X-Forwarded-For": "203.0.113.99"},
                )
        assert r6.status_code == 429
        assert int(r6.headers["retry-after"]) > 0


class TestRateLimitHelper:
    @pytest.mark.asyncio
    async def test_redis_failure_fails_open(self):
        class _BrokenRedis:
            def pipeline(self):
                raise RuntimeError("redis unavailable")

        await check_rate_limit(_BrokenRedis(), "feedback:1.2.3.4", limit=5, window_seconds=600)

    def test_client_ip_prefers_public_rightmost_xff(self):
        req = MagicMock()
        req.headers = {"x-forwarded-for": "spoofed, 203.0.113.5, 127.0.0.1"}
        req.client = SimpleNamespace(host="127.0.0.1")
        assert get_client_ip(req) == "203.0.113.5"

    def test_client_ip_fallback_to_client_host(self):
        req = MagicMock()
        req.headers = {}
        req.client = SimpleNamespace(host="198.51.100.7")
        assert get_client_ip(req) == "198.51.100.7"

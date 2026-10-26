"""认证端点测试（架构评审候选 5）：mock 依赖直调 async 端点"""

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException

from app.api.auth import register, login, get_me
from app.auth.schemas import UserRegisterRequest, UserLoginRequest


def _user(**kw):
    base = {"id": "u-1", "username": "alice", "email": "a@b.c",
            "hashed_password": "hashed", "is_active": True}
    base.update(kw)
    return MagicMock(**base)


class TestRegister:
    @pytest.mark.asyncio
    async def test_username_conflict_409(self):
        with patch("app.api.auth.crud.get_user_by_username", AsyncMock(return_value=_user())):
            with pytest.raises(HTTPException) as exc:
                await register(
                    UserRegisterRequest(username="alice", email="new@b.c", password="secret1"),
                    db=MagicMock(),
                )
        assert exc.value.status_code == 409

    @pytest.mark.asyncio
    async def test_email_conflict_409(self):
        with patch("app.api.auth.crud.get_user_by_username", AsyncMock(return_value=None)), \
             patch("app.api.auth.crud.get_user_by_email", AsyncMock(return_value=_user())):
            with pytest.raises(HTTPException) as exc:
                await register(
                    UserRegisterRequest(username="bob", email="a@b.c", password="secret1"),
                    db=MagicMock(),
                )
        assert exc.value.status_code == 409

    @pytest.mark.asyncio
    async def test_register_success(self):
        created = _user(username="bob", email="bob@b.c")
        with patch("app.api.auth.crud.get_user_by_username", AsyncMock(return_value=None)), \
             patch("app.api.auth.crud.get_user_by_email", AsyncMock(return_value=None)), \
             patch("app.api.auth.crud.create_user", AsyncMock(return_value=created)), \
             patch("app.api.auth.hash_password", return_value="hashed"):
            resp = await register(
                UserRegisterRequest(username="bob", email="bob@b.c", password="secret1"),
                db=MagicMock(),
            )
        assert resp.id == "u-1"
        assert resp.username == "bob"
        assert resp.email == "bob@b.c"


class TestLogin:
    @pytest.mark.asyncio
    async def test_unknown_user_401(self):
        with patch("app.api.auth.crud.get_user_by_username", AsyncMock(return_value=None)):
            with pytest.raises(HTTPException) as exc:
                await login(
                    UserLoginRequest(username="ghost", password="x"),
                    db=MagicMock(),
                )
        assert exc.value.status_code == 401

    @pytest.mark.asyncio
    async def test_wrong_password_401(self):
        with patch("app.api.auth.crud.get_user_by_username", AsyncMock(return_value=_user())), \
             patch("app.api.auth.verify_password", return_value=False):
            with pytest.raises(HTTPException) as exc:
                await login(
                    UserLoginRequest(username="alice", password="wrong"),
                    db=MagicMock(),
                )
        assert exc.value.status_code == 401

    @pytest.mark.asyncio
    async def test_disabled_user_403(self):
        with patch("app.api.auth.crud.get_user_by_username", AsyncMock(return_value=_user(is_active=False))), \
             patch("app.api.auth.verify_password", return_value=True):
            with pytest.raises(HTTPException) as exc:
                await login(
                    UserLoginRequest(username="alice", password="secret1"),
                    db=MagicMock(),
                )
        assert exc.value.status_code == 403

    @pytest.mark.asyncio
    async def test_login_success_returns_token(self):
        with patch("app.api.auth.crud.get_user_by_username", AsyncMock(return_value=_user())), \
             patch("app.api.auth.verify_password", return_value=True), \
             patch("app.api.auth.create_access_token", return_value="tok-123") as mock_jwt:
            resp = await login(
                UserLoginRequest(username="alice", password="secret1"),
                db=MagicMock(),
            )
        assert resp.access_token == "tok-123"
        assert resp.token_type == "bearer"
        mock_jwt.assert_called_once_with(data={"sub": "u-1"})


class TestGetMe:
    @pytest.mark.asyncio
    async def test_returns_current_user(self):
        resp = await get_me(db=MagicMock(), current_user=_user())
        assert resp.id == "u-1"
        assert resp.username == "alice"

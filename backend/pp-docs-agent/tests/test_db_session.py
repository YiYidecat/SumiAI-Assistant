"""get_db_session 取消回滚测试 —— SSE 客户端断连毒化连接池的回归 (TDD)

场景：流式响应 done chunk 已发出，客户端即刻断开，uvicorn 取消仍在写库的会话。
CancelledError 继承 BaseException 而非 Exception，旧代码 except Exception 捕不到，
中止事务的连接被归还连接池，下一请求拿到即 PendingRollbackError（500）。
"""

import asyncio
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.db.database import get_db_session


def _make_factory(commit_exc: BaseException | None):
    session = MagicMock()
    session.commit = AsyncMock(
        side_effect=commit_exc if commit_exc else None
    )
    session.rollback = AsyncMock()

    factory = MagicMock()

    class _Ctx:
        async def __aenter__(self):
            return session

        async def __aexit__(self, *a):
            return False

    factory.return_value = _Ctx()
    return factory, session


@pytest.mark.asyncio
async def test_cancelled_error_triggers_rollback_and_reraises():
    """commit 阶段被 CancelledError 打断：必须 rollback 且原样向上抛"""
    factory, session = _make_factory(asyncio.CancelledError())
    with patch("app.db.database.async_session_factory", factory):
        agen = get_db_session()
        await agen.__anext__()  # 拿到 session
        with pytest.raises(asyncio.CancelledError):
            await agen.__anext__()  # 触发 commit → CancelledError
    session.rollback.assert_awaited_once()


@pytest.mark.asyncio
async def test_normal_commit_no_rollback():
    """正常路径：commit 成功，不触发 rollback"""
    factory, session = _make_factory(None)
    with patch("app.db.database.async_session_factory", factory):
        agen = get_db_session()
        await agen.__anext__()
        with pytest.raises(StopAsyncIteration):
            await agen.__anext__()
    session.rollback.assert_not_awaited()
    session.commit.assert_awaited_once()


@pytest.mark.asyncio
async def test_regular_exception_rollback():
    """普通异常路径保持既有行为：rollback 后上抛"""
    factory, session = _make_factory(RuntimeError("db down"))
    with patch("app.db.database.async_session_factory", factory):
        agen = get_db_session()
        await agen.__anext__()
        with pytest.raises(RuntimeError):
            await agen.__anext__()
    session.rollback.assert_awaited_once()

"""会话 CRUD 端点测试（架构评审候选 5）：mock crud 直调 async 端点

SSE 流式端点已由 test_chat_sources.py 覆盖，此处只补 CRUD 壳。
"""

from datetime import datetime
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException

from app.api.chat import create_session, get_all_sessions, get_session, delete_session
from app.schemas.chat import CreateSessionRequest


def _session(**kw):
    base = {
        "id": "sess-1",
        "title": "第一个问题",
        "messages": [],
        "created_at": datetime(2026, 10, 26, 12, 0, 0),
        "updated_at": datetime(2026, 10, 26, 12, 0, 0),
    }
    base.update(kw)
    return MagicMock(**base)


def _message(**kw):
    base = {
        "id": "msg-1",
        "content": "你好",
        "type": "user",
        "created_at": datetime(2026, 10, 26, 12, 0, 0),
    }
    base.update(kw)
    return MagicMock(**base)


class TestCreateSession:
    @pytest.mark.asyncio
    async def test_title_truncated_to_60_chars(self):
        session = _session(title="x" * 60)
        create = AsyncMock(return_value=session)
        with patch("app.api.chat.crud.create_session", create):
            resp = await create_session(
                CreateSessionRequest(first_question="x" * 100),
                db=MagicMock(),
                current_user=MagicMock(id="u-1"),
            )
        assert create.await_args.args[2] == "x" * 60
        assert resp.id == "sess-1"
        assert resp.messages == []


class TestGetAllSessions:
    @pytest.mark.asyncio
    async def test_maps_sessions_with_messages(self):
        session = _session(messages=[_message()])
        with patch("app.api.chat.crud.get_all_sessions", AsyncMock(return_value=[session])):
            resp = await get_all_sessions(db=MagicMock(), current_user=MagicMock(id="u-1"))
        assert len(resp) == 1
        assert resp[0].id == "sess-1"
        assert len(resp[0].messages) == 1
        assert resp[0].messages[0].content == "你好"
        assert resp[0].createdAt == datetime(2026, 10, 26, 12, 0, 0)

    @pytest.mark.asyncio
    async def test_empty_list(self):
        with patch("app.api.chat.crud.get_all_sessions", AsyncMock(return_value=[])):
            resp = await get_all_sessions(db=MagicMock(), current_user=MagicMock(id="u-1"))
        assert resp == []


class TestGetSession:
    @pytest.mark.asyncio
    async def test_not_found_404(self):
        with patch("app.api.chat.crud.get_session", AsyncMock(return_value=None)):
            with pytest.raises(HTTPException) as exc:
                await get_session("missing", db=MagicMock(), current_user=MagicMock(id="u-1"))
        assert exc.value.status_code == 404

    @pytest.mark.asyncio
    async def test_found(self):
        with patch("app.api.chat.crud.get_session", AsyncMock(return_value=_session())):
            resp = await get_session("sess-1", db=MagicMock(), current_user=MagicMock(id="u-1"))
        assert resp.title == "第一个问题"


class TestDeleteSession:
    @pytest.mark.asyncio
    async def test_not_found_404(self):
        with patch("app.api.chat.crud.delete_session", AsyncMock(return_value=False)):
            with pytest.raises(HTTPException) as exc:
                await delete_session("missing", db=MagicMock(), current_user=MagicMock(id="u-1"))
        assert exc.value.status_code == 404

    @pytest.mark.asyncio
    async def test_delete_success(self):
        with patch("app.api.chat.crud.delete_session", AsyncMock(return_value=True)):
            resp = await delete_session("sess-1", db=MagicMock(), current_user=MagicMock(id="u-1"))
        assert resp.message == "会话已删除"

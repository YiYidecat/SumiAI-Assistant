"""文件上传端点测试（架构评审候选 5）：格式校验与 Redis 存储路径"""

import json
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException

from app.api.files import upload_session_file


def _upload_file(filename: str, content: bytes, content_type: str = ""):
    f = MagicMock()
    f.filename = filename
    f.content_type = content_type
    f.read = AsyncMock(return_value=content)
    return f


def _mock_redis(stored: str | None = None):
    r = MagicMock()
    r.get = AsyncMock(return_value=stored)
    r.set = AsyncMock()
    r.close = AsyncMock()
    return r


class TestUploadValidation:
    @pytest.mark.asyncio
    async def test_rejects_unsupported_type_400(self):
        with pytest.raises(HTTPException) as exc:
            await upload_session_file(
                session_id="s1",
                file=_upload_file("a.exe", b"MZ", "application/octet-stream"),
                current_user=MagicMock(),
            )
        assert exc.value.status_code == 400

    @pytest.mark.asyncio
    async def test_rejects_empty_text_400(self):
        with pytest.raises(HTTPException) as exc:
            await upload_session_file(
                session_id="s1",
                file=_upload_file("a.txt", b"   \n  ", "text/plain"),
                current_user=MagicMock(),
            )
        assert exc.value.status_code == 400


class TestUploadSuccess:
    @pytest.mark.asyncio
    async def test_txt_stored_to_redis_with_ttl(self):
        r = _mock_redis()
        with patch("app.api.files.get_redis", AsyncMock(return_value=r)):
            resp = await upload_session_file(
                session_id="s1",
                file=_upload_file("notes.txt", "你好，世界".encode("utf-8"), "text/plain"),
                current_user=MagicMock(),
            )
        assert resp["status"] == "success"
        assert resp["filename"] == "notes.txt"
        assert resp["chars_extracted"] == 5

        r.set.assert_awaited_once()
        key, payload = r.set.await_args.args[:2]
        assert key == "session:s1:files"
        assert r.set.await_args.kwargs["ex"] == 86400
        files = json.loads(payload)
        assert files == [{"filename": "notes.txt", "content": "你好，世界"}]
        r.close.assert_awaited_once()

    @pytest.mark.asyncio
    async def test_appends_to_existing_list(self):
        existing = json.dumps([{"filename": "old.txt", "content": "旧内容"}], ensure_ascii=False)
        r = _mock_redis(stored=existing)
        with patch("app.api.files.get_redis", AsyncMock(return_value=r)):
            await upload_session_file(
                session_id="s1",
                file=_upload_file("new.txt", b"new text", "text/plain"),
                current_user=MagicMock(),
            )
        files = json.loads(r.set.await_args.args[1])
        assert len(files) == 2
        assert files[0]["filename"] == "old.txt"
        assert files[1]["filename"] == "new.txt"

"""第 1 轮测试：多轮历史组装、Redis 降级、JWT 配置校验

对应交接文档 R1.1 / R1.2 / R1.3 的验收要求。
"""

import logging
from types import SimpleNamespace

import pytest
from pydantic import ValidationError
from unittest.mock import AsyncMock

from langchain_core.messages import AIMessage, HumanMessage

from app.api.chat import build_message_history, load_files_context
from app.config import Settings


def _msg(content: str, msg_type: str) -> SimpleNamespace:
    """构造与 db Message 同形态的轻量消息对象"""
    return SimpleNamespace(content=content, type=msg_type)


class TestBuildMessageHistory:
    """R1.1：历史消息 → LangChain 消息序列的组装与截断"""

    def test_empty_history_only_current_message(self):
        """0 轮历史：只含当前用户消息"""
        result = build_message_history([], "你好", max_turns=10, max_chars=4000)
        assert len(result) == 1
        assert isinstance(result[0], HumanMessage)
        assert result[0].content == "你好"

    def test_normal_history_alternating_mapping(self):
        """正常轮次：user/assistant 交替映射为 HumanMessage/AIMessage"""
        history = [
            _msg("什么是 Resolution 130？", "user"),
            _msg("Resolution 130 是关于……", "assistant"),
            _msg("那上一节呢", "user"),
            _msg("上一节规定……", "assistant"),
        ]
        result = build_message_history(history, "再详细一点", max_turns=10, max_chars=4000)

        assert len(result) == 5
        assert isinstance(result[0], HumanMessage)
        assert isinstance(result[1], AIMessage)
        assert isinstance(result[2], HumanMessage)
        assert isinstance(result[3], AIMessage)
        assert isinstance(result[4], HumanMessage)
        assert result[0].content == "什么是 Resolution 130？"
        assert result[-1].content == "再详细一点"

    def test_oversized_message_truncated(self):
        """单条消息超长时按字符截断到 max_chars"""
        long_content = "x" * 5000
        history = [_msg(long_content, "user")]
        result = build_message_history(history, "继续", max_turns=10, max_chars=4000)
        assert len(result[0].content) == 4000

    def test_current_message_truncated(self):
        """当前消息同样受 max_chars 截断"""
        result = build_message_history([], "y" * 5000, max_turns=10, max_chars=4000)
        assert len(result[0].content) == 4000

    def test_max_turns_window_keeps_recent_and_first_user_message(self):
        """超过 max_turns 时：保留会话首条用户消息 + 最近 max_turns 轮"""
        history = []
        for i in range(1, 5):
            history.append(_msg(f"user-{i}", "user"))
            history.append(_msg(f"assistant-{i}", "assistant"))

        result = build_message_history(history, "current", max_turns=1, max_chars=4000)

        contents = [m.content for m in result]
        # 首条用户消息保留
        assert contents[0] == "user-1"
        # 最近 1 轮（2 条）保留
        assert "user-4" in contents
        assert "assistant-4" in contents
        # 中间轮次被丢弃
        assert "user-2" not in contents
        assert "assistant-3" not in contents
        # 当前消息始终在末尾
        assert contents[-1] == "current"

    def test_first_user_message_not_duplicated_when_in_window(self):
        """首条用户消息已在窗口内时不重复添加"""
        history = [_msg("user-1", "user"), _msg("assistant-1", "assistant")]
        result = build_message_history(history, "current", max_turns=10, max_chars=4000)
        contents = [m.content for m in result]
        assert contents.count("user-1") == 1

    def test_unknown_type_treated_as_assistant(self):
        """非 user 类型按 assistant 处理（防御）"""
        history = [_msg("sys note", "system")]
        result = build_message_history(history, "current", max_turns=10, max_chars=4000)
        assert isinstance(result[0], AIMessage)


class TestLoadFilesContext:
    """R1.3：Redis 读取会话文件的降级路径"""

    @pytest.mark.asyncio
    async def test_redis_failure_returns_empty_and_logs_warning(self, caplog):
        """Redis 抛异常 → 返回空列表 + warning 日志，不中断流程"""
        redis = AsyncMock()
        redis.get.side_effect = ConnectionError("redis down")

        with caplog.at_level(logging.WARNING, logger="app.api.chat"):
            result = await load_files_context(redis, "session-1")

        assert result == []
        assert any("redis read failed" in r.message for r in caplog.records)

    @pytest.mark.asyncio
    async def test_redis_hit_returns_parsed_files(self):
        """Redis 命中 → 返回解析后的文件列表"""
        redis = AsyncMock()
        redis.get.return_value = '[{"filename": "a.txt", "content": "hello"}]'

        result = await load_files_context(redis, "session-1")

        assert result == [{"filename": "a.txt", "content": "hello"}]
        redis.get.assert_awaited_once_with("session:session-1:files")

    @pytest.mark.asyncio
    async def test_redis_miss_returns_empty(self):
        """Redis 无 key → 空列表"""
        redis = AsyncMock()
        redis.get.return_value = None
        assert await load_files_context(redis, "session-1") == []


class TestJwtSecretValidation:
    """R1.2：JWT secret 启动校验（fail-fast / 开发警告）"""

    @pytest.fixture(autouse=True)
    def clear_jwt_secret_env(self, monkeypatch):
        """隔离宿主/CI 环境变量，避免 OS 级 JWT_SECRET_KEY 覆盖默认值"""
        monkeypatch.delenv("JWT_SECRET_KEY", raising=False)

    def test_default_secret_in_prod_raises(self):
        """默认 secret + 生产模式 → 拒绝启动"""
        with pytest.raises(ValidationError):
            Settings(_env_file=None, kimi_api_key="x", app_env="prod")

    def test_short_secret_in_prod_raises(self):
        """长度 < 32 的 secret + 生产模式 → 拒绝启动"""
        with pytest.raises(ValidationError):
            Settings(
                _env_file=None,
                kimi_api_key="x",
                app_env="prod",
                jwt_secret_key="short-key",
            )

    def test_default_secret_in_dev_only_warns(self):
        """默认 secret + dev 模式 → 仅警告，可正常启动"""
        with pytest.warns(UserWarning, match="JWT"):
            s = Settings(_env_file=None, kimi_api_key="x", app_env="dev")
        assert s.jwt_secret_key  # 实例正常创建

    def test_debug_true_allows_weak_secret(self):
        """debug=true 视为开发模式 → 仅警告"""
        with pytest.warns(UserWarning, match="JWT"):
            Settings(_env_file=None, kimi_api_key="x", app_env="prod", debug=True)

    def test_valid_secret_in_prod_ok(self):
        """合法 secret + 生产模式 → 正常"""
        s = Settings(
            _env_file=None,
            kimi_api_key="x",
            app_env="prod",
            jwt_secret_key="a" * 32,
        )
        assert s.jwt_secret_key == "a" * 32

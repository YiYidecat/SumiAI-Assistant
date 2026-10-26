"""会话与消息端点 — 包含 SSE 流式响应"""

import json
import logging
import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage

from app.config import get_settings
from app.dependencies import get_db, get_current_user, get_redis
from app.db import crud
from app.db.models import User
from app.schemas.chat import (
    CreateSessionRequest,
    SendMessageRequest,
    SessionResponse,
    MessageResponse,
)
from app.schemas.common import SuccessResponse
from app.agent.graph import get_agent_graph
from app.agent.streaming import AgentStreamRunner

router = APIRouter(prefix="/pp-docs", tags=["PP Documents Agent"])

logger = logging.getLogger(__name__)
settings = get_settings()


async def load_files_context(redis: Redis, session_id: str) -> list:
    """从 Redis 读取本会话已上传文件列表；失败时降级为空并记录 warning"""
    try:
        raw_files = await redis.get(f"session:{session_id}:files")
        return json.loads(raw_files) if raw_files else []
    except Exception:
        logger.warning("redis read failed", exc_info=True)
        return []


# 会话级分类筛选的 Redis 缓存有效期（7 天）：历史面板重开会话后仍保留筛选上下文
SESSION_CATEGORY_TTL_SECONDS = 7 * 24 * 3600


async def _resolve_category(redis: Redis, session_id: str, category: str | None) -> str | None:
    """解析本次请求生效的分类筛选：显式传入优先，否则回落到会话级缓存值。

    修复 known edge：历史面板重开会话后前端不再带 category 导致全库检索。
    Redis 故障时降级为请求自带值，不阻塞对话。
    """
    if category:
        try:
            await redis.set(
                f"session:{session_id}:category", category, ex=SESSION_CATEGORY_TTL_SECONDS
            )
        except Exception:
            logger.warning("redis category persist failed", exc_info=True)
        return category
    try:
        return await redis.get(f"session:{session_id}:category")
    except Exception:
        logger.warning("redis category read failed", exc_info=True)
        return None


def build_message_history(
    history: list,
    current_content: str,
    max_turns: int,
    max_chars: int,
) -> list[BaseMessage]:
    """将数据库历史消息组装为 LangChain 消息序列（含当前消息）

    截断策略（防爆 context）：
    - 保留最近 max_turns 轮（2 * max_turns 条）+ 会话首条用户消息
    - 单条消息按字符截断到 max_chars
    """
    def truncate(content: str) -> str:
        return content[:max_chars] if len(content) > max_chars else content

    window = list(history[-2 * max_turns:]) if max_turns > 0 else []

    # 首条用户消息若不在窗口内则保留在开头（维持会话主题）
    first_user = next((m for m in history if m.type == "user"), None)
    selected = []
    if first_user is not None and not any(m is first_user for m in window):
        selected.append(first_user)
    selected.extend(window)

    messages: list[BaseMessage] = []
    for m in selected:
        cls = HumanMessage if m.type == "user" else AIMessage
        messages.append(cls(content=truncate(m.content)))
    messages.append(HumanMessage(content=truncate(current_content)))
    return messages


def _session_to_response(session) -> SessionResponse:
    """将 ORM 会话模型转换为 API 响应模型"""
    return SessionResponse(
        id=str(session.id),
        title=session.title,
        messages=[
            MessageResponse(
                id=str(msg.id),
                content=msg.content,
                type=msg.type,
                timestamp=msg.created_at,
            )
            for msg in session.messages
        ],
        createdAt=session.created_at,
        updatedAt=session.updated_at,
    )


@router.post("/sessions", response_model=SessionResponse, status_code=status.HTTP_201_CREATED)
async def create_session(
    request: CreateSessionRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    创建新的聊天会话
    
    使用用户的第一个问题的前60个字符作为会话标题
    """
    title = request.first_question[:60]
    session = await crud.create_session(db, current_user.id, title)
    return _session_to_response(session)


@router.get("/sessions", response_model=list[SessionResponse])
async def get_all_sessions(
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """获取当前用户的所有会话（按更新时间倒序）"""
    sessions = await crud.get_all_sessions(db, current_user.id)
    return [_session_to_response(s) for s in sessions]


@router.get("/sessions/{session_id}", response_model=SessionResponse)
async def get_session(
    session_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """获取指定会话的详细信息（包含消息历史）"""
    session = await crud.get_session(db, session_id, current_user.id)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="会话不存在",
        )
    return _session_to_response(session)


@router.delete("/sessions/{session_id}", response_model=SuccessResponse)
async def delete_session(
    session_id: str,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """删除指定会话及其所有消息"""
    deleted = await crud.delete_session(db, session_id, current_user.id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="会话不存在",
        )
    return SuccessResponse(message="会话已删除")


@router.post("/sessions/{session_id}/messages/stream")
async def send_message_stream(
    session_id: str,
    request: SendMessageRequest,
    db: AsyncSession = Depends(get_db),
    current_user: User = Depends(get_current_user),
    redis: Redis = Depends(get_redis),
):
    """
    发送消息并以 SSE 流式方式返回 Agent 回答
    
    - 保存用户消息到数据库
    - 调用 LangGraph Agent 处理
    - 使用 astream(stream_mode=["messages","values"]) 逐 token 推送
    - 最终保存完整的 assistant 回答到数据库
    """
    # 验证会话存在且属于当前用户
    session = await crud.get_session(db, session_id, current_user.id)
    if not session:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="会话不存在",
        )

    # 保存用户消息（先写库，再组装历史，避免遗漏与重复）
    saved_message = await crud.create_message(db, session.id, request.content, "user")
    await crud.update_session_timestamp(db, session.id)

    # 加载历史消息（排除刚写入的当前消息，避免重复）
    history_rows = await crud.get_session_messages(db, session.id, current_user.id)
    history_rows = [m for m in history_rows if m.id != saved_message.id]
    agent_messages = build_message_history(
        history_rows,
        request.content,
        max_turns=settings.max_history_turns,
        max_chars=settings.max_message_chars,
    )

    # 生成消息 ID
    msg_id = str(uuid.uuid4())

    # 从 Redis 读取本 session 的已上传文件列表（失败降级为空）
    files_context = await load_files_context(redis, session_id)

    # 解析生效的分类筛选：显式传入持久化到会话；缺省时回落会话缓存值（候选 6）
    effective_category = await _resolve_category(redis, session_id, request.category)

    # 准备 Agent 输入（含多轮历史消息）
    agent_input = {
        "messages": agent_messages,
        "category": effective_category,
        "retrieved_docs": [],
        "uploaded_files": files_context,
    }

    # 流式编排（token 过滤、sources 提取、写库先于 done 的时序契约）
    # 由深模块 AgentStreamRunner 承载，此处只留 HTTP 壳
    async def _persist_assistant(text: str) -> None:
        await crud.create_message(db, session.id, text, "assistant")

    runner = AgentStreamRunner(
        get_agent_graph(),
        msg_id=msg_id,
        persist_assistant=_persist_assistant,
    )

    async def event_generator():
        """SSE 序列化壳：StreamChunk → data: ... 行"""
        async for chunk in runner.stream(agent_input):
            yield f"data: {chunk.model_dump_json()}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )

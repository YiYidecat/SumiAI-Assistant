"""数据库 CRUD 操作 - 用户、会话、消息的增删改查"""

import uuid
from datetime import datetime

from sqlalchemy import select, delete
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.db.models import Feedback, User, ChatSession, Message


# ===== 用户操作 =====

async def create_user(db: AsyncSession, username: str, email: str, hashed_password: str) -> User:
    """创建新用户"""
    user = User(
        username=username,
        email=email,
        hashed_password=hashed_password,
    )
    db.add(user)
    await db.flush()
    await db.refresh(user)
    return user


async def get_user_by_username(db: AsyncSession, username: str) -> User | None:
    """根据用户名查询用户"""
    result = await db.execute(select(User).where(User.username == username))
    return result.scalar_one_or_none()


async def get_user_by_email(db: AsyncSession, email: str) -> User | None:
    """根据邮箱查询用户"""
    result = await db.execute(select(User).where(User.email == email))
    return result.scalar_one_or_none()


async def get_user_by_id(db: AsyncSession, user_id: str) -> User | None:
    """根据 ID 查询用户"""
    result = await db.execute(
        select(User).where(User.id == uuid.UUID(user_id))
    )
    return result.scalar_one_or_none()


# ===== 会话操作 =====

async def create_session(
    db: AsyncSession, user_id: uuid.UUID, title: str
) -> ChatSession:
    """创建新聊天会话"""
    session = ChatSession(user_id=user_id, title=title)
    db.add(session)
    await db.flush()
    # 重新查询以加载 messages 关系，避免 async 中的 lazy load 错误
    result = await db.execute(
        select(ChatSession)
        .options(selectinload(ChatSession.messages))
        .where(ChatSession.id == session.id)
    )
    return result.scalar_one()


async def get_session(
    db: AsyncSession, session_id: str, user_id: uuid.UUID
) -> ChatSession | None:
    """获取单个会话（含消息列表），验证所属用户"""
    result = await db.execute(
        select(ChatSession)
        .options(selectinload(ChatSession.messages))
        .where(
            ChatSession.id == uuid.UUID(session_id),
            ChatSession.user_id == user_id,
        )
    )
    return result.scalar_one_or_none()


async def get_all_sessions(
    db: AsyncSession, user_id: uuid.UUID
) -> list[ChatSession]:
    """获取用户的所有会话（按更新时间倒序）"""
    result = await db.execute(
        select(ChatSession)
        .options(selectinload(ChatSession.messages))
        .where(ChatSession.user_id == user_id)
        .order_by(ChatSession.updated_at.desc())
    )
    return list(result.scalars().all())


async def delete_session(
    db: AsyncSession, session_id: str, user_id: uuid.UUID
) -> bool:
    """删除会话（级联删除关联消息），返回是否成功"""
    result = await db.execute(
        delete(ChatSession).where(
            ChatSession.id == uuid.UUID(session_id),
            ChatSession.user_id == user_id,
        )
    )
    return result.rowcount > 0


async def update_session_timestamp(
    db: AsyncSession, session_id: uuid.UUID
) -> None:
    """更新会话的 updated_at 时间戳"""
    result = await db.execute(
        select(ChatSession).where(ChatSession.id == session_id)
    )
    session = result.scalar_one_or_none()
    if session:
        session.updated_at = datetime.utcnow()
        await db.flush()


# ===== 消息操作 =====

async def get_session_messages(
    db: AsyncSession, session_id: uuid.UUID, user_id: uuid.UUID
) -> list[Message]:
    """获取会话的全部消息（按创建时间升序），验证所属用户"""
    result = await db.execute(
        select(Message)
        .join(ChatSession, Message.session_id == ChatSession.id)
        .where(
            Message.session_id == session_id,
            ChatSession.user_id == user_id,
        )
        .order_by(Message.created_at.asc())
    )
    return list(result.scalars().all())


async def create_message(
    db: AsyncSession, session_id: uuid.UUID, content: str, msg_type: str
) -> Message:
    """创建新消息"""
    message = Message(
        session_id=session_id,
        content=content,
        type=msg_type,
    )
    db.add(message)
    await db.flush()
    await db.refresh(message)
    return message


# ===== 用户反馈操作 =====

async def create_feedback(
    db: AsyncSession,
    user_id: uuid.UUID | None,
    tags: list[str],
    text: str,
    page: str,
    user_agent: str | None = None,
) -> Feedback:
    """创建一条用户反馈记录"""
    feedback = Feedback(
        user_id=user_id,
        tags=tags,
        text=text,
        page=page,
        user_agent=user_agent,
    )
    db.add(feedback)
    await db.flush()
    await db.refresh(feedback)
    return feedback

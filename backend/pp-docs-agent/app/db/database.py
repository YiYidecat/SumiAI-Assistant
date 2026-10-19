"""数据库引擎和会话管理 - 使用 SQLAlchemy 2.0 异步模式"""

from typing import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.config import get_settings

settings = get_settings()

# 创建异步引擎
# pool_pre_ping：检出连接前探活。SSE 场景客户端在 done chunk 后即刻断开，
# 被取消的写库操作会使 asyncpg 连接失效——无探活时死连接会被后续请求复用（500）。
engine = create_async_engine(
    settings.database_url,
    echo=False,  # 生产环境关闭 SQL 日志
    pool_size=5,
    max_overflow=10,
    pool_pre_ping=True,
)

# 创建异步会话工厂
async_session_factory = async_sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False,
)


class Base(DeclarativeBase):
    """ORM 模型基类"""
    pass


async def get_db_session() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI 依赖注入：获取数据库异步会话

    注意必须捕获 BaseException（含 CancelledError）：SSE 流式场景下客户端在
    done chunk 后即刻断开，uvicorn 会取消仍在写库的会话——若不回滚，带中止
    事务的连接会被归还连接池，毒化后续请求（PendingRollbackError → 500）。
    """
    async with async_session_factory() as session:
        try:
            yield session
            await session.commit()
        except BaseException:
            await session.rollback()
            raise


async def init_db() -> None:
    """初始化数据库：创建所有表结构"""
    async with engine.begin() as conn:
        # 导入所有模型确保它们被注册到 Base.metadata
        from app.db import models  # noqa: F401
        await conn.run_sync(Base.metadata.create_all)


async def close_db() -> None:
    """关闭数据库连接池"""
    await engine.dispose()

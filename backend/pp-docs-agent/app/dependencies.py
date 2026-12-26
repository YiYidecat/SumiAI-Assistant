"""全局依赖注入 - 提供数据库会话、当前用户等公共依赖"""

from typing import AsyncGenerator

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from redis.asyncio import Redis
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.db.database import get_db_session
from app.auth.jwt_handler import verify_token
from app.db import crud
from app.db.models import User

# OAuth2 scheme - 从请求头 Authorization: Bearer <token> 提取 token
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/v1/auth/login")
oauth2_scheme_optional = OAuth2PasswordBearer(
    tokenUrl="/api/v1/auth/login", auto_error=False
)

# 应用级 Redis 单例（Async Redis，连接池内置复用）
_redis_client: Redis | None = None


def get_redis_client() -> Redis:
    """获取应用级 Redis 单例（避免每请求新建连接）"""
    global _redis_client
    if _redis_client is None:
        _redis_client = Redis.from_url(
            get_settings().redis_url,
            decode_responses=True,
        )
    return _redis_client


async def get_redis() -> Redis:
    """FastAPI 依赖：注入共享 Redis 客户端"""
    return get_redis_client()


async def close_redis() -> None:
    """关闭 Redis 连接（应用 lifespan 退出时调用）"""
    global _redis_client
    if _redis_client is not None:
        await _redis_client.aclose()
        _redis_client = None


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """获取数据库异步会话"""
    async for session in get_db_session():
        yield session


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """从 JWT Token 中解析并验证当前用户"""
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="无法验证凭据",
        headers={"WWW-Authenticate": "Bearer"},
    )
    
    # 验证 Token 并提取 user_id
    payload = verify_token(token)
    if payload is None:
        raise credentials_exception
    
    user_id: str = payload.get("sub")
    if user_id is None:
        raise credentials_exception
    
    # 从数据库查询用户
    user = await crud.get_user_by_id(db, user_id)
    if user is None:
        raise credentials_exception
    
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="用户已被禁用",
        )
    
    return user


async def get_current_user_optional(
    token: str | None = Depends(oauth2_scheme_optional),
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """可选 JWT 鉴权：无 Token 或 Token 无效时按游客返回 None，不强制 401"""
    if not token:
        return None
    payload = verify_token(token)
    if not payload or not payload.get("sub"):
        return None
    try:
        user = await crud.get_user_by_id(db, payload["sub"])
    except (ValueError, TypeError):
        return None
    if user is None or not user.is_active:
        return None
    return user

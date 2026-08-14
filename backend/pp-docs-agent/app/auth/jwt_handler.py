"""JWT Token 处理 - 签发、验证、解析（使用 PyJWT）"""

from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from jwt.exceptions import InvalidTokenError

from app.config import get_settings

settings = get_settings()


def create_access_token(data: dict[str, Any], expires_delta: timedelta | None = None) -> str:
    """
    创建 JWT Access Token

    Args:
        data: 要编码到 Token 中的数据（通常包含 'sub' 字段存放 user_id）
        expires_delta: 过期时间增量，默认使用配置中的值

    Returns:
        编码后的 JWT 字符串
    """
    to_encode = data.copy()

    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(
            minutes=settings.jwt_access_token_expire_minutes
        )

    to_encode.update({"exp": expire})

    # PyJWT API: jwt.encode(payload, key, algorithm=...)
    encoded_jwt = jwt.encode(
        to_encode,
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    return encoded_jwt


def verify_token(token: str) -> dict[str, Any] | None:
    """
    验证并解码 JWT Token

    Args:
        token: JWT 字符串

    Returns:
        解码后的 payload 字典，验证失败返回 None
    """
    try:
        # PyJWT API: jwt.decode(token, key, algorithms=[...])
        payload = jwt.decode(
            token,
            settings.jwt_secret_key,
            algorithms=[settings.jwt_algorithm],
        )
        return payload
    except InvalidTokenError:
        # Covers: ExpiredSignatureError, DecodeError, InvalidSignatureError, etc.
        return None

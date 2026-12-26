"""基于 Redis 固定窗口的轻量接口限流（Redis 故障时降级放行并记录日志）"""

import logging
import time

from fastapi import HTTPException, Request, status
from redis.asyncio import Redis

logger = logging.getLogger(__name__)

_PRIVATE_PREFIXES = ("127.", "10.", "192.168.", "172.16.", "172.17.", "172.18.", "172.19.", "172.20.", "172.21.", "172.22.", "172.23.", "172.24.", "172.25.", "172.26.", "172.27.", "172.28.", "172.29.", "172.30.", "172.31.", "100.")


def get_client_ip(request: Request) -> str:
    """提取客户端 IP：优先取 nginx 追加的 X-Forwarded-For 最后一跳"""
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        parts = [p.strip() for p in xff.split(",") if p.strip()]
        for candidate in reversed(parts):
            if candidate and not candidate.startswith(_PRIVATE_PREFIXES):
                return candidate
        if parts:
            return parts[-1]
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


async def check_rate_limit(
    redis: Redis,
    key: str,
    limit: int,
    window_seconds: int,
) -> None:
    """固定窗口限流：超限抛 429（附 Retry-After），Redis 异常降级放行"""
    window_index = int(time.time()) // max(1, window_seconds)
    redis_key = f"rl:{key}:{window_index}"
    try:
        pipe = redis.pipeline()
        pipe.incr(redis_key)
        pipe.expire(redis_key, max(1, window_seconds), nx=True)
        results = await pipe.execute()
        count = int(results[0])
        if count > limit:
            ttl = await redis.ttl(redis_key)
            retry_after = int(ttl) if ttl and int(ttl) > 0 else window_seconds
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many requests. Please try again later.",
                headers={"Retry-After": str(retry_after)},
            )
    except HTTPException:
        raise
    except Exception:
        logger.warning("rate limit check failed, allowing request", exc_info=True)

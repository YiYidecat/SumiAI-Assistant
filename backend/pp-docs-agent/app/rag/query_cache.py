"""Query Embedding 的 Redis 缓存（仅缓存查询向量，不缓存文档灌库向量）

所有 Redis 读写异常都降级为未命中/跳过写入，绝不阻断推理主链路。
使用独立同步客户端（带 2s 超时）供 embed_query / asyncio.to_thread 工作线程调用。
"""

import hashlib
import json
import logging

import redis as sync_redis

from app.config import get_settings

logger = logging.getLogger(__name__)

_sync_redis: sync_redis.Redis | None = None


def _get_sync_redis() -> sync_redis.Redis:
    global _sync_redis
    if _sync_redis is None:
        s = get_settings()
        _sync_redis = sync_redis.Redis.from_url(
            s.redis_url,
            decode_responses=True,
            socket_timeout=2.0,
            socket_connect_timeout=2.0,
        )
    return _sync_redis


def _cache_key(model: str, text: str, max_chars: int) -> str | None:
    normalized = " ".join(text.split())
    if not normalized or len(normalized) > max_chars:
        return None
    digest = hashlib.sha256(f"{model}\0{normalized}".encode("utf-8")).hexdigest()
    return f"emb:q:{digest}"


def get_cached_query_embedding(text: str) -> list[float] | None:
    s = get_settings()
    if not s.enable_embedding_cache:
        return None
    key = _cache_key(s.embedding_model, text, s.embedding_cache_max_query_chars)
    if not key:
        return None
    try:
        raw = _get_sync_redis().get(key)
        if not raw:
            return None
        vec = json.loads(raw)
        if isinstance(vec, list) and vec and all(isinstance(x, (int, float)) for x in vec):
            return [float(x) for x in vec]
    except Exception:
        logger.warning("query embedding cache read failed", exc_info=True)
    return None


def set_cached_query_embedding(text: str, vector: list[float]) -> None:
    s = get_settings()
    if not s.enable_embedding_cache or not vector:
        return
    key = _cache_key(s.embedding_model, text, s.embedding_cache_max_query_chars)
    if not key:
        return
    try:
        payload = json.dumps([round(float(x), 6) for x in vector], separators=(",", ":"))
        _get_sync_redis().set(key, payload, ex=max(60, s.embedding_cache_ttl_seconds))
    except Exception:
        logger.warning("query embedding cache write failed", exc_info=True)

"""Embedding 封装 - 本地 BGE-M3 或经私网隧道调用的远程本地推理服务

Kimi（Moonshot）不提供 Embedding API，默认使用本地 sentence-transformers 推理。

生产低内存 VPS（方案三）可设 EMBEDDING_BACKEND=remote，通过 Tailscale 私网与 Bearer Token
调用本地电脑上的 scripts/local_inference_server.py（仍运行同一 BGE-M3 模型，向量空间不变）。
注意：换不同模型可能改变向量维度或向量空间，换模型必须重建 Qdrant collection 并全量重索引。
"""

import asyncio
import logging
import os
import warnings

import httpx
from langchain_core.embeddings import Embeddings

from app.config import get_settings
from app.rag.query_cache import get_cached_query_embedding, set_cached_query_embedding
from app.rag.remote_inference import (
    PUBLIC_INFERENCE_ERROR_MESSAGE,
    RemoteInferenceError,
    bearer_headers,
    normalize_inference_base_url,
)

logger = logging.getLogger(__name__)

# 已知模型的向量维度（维度与模型绑定，换模型必须重建 collection 并重索引）
EMBEDDING_DIMENSIONS_MAP = {
    "BAAI/bge-m3": 1024,
    "bge-m3": 1024,  # 本地目录形式的别名（models/bge-m3）
    "text-embedding-3-small": 1536,
    "text-embedding-3-large": 3072,
    "text-embedding-ada-002": 1536,
}


class LocalBGEEmbeddings(Embeddings):
    """本地 sentence-transformers Embedding（默认 BAAI/bge-m3）"""

    def __init__(self, model_name: str, device: str = "cpu"):
        # 延迟导入：避免测试/未安装环境下模块级依赖 torch
        from sentence_transformers import SentenceTransformer

        self._model = SentenceTransformer(model_name, device=device)

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        vectors = self._model.encode(list(texts), normalize_embeddings=True)
        return vectors.tolist()

    def embed_query(self, text: str) -> list[float]:
        cached = get_cached_query_embedding(text)
        if cached is not None:
            return cached
        vector = self._model.encode([text], normalize_embeddings=True)
        result = vector[0].tolist()
        set_cached_query_embedding(text, result)
        return result

    async def aembed_documents(self, texts: list[str]) -> list[list[float]]:
        return await asyncio.to_thread(self.embed_documents, texts)

    async def aembed_query(self, text: str) -> list[float]:
        return await asyncio.to_thread(self.embed_query, text)


class RemoteInferenceEmbeddings(Embeddings):
    """通过私网隧道调用本地推理服务的 Embedding 客户端（失败绝不回退本地模型）"""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        model: str = "bge-m3",
        timeout: float = 20.0,
        batch_size: int = 16,
    ):
        normalized = normalize_inference_base_url(base_url)
        if not normalized:
            raise ValueError("EMBEDDING_BACKEND=remote 时必须配置 INFERENCE_BASE_URL")
        self.url = f"{normalized}/v1/embeddings"
        self.api_key = api_key
        self.model = model
        self.timeout = timeout
        self.batch_size = max(1, batch_size)

    def _post_batch(self, texts: list[str]) -> list[list[float]]:
        resp = httpx.post(
            self.url,
            headers=bearer_headers(self.api_key),
            json={"model": self.model, "input": list(texts)},
            timeout=self.timeout,
        )
        resp.raise_for_status()
        data = resp.json()["data"]
        ordered = sorted(data, key=lambda item: item["index"])
        if len(ordered) != len(texts) or [item["index"] for item in ordered] != list(range(len(texts))):
            raise ValueError("remote embedding response index mismatch")
        return [item["embedding"] for item in ordered]

    def embed_documents(self, texts: list[str]) -> list[list[float]]:
        texts = list(texts)
        if not texts:
            return []
        try:
            vectors: list[list[float]] = []
            for i in range(0, len(texts), self.batch_size):
                vectors.extend(self._post_batch(texts[i : i + self.batch_size]))
            return vectors
        except Exception as e:
            logger.warning(
                "remote embedding request failed (%s: %s)", type(e).__name__, e, exc_info=True
            )
            raise RemoteInferenceError(PUBLIC_INFERENCE_ERROR_MESSAGE) from e

    def embed_query(self, text: str) -> list[float]:
        cached = get_cached_query_embedding(text)
        if cached is not None:
            return cached
        vector = self.embed_documents([text])[0]
        set_cached_query_embedding(text, vector)
        return vector

    async def aembed_documents(self, texts: list[str]) -> list[list[float]]:
        return await asyncio.to_thread(self.embed_documents, texts)

    async def aembed_query(self, text: str) -> list[float]:
        return await asyncio.to_thread(self.embed_query, text)


# 模块级单例：模型加载开销大，全应用共享一个实例
_embeddings: Embeddings | None = None


def resolve_model_path(model_name: str) -> str:
    """解析模型路径：本地目录直接用；否则按 HuggingFace 仓库名加载"""
    if os.path.isdir(model_name):
        return model_name
    return model_name


def get_embedding_dimension(
    model_name: str, sample_embedding: list[float] | None = None
) -> int:
    """获取模型向量维度：映射表优先，未知模型从实际结果推断（并告警）"""
    normalized = model_name.replace("\\", "/").rstrip("/")
    if normalized in EMBEDDING_DIMENSIONS_MAP:
        return EMBEDDING_DIMENSIONS_MAP[normalized]
    base = os.path.basename(normalized)
    if base in EMBEDDING_DIMENSIONS_MAP:
        return EMBEDDING_DIMENSIONS_MAP[base]
    if sample_embedding is not None:
        warnings.warn(
            f"Embedding 模型 {model_name} 不在维度映射表中，"
            f"从实际结果推断维度为 {len(sample_embedding)}；"
            "请将已知模型补入 EMBEDDING_DIMENSIONS_MAP",
            UserWarning,
            stacklevel=2,
        )
        return len(sample_embedding)
    raise ValueError(
        f"未知 embedding 模型 {model_name} 且未提供 sample_embedding，无法确定维度"
    )


def get_embeddings() -> Embeddings:
    """获取 Embedding 模型单例（local 首次加载本地模型；remote 仅构造轻量 HTTP 客户端）"""
    global _embeddings
    if _embeddings is None:
        s = get_settings()
        backend = (s.embedding_backend or "local").strip().lower()
        if backend in ("remote", "api"):
            _embeddings = RemoteInferenceEmbeddings(
                base_url=s.inference_base_url,
                api_key=s.inference_api_key,
                model=s.embedding_model,
                timeout=s.inference_timeout,
            )
        elif backend == "local":
            _embeddings = LocalBGEEmbeddings(
                model_name=resolve_model_path(s.embedding_model),
                device=s.embedding_device,
            )
        else:
            raise ValueError(f"未知的 EMBEDDING_BACKEND: {s.embedding_backend}")
    return _embeddings

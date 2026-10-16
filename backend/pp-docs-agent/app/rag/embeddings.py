"""Embedding 封装 - 本地 BGE-M3（sentence-transformers）

Kimi（Moonshot）不提供 Embedding API，因此向量模型提前按交接文档 R6 方向
落地为本地推理：数据不出网、无 API 成本。

注意：
- 首次加载会从 HuggingFace 下载模型（约 2GB）。国内网络可直接把 EMBEDDING_MODEL
  指向本地模型目录（如 ModelScope 下载的 models/bge-m3），或使用镜像：
  HF_ENDPOINT=https://hf-mirror.com
- 换 Embedding 模型会改变向量维度，必须重建 Qdrant collection 并全量重索引。
"""

import asyncio
import os
import warnings

from langchain_core.embeddings import Embeddings

from app.config import get_settings

settings = get_settings()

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
        vector = self._model.encode([text], normalize_embeddings=True)
        return vector[0].tolist()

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
    """获取 Embedding 模型单例（首次调用时加载本地模型）"""
    global _embeddings
    if _embeddings is None:
        _embeddings = LocalBGEEmbeddings(
            model_name=resolve_model_path(settings.embedding_model),
            device=settings.embedding_device,
        )
    return _embeddings

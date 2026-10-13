"""Embedding 封装 - 本地 BGE-M3（sentence-transformers）

Kimi（Moonshot）不提供 Embedding API，因此向量模型提前按交接文档 R6 方向
落地为本地推理：数据不出网、无 API 成本。

注意：
- 首次加载会从 HuggingFace 下载模型（约 2GB），国内网络可设置
  HF_ENDPOINT=https://hf-mirror.com 加速。
- 换 Embedding 模型会改变向量维度，必须重建 Qdrant collection 并全量重索引。
"""

import asyncio

from langchain_core.embeddings import Embeddings

from app.config import get_settings

settings = get_settings()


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


def get_embeddings() -> Embeddings:
    """获取 Embedding 模型单例（首次调用时加载本地模型）"""
    global _embeddings
    if _embeddings is None:
        _embeddings = LocalBGEEmbeddings(
            model_name=settings.embedding_model,
            device=settings.embedding_device,
        )
    return _embeddings

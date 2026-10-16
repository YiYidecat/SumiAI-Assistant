"""Qdrant 向量检索器 - 从向量数据库中检索相关文档片段"""

import logging

from qdrant_client import QdrantClient
from qdrant_client.models import Filter, FieldCondition, MatchValue

from app.config import get_settings
from app.rag.embeddings import get_embeddings

settings = get_settings()
logger = logging.getLogger(__name__)


class QdrantRetriever:
    """Qdrant 向量检索器，支持按文档分类过滤"""

    def __init__(self):
        self.client = QdrantClient(
            host=settings.qdrant_host,
            port=settings.qdrant_port,
        )
        self.embeddings = get_embeddings()
        self.collection_name = settings.qdrant_collection
        self._warn_on_embedding_mismatch()

    def _warn_on_embedding_mismatch(self) -> None:
        """collection 的 embedding 模型与当前配置不一致时告警（换模型必须重建 collection）"""
        try:
            points, _ = self.client.scroll(
                collection_name=self.collection_name,
                limit=1,
                with_payload=True,
                with_vectors=False,
            )
        except Exception:
            return  # collection 不存在或为空时跳过
        if not points:
            return
        indexed_model = (points[0].payload or {}).get("embedding_model")
        if indexed_model and indexed_model != settings.embedding_model:
            logger.warning(
                "Qdrant collection 的 embedding 模型 [%s] 与当前配置 [%s] 不一致！"
                "换模型必须删除 collection 并全量 re-ingest（python -m scripts.ingest --full-rebuild）",
                indexed_model,
                settings.embedding_model,
            )

    async def retrieve(
        self,
        query: str,
        category: str | None = None,
        top_k: int = 5,
    ) -> list[dict]:
        """
        检索与查询最相关的文档片段
        
        Args:
            query: 用户的查询文本
            category: 文档分类过滤（resolutions/contributions/constitution/convention）
                      为 None 或 'all' 时不过滤
            top_k: 返回的最相关文档数量
        
        Returns:
            包含文档内容和元数据的字典列表
        """
        # 生成查询向量
        query_vector = await self.embeddings.aembed_query(query)

        # 构建过滤条件
        search_filter = None
        if category and category != "all":
            search_filter = Filter(
                must=[
                    FieldCondition(
                        key="category",
                        match=MatchValue(value=category),
                    )
                ]
            )

        # 执行向量搜索（qdrant-client ≥1.9 使用 query_points 替代已移除的 search）
        response = self.client.query_points(
            collection_name=self.collection_name,
            query=query_vector,
            query_filter=search_filter,
            limit=top_k,
            with_payload=True,
        )
        results = response.points

        # 格式化结果
        documents = []
        for result in results:
            doc = {
                "text": result.payload.get("text", ""),
                "category": result.payload.get("category", ""),
                "doc_title": result.payload.get("doc_title", ""),
                "source_file": result.payload.get("source_file", ""),
                "chunk_index": result.payload.get("chunk_index", 0),
                "score": result.score,
                "section_path": result.payload.get("section_path"),
                "heading_level": result.payload.get("heading_level"),
                "page": result.payload.get("page"),
            }
            documents.append(doc)

        return documents


# 模块级别单例
_retriever: QdrantRetriever | None = None


def get_retriever() -> QdrantRetriever:
    """获取检索器单例"""
    global _retriever
    if _retriever is None:
        _retriever = QdrantRetriever()
    return _retriever

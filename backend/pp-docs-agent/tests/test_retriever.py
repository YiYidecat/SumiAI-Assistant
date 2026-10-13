"""Qdrant 检索器单元测试 (TDD)"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from qdrant_client.models import Filter, FieldCondition, MatchValue

from app.rag.retriever import QdrantRetriever


@pytest.fixture
def mock_embeddings():
    mock = MagicMock()
    mock.aembed_query = AsyncMock(return_value=[0.1] * 1536)
    return mock


@pytest.fixture
def mock_qdrant_client():
    client = MagicMock()
    return client


class TestQdrantRetriever:
    """检索器核心行为测试"""

    @pytest.mark.asyncio
    async def test_retrieve_basic_flow(self, mock_embeddings, mock_qdrant_client):
        """测试基础检索流：向量嵌入生成 -> Qdrant 查询 -> 结果格式化映射"""
        mock_point = MagicMock()
        mock_point.payload = {
            "text": "Resolution 130 strengthening the role of ITU...",
            "category": "resolutions",
            "doc_title": "Resolution 130 (Rev. Bucharest, 2022)",
            "source_file": "PP22_Resolution_130.pdf",
            "chunk_index": 1,
        }
        mock_point.score = 0.92

        mock_response = MagicMock()
        mock_response.points = [mock_point]
        mock_qdrant_client.query_points.return_value = mock_response

        with patch("app.rag.retriever.get_embeddings", return_value=mock_embeddings), \
             patch("app.rag.retriever.QdrantClient", return_value=mock_qdrant_client):
            retriever = QdrantRetriever()
            
            results = await retriever.retrieve(query="What is Resolution 130?", top_k=3)

            mock_embeddings.aembed_query.assert_awaited_once_with("What is Resolution 130?")
            mock_qdrant_client.query_points.assert_called_once()
            call_kwargs = mock_qdrant_client.query_points.call_args.kwargs
            assert call_kwargs["limit"] == 3
            assert call_kwargs["query_filter"] is None
            assert len(results) == 1
            assert results[0]["doc_title"] == "Resolution 130 (Rev. Bucharest, 2022)"
            assert results[0]["score"] == 0.92
            assert results[0]["category"] == "resolutions"

    @pytest.mark.asyncio
    async def test_retrieve_with_category_filter(self, mock_embeddings, mock_qdrant_client):
        """测试指定分类时正确构建 Qdrant Filter"""
        mock_response = MagicMock()
        mock_response.points = []
        mock_qdrant_client.query_points.return_value = mock_response

        with patch("app.rag.retriever.get_embeddings", return_value=mock_embeddings), \
             patch("app.rag.retriever.QdrantClient", return_value=mock_qdrant_client):
            retriever = QdrantRetriever()

            await retriever.retrieve(query="cybersecurity", category="resolutions", top_k=5)

            call_kwargs = mock_qdrant_client.query_points.call_args.kwargs
            query_filter = call_kwargs["query_filter"]
            assert query_filter is not None
            assert isinstance(query_filter, Filter)
            assert len(query_filter.must) == 1
            assert query_filter.must[0].key == "category"
            assert query_filter.must[0].match.value == "resolutions"

    @pytest.mark.asyncio
    async def test_retrieve_with_all_or_none_category_has_no_filter(self, mock_embeddings, mock_qdrant_client):
        """测试 category 为 None 或 'all' 时不应用过滤条件"""
        mock_response = MagicMock()
        mock_response.points = []
        mock_qdrant_client.query_points.return_value = mock_response

        with patch("app.rag.retriever.get_embeddings", return_value=mock_embeddings), \
             patch("app.rag.retriever.QdrantClient", return_value=mock_qdrant_client):
            retriever = QdrantRetriever()

            await retriever.retrieve(query="test", category=None)
            assert mock_qdrant_client.query_points.call_args.kwargs["query_filter"] is None

            await retriever.retrieve(query="test", category="all")
            assert mock_qdrant_client.query_points.call_args.kwargs["query_filter"] is None

    @pytest.mark.asyncio
    async def test_retrieve_handles_missing_payload_fields(self, mock_embeddings, mock_qdrant_client):
        """测试当 Qdrant payload 缺失部分字段时的安全缺省回退"""
        mock_point = MagicMock()
        mock_point.payload = {"doc_title": "Constitution Article 1"}
        mock_point.score = 0.85

        mock_response = MagicMock()
        mock_response.points = [mock_point]
        mock_qdrant_client.query_points.return_value = mock_response

        with patch("app.rag.retriever.get_embeddings", return_value=mock_embeddings), \
             patch("app.rag.retriever.QdrantClient", return_value=mock_qdrant_client):
            retriever = QdrantRetriever()

            results = await retriever.retrieve(query="article 1")
            assert len(results) == 1
            assert results[0]["doc_title"] == "Constitution Article 1"
            assert results[0]["text"] == ""
            assert results[0]["category"] == ""
            assert results[0]["source_file"] == ""
            assert results[0]["chunk_index"] == 0
            assert results[0]["score"] == 0.85

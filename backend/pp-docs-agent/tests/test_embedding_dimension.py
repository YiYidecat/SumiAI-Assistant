"""R2.3 Embedding 维度配置化 + 检索端模型不一致告警测试 (TDD)"""

import logging
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest

from app.rag.embeddings import EMBEDDING_DIMENSIONS_MAP, get_embedding_dimension
from app.rag.retriever import QdrantRetriever


class TestEmbeddingDimensionMap:
    def test_known_models(self):
        assert get_embedding_dimension("BAAI/bge-m3") == 1024
        assert get_embedding_dimension("text-embedding-3-small") == 1536
        assert get_embedding_dimension("text-embedding-3-large") == 3072
        assert get_embedding_dimension("text-embedding-ada-002") == 1536

    def test_local_path_form(self):
        """本地目录形式的模型名（models/bge-m3 / D:/.../bge-m3）也能命中映射"""
        assert get_embedding_dimension("models/bge-m3") == 1024
        assert get_embedding_dimension("D:/Code/PP26/models/bge-m3") == 1024

    def test_unknown_model_infers_from_sample_with_warning(self):
        sample = [0.1] * 768
        with pytest.warns(UserWarning, match="不在维度映射表"):
            dim = get_embedding_dimension("some-new-model", sample_embedding=sample)
        assert dim == 768

    def test_unknown_model_without_sample_raises(self):
        with pytest.raises(ValueError):
            get_embedding_dimension("some-new-model")

    def test_map_covers_bge_m3(self):
        assert EMBEDDING_DIMENSIONS_MAP["BAAI/bge-m3"] == 1024


class TestRetrieverModelMismatchWarning:
    """检索端启动时发现 collection 模型与配置不一致 → 醒目告警"""

    def _make_retriever(self, scroll_result: list):
        mock_client = MagicMock()
        mock_client.scroll.return_value = (scroll_result, None)
        mock_embeddings = MagicMock()
        with (
            patch("app.rag.retriever.QdrantClient", return_value=mock_client),
            patch("app.rag.retriever.get_embeddings", return_value=mock_embeddings),
        ):
            return QdrantRetriever(), mock_client

    def test_mismatch_warns(self, caplog):
        pt = SimpleNamespace(payload={"embedding_model": "text-embedding-3-small"})
        retriever, _ = self._make_retriever([pt])
        with caplog.at_level(logging.WARNING, logger="app.rag.retriever"):
            retriever._warn_on_embedding_mismatch()
        assert any("不一致" in r.message for r in caplog.records)

    def test_match_no_warning(self, caplog):
        from app.config import get_settings
        pt = SimpleNamespace(payload={"embedding_model": get_settings().embedding_model})
        retriever, _ = self._make_retriever([pt])
        with caplog.at_level(logging.WARNING, logger="app.rag.retriever"):
            retriever._warn_on_embedding_mismatch()
        assert not any("不一致" in r.message for r in caplog.records)

    def test_empty_collection_no_warning(self, caplog):
        retriever, _ = self._make_retriever([])
        with caplog.at_level(logging.WARNING, logger="app.rag.retriever"):
            retriever._warn_on_embedding_mismatch()
        assert not caplog.records

    def test_scroll_failure_silently_skipped(self, caplog):
        mock_client = MagicMock()
        mock_client.scroll.side_effect = ConnectionError("qdrant down")
        with (
            patch("app.rag.retriever.QdrantClient", return_value=mock_client),
            patch("app.rag.retriever.get_embeddings", return_value=MagicMock()),
        ):
            QdrantRetriever()  # 构造不应抛异常
        assert not [r for r in caplog.records if r.levelno >= logging.ERROR]

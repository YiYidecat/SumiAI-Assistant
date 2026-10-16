"""测试 RAG 知识库引用资料模型与数据抽取 (TDD)"""

import pytest
from app.schemas.chat import SourceDocument, StreamChunk, MessageResponse
from datetime import datetime


class TestRAGSources:
    """测试 RAG 引用源数据模型"""

    def test_source_document_schema(self):
        """测试 SourceDocument 模型序列化与反序列化"""
        doc = SourceDocument(
            doc_title="Resolution 130 (Rev. Bucharest, 2022)",
            category="resolutions",
            source_file="PP22_Resolution_130.pdf",
            chunk_index=2,
            score=0.912,
            section_path="RESOLUTION 130 (REV. BUCHAREST, 2022) > resolves > 2",
            heading_level=3,
            page=278,
        )
        assert doc.doc_title == "Resolution 130 (Rev. Bucharest, 2022)"
        assert doc.category == "resolutions"
        assert doc.source_file == "PP22_Resolution_130.pdf"
        assert doc.chunk_index == 2
        assert doc.score == 0.912
        assert doc.section_path == "RESOLUTION 130 (REV. BUCHAREST, 2022) > resolves > 2"
        assert doc.heading_level == 3
        assert doc.page == 278

    def test_source_document_new_fields_default(self):
        """测试旧数据缺省新字段时的默认值（向后兼容）"""
        doc = SourceDocument(doc_title="Legacy chunk")
        assert doc.section_path == ""
        assert doc.heading_level == 0
        assert doc.page is None

    def test_stream_chunk_with_sources(self):
        """测试 StreamChunk 在结束时携带 sources 数据"""
        sources = [
            SourceDocument(
                doc_title="ITU Constitution Article 1",
                category="constitution",
                source_file="Constitution_EN.pdf",
                chunk_index=0,
                score=0.88,
            )
        ]
        chunk = StreamChunk(
            id="test-msg-123",
            content="",
            done=True,
            sources=sources,
        )
        data_dict = chunk.model_dump()
        assert data_dict["done"] is True
        assert data_dict["sources"] is not None
        assert len(data_dict["sources"]) == 1
        assert data_dict["sources"][0]["doc_title"] == "ITU Constitution Article 1"

    def test_stream_chunk_without_sources(self):
        """测试通用/Direct 回答时 sources 缺省为 None"""
        chunk = StreamChunk(
            id="test-msg-124",
            content="Hello",
            done=False,
        )
        assert chunk.sources is None

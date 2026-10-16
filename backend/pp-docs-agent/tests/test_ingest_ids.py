"""R2.2/R2.4 ingest 支撑函数测试"""

from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from scripts.ingest import (
    INGEST_VERSION,
    build_manifest,
    classify_basic_texts,
    compute_point_id,
    upload_to_qdrant,
)


class TestClassifyBasicTexts:
    """Constitution/Convention 拆分：折行标题页优先，行内提及不误判"""

    def test_wrapped_title_page_preferred_over_inline_mention(self):
        text = (
            "Cover page mentioning the CONVENTION OF THE INTERNATIONAL body inline.\n\n"
            "CHAPTER I\nBasic Provisions\n\nARTICLE 1\nPurpose of the Union.\n\n"
            "CONVENTION OF\nTHE INTERNATIONAL\nTELECOMMUNICATION UNION\n\n"
            "CHAPTER I\nFunctioning of the Union\n\nARTICLE 1\nThe Union comprises.\n"
        )
        parts = classify_basic_texts(text)
        assert [p[0] for p in parts] == ["constitution", "convention"]
        # convention 起点必须在折行标题页，而非封面的行内提及处
        inline_pos = text.find("CONVENTION OF THE INTERNATIONAL body inline")
        assert inline_pos >= 0
        assert parts[1][2] > inline_pos
        # 行内提及保留在 constitution 部分
        assert "body inline" in parts[0][1]

    def test_second_chapter_i_fallback(self):
        text = (
            "CHAPTER I\nBasic Provisions\n\nARTICLE 1\nx.\n\n"
            "CHAPTER I\nFunctioning of the Union\n\nARTICLE 1\ny.\n"
        )
        parts = classify_basic_texts(text)
        assert [p[0] for p in parts] == ["constitution", "convention"]

    def test_no_split_marks_all_constitution(self):
        parts = classify_basic_texts("just some text without any markers")
        assert parts == [("constitution", "just some text without any markers", 0)]


def _chunk(text: str, idx: int = 0, **extra) -> dict:
    base = {
        "text": text,
        "category": "resolutions",
        "doc_title": "Final Acts",
        "source_file": "final.pdf",
        "chunk_index": idx,
        "section_path": "RESOLUTION 130 > resolves > 1",
        "heading_level": 3,
        "page": 10,
    }
    base.update(extra)
    return base


def _vec(n: int = 1024) -> list[float]:
    return [0.01] * n


class TestComputePointId:
    """ID 稳定性：同输入同 ID，文本/序号变化只影响对应 chunk"""

    def test_same_input_same_id(self):
        a = compute_point_id("final.pdf", 0, "hello text")
        b = compute_point_id("final.pdf", 0, "hello text")
        assert a == b
        assert isinstance(a, int) and a < 2**63

    def test_text_change_changes_id(self):
        a = compute_point_id("final.pdf", 0, "hello text")
        b = compute_point_id("final.pdf", 0, "hello text!")
        assert a != b

    def test_index_change_changes_id(self):
        a = compute_point_id("final.pdf", 0, "same text")
        b = compute_point_id("final.pdf", 1, "same text")
        assert a != b

    def test_source_change_changes_id(self):
        a = compute_point_id("a.pdf", 0, "same text")
        b = compute_point_id("b.pdf", 0, "same text")
        assert a != b

    def test_rerun_produces_identical_id_set(self):
        """同一文档重跑 ingest：ID 集合完全一致（幂等）"""
        texts = [f"chunk {i} text" for i in range(5)]
        run1 = {compute_point_id("final.pdf", i, t) for i, t in enumerate(texts)}
        run2 = {compute_point_id("final.pdf", i, t) for i, t in enumerate(texts)}
        assert run1 == run2

    def test_single_chunk_edit_only_changes_that_id(self):
        """只改一个 chunk 文本 → 只有该 chunk ID 变化"""
        texts = [f"chunk {i} text" for i in range(5)]
        base = [compute_point_id("final.pdf", i, t) for i, t in enumerate(texts)]
        edited = list(texts)
        edited[2] = "chunk 2 EDITED"
        after = [compute_point_id("final.pdf", i, t) for i, t in enumerate(edited)]
        assert after[2] != base[2]
        assert after[:2] == base[:2]
        assert after[3:] == base[3:]


class TestUploadToQdrant:
    """upsert + 孤儿清理 + full-rebuild"""

    def _make_client(self, exists: bool = True, old_ids: list[int] = None):
        client = MagicMock()
        names = ["pp_documents"] if exists else []
        client.get_collections.return_value = SimpleNamespace(
            collections=[SimpleNamespace(name=n) for n in names]
        )
        old_points = [SimpleNamespace(id=i) for i in (old_ids or [])]
        client.scroll.return_value = (old_points, None)
        return client

    def test_upsert_and_orphan_cleanup(self):
        """旧 {1,2,3}，新 {2,3,4} → upsert 全部，删除孤儿 1"""
        client = self._make_client(exists=True, old_ids=[1, 2, 3])
        chunks = [_chunk(f"text {i}", idx=i) for i in range(3)]
        embeddings = [_vec() for _ in chunks]
        # 构造新 point id：让前两个复用旧 2,3，第三个为新 id
        with patch("scripts.ingest.compute_point_id", side_effect=[2, 3, 4]):
            upload_to_qdrant(chunks, embeddings, client=client, full_rebuild=False)

        client.delete_collection.assert_not_called()
        assert client.upsert.called
        # 孤儿清理：delete_points 被调用且包含 id=1
        client.delete_points.assert_called_once()
        selector = client.delete_points.call_args.kwargs.get("points_selector") \
            or client.delete_points.call_args[1].get("points_selector")
        assert 1 in selector.points
        assert 2 not in selector.points

    def test_no_orphans_no_delete(self):
        client = self._make_client(exists=True, old_ids=[2, 3])
        chunks = [_chunk(f"text {i}", idx=i) for i in range(2)]
        embeddings = [_vec() for _ in chunks]
        with patch("scripts.ingest.compute_point_id", side_effect=[2, 3]):
            upload_to_qdrant(chunks, embeddings, client=client, full_rebuild=False)
        client.delete_points.assert_not_called()

    def test_full_rebuild_deletes_collection(self):
        client = self._make_client(exists=True, old_ids=[1, 2])
        chunks = [_chunk("text", idx=0)]
        embeddings = [_vec()]
        upload_to_qdrant(chunks, embeddings, client=client, full_rebuild=True)
        client.delete_collection.assert_called_once()

    def test_create_when_missing(self):
        client = self._make_client(exists=False)
        chunks = [_chunk("text", idx=0)]
        embeddings = [_vec()]
        upload_to_qdrant(chunks, embeddings, client=client, full_rebuild=False)
        client.create_collection.assert_called_once()
        params = client.create_collection.call_args.kwargs["vectors_config"]
        assert params.size == 1024  # BAAI/bge-m3 映射
        client.scroll.assert_not_called()

    def test_payload_contains_new_fields(self):
        client = self._make_client(exists=True, old_ids=[7])
        chunks = [_chunk("text", idx=0)]
        embeddings = [_vec()]
        with patch("scripts.ingest.compute_point_id", side_effect=[7]):
            upload_to_qdrant(chunks, embeddings, client=client, full_rebuild=False)
        points = client.upsert.call_args.kwargs["points"]
        payload = points[0].payload
        assert payload["section_path"] == "RESOLUTION 130 > resolves > 1"
        assert payload["heading_level"] == 3
        assert payload["page"] == 10
        assert payload["embedding_model"]  # 基线字段
        assert payload["ingest_version"] == INGEST_VERSION


class TestBuildManifest:
    def test_manifest_entries_grouped_by_source(self):
        chunks = [
            _chunk("a", idx=0, source_file="a.pdf"),
            _chunk("b", idx=1, source_file="a.pdf"),
            _chunk("c", idx=0, source_file="b.pdf"),
        ]
        manifest = build_manifest(chunks)
        assert len(manifest) == 2
        by_src = {m["source_file"]: m for m in manifest}
        assert by_src["a.pdf"]["chunk_count"] == 2
        assert len(by_src["a.pdf"]["content_hashes"]) == 2
        assert by_src["b.pdf"]["chunk_count"] == 1
        assert all(m["ingest_version"] == INGEST_VERSION for m in manifest)
        assert all(m["embedding_model"] for m in manifest)
        assert all("timestamp" in m for m in manifest)

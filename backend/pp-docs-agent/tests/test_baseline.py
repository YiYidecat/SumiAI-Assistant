"""R2.4 数据基线 + 回归校验测试 (TDD)"""

import json
from pathlib import Path

import pytest

from scripts.checks.verify_baseline import diff_manifest


def _entry(src: str, hashes: list[str]) -> dict:
    return {
        "source_file": src,
        "chunk_count": len(hashes),
        "content_hashes": hashes,
        "ingest_version": "2",
        "embedding_model": "BAAI/bge-m3",
        "timestamp": "2026-10-15T00:00:00",
    }


class TestDiffManifest:
    def test_identical_is_clean(self):
        base = [_entry("a.pdf", ["h1", "h2"]), _entry("b.pdf", ["h3"])]
        assert diff_manifest(base, base)["clean"] is True

    def test_added_source_detected(self):
        base = [_entry("a.pdf", ["h1"])]
        curr = base + [_entry("new.pdf", ["h9"])]
        r = diff_manifest(curr, base)
        assert r["added"] == ["new.pdf"]
        assert r["clean"] is False

    def test_missing_source_detected(self):
        base = [_entry("a.pdf", ["h1"]), _entry("gone.pdf", ["h5"])]
        curr = [_entry("a.pdf", ["h1"])]
        r = diff_manifest(curr, base)
        assert r["missing"] == ["gone.pdf"]

    def test_changed_hash_detected_with_position(self):
        base = [_entry("a.pdf", ["h1", "h2", "h3"])]
        curr = [_entry("a.pdf", ["h1", "CHANGED", "h3"])]
        r = diff_manifest(curr, base)
        assert r["changed"] == ["a.pdf"]
        assert r["change_details"]["a.pdf"]["diff_positions"] == 1
        assert r["change_details"]["a.pdf"]["old_chunks"] == 3

    def test_chunk_count_growth_detected(self):
        base = [_entry("a.pdf", ["h1"])]
        curr = [_entry("a.pdf", ["h1", "h2"])]
        r = diff_manifest(curr, base)
        assert r["changed"] == ["a.pdf"]
        assert r["change_details"]["a.pdf"]["new_chunks"] == 2


class TestVerifyBaselineMain:
    """verify_baseline main() 的 exit code 语义（monkeypatch 提取流程）"""

    def _write_manifest(self, tmp_path: Path, entries: list[dict]) -> None:
        (tmp_path / "processed").mkdir(parents=True, exist_ok=True)
        (tmp_path / "processed" / "manifest.json").write_text(
            json.dumps(entries), encoding="utf-8"
        )

    def test_clean_baseline_exit_0(self, tmp_path, monkeypatch):
        from scripts.checks import verify_baseline as vb

        entries = [_entry("a.pdf", ["h1"])]
        self._write_manifest(tmp_path, entries)
        monkeypatch.setattr(vb, "MANIFEST_PATH", tmp_path / "processed" / "manifest.json")
        monkeypatch.setattr(vb, "collect_current_manifest", lambda: entries)
        assert vb.main() == 0

    def test_drifted_baseline_exit_1(self, tmp_path, monkeypatch):
        from scripts.checks import verify_baseline as vb

        self._write_manifest(tmp_path, [_entry("a.pdf", ["h1"])])
        monkeypatch.setattr(vb, "MANIFEST_PATH", tmp_path / "processed" / "manifest.json")
        monkeypatch.setattr(
            vb, "collect_current_manifest",
            lambda: [_entry("a.pdf", ["MODIFIED"])],
        )
        assert vb.main() == 1

    def test_missing_manifest_exit_1(self, tmp_path, monkeypatch):
        from scripts.checks import verify_baseline as vb

        monkeypatch.setattr(vb, "MANIFEST_PATH", tmp_path / "nope" / "manifest.json")
        assert vb.main() == 1

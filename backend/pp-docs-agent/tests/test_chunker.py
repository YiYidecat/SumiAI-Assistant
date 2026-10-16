"""R2.1 结构感知分块器测试 (TDD)

覆盖：条款边界完整性、面包屑前缀、超长节二次切分、小节合并、
目录页过滤、标题缺失回退信号。
"""

import pytest

from scripts.chunker import SectionAwareChunker, BREADCRUMB_PREFIX

RESOLUTION_SAMPLE = """RESOLUTION 130 (REV. BUCHAREST, 2022)
Strengthening the role of ITU in building confidence
in the use of information and communication technologies

The Plenipotentiary Conference of the ITU (Bucharest, 2022),

recalling
the relevant provisions of the ITU Convention,

resolves
1 to continue promoting the ITU's Global Network Resiliency Platform and its work
2 to continue to give this work high priority within ITU
3 to continue encouraging regional and international cooperation
"""

CONSTITUTION_SAMPLE = """CHAPTER I
Basic provisions

ARTICLE 1
The purpose of the Union is to promote the extension of telecommunication services.

ARTICLE 2
The Union shall be composed of all Members.
"""


def _doc(text, category="resolutions", source_file="res130.pdf", page=10):
    return {
        "text_pages": [(page, text)],
        "category": category,
        "doc_title": "Test Doc",
        "source_file": source_file,
    }


def _body(chunk_text: str) -> str:
    """去掉面包屑前缀，返回正文"""
    assert chunk_text.startswith(BREADCRUMB_PREFIX + "ITU PP-22 > "), "缺面包屑前缀"
    return chunk_text.split("]\n", 1)[1]


class TestSectionBoundaries:
    """条款边界不被切断 + 面包屑/层级正确"""

    def test_clause_lines_start_new_sections(self):
        chunks = SectionAwareChunker().chunk_document(_doc(RESOLUTION_SAMPLE))
        assert chunks is not None

        # 条款文本不被切断：每个条款都作为某 chunk 正文的一行起始
        lines = [
            ln.strip()
            for c in chunks
            for ln in c["text"].split("]\n", 1)[1].splitlines()
        ]
        assert any(ln.startswith("1 to continue promoting") for ln in lines)
        assert any(ln.startswith("2 to continue to give") for ln in lines)
        assert any(ln.startswith("3 to continue encouraging") for ln in lines)

    def test_breadcrumb_and_section_path(self):
        chunks = SectionAwareChunker().chunk_document(_doc(RESOLUTION_SAMPLE))
        clause_chunks = [
            c for c in chunks
            if c["section_path"].endswith("> resolves > 1")
        ]
        assert len(clause_chunks) == 1
        c = clause_chunks[0]
        assert c["section_path"] == "RESOLUTION 130 (REV. BUCHAREST, 2022) > resolves > 1"
        assert c["heading_level"] == 3
        assert c["page"] == 10
        assert c["chunk_index"] >= 0

    def test_chunk_carries_doc_metadata(self):
        chunks = SectionAwareChunker().chunk_document(_doc(RESOLUTION_SAMPLE))
        for c in chunks:
            assert c["doc_title"] == "Test Doc"
            assert c["source_file"] == "res130.pdf"
            assert c["category"] == "resolutions"

    def test_constitution_article_boundaries(self):
        chunks = SectionAwareChunker().chunk_document(
            _doc(CONSTITUTION_SAMPLE, category="constitution")
        )
        assert chunks is not None
        arts = {c["section_path"] for c in chunks if "ARTICLE" in c["section_path"]}
        # Basic Texts 类面包屑带 doc_title 前缀
        assert any("Test Doc > CHAPTER I > ARTICLE 1" in p for p in arts)
        assert any("Test Doc > CHAPTER I > ARTICLE 2" in p for p in arts)


class TestSecondarySplit:
    """超长节做句级二次切分"""

    def test_long_section_split_with_overlap(self):
        long_text = (
            "RESOLUTION 200 (GENEVA, 2022)\nTitle of the resolution\n\n"
            "resolves\n"
            + ("1 to promote international cooperation in telecommunications. " * 60)
        )
        chunks = SectionAwareChunker().chunk_document(_doc(long_text))
        assert chunks is not None
        # 只取条款二次切分出的子块（排除序言合并块；后续子块以 ". " 重叠开头）
        bodies = [
            _body(c["text"]) for c in chunks
            if c["section_path"].endswith("> resolves > 1")
            and len(_body(c["text"])) > 100
        ]
        assert len(bodies) >= 2
        # 每个子块都不超过 chunk_size + 少量余量
        assert all(len(b) <= 1200 for b in bodies)
        # overlap：后一个子块的开头应与前一个子块的尾部有重复
        assert bodies[1][:100] in bodies[0][-300:]

    def test_chunk_index_sequential(self):
        long_text = (
            "RESOLUTION 200 (GENEVA, 2022)\nTitle\n\n"
            "resolves\n" + ("1 to promote cooperation. " * 80)
        )
        chunks = SectionAwareChunker().chunk_document(_doc(long_text))
        assert [c["chunk_index"] for c in chunks] == list(range(len(chunks)))


class TestSmallSectionMerge:
    """不足 200 字符的小节与相邻小节合并"""

    def test_tiny_section_merged_into_neighbor(self):
        """非原子小节（动词行）不足 200 字符时合并；语义原子（条款行）不合并"""
        text = (
            "RESOLUTION 99 (REV. DUBAI, 2018)\nTitle\n\n"
            "recalling\n"
            "the provisions of the Convention,\n\n"
            "noting\n"
            "the report of the Council,\n"
        )
        chunks = SectionAwareChunker().chunk_document(_doc(text))
        assert chunks is not None
        # 所有小节均过短且非原子 → 合并为 1 个 chunk
        assert len(chunks) == 1
        body = _body(chunks[0]["text"])
        assert "the provisions of the Convention" in body
        assert "the report of the Council" in body

    def test_tiny_clause_sections_not_merged(self):
        """条款行（语义原子）即使不足 200 字符也保持独立"""
        text = (
            "RESOLUTION 98 (REV. DUBAI, 2018)\nTitle\n\n"
            "resolves\n"
            "1 to note the report.\n\n"
            "2 to endorse the outcomes.\n"
        )
        chunks = SectionAwareChunker().chunk_document(_doc(text))
        assert chunks is not None
        lines = [
            ln.strip()
            for c in chunks
            for ln in c["text"].split("]\n", 1)[1].splitlines()
        ]
        assert any(ln.startswith("1 to note the report.") for ln in lines)
        assert any(ln.startswith("2 to endorse the outcomes.") for ln in lines)
        # 条款（语义原子）不得互相合并进同一行块
        clause1_chunk = [
            c for c in chunks
            if any(ln.strip().startswith("1 to note the report.")
                   for ln in c["text"].split("]\n", 1)[1].splitlines())
        ]
        assert all(
            "2 to endorse" not in c["text"].split("]\n", 1)[1] or
            c["section_path"].endswith("> 2")
            for c in clause1_chunk
        )


class TestTocPageFilter:
    """目录页（单页 H1 命中 ≥4）的标题匹配被丢弃"""

    def test_toc_page_headings_dropped(self):
        toc_page = (
            "RESOLUTION 2 (REV. BUCHAREST, 2022) – World telecommunication\n"
            "RESOLUTION 21 (REV. BUCHAREST, 2022) – Measures concerning\n"
            "RESOLUTION 25 (REV. BUCHAREST, 2022) – Strengthening the ITU\n"
            "RESOLUTION 30 (REV. BUCHAREST, 2022) – Special measures\n"
            "RESOLUTION 48 (REV. BUCHAREST, 2022) – Human resources\n"
        )
        doc = {
            "text_pages": [
                (5, toc_page),
                (10, RESOLUTION_SAMPLE),
            ],
            "category": "resolutions",
            "doc_title": "Final Acts",
            "source_file": "final.pdf",
        }
        chunks = SectionAwareChunker().chunk_document(doc)
        assert chunks is not None
        # 面包屑里不得出现目录页拼凑的标题（如 RESOLUTION 21）
        for c in chunks:
            assert "RESOLUTION 21" not in c["section_path"]
        # 所有 chunk 都归属真实正文 H1
        assert all(
            c["section_path"].startswith("RESOLUTION 130 (REV. BUCHAREST, 2022)")
            for c in chunks
        )


class TestFallbackSignal:
    """标题命中 <2 → 返回 None，由调用方回退滑窗"""

    def test_no_headings_returns_none(self):
        plain = "This is a plain web page text. " * 50
        assert SectionAwareChunker().chunk_document(_doc(plain)) is None

    def test_single_heading_returns_none(self):
        single = "RESOLUTION 1 (X)\n" + ("some content without clauses. " * 50)
        assert SectionAwareChunker().chunk_document(_doc(single)) is None


class TestTocEntryRejection:
    """目录行（导符 + 页码）不被识别为标题"""

    def test_dot_leader_line_not_heading(self):
        chunker = SectionAwareChunker()
        toc_line = "CHAPTER I – Basic Provisions \ufffd\ufffd\ufffd\ufffd\ufffd 3"
        assert chunker._match_heading(toc_line, "constitution") is None

    def test_real_heading_still_matches(self):
        chunker = SectionAwareChunker()
        assert chunker._match_heading("CHAPTER I", "constitution") is not None
        assert chunker._match_heading("ARTICLE 3", "constitution") is not None

    def test_toc_entries_excluded_from_chunks(self):
        """文档中混入目录行时，面包屑不得包含导符/页码"""
        toc = (
            "CHAPTER I – Basic Provisions \ufffd\ufffd\ufffd 3\n"
            "CHAPTER II – Radiocommunication \ufffd\ufffd 19\n"
        )
        body = (
            "CHAPTER I\nBasic provisions\n\nARTICLE 1\nThe purpose of the Union.\n\n"
            "ARTICLE 2\nThe Union shall be composed of all Members.\n"
        )
        doc = {
            "text_pages": [(1, toc), (2, body)],
            "category": "constitution",
            "doc_title": "Basic Texts",
            "source_file": "bt.pdf",
        }
        chunks = SectionAwareChunker().chunk_document(doc)
        assert chunks is not None
        for c in chunks:
            assert "\ufffd" not in c["section_path"]
            assert not c["section_path"].rstrip().endswith(("3", "19"))

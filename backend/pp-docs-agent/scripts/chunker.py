"""结构感知分块器 - SectionAwareChunker（ADR 0002 落地）

按文档类别识别标题层级，沿条款/章节天然边界切分，并在每个 chunk 头部
注入面包屑前缀与 section_path 元数据。

真实 PDF 结构注意（对真实数据探测结论，勿凭交接文档正则臆测）：
- Resolutions 正文条款行形如 ``1 to continue promoting...``（数字+空格+小写，
  无点号）；页眉 ``150 ITU PP-22 – Part II – Resolution 130`` 以大写开头，
  靠小写 lookahead 排除。
- 目录页（如 Resolutions 第 5 页、Basic Texts 第 12–16 页）单页标题命中
  可达数十次，按"单页 H1 命中 >= 4 视为目录页"过滤。
"""

import re

from langchain_text_splitters import RecursiveCharacterTextSplitter

BREADCRUMB_PREFIX = "[Context Path: "
TOC_PAGE_H1_THRESHOLD = 4
MIN_SECTION_CHARS = 200

_VERB_BOUNDARIES = (
    "recalling|recognizing|considering|resolves|instructs|invites|urges|"
    "requests|noting|emphasizing|conscious|convinced|believing|aware|"
    "welcoming|appreciating|reaffirming"
)

HEADING_PATTERNS: dict[str, dict[int, list[tuple[str, str]]]] = {
    "resolutions": {
        1: [("h1", r"^\s*RESOLUTION\s+\d+\b.*$")],
        2: [
            # 条款行（数字 + 空格 + 小写开头）是语义原子，不参与小节合并
            ("clause", r"^\s*\d+\s+(?=[a-z])"),
            ("verb", rf"^\s*(?:{_VERB_BOUNDARIES})\s*$"),
        ],
    },
    "constitution": {
        # 正文标题为独立成行形式；目录行为 "CHAPTER I – 标题 …页码"（带破折号，不匹配）
        1: [("h1", r"^\s*CHAPTER\s+[IVXLC]+\s*$")],
        2: [("article", r"^\s*ARTICLE\s+\d+\s*$")],
    },
    # Convention 与 Constitution 结构一致
    "convention": {
        1: [("h1", r"^\s*CHAPTER\s+[IVXLC]+\s*$")],
        2: [("article", r"^\s*ARTICLE\s+\d+\s*$")],
    },
}

# 语义原子：即使正文过短也不与相邻节合并
ATOMIC_KINDS = {"clause", "article"}

# 目录行签名：导符（pdfplumber 无法映射的字体显示为 U+FFFD）+ 结尾页码
TOC_ENTRY_RE = re.compile(r"(\ufffd|\.){2,}\s*\d+\s*$")


class SectionAwareChunker:
    """按标题层级做结构感知切分的分块器"""

    def __init__(self, chunk_size: int = 1000, overlap: int = 200):
        self.chunk_size = chunk_size
        self.overlap = overlap
        self._compiled: dict[str, list[tuple[int, re.Pattern]]] = {}
        self._splitter = RecursiveCharacterTextSplitter(
            chunk_size=chunk_size,
            chunk_overlap=overlap,
            length_function=len,
            separators=["\n\n", "\n", ". ", " ", ""],
        )

    def _patterns_for(self, category: str) -> list[tuple[int, str, re.Pattern]]:
        if category not in self._compiled:
            raw = HEADING_PATTERNS.get(category, {})
            compiled = [
                (level, kind, re.compile(pat))
                for level, pats in sorted(raw.items())
                for kind, pat in pats
            ]
            self._compiled[category] = compiled
        return self._compiled[category]

    def _match_heading(self, line: str, category: str) -> tuple[int, str, str] | None:
        """返回 (level, kind, title)；先匹配 H1 再匹配 H2"""
        if TOC_ENTRY_RE.search(line):
            return None  # 目录行（导符+页码）不是标题
        for level, kind, pat in self._patterns_for(category):
            if pat.match(line):
                return level, kind, line.strip()
        return None

    def _find_headings(self, text_pages, category: str) -> dict[int, tuple[int, str, str]]:
        """收集标题：全局行号 -> (level, title)，并做目录页过滤"""
        headings: dict[int, tuple[int, str]] = {}
        h1_count_by_page: dict[int, int] = {}
        global_idx = 0
        for page_no, page_text in text_pages:
            page_h1 = 0
            for line in page_text.splitlines():
                hit = self._match_heading(line, category)
                if hit:
                    headings[global_idx] = hit
                    if hit[0] == 1:
                        page_h1 += 1
                global_idx += 1
            h1_count_by_page[page_no] = page_h1

        # 目录页过滤：单页 H1 命中 >= 阈值 → 丢弃该页全部标题匹配
        toc_pages = {
            p for p, n in h1_count_by_page.items() if n >= TOC_PAGE_H1_THRESHOLD
        }
        if toc_pages:
            drop = []
            global_idx = 0
            for page_no, page_text in text_pages:
                for line in page_text.splitlines():
                    if page_no in toc_pages and global_idx in headings:
                        drop.append(global_idx)
                    global_idx += 1
            for idx in drop:
                del headings[idx]

        return headings

    def chunk_document(self, doc: dict) -> list[dict] | None:
        """结构感知分块。

        Args:
            doc: 含 text_pages [(page_no|None, text)], category,
                 doc_title, source_file 的文档 dict

        Returns:
            chunk dict 列表（含面包屑前缀）；标题命中 <2 时返回 None，
            由调用方回退滑窗分块。
        """
        text_pages = doc["text_pages"]
        category = doc["category"]
        headings = self._find_headings(text_pages, category)
        if len(headings) < 2:
            return None

        # Basic Texts 的 H1（CHAPTER I）不带文档名，面包屑需补 doc_title 前缀
        path_prefix = (
            doc["doc_title"] if category in ("constitution", "convention") else None
        )

        # ---- 第一遍：按标题边界收集节 ----
        segments: list[dict] = []
        cur_h1: str | None = None
        cur_h2: str | None = None  # 最近的非条款 H2（如 resolves / ARTICLE n）
        cur_clause: str | None = None  # 条款号（如 "1"），构成路径第三级
        cur_kind = "h1"
        cur_lines: list[tuple[int | None, str]] = []

        def close_segment():
            nonlocal cur_lines
            if cur_h1 is not None and cur_lines:
                segments.append({
                    "h1": cur_h1,
                    "h2": cur_h2,
                    "clause": cur_clause,
                    "kind": cur_kind,
                    "lines": cur_lines,
                })
            cur_lines = []

        global_idx = 0
        for page_no, page_text in text_pages:
            for line in page_text.splitlines():
                hit = headings.get(global_idx)
                if hit:
                    level, kind, title = hit
                    close_segment()
                    if level == 1:
                        cur_h1, cur_h2, cur_clause, cur_kind = title, None, None, "h1"
                    elif kind == "clause":
                        # 条款挂在最近的非条款 H2 之下：H1 > resolves > 1
                        cur_clause = title.split()[0]
                        cur_kind = kind
                        # 条款行 = 编号 + 首行正文，标题行本身计入正文
                        cur_lines.append((page_no, line))
                    else:
                        cur_h2, cur_clause, cur_kind = title, None, kind
                elif cur_h1 is not None:
                    cur_lines.append((page_no, line))
                global_idx += 1
        close_segment()

        # ---- 第二遍：小节合并（< MIN_SECTION_CHARS 且非语义原子的节并入相邻节）----
        merged: list[dict] = []
        pending: dict | None = None  # 首节过小时暂存，待并入下一节
        for seg in segments:
            body_len = len("\n".join(l for _, l in seg["lines"]).strip())
            if body_len < MIN_SECTION_CHARS and seg["kind"] not in ATOMIC_KINDS:
                if merged:
                    merged[-1]["lines"].extend(seg["lines"])
                else:
                    pending = seg if pending is None else {
                        "h1": seg["h1"], "h2": seg["h2"], "clause": seg["clause"],
                        "kind": seg["kind"],
                        "lines": pending["lines"] + seg["lines"],
                    }
            else:
                if pending is not None:
                    seg = {
                        "h1": seg["h1"], "h2": seg["h2"], "clause": seg["clause"],
                        "kind": seg["kind"],
                        "lines": pending["lines"] + seg["lines"],
                    }
                    pending = None
                merged.append(seg)
        if pending is not None:
            merged.append(pending)
        segments = merged

        # ---- 第三遍：超长节二次切分 + 组装 chunk ----
        chunks: list[dict] = []
        for seg in segments:
            body = "\n".join(l for _, l in seg["lines"]).strip()
            if not body:
                continue
            section_path = seg["h1"]
            if seg["h2"]:
                section_path += f" > {seg['h2']}"
            if seg["clause"]:
                section_path += f" > {seg['clause']}"
            if path_prefix:
                section_path = f"{path_prefix} > {section_path}"
            heading_level = 3 if seg["clause"] else (2 if seg["h2"] else 1)

            pieces = (
                self._splitter.split_text(body)
                if len(body) > self.chunk_size
                else [body]
            )

            # 计算子块页码：按字符偏移映射回行页码
            offsets: list[tuple[int, int | None]] = []
            pos = 0
            for page, line in seg["lines"]:
                offsets.append((pos, page))
                pos += len(line) + 1
            total = "\n".join(l for _, l in seg["lines"])

            search_from = 0
            for piece in pieces:
                idx = total.find(piece[:40], search_from)
                char_at = idx if idx >= 0 else search_from
                search_from = char_at + max(len(piece) - self.overlap, 1)
                page = offsets[0][1]
                for off, p in offsets:
                    if off <= char_at:
                        page = p
                    else:
                        break

                chunks.append({
                    "text": f"{BREADCRUMB_PREFIX}ITU PP-22 > {section_path}]\n{piece}",
                    "category": category,
                    "doc_title": doc["doc_title"],
                    "source_file": doc["source_file"],
                    "chunk_index": len(chunks),
                    "section_path": section_path,
                    "heading_level": heading_level,
                    "page": page,
                })

        return chunks or None

# ADR 0002: 采用结构感知条款切片与面包屑元数据注入

## 状态 (Status)
Implemented (已实施，2026-10-15)

## 上下文 (Context)
ITU (国际电信联盟) 官方政策文件（包含 Resolutions, Constitution, Convention, Contributions）属于严密编排的条文型长文档。
现有数据清洗处理采用固定字符数滑动窗口切分（`chunk_size=1000, overlap=200`），存在严重隐患：
1. **语义人为割裂**：决议中的具体条款（Clause/Paragraph）可能在句中被切断，造成“有前提无结论”或“有结论无主语”的检索切片。
2. **上下文迷失 (Context Disorientation)**：切片一旦离开整篇文档，LLM 无法知晓该切片属于哪个决议的哪一部分（如第几章、第几条）。

## 决策 (Decision)
升级数据解析与切分流水线为 **结构感知切片与元数据注入 (Hierarchical Section Chunking + Breadcrumb Injection)**：
1. **结构感知解析**：利用 Heading 目录层级（H1 → H2 → H3）解析文本，按条款/章节天然语义边界实施 Chunking。
2. **面包屑元数据注入 (Breadcrumb Header Injection)**：在每一个切片文本的头部自动拼装完整的层级路径前缀，例如：
   `[Context Path: ITU PP-22 > Resolution 130 (Rev. Bucharest, 2022) > Section 2: Action Plans]`
3. **Payload 结构化增强**：将 `section_path`、`heading_level` 作为独立 Metadata 字段存于 Qdrant，支持精确过滤。

## 后果 (Consequences)
- **正面影响**：
  - 检索命中切片独立包含完整的上下文路径信息，彻底解决大模型“断章取义”和幻觉问题。
  - 切片边界更符合人类法律与政策逻辑，方便在 UI 上精准锚定具体条款。
- **代价与权衡**：
  - 离线处理环节需依赖多模态/Markdown 结构解析器（如 PyMuPDF4LLM）。
  - 在切片头部增加面包屑前缀会微幅占用少量向量嵌入与 LLM Context Token 空间。

## 实施记录 (Implementation Notes, 2026-10-15)
- 落地于第 2 轮：`scripts/chunker.py`（SectionAwareChunker）+ `scripts/ingest.py` 改造。
- **真实数据修正**（与原始假设的差异，以真实 PDF 探测为准）：
  - Resolutions 条款行为 `1 to continue...`（数字+空格+小写，无点号），且每页有
    running header（大写开头，经小写 lookahead 排除）。
  - 目录页双重过滤：单页 H1 命中 ≥4 的页整页丢弃 + 目录行签名（导符 U+FFFD/点 + 结尾页码）拒绝。
  - Constitution/Convention 正文标题为独立成行（`CHAPTER I` / `ARTICLE 1`），
    目录行为 `CHAPTER I – 标题 …页码`（带破折号，天然不匹配）。
  - PDF 实际含 Constitution、Convention、General Rules 三部；按四分类契约
    General Rules 归入 convention 部分。
  - 条款行（clause）与条文（ARTICLE）为语义原子：即使不足 200 字符也不与相邻节合并。
- 配套：稳定 point ID（source_file::chunk_index::content_hash）、upsert + 孤儿清理、
  `--full-rebuild`、`manifest.json` 数据基线 + `scripts/checks/verify_baseline.py`、
  `EMBEDDING_DIMENSIONS_MAP` 维度映射与检索端模型不一致告警。
- 回退策略：标题命中 <2 的文档自动回退滑窗分块并告警（网页源走此路径）。

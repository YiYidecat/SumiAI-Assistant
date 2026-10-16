"""数据清洗与入库脚本 — 多源多格式数据处理

支持的数据源:
    1. PDF 文件（Resolutions, Constitution & Convention）
    2. HTML 网页（Contributions — 从 ITU 公开网页抓取）

处理流程:
    原始数据 → 文本提取（带页码）→ 结构感知分块（R2.1，失败回退滑窗）
    → Embedding 生成 → upsert 写入 Qdrant（稳定 ID + 孤儿清理，R2.2）
    → 输出 manifest 数据基线（R2.4）

用法:
    cd backend/pp-docs-agent
    python -m scripts.ingest                # 增量 upsert（清理孤儿 point）
    python -m scripts.ingest --full-rebuild # 删除 collection 全量重建
"""

import argparse
import hashlib
import json
import re
import sys
from datetime import datetime
from pathlib import Path

import pdfplumber
import requests
from bs4 import BeautifulSoup
from langchain_text_splitters import RecursiveCharacterTextSplitter
from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    PointIdsList,
    PointStruct,
    VectorParams,
)

# 将项目根目录添加到 Python 路径
script_dir = Path(__file__).resolve().parent
project_root = script_dir.parent
sys.path.insert(0, str(project_root))

from app.config import get_settings
from app.rag.embeddings import get_embeddings, get_embedding_dimension
from scripts.chunker import SectionAwareChunker

settings = get_settings()

# ===== 配置 =====
DATA_DIR = project_root / "data" / "raw"
PROCESSED_DIR = project_root / "data" / "processed"
CHUNK_SIZE = 1000
CHUNK_OVERLAP = 200
BATCH_SIZE = 50  # Qdrant 批量写入大小
INGEST_VERSION = "2"  # 数据基线版本（R2 结构感知切片起）

# ITU PP-22 公开网页 URLs（替代 Contributions PDF）
CONTRIBUTION_URLS = [
    {
        "url": "https://www.itu.int/en/plenipotentiary/2022/Pages/outcomes.aspx",
        "title": "PP-22 Outcomes and Achievements",
    },
    {
        "url": "https://www.itu.int/en/mediacentre/Pages/PR-2022-10-14-PP22-closes.aspx",
        "title": "PP-22 Conference Closing Press Release",
    },
    {
        "url": "https://www.itu.int/hub/2022/10/pp22-outcomes-shaping-the-future-of-itu/",
        "title": "PP-22 Outcomes: Shaping the Future of ITU",
    },
    {
        "url": "https://www.itu.int/hub/2022/09/pp22-kicks-off-in-bucharest/",
        "title": "PP-22 Kicks Off in Bucharest",
    },
    {
        "url": "https://www.itu.int/en/plenipotentiary/2022/Pages/resolutions.aspx",
        "title": "PP-22 Resolutions Overview",
    },
]


# ===== 文本提取（带页码，R2.2） =====

def extract_pdf_text(pdf_path: Path) -> list[tuple[int, str]]:
    """从 PDF 文件中提取文本，逐页返回 [(page_no(1 起), page_text)]"""
    print(f"  [PDF] 正在解析 PDF: {pdf_path.name}")
    pages: list[tuple[int, str]] = []
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages, 1):
            page_text = page.extract_text()
            if page_text:
                pages.append((i, page_text))

    total_chars = sum(len(t) for _, t in pages)
    print(f"     提取了 {len(pages)} 页，共 {total_chars} 字符")
    return pages


def extract_web_text(url: str) -> str:
    """从网页中提取正文文本"""
    print(f"  [WEB] 正在抓取网页: {url}")
    try:
        headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        }
        response = requests.get(url, headers=headers, timeout=30)
        response.raise_for_status()

        soup = BeautifulSoup(response.text, "html.parser")

        # 移除脚本和样式标签
        for tag in soup(["script", "style", "nav", "footer", "header"]):
            tag.decompose()

        # 提取正文文本
        text = soup.get_text(separator="\n", strip=True)

        # 清理多余空行
        lines = [line.strip() for line in text.split("\n") if line.strip()]
        clean_text = "\n".join(lines)

        print(f"     提取了 {len(clean_text)} 字符")
        return clean_text

    except Exception as e:
        print(f"     [WARN] 抓取失败: {e}")
        return ""


# ===== 文档分类 =====

def classify_basic_texts(text: str) -> list[tuple[str, str, int]]:
    """
    将 Basic Texts PDF 按内容拆分为 constitution 和 convention 两个分类

    Convention 起点探测策略（按优先级）：
    1. 标题页折行形式 ``CONVENTION OF\\nTHE INTERNATIONAL...``（真实 PDF 第 96 页）；
       封面/目录中的行内提及（如 "the CONVENTION OF THE INTERNATIONAL ..."）
       不会命中行锚定折行形式。
    2. 第二个 ``^CHAPTER I$`` 正文起点（Constitution 与 Convention 都有 CHAPTER I）。
    3. 行内完整标题的最后一次出现（兜底）。

    注意：PDF 实际还包含 General Rules（约 190 页起），按现有四分类契约
    （resolutions/constitution/convention/contributions）归入 convention 部分。

    Returns:
        [(category, text, start_offset), ...]
    """
    parts = []
    text_upper = text.upper()

    candidates: list[int] = []
    for m in re.finditer(r"^CONVENTION OF\s*$", text_upper, re.M):
        tail = text_upper[m.end():m.end() + 60]
        if re.match(r"\s*\n\s*THE INTERNATIONAL", tail):
            candidates.append(m.start())

    if not candidates:
        ch1_starts = [
            m.start() for m in re.finditer(r"^CHAPTER I\s*$", text_upper, re.M)
        ]
        if len(ch1_starts) >= 2:
            candidates.append(ch1_starts[1])

    if not candidates:
        for marker in ("CONVENTION OF THE INTERNATIONAL", "CONVENTION OF THE ITU"):
            pos = text_upper.rfind(marker)
            if pos > 0:
                candidates.append(pos)

    if candidates:
        convention_start = max(candidates)
        constitution_text = text[:convention_start].strip()
        convention_text = text[convention_start:].strip()

        if constitution_text:
            parts.append(("constitution", constitution_text, 0))
        if convention_text:
            parts.append(("convention", convention_text, convention_start))
    else:
        # 无法拆分时，整体标记为 constitution
        parts.append(("constitution", text, 0))
        print("     [WARN] 无法自动拆分 Constitution 和 Convention，整体标记为 constitution")

    return parts


def _page_at_offset(offsets: list[tuple[int, int]], char_idx: int) -> int | None:
    """字符偏移 → 页码（chunk 页码归属的近似映射）"""
    if not offsets:
        return None
    page = offsets[0][1]
    for off, p in offsets:
        if off <= char_idx:
            page = p
        else:
            break
    return page


# ===== 主流程 =====

def process_resolutions() -> list[dict]:
    """处理 Resolutions PDF 文件"""
    print("\n" + "=" * 60)
    print("[DIR] Phase 1: 处理 Resolutions（PP-22 决议）")
    print("=" * 60)

    resolutions_dir = DATA_DIR / "Resolutions"
    documents = []

    if not resolutions_dir.exists():
        print("  [WARN] Resolutions 目录不存在，跳过")
        return documents

    # 只处理英文版（避免重复内容）
    for pdf_file in sorted(resolutions_dir.glob("*ENGLISH*.pdf")):
        text_pages = extract_pdf_text(pdf_file)
        if text_pages:
            documents.append({
                "text_pages": text_pages,
                "category": "resolutions",
                "doc_title": "PP-22 Final Acts - Resolutions (English)",
                "source_file": pdf_file.name,
            })

    # 如果没找到英文版，处理所有 PDF
    if not documents:
        for pdf_file in sorted(resolutions_dir.glob("*.pdf")):
            text_pages = extract_pdf_text(pdf_file)
            if text_pages:
                lang = pdf_file.stem.split("-")[-1]
                documents.append({
                    "text_pages": text_pages,
                    "category": "resolutions",
                    "doc_title": f"PP-22 Final Acts - Resolutions ({lang})",
                    "source_file": pdf_file.name,
                })
            break  # 只处理第一个

    print(f"  [OK] 共处理 {len(documents)} 个 Resolutions 文档")
    return documents


def process_contributions() -> list[dict]:
    """处理 Contributions — 从 ITU 公开网页抓取"""
    print("\n" + "=" * 60)
    print("[DIR] Phase 2: 处理 Contributions（从 ITU 公开网页抓取）")
    print("=" * 60)

    documents = []

    for item in CONTRIBUTION_URLS:
        text = extract_web_text(item["url"])
        if text and len(text) > 100:  # 过滤太短的内容
            documents.append({
                "text_pages": [(None, text)],
                "category": "contributions",
                "doc_title": item["title"],
                "source_file": item["url"],
            })

    print(f"  [OK] 共处理 {len(documents)} 个 Contributions 网页")
    return documents


def _pages_for_range(
    text_pages: list[tuple[int, str]],
    offsets: list[tuple[int, int]],
    start: int,
    end: int,
) -> list[tuple[int, str]]:
    """取字符区间 [start, end) 覆盖的原始页片段（保留逐页结构供目录页过滤）"""
    result: list[tuple[int, str]] = []
    for (page_no, page_text), (off, _) in zip(text_pages, offsets):
        page_end = off + len(page_text)
        seg_start = max(start, off)
        seg_end = min(end, page_end)
        if seg_start < seg_end:
            result.append((page_no, page_text[seg_start - off:seg_end - off]))
    return result


def process_basic_texts() -> list[dict]:
    """处理 Constitution & Convention PDF"""
    print("\n" + "=" * 60)
    print("[DIR] Phase 3: 处理 Constitution & Convention")
    print("=" * 60)

    basic_texts_dir = DATA_DIR / "Constitution & Convention"
    documents = []

    if not basic_texts_dir.exists():
        print("  [WARN] Constitution & Convention 目录不存在，跳过")
        return documents

    for pdf_file in sorted(basic_texts_dir.glob("*.pdf")):
        text_pages = extract_pdf_text(pdf_file)
        if text_pages:
            full_text = "\n\n".join(t for _, t in text_pages)
            # 页码偏移表：字符偏移 → 原始页码
            offsets: list[tuple[int, int]] = []
            pos = 0
            for page_no, t in text_pages:
                offsets.append((pos, page_no))
                pos += len(t) + 2  # "\n\n"
            # 尝试拆分为 constitution 和 convention
            parts = classify_basic_texts(full_text)
            for i, (category, part_text, start_offset) in enumerate(parts):
                end_offset = parts[i + 1][2] if i + 1 < len(parts) else len(full_text)
                documents.append({
                    "text_pages": _pages_for_range(
                        text_pages, offsets, start_offset, end_offset
                    ),
                    "category": category,
                    "doc_title": f"ITU {category.title()} (2023 Edition)",
                    "source_file": pdf_file.name,
                })

    print(f"  [OK] 共处理 {len(documents)} 个 Basic Texts 文档")
    return documents


def chunk_documents(documents: list[dict]) -> list[dict]:
    """将文档切分为小块：结构感知优先，失败回退滑窗"""
    print("\n" + "=" * 60)
    print("[CUT] 文本分块")
    print("=" * 60)

    chunker = SectionAwareChunker(chunk_size=CHUNK_SIZE, overlap=CHUNK_OVERLAP)
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE,
        chunk_overlap=CHUNK_OVERLAP,
        length_function=len,
        separators=["\n\n", "\n", ". ", " ", ""],
    )

    chunks = []
    structured, fallback = 0, 0
    for doc in documents:
        section_chunks = chunker.chunk_document(doc)
        if section_chunks is not None:
            chunks.extend(section_chunks)
            structured += 1
            print(f"     [SEC] {doc['source_file']} → {len(section_chunks)} chunks（结构感知）")
        else:
            print(f"     [WARN] {doc['source_file']} 标题识别不足（<2），回退滑窗分块")
            fallback += 1
            full_text = "\n\n".join(t for _, t in doc["text_pages"])
            for i, chunk_text in enumerate(splitter.split_text(full_text)):
                chunks.append({
                    "text": chunk_text,
                    "category": doc["category"],
                    "doc_title": doc["doc_title"],
                    "source_file": doc["source_file"],
                    "chunk_index": i,
                    "section_path": None,
                    "heading_level": None,
                    "page": None,
                })

    print(f"  [STAT] {len(documents)} 个文档（结构感知 {structured} / 滑窗回退 {fallback}）"
          f" → {len(chunks)} 个文本块")
    print(f"     分块大小: {CHUNK_SIZE}, 重叠: {CHUNK_OVERLAP}")
    return chunks


def generate_embeddings(chunks: list[dict]) -> list[list[float]]:
    """为所有文本块生成 Embedding 向量"""
    print("\n" + "=" * 60)
    print("[EMB] 生成 Embedding 向量")
    print("=" * 60)

    embeddings_model = get_embeddings()

    texts = [chunk["text"] for chunk in chunks]

    # 分批生成 Embedding（避免 API 限制）
    all_embeddings = []
    for i in range(0, len(texts), BATCH_SIZE):
        batch = texts[i:i + BATCH_SIZE]
        print(f"  [...] 正在处理第 {i + 1}-{min(i + BATCH_SIZE, len(texts))} / {len(texts)} 个...")
        batch_embeddings = embeddings_model.embed_documents(batch)
        all_embeddings.extend(batch_embeddings)

    print(f"  [OK] 共生成 {len(all_embeddings)} 个向量（维度: {len(all_embeddings[0])}）")
    return all_embeddings


def compute_point_id(source_file: str, chunk_index: int, text: str) -> int:
    """稳定 point ID：源文件 + 序号 + 内容哈希（文本微调不再导致全库 ID 漂移）"""
    content_hash = hashlib.md5(text.encode()).hexdigest()[:12]
    raw = f"{source_file}::{chunk_index}::{content_hash}"
    return int(hashlib.md5(raw.encode()).hexdigest()[:16], 16) % (2**63)


def _snapshot_point_ids(client: QdrantClient, collection_name: str) -> set[int]:
    """快照 collection 现有 point id 集合（分页 scroll）"""
    ids: set[int] = set()
    offset = None
    while True:
        points, offset = client.scroll(
            collection_name=collection_name,
            limit=256,
            offset=offset,
            with_payload=False,
            with_vectors=False,
        )
        ids.update(p.id for p in points)
        if offset is None:
            break
    return ids


def upload_to_qdrant(
    chunks: list[dict],
    embeddings: list[list[float]],
    client: QdrantClient | None = None,
    full_rebuild: bool = False,
) -> None:
    """upsert 写入 Qdrant：稳定 ID + 孤儿 point 清理（增量更新）

    Args:
        chunks: 文本块列表（含 section_path/heading_level/page）
        embeddings: 对应向量
        client: 可注入测试用 client；None 时按配置创建
        full_rebuild: True 时删除 collection 全量重建
    """
    print("\n" + "=" * 60)
    print("[UP] 写入 Qdrant 向量数据库")
    print("=" * 60)

    client = client or QdrantClient(host=settings.qdrant_host, port=settings.qdrant_port)
    collection_name = settings.qdrant_collection

    # 向量维度与模型绑定（映射表优先，未知模型从实际结果推断）
    try:
        embedding_dimension = get_embedding_dimension(settings.embedding_model)
    except ValueError:
        embedding_dimension = len(embeddings[0])
        print(f"     [WARN] 未知模型 {settings.embedding_model}，维度从实际结果推断为 {embedding_dimension}")

    collections = [c.name for c in client.get_collections().collections]
    exists = collection_name in collections

    if full_rebuild and exists:
        print(f"  [DEL] --full-rebuild：删除已有 Collection: {collection_name}")
        client.delete_collection(collection_name)
        exists = False

    if not exists:
        print(f"  [BOX] 创建 Collection: {collection_name}（维度: {embedding_dimension}）")
        client.create_collection(
            collection_name=collection_name,
            vectors_config=VectorParams(
                size=embedding_dimension,
                distance=Distance.COSINE,
            ),
        )

    # 快照旧 point id（增量对比用）
    old_ids: set[int] = set()
    if exists:
        old_ids = _snapshot_point_ids(client, collection_name)

    # 构建 Points 并批量 upsert
    points = []
    for chunk, embedding in zip(chunks, embeddings):
        points.append(
            PointStruct(
                id=compute_point_id(chunk["source_file"], chunk["chunk_index"], chunk["text"]),
                vector=embedding,
                payload={
                    "text": chunk["text"],
                    "category": chunk["category"],
                    "doc_title": chunk["doc_title"],
                    "source_file": chunk["source_file"],
                    "chunk_index": chunk["chunk_index"],
                    "section_path": chunk["section_path"],
                    "heading_level": chunk["heading_level"],
                    "page": chunk["page"],
                    "embedding_model": settings.embedding_model,
                    "ingest_version": INGEST_VERSION,
                },
            )
        )

    for i in range(0, len(points), BATCH_SIZE):
        batch = points[i:i + BATCH_SIZE]
        client.upsert(collection_name=collection_name, points=batch)
        print(f"  [...] 已上传 {min(i + BATCH_SIZE, len(points))} / {len(points)} 个向量")

    # 孤儿清理：删除本次未出现的旧 point
    new_ids = {p.id for p in points}
    orphans = old_ids - new_ids
    if orphans:
        client.delete_points(
            collection_name=collection_name,
            points_selector=PointIdsList(points=list(orphans)),
        )
        print(f"  [DEL] 清理孤儿 point：{len(orphans)} 个（增量更新）")

    # 验证
    info = client.get_collection(collection_name)
    print(f"\n  [OK] Qdrant 写入完成!")
    print(f"     Collection: {collection_name}")
    print(f"     向量总数: {info.points_count}")
    print(f"     向量维度: {info.config.params.vectors.size}")


def build_manifest(chunks: list[dict]) -> list[dict]:
    """生成数据基线 manifest：按 source_file 分组，锁定 content hash"""
    by_source: dict[str, list[str]] = {}
    for chunk in chunks:
        h = hashlib.md5(chunk["text"].encode()).hexdigest()[:12]
        by_source.setdefault(chunk["source_file"], []).append(h)

    return [
        {
            "source_file": source_file,
            "chunk_count": len(hashes),
            "content_hashes": hashes,
            "ingest_version": INGEST_VERSION,
            "embedding_model": settings.embedding_model,
            "timestamp": datetime.now().isoformat(timespec="seconds"),
        }
        for source_file, hashes in by_source.items()
    ]


def write_manifest(manifest: list[dict]) -> Path:
    """manifest 落盘到 data/processed/manifest.json"""
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    path = PROCESSED_DIR / "manifest.json"
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"\n  [OK] 数据基线已写入: {path}")
    return path


def main(argv: list[str] | None = None):
    parser = argparse.ArgumentParser(description="ITU PP Documents 数据清洗与入库")
    parser.add_argument(
        "--full-rebuild",
        action="store_true",
        help="删除 collection 全量重建（换 embedding 模型或分块策略后必须使用）",
    )
    args = parser.parse_args(argv)

    print("[START] ITU PP Documents Agent — 数据清洗与入库")
    print(f"   数据目录: {DATA_DIR}")
    print(f"   Qdrant:   {settings.qdrant_host}:{settings.qdrant_port}")
    print(f"   Embedding: {settings.embedding_model}（本地）")
    if args.full_rebuild:
        print("   模式: --full-rebuild（全量重建）")

    # 1. 提取各类文档
    all_documents = []
    all_documents.extend(process_resolutions())
    all_documents.extend(process_contributions())
    all_documents.extend(process_basic_texts())

    if not all_documents:
        print("\n[ERR] 没有找到任何可处理的文档，请检查 data/raw/ 目录")
        return

    print(f"\n[STAT] 总计提取 {len(all_documents)} 个原始文档")
    for cat in ['resolutions', 'contributions', 'constitution', 'convention']:
        count = sum(1 for d in all_documents if d['category'] == cat)
        if count > 0:
            print(f"   - {cat}: {count} 个")

    # 2. 文本分块
    chunks = chunk_documents(all_documents)

    # 3. 生成 Embedding
    embeddings = generate_embeddings(chunks)

    # 4. upsert 写入 Qdrant
    upload_to_qdrant(chunks, embeddings, full_rebuild=args.full_rebuild)

    # 5. 写入数据基线 manifest（R2.4）
    write_manifest(build_manifest(chunks))

    print("\n" + "=" * 60)
    print("[DONE] 数据清洗与入库完成！")
    print("=" * 60)
    print(f"\n   可以在 Qdrant Dashboard 查看: http://localhost:6333/dashboard")


if __name__ == "__main__":
    main()

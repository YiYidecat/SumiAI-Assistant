"""数据清洗与入库脚本 — 多源多格式数据处理

支持的数据源:
    1. PDF 文件（Resolutions, Constitution & Convention）
    2. HTML 网页（Contributions — 从 ITU 公开网页抓取）

处理流程:
    原始数据 → 文本提取 → 智能分块 → Embedding 生成 → 写入 Qdrant

用法:
    cd backend/pp-docs-agent
    python -m scripts.ingest
"""

import os
import sys
import hashlib
from pathlib import Path

import pdfplumber
import requests
from bs4 import BeautifulSoup
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_openai import OpenAIEmbeddings
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, VectorParams, PointStruct

# 将项目根目录添加到 Python 路径
script_dir = Path(__file__).resolve().parent
project_root = script_dir.parent
sys.path.insert(0, str(project_root))

from app.config import get_settings

settings = get_settings()

# ===== 配置 =====
DATA_DIR = project_root / "data" / "raw"
CHUNK_SIZE = 1000
CHUNK_OVERLAP = 200
EMBEDDING_DIMENSION = 1536  # text-embedding-3-small
BATCH_SIZE = 50  # Qdrant 批量写入大小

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


# ===== 文本提取 =====

def extract_pdf_text(pdf_path: Path) -> str:
    """从 PDF 文件中提取文本"""
    print(f"  [PDF] 正在解析 PDF: {pdf_path.name}")
    text_parts = []
    with pdfplumber.open(pdf_path) as pdf:
        for i, page in enumerate(pdf.pages):
            page_text = page.extract_text()
            if page_text:
                text_parts.append(page_text)
    
    full_text = "\n\n".join(text_parts)
    print(f"     提取了 {len(text_parts)} 页，共 {len(full_text)} 字符")
    return full_text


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

def classify_basic_texts(text: str) -> list[tuple[str, str]]:
    """
    将 Basic Texts PDF 按内容拆分为 constitution 和 convention 两个分类
    
    Returns:
        [(category, text), ...]
    """
    parts = []
    
    # 尝试按章节关键词拆分
    text_upper = text.upper()
    
    # 查找 CONVENTION 部分的起始位置
    convention_markers = ["CONVENTION OF THE INTERNATIONAL", "CONVENTION OF THE ITU"]
    convention_start = -1
    for marker in convention_markers:
        pos = text_upper.find(marker)
        if pos > 0:
            convention_start = pos
            break
    
    if convention_start > 0:
        constitution_text = text[:convention_start].strip()
        convention_text = text[convention_start:].strip()
        
        if constitution_text:
            parts.append(("constitution", constitution_text))
        if convention_text:
            parts.append(("convention", convention_text))
    else:
        # 无法拆分时，整体标记为 constitution
        parts.append(("constitution", text))
        print("     [WARN] 无法自动拆分 Constitution 和 Convention，整体标记为 constitution")
    
    return parts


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
        text = extract_pdf_text(pdf_file)
        if text:
            documents.append({
                "text": text,
                "category": "resolutions",
                "doc_title": "PP-22 Final Acts - Resolutions (English)",
                "source_file": pdf_file.name,
            })
    
    # 如果没找到英文版，处理所有 PDF
    if not documents:
        for pdf_file in sorted(resolutions_dir.glob("*.pdf")):
            text = extract_pdf_text(pdf_file)
            if text:
                lang = pdf_file.stem.split("-")[-1]
                documents.append({
                    "text": text,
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
                "text": text,
                "category": "contributions",
                "doc_title": item["title"],
                "source_file": item["url"],
            })
    
    print(f"  [OK] 共处理 {len(documents)} 个 Contributions 网页")
    return documents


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
        text = extract_pdf_text(pdf_file)
        if text:
            # 尝试拆分为 constitution 和 convention
            parts = classify_basic_texts(text)
            for category, part_text in parts:
                documents.append({
                    "text": part_text,
                    "category": category,
                    "doc_title": f"ITU {category.title()} (2023 Edition)",
                    "source_file": pdf_file.name,
                })
    
    print(f"  [OK] 共处理 {len(documents)} 个 Basic Texts 文档")
    return documents


def chunk_documents(documents: list[dict]) -> list[dict]:
    """将文档切分为小块"""
    print("\n" + "=" * 60)
    print("[CUT] 文本分块")
    print("=" * 60)
    
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=CHUNK_SIZE,
        chunk_overlap=CHUNK_OVERLAP,
        length_function=len,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    
    chunks = []
    for doc in documents:
        text_chunks = splitter.split_text(doc["text"])
        for i, chunk_text in enumerate(text_chunks):
            chunks.append({
                "text": chunk_text,
                "category": doc["category"],
                "doc_title": doc["doc_title"],
                "source_file": doc["source_file"],
                "chunk_index": i,
            })
    
    print(f"  [STAT] {len(documents)} 个文档 → {len(chunks)} 个文本块")
    print(f"     分块大小: {CHUNK_SIZE}, 重叠: {CHUNK_OVERLAP}")
    return chunks


def generate_embeddings(chunks: list[dict]) -> list[list[float]]:
    """为所有文本块生成 Embedding 向量"""
    print("\n" + "=" * 60)
    print("[EMB] 生成 Embedding 向量")
    print("=" * 60)
    
    embeddings_model = OpenAIEmbeddings(
        model=settings.openai_embedding_model,
        openai_api_key=settings.openai_api_key,
    )
    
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


def upload_to_qdrant(chunks: list[dict], embeddings: list[list[float]]) -> None:
    """将数据上传到 Qdrant 向量数据库"""
    print("\n" + "=" * 60)
    print("[UP] 写入 Qdrant 向量数据库")
    print("=" * 60)
    
    client = QdrantClient(host=settings.qdrant_host, port=settings.qdrant_port)
    collection_name = settings.qdrant_collection
    
    # 检查并创建/重建 Collection
    collections = [c.name for c in client.get_collections().collections]
    if collection_name in collections:
        print(f"  [DEL] 删除已有的 Collection: {collection_name}")
        client.delete_collection(collection_name)
    
    print(f"  [BOX] 创建 Collection: {collection_name}")
    client.create_collection(
        collection_name=collection_name,
        vectors_config=VectorParams(
            size=EMBEDDING_DIMENSION,
            distance=Distance.COSINE,
        ),
    )
    
    # 构建 Points 并批量上传
    points = []
    for i, (chunk, embedding) in enumerate(zip(chunks, embeddings)):
        # 使用内容哈希作为稳定 ID
        point_id = int(hashlib.md5(chunk["text"].encode()).hexdigest()[:16], 16) % (2**63)
        
        points.append(
            PointStruct(
                id=point_id,
                vector=embedding,
                payload={
                    "text": chunk["text"],
                    "category": chunk["category"],
                    "doc_title": chunk["doc_title"],
                    "source_file": chunk["source_file"],
                    "chunk_index": chunk["chunk_index"],
                },
            )
        )
    
    # 分批上传
    for i in range(0, len(points), BATCH_SIZE):
        batch = points[i:i + BATCH_SIZE]
        client.upsert(collection_name=collection_name, points=batch)
        print(f"  [...] 已上传 {min(i + BATCH_SIZE, len(points))} / {len(points)} 个向量")
    
    # 验证
    info = client.get_collection(collection_name)
    print(f"\n  [OK] Qdrant 写入完成!")
    print(f"     Collection: {collection_name}")
    print(f"     向量总数: {info.points_count}")
    print(f"     向量维度: {info.config.params.vectors.size}")


def main():
    """主入口"""
    print("[START] ITU PP Documents Agent — 数据清洗与入库")
    print(f"   数据目录: {DATA_DIR}")
    print(f"   Qdrant:   {settings.qdrant_host}:{settings.qdrant_port}")
    print(f"   Embedding: {settings.openai_embedding_model}")
    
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
    
    # 4. 写入 Qdrant
    upload_to_qdrant(chunks, embeddings)
    
    print("\n" + "=" * 60)
    print("[DONE] 数据清洗与入库完成！")
    print("=" * 60)
    print(f"\n   可以在 Qdrant Dashboard 查看: http://localhost:6333/dashboard")


if __name__ == "__main__":
    main()

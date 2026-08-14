"""文件上传端点 — 支持 PDF/TXT 解析并按 session 存储至 Redis"""

import json
import logging
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, status
from redis.asyncio import Redis
import pdfplumber

from app.dependencies import get_current_user
from app.db.models import User
from app.config import get_settings

router = APIRouter(prefix="/pp-docs/sessions", tags=["Session Files"])
logger = logging.getLogger(__name__)
settings = get_settings()

async def get_redis() -> Redis:
    """获取 Redis 连接"""
    return Redis.from_url(settings.redis_url, decode_responses=True)

@router.post("/{session_id}/files")
async def upload_session_file(
    session_id: str,
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    """
    接收用户上传的文件 (PDF/TXT)，提取纯文本并存入 Redis。
    Redis Key 规范: session:{session_id}:files
    存储格式: JSON 数组字符串 [{"filename": ..., "content": ...}]
    """
    filename = file.filename or "uploaded_file"
    content_type = file.content_type or ""
    
    # 扩展名与格式校验
    is_pdf = filename.lower().endswith(".pdf") or "pdf" in content_type
    is_txt = filename.lower().endswith(".txt") or "text/plain" in content_type
    
    if not (is_pdf or is_txt):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="仅支持上传 PDF 或 TXT 文件",
        )
    
    extracted_text = ""
    try:
        if is_txt:
            raw_bytes = await file.read()
            extracted_text = raw_bytes.decode("utf-8", errors="ignore")
        elif is_pdf:
            # 使用 pdfplumber 解析 PDF
            file_bytes = await file.read()
            import io
            with pdfplumber.open(io.BytesIO(file_bytes)) as pdf:
                pages_text = []
                for page in pdf.pages:
                    txt = page.extract_text()
                    if txt:
                        pages_text.append(txt)
                extracted_text = "\n\n".join(pages_text)
    except Exception as e:
        logger.exception("解析文件失败: %s", filename)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"文件解析失败: {str(e)}",
        )

    if not extracted_text.strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="无法从文件中提取有效文本内容",
        )

    # 保存/追加至 Redis
    redis_key = f"session:{session_id}:files"
    r = await get_redis()
    try:
        raw_list = await r.get(redis_key)
        files_list = json.loads(raw_list) if raw_list else []
        files_list.append({
            "filename": filename,
            "content": extracted_text[:10000] # 单文件限制前10000字，避免 Token 超长
        })
        await r.set(redis_key, json.dumps(files_list, ensure_ascii=False), ex=86400) # 24h 过期
    finally:
        await r.close()

    return {"status": "success", "filename": filename, "chars_extracted": len(extracted_text)}

"""健康检查端点"""

from fastapi import APIRouter

from qdrant_client import QdrantClient
from app.config import get_settings

router = APIRouter(tags=["Health"])
settings = get_settings()


@router.get("/pp-docs/health")
async def health_check():
    """健康检查 — 验证各基础设施服务的连通性"""
    status = {
        "service": "pp-docs-agent",
        "status": "healthy",
        "components": {},
    }

    # 检查 Qdrant
    try:
        client = QdrantClient(host=settings.qdrant_host, port=settings.qdrant_port)
        collections = client.get_collections()
        status["components"]["qdrant"] = "connected"
    except Exception as e:
        status["components"]["qdrant"] = f"error: {str(e)}"
        status["status"] = "degraded"

    return status

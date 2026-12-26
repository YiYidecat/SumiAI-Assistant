"""API 路由聚合 — 将所有子路由注册到主路由器"""

from fastapi import APIRouter

from app.api.auth import router as auth_router
from app.api.chat import router as chat_router
from app.api.health import router as health_router
from app.api.files import router as files_router
from app.api.feedback import router as feedback_router

# 主路由器 — 所有子路由器挂载到这里
api_router = APIRouter()

api_router.include_router(auth_router)
api_router.include_router(chat_router)
api_router.include_router(health_router)
api_router.include_router(files_router)
api_router.include_router(feedback_router)

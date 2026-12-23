"""FastAPI 应用入口 - PP Documents Agent 微服务"""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import Settings, get_settings
from app.api.router import api_router
from app.db.database import init_db, close_db
from app.dependencies import close_redis


@asynccontextmanager
async def lifespan(app: FastAPI):
    """应用生命周期管理：启动时初始化数据库，关闭时清理资源"""
    # 启动：初始化数据库连接和表结构
    await init_db()
    print("[OK] 数据库初始化完成")
    yield
    # 关闭：清理数据库与 Redis 连接
    await close_db()
    await close_redis()
    print("[CLOSED] 数据库与 Redis 连接已关闭")


def create_app(settings: Settings | None = None) -> FastAPI:
    cfg = settings or get_settings()
    app = FastAPI(
        title="PP Documents Agent API",
        description="ITU AI 平台 - PP 文档智能问答 Agent 微服务",
        version="0.1.0",
        lifespan=lifespan,
        docs_url="/docs" if cfg.is_dev_mode else None,
        redoc_url="/redoc" if cfg.is_dev_mode else None,
        openapi_url="/openapi.json" if cfg.is_dev_mode else None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(api_router, prefix="/api/v1")
    return app


app = create_app()

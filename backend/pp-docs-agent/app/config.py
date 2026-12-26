"""应用配置 - 使用 Pydantic Settings 从环境变量加载配置"""

import warnings

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

DEFAULT_JWT_SECRET = "your-super-secret-key-change-in-production"


class Settings(BaseSettings):
    """应用全局配置，自动从 .env 文件或环境变量读取"""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",  # 兼容 .env 中遗留的旧键（如 OPENAI_API_KEY）
    )

    # Kimi（Moonshot AI，OpenAI 兼容接口）
    kimi_api_key: str = ""
    kimi_base_url: str = "https://api.moonshot.cn/v1"
    kimi_chat_model: str = "kimi-k2.6"

    # Embedding（默认本地 BGE-M3；remote 时通过私网隧道请求本地推理服务）
    embedding_model: str = "BAAI/bge-m3"
    embedding_backend: str = "local"  # local / remote（remote 与 api 等价）
    embedding_device: str = "cpu"

    # 方案三：本地推理机远程调用（Tailscale 私网 + Bearer Token）
    inference_base_url: str = ""      # 如 http://100.x.y.z:18081 或 http://100.x.y.z:18081/v1
    inference_api_key: str = ""
    inference_timeout: float = 20.0

    # PostgreSQL
    database_url: str = "postgresql+asyncpg://itu_user:itu_password@localhost:5432/itu_pp_docs"

    # Redis
    redis_url: str = "redis://localhost:6379/0"

    # Qdrant
    qdrant_host: str = "localhost"
    qdrant_port: int = 6333
    qdrant_collection: str = "pp_documents"

    # JWT
    jwt_secret_key: str = DEFAULT_JWT_SECRET
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 60

    # 多轮对话历史
    max_history_turns: int = 10
    max_message_chars: int = 4000

    # 混合检索与重排序（ADR 0001）
    hybrid_dense_top_k: int = 20        # 稠密路召回数
    hybrid_sparse_top_k: int = 20       # BM25 路召回数
    rrf_k: int = 60                     # RRF 融合平滑因子
    rerank_top_k: int = 10              # 送入 cross-encoder 精排的候选数
    final_top_k: int = 5                # 精排后送给 LLM 的文档数
    rerank_max_chars: int = 512         # 精排评分时的文本截断（CPU 推理延迟控制）
    rerank_backend: str = "local"       # local (sentence-transformers CPU) / vllm / remote / none
    rerank_model: str = "BAAI/bge-reranker-v2-m3"
    vllm_rerank_url: str = ""           # 部署环境 vLLM rerank 服务地址
    enable_query_rewrite: bool = True
    query_rewrite_timeout: float = 3.0  # 改写超时（秒），超时降级原始 query

    # 查询向量 Redis 缓存（仅缓存 embed_query，不缓存灌库 embed_documents）
    enable_embedding_cache: bool = True
    embedding_cache_ttl_seconds: int = 1800
    embedding_cache_max_query_chars: int = 256

    # 用户反馈接口限流（固定窗口，按客户端 IP）
    feedback_rate_limit_max: int = 5
    feedback_rate_limit_window_seconds: int = 600

    # 检索质量自检回路（ADR 0003）：确定性评分（精排分数阈值），零 LLM 调用
    # bge-reranker-v2-m3 logit 分布实测：相关文档 0.9+，黄金集最低 0.27，
    # 噪声 query 0.000x~0.004——0.1 两侧各有数量级级余量
    retrieval_pass_threshold: float = 0.1  # top1 精排分 >= 阈值判通过
    retrieval_max_attempts: int = 2        # 检索总次数上限（含首次）

    # LLM-as-a-Judge（ADR 0004）：judge 应与生成模型错开；
    # 留空则同 vendor 不同角色（本地仅有 Kimi API 的妥协）
    judge_model: str = ""
    judge_api_key: str = ""
    judge_base_url: str = ""

    # 运行环境（dev 之外且 debug=false 视为生产模式）
    app_env: str = "dev"
    debug: bool = False
    cors_origins: str = "http://localhost:4200"

    # Server
    host: str = "0.0.0.0"
    port: int = 8001

    # 本地推理机专用服务（scripts/local_inference_server.py）监听配置
    inference_bind_host: str = "auto"  # auto 自动取 tailscale ip -4；或指定单个 IP（禁止 0.0.0.0）
    inference_port: int = 18081

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_dev_mode(self) -> bool:
        """开发模式判定：APP_ENV=dev 或 debug=true"""
        return self.debug or self.app_env.lower() in ("dev", "development", "local")

    @model_validator(mode="after")
    def validate_jwt_secret(self) -> "Settings":
        """JWT secret 安全校验：生产模式下弱密钥直接拒绝启动（fail-fast）"""
        weak = (
            self.jwt_secret_key == DEFAULT_JWT_SECRET
            or len(self.jwt_secret_key) < 32
        )
        if weak:
            if self.is_dev_mode:
                warnings.warn(
                    "JWT_SECRET_KEY 为默认值或长度不足 32 位，仅限开发环境使用；"
                    "生产部署必须设置强随机密钥！",
                    UserWarning,
                    stacklevel=2,
                )
            else:
                raise ValueError(
                    "JWT_SECRET_KEY 为默认值或长度不足 32 位，"
                    "生产模式（APP_ENV != dev 且 debug=false）下拒绝启动"
                )
        return self


def get_settings() -> Settings:
    """获取应用配置单例"""
    return Settings()

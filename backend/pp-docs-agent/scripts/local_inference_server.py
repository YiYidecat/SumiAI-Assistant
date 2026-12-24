"""本地电脑专用推理服务（方案三）：只绑 Tailscale IP、Bearer Token 鉴权、只读模型推理

仅暴露：
- GET  /health         最小存活探针（不泄露路径或配置）
- POST /v1/embeddings  文本向量（BGE-M3，normalize_embeddings=True 与本地库一致）
- POST /v1/rerank      文档重排（CrossEncoder 分数，截断长度与本地客户端一致）

启动方式（在 backend/pp-docs-agent 目录下，或双击根目录 start-local-inference.bat）：
    .venv/Scripts/python.exe -m scripts.local_inference_server
本地回环冒烟测试（未装 Tailscale 时）：
    .venv/Scripts/python.exe -m scripts.local_inference_server --host 127.0.0.1
"""

import argparse
import asyncio
import hmac
import ipaddress
import logging
import os
import re
import secrets
import shutil
import subprocess
import time
from pathlib import Path, PureWindowsPath
from typing import Protocol

import uvicorn
from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel

from app.config import get_settings

logger = logging.getLogger("local_inference_server")

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_ENV_PATH = BACKEND_DIR / ".env"
MIN_TOKEN_LEN = 32
MAX_TEXTS_PER_REQUEST = 32
MAX_TEXT_CHARS = 8192
MAX_RERANK_DOCS = 40
MAX_QUERY_CHARS = 8192
TAILSCALE_CGNAT_NET = ipaddress.ip_network("100.64.0.0/10")


class TextEmbedder(Protocol):
    def encode(self, texts: list[str]) -> list[list[float]]: ...


class DocReranker(Protocol):
    def score(self, query: str, docs: list[str]) -> list[float]: ...


class EmbeddingRequest(BaseModel):
    input: str | list[str]
    model: str | None = None


class RerankRequest(BaseModel):
    query: str
    documents: list[str]
    model: str | None = None


def ensure_inference_api_key(env_path: str | Path = DEFAULT_ENV_PATH) -> str:
    """确保 .env 中有 >=32 位的 INFERENCE_API_KEY；没有则生成 64 位随机 hex（不打印明文）"""
    path = Path(env_path)
    lines: list[str] = []
    if path.exists():
        content = path.read_text(encoding="utf-8")
        lines = content.splitlines(keepends=True)

    key_prefix = "INFERENCE_API_KEY="
    existing_index: int | None = None
    for idx, line in enumerate(lines):
        stripped = line.strip()
        if stripped.startswith("#") or not stripped.startswith(key_prefix):
            continue
        existing_index = idx
        value = stripped[len(key_prefix) :].strip().strip('"').strip("'")
        if len(value) >= MIN_TOKEN_LEN and "your-" not in value and "change" not in value.lower():
            return value

    token = secrets.token_hex(32)
    newline = "\n"
    new_line = f"{key_prefix}{token}{newline}"
    if existing_index is not None:
        if not lines[existing_index].endswith(("\n", "\r")) and existing_index < len(lines) - 1:
            lines[existing_index] += newline
        lines[existing_index] = new_line
    else:
        if lines and not lines[-1].endswith(("\n", "\r")):
            lines[-1] += newline
        lines.append(new_line)

    tmp_path = path.with_name(f"{path.name}.tmp-{os.getpid()}")
    tmp_path.write_text("".join(lines), encoding="utf-8")
    os.replace(tmp_path, path)
    return token


def _cli_path_from_service_config(sc_output: str) -> str | None:
    m = re.search(r"BINARY_PATH_NAME\s*:\s*(.+)", sc_output)
    if not m:
        return None
    raw = m.group(1).strip().strip('"').split('"')[0]
    # sc.exe 输出恒为 Windows 路径：用 PureWindowsPath 保证在 Linux CI 上也能正确解析反斜杠
    exe = PureWindowsPath(raw)
    if exe.name.lower() == "tailscaled.exe":
        return str(exe.with_name("tailscale.exe"))
    return raw if Path(raw).exists() else None


def _find_tailscale_cli() -> str:
    found = shutil.which("tailscale")
    if found:
        return found
    for env_key in ("ProgramFiles", "ProgramFiles(x86)"):
        base = os.environ.get(env_key)
        if base:
            candidate = Path(base) / "Tailscale" / "tailscale.exe"
            if candidate.exists():
                return str(candidate)
    if os.name == "nt":
        try:
            proc = subprocess.run(
                ["sc.exe", "qc", "Tailscale"],
                capture_output=True,
                timeout=10,
                check=False,
            )
            raw_out = proc.stdout or b""
            text_out = (
                raw_out.decode("mbcs", errors="ignore")
                if isinstance(raw_out, bytes) and os.name == "nt"
                else raw_out.decode("utf-8", errors="ignore")
                if isinstance(raw_out, bytes)
                else str(raw_out)
            )
            candidate = _cli_path_from_service_config(text_out)
            if candidate and Path(candidate).exists():
                return candidate
        except Exception:
            logger.debug("sc.exe lookup for Tailscale failed", exc_info=True)
    raise RuntimeError("未找到 tailscale CLI，请确认 Tailscale 客户端已安装并已连接登录")


def resolve_bind_host(host: str) -> str:
    """解析监听地址：禁止通配地址；auto 自动取 tailscale ip -4 并校验属于 Tailscale 网段"""
    cleaned = (host or "").strip()
    if cleaned in ("0.0.0.0", "::", "*"):
        raise ValueError("安全限制：禁止监听 0.0.0.0 / :: 通配地址，只允许绑定 Tailscale IP 或 127.0.0.1")
    if cleaned and cleaned.lower() != "auto":
        ipaddress.ip_address(cleaned)
        return cleaned

    cli = _find_tailscale_cli()
    try:
        proc = subprocess.run(
            [cli, "ip", "-4"], capture_output=True, text=True, timeout=10, check=True
        )
    except Exception as e:
        raise RuntimeError(
            "获取 Tailscale IPv4 失败：请先打开 Tailscale 客户端并用账号完成登录连接"
        ) from e
    candidates = [line.strip() for line in proc.stdout.splitlines() if line.strip()]
    for item in candidates:
        ip = ipaddress.ip_address(item)
        if ip in TAILSCALE_CGNAT_NET:
            return str(ip)
    raise RuntimeError("tailscale ip -4 未返回 100.64.0.0/10 网段的地址，请检查 Tailscale 连接状态")


def create_inference_app(
    token: str,
    embedder: TextEmbedder,
    reranker: DocReranker,
    max_doc_chars: int = 512,
) -> FastAPI:
    if len(token or "") < MIN_TOKEN_LEN:
        raise ValueError(f"INFERENCE_API_KEY 必须至少 {MIN_TOKEN_LEN} 位")

    app = FastAPI(
        title="Local Model Inference",
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    semaphore = asyncio.Semaphore(1)

    async def verify_bearer(authorization: str | None = Header(default=None)) -> None:
        expected = f"Bearer {token}"
        if not authorization or not hmac.compare_digest(
            authorization.encode("utf-8"), expected.encode("utf-8")
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid or missing bearer token",
                headers={"WWW-Authenticate": "Bearer"},
            )

    @app.get("/health")
    async def health() -> dict:
        return {"status": "ok"}

    @app.post("/v1/embeddings", dependencies=[Depends(verify_bearer)])
    async def embeddings(req: EmbeddingRequest) -> dict:
        texts = [req.input] if isinstance(req.input, str) else list(req.input)
        if not texts:
            raise HTTPException(status_code=400, detail="input must not be empty")
        if len(texts) > MAX_TEXTS_PER_REQUEST:
            raise HTTPException(
                status_code=400, detail=f"too many texts (max {MAX_TEXTS_PER_REQUEST})"
            )
        if any(not t.strip() for t in texts):
            raise HTTPException(status_code=400, detail="input text must not be blank")
        if any(len(t) > MAX_TEXT_CHARS for t in texts):
            raise HTTPException(
                status_code=400, detail=f"text too long (max {MAX_TEXT_CHARS} chars)"
            )
        try:
            async with semaphore:
                vectors = await asyncio.to_thread(embedder.encode, texts)
        except Exception:
            logger.exception("embedding inference failed")
            raise HTTPException(status_code=503, detail="Embedding inference failed")

        return {
            "object": "list",
            "model": req.model or "bge-m3",
            "data": [
                {"object": "embedding", "index": i, "embedding": list(v)}
                for i, v in enumerate(vectors)
            ],
        }

    @app.post("/v1/rerank", dependencies=[Depends(verify_bearer)])
    async def rerank(req: RerankRequest) -> dict:
        if not req.query.strip():
            raise HTTPException(status_code=400, detail="query must not be blank")
        if len(req.query) > MAX_QUERY_CHARS:
            raise HTTPException(status_code=400, detail="query too long")
        if not req.documents or len(req.documents) > MAX_RERANK_DOCS:
            raise HTTPException(
                status_code=400, detail=f"documents count must be 1..{MAX_RERANK_DOCS}"
            )
        docs = [d[:max_doc_chars] for d in req.documents]
        try:
            async with semaphore:
                scores = await asyncio.to_thread(reranker.score, req.query, docs)
        except Exception:
            logger.exception("rerank inference failed")
            raise HTTPException(status_code=503, detail="Rerank inference failed")

        return {
            "results": [
                {"index": i, "relevance_score": float(s)} for i, s in enumerate(scores)
            ]
        }

    return app


class _SentenceTransformerEmbedder:
    def __init__(self, model_path: str, device: str = "cpu"):
        from sentence_transformers import SentenceTransformer

        self._model = SentenceTransformer(model_path, device=device, local_files_only=True)

    def encode(self, texts: list[str]) -> list[list[float]]:
        arr = self._model.encode(
            list(texts), normalize_embeddings=True, batch_size=16
        )
        return arr.tolist()


class _CrossEncoderReranker:
    def __init__(self, model_path: str, device: str = "cpu"):
        from sentence_transformers import CrossEncoder

        self._model = CrossEncoder(model_path, device=device, local_files_only=True)

    def score(self, query: str, docs: list[str]) -> list[float]:
        pairs = [(query, d) for d in docs]
        return [float(s) for s in self._model.predict(pairs)]


def main() -> None:
    parser = argparse.ArgumentParser(description="Local Tailscale-bound model inference server")
    parser.add_argument("--host", default=None, help="覆盖监听 IP（禁止 0.0.0.0；测试可用 127.0.0.1）")
    parser.add_argument("--port", type=int, default=None, help="覆盖监听端口")
    parser.add_argument("--skip-reranker", action="store_true", help="仅加载向量模型（省内存）")
    args = parser.parse_args()

    os.environ.setdefault("HF_HUB_OFFLINE", "1")
    os.environ.setdefault("TRANSFORMERS_OFFLINE", "1")
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    token = ensure_inference_api_key(DEFAULT_ENV_PATH)
    s = get_settings()
    bind_host = resolve_bind_host(args.host if args.host is not None else s.inference_bind_host)
    port = args.port if args.port is not None else s.inference_port

    emb_path = BACKEND_DIR / "models" / "bge-m3"
    emb_model = str(emb_path) if emb_path.is_dir() else s.embedding_model
    rr_path = BACKEND_DIR / "models" / "bge-reranker-v2-m3"
    rr_model = str(rr_path) if rr_path.is_dir() else s.rerank_model

    print(f"[1/3] Loading embedding model from {emb_model} ...", flush=True)
    t0 = time.time()
    embedder = _SentenceTransformerEmbedder(emb_model, device=s.embedding_device)

    reranker: DocReranker
    if args.skip_reranker:
        class _DisabledReranker:
            def score(self, query: str, docs: list[str]) -> list[float]:
                raise RuntimeError("reranker disabled (--skip-reranker)")

        reranker = _DisabledReranker()
    else:
        print(f"[2/3] Loading reranker model from {rr_model} ...", flush=True)
        reranker = _CrossEncoderReranker(rr_model, device=s.embedding_device)

    print("[3/3] Warming up models (running a sample inference) ...", flush=True)
    _ = embedder.encode(["warmup query for model loading"])
    if not args.skip_reranker:
        _ = reranker.score("warmup query", ["warmup document"])

    app = create_inference_app(
        token=token, embedder=embedder, reranker=reranker, max_doc_chars=s.rerank_max_chars
    )
    print(
        f"[OK] Ready in {time.time() - t0:.1f}s. Listening on http://{bind_host}:{port} "
        f"(Tailscale/loopback only, Bearer token required; /health open)",
        flush=True,
    )
    uvicorn.run(app, host=bind_host, port=port, log_level="info", reload=False)


if __name__ == "__main__":
    main()

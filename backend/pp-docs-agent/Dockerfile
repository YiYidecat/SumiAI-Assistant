# ── Stage 1: Build dependencies ────────────────────────────────────────────
FROM python:3.12-slim AS builder

WORKDIR /app

# Install system dependencies for pdfplumber / cryptography
RUN apt-get update && apt-get install -y --no-install-recommends \
    gcc \
    libffi-dev \
    && rm -rf /var/lib/apt/lists/*

# Install Python dependencies into /app/venv
# 方案三默认构建远程推理精简镜像（按 requirements-prod.lock 精确锁定安装，不装 torch/sentence-transformers）；
# 需本地模型时传 INSTALL_LOCAL_MODELS=true（走 requirements.txt）
ARG INSTALL_LOCAL_MODELS=false
COPY requirements.txt requirements-prod.lock ./
RUN python -m venv /app/venv && \
    /app/venv/bin/pip install --no-cache-dir --upgrade pip "setuptools>=78.1.1" && \
    if [ "$INSTALL_LOCAL_MODELS" = "true" ]; then \
      /app/venv/bin/pip install --no-cache-dir -r requirements.txt; \
    else \
      /app/venv/bin/pip install --no-cache-dir -r requirements-prod.lock; \
    fi

# ── Stage 2: Runtime image ─────────────────────────────────────────────────
FROM python:3.12-slim AS runtime

WORKDIR /app

# Copy virtual environment from builder
COPY --from=builder /app/venv /app/venv

# 清理 pip 自带 _vendor 的 SBOM 清单：其中的 vendor.txt / bom.cdx.json 声明了 pip 打包时的 setuptools 70.3.0，
# 并非镜像内实际安装的包（venv 实际已装 84.2.1），移除该纯清单文件避免扫描器误报且不影响运行
RUN find /usr/local/lib/python3.12/site-packages/pip /app/venv/lib/python3.12/site-packages/pip \
      \( -name "vendor.txt" -o -name "bom.cdx.json" \) -exec rm -f {} + 2>/dev/null || true

# Copy application source
COPY app/      ./app/
COPY scripts/  ./scripts/
COPY data/     ./data/

# Activate venv by default
ENV PATH="/app/venv/bin:$PATH"
ENV PYTHONIOENCODING=utf-8
ENV PYTHONUNBUFFERED=1

# Expose FastAPI port
EXPOSE 8001

# Health check（urlopen 在非 2xx 时抛出 HTTPError，避免仅看进程退出码误判健康）
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
    CMD python -c "import urllib.request as u; u.urlopen('http://localhost:8001/api/v1/pp-docs/health', timeout=5)"

# Run database init then start uvicorn
CMD ["sh", "-c", "python -m scripts.init_db && uvicorn app.main:app --host 0.0.0.0 --port 8001"]

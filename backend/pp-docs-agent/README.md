# PP Documents Agent - ITU AI Platform Backend

> ITU AI 平台后端微服务 - PP 文档智能问答 Agent

基于 LangGraph 的 RAG（检索增强生成）智能问答系统，专为 ITU PP 大会文档设计。支持文档上传、自动解析、语义检索和多轮对话问答。

---

## 技术栈

| 层级 | 技术 |
|------|------|
| Web 框架 | FastAPI |
| AI 编排 | LangGraph + LangChain |
| LLM | OpenAI GPT-4o-mini |
| 向量数据库 | Qdrant |
| 关系数据库 | PostgreSQL 16 (asyncpg) |
| ORM | SQLAlchemy 2.0 (async) |
| 缓存/检查点 | Redis 7 |
| 认证 | JWT (python-jose) |
| 文档解析 | pdfplumber / BeautifulSoup4 |

---

## 快速开始

### 1. 启动基础设施服务

```bash
# 在项目根目录下启动 Qdrant、PostgreSQL、Redis
docker compose up -d
```

### 2. 安装 Python 依赖

```bash
cd backend/pp-docs-agent

# 创建虚拟环境（推荐）
python -m venv .venv
# Windows
.venv\Scripts\activate
# Linux/macOS
source .venv/bin/activate

# 安装依赖
pip install -r requirements.txt
```

### 3. 配置环境变量

```bash
# 复制环境变量模板
cp .env.example .env

# 编辑 .env 文件，填入你的 OpenAI API Key 等配置
```

### 4. 初始化数据库

```bash
# 运行数据库迁移
alembic upgrade head
```

### 5. 启动服务

```bash
uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload

or

cd C:\Workspace\PP26\backend\pp-docs-agent
$env:PYTHONIOENCODING='utf-8'
.\venv\Scripts\python.exe -m uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload

```

---

## API 文档

启动服务后，访问自动生成的交互式 API 文档：

- **Swagger UI**: [http://localhost:8001/docs](http://localhost:8001/docs)
- **ReDoc**: [http://localhost:8001/redoc](http://localhost:8001/redoc)

---

## 项目结构

```
backend/pp-docs-agent/
├── app/
│   ├── main.py                 # FastAPI 应用入口
│   ├── config.py               # Pydantic Settings 配置
│   ├── api/
│   │   └── v1/
│   │       ├── chat.py         # 对话问答接口
│   │       ├── documents.py    # 文档上传/管理接口
│   │       └── auth.py         # 认证接口
│   ├── models/
│   │   ├── document.py         # 文档 ORM 模型
│   │   └── user.py             # 用户 ORM 模型
│   ├── schemas/
│   │   ├── chat.py             # 对话请求/响应 Schema
│   │   └── document.py         # 文档请求/响应 Schema
│   ├── services/
│   │   ├── ingestion.py        # 文档解析与向量化服务
│   │   └── retrieval.py        # 语义检索服务
│   ├── agent/
│   │   ├── graph.py            # LangGraph 工作流定义
│   │   ├── nodes.py            # 图节点（检索、生成、路由）
│   │   └── state.py            # Agent 状态定义
│   └── db/
│       ├── session.py          # 异步数据库会话
│       └── base.py             # SQLAlchemy Base
├── alembic/                    # 数据库迁移
├── tests/                      # 测试
├── requirements.txt
├── .env.example
└── README.md
```


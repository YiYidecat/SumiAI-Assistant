# ITU AI Platform — PP26 (前后端一体化与 Agent 工作空间)

> **ITU 全权代表大会（PP-22）文档智能助手与 AI 协作平台**  
> 本项目包含 **前端 (Angular 18 / Carbon Components / Tailwind CSS)** 与 **后端微服务 (FastAPI / LangGraph / Qdrant / PostgreSQL / Redis)**，支持多会话问答、SSE 流式响应、RAG 引用文献卡片溯源、在线文档编辑与翻译打磨。

---

## 📌 最新工程进展与架构演进 (Recent Progress & ADRs)

1. **RAG 引用文献卡片溯源业务 (Frontend & SSE Stream)**：
   - 智能识别用户提问是否触发向量检索。当触发 RAG 时，在回答生成结束时，答复下方动态渲染 **References & Cited Documents** 卡片。
   - 包含决议全称、文档分类徽章（Resolutions / Constitution 等）、源文件名及精确相似度匹配百分比（如 `92% match`）。
2. **TDD 测试驱动开发与缺陷修复**：
   - 建立了全套单元与集成测试脚本（保留于 `backend/pp-docs-agent/tests/`），包含 21 项测试用例全部 **100% 绿灯通过**。
   - 修复了 `generate_rag_node` 在遇到包含 `{...}`（如代码/JSON）时抛出 `KeyError` 崩溃的重大隐患。
   - 实现了 `router_node` 大模型决策正则提取与安全降级解析。
3. **沉淀企业级 RAG Agent 4 大架构决策 (ADR 0001–0004)**：
   - [ADR 0001: 混合检索与重排序](file:///c:/Workspace/PP26/backend/pp-docs-agent/docs/adr/0001-hybrid-search-and-reranking.md)（Dense + BM25 RRF 融合 + BGE-Reranker）
   - [ADR 0002: 结构感知条款切片与面包屑元数据注入](file:///c:/Workspace/PP26/backend/pp-docs-agent/docs/adr/0002-structured-chunking-and-breadcrumbs.md)（解决大模型断章取义）
   - [ADR 0003: LangGraph 工作流引导的 ToolCalling Agent 复合架构](file:///c:/Workspace/PP26/backend/pp-docs-agent/docs/adr/0003-workflow-guided-tool-calling-agent.md)
   - [ADR 0004: Ragas 自动化质量评估套件与黄金数据集](file:///c:/Workspace/PP26/backend/pp-docs-agent/docs/adr/0004-rag-evaluation-with-ragas-and-golden-dataset.md)

---

## 🛠️ 项目目录架构全景 (Repository Structure)

```text
PP26/
├── clean_project.ps1               # 跨机打包迁移前自动清理脚本
├── docker-compose.yml              # 基础设施（PostgreSQL 16, Redis 7, Qdrant）
├── package.json                    # 前端依赖配置
├── angular.json                    # Angular 18 编译配置
├── proxy.conf.json                 # Angular 本地开发反向代理配置
├── src/                            # 前端源代码 (Angular 18 Standalone)
│   ├── app/
│   │   ├── components/pages/      # 页面组件（chat-conversation, translate, editing-tool 等）
│   │   ├── models/                # 领域数据实体（ChatSession, ChatMessage, SourceDocument）
│   │   └── services/              # API 服务层（chat-real-api.service.ts, auth.service.ts）
├── backend/pp-docs-agent/          # 后端 FastAPI + LangGraph 微服务
│   ├── app/
│   │   ├── agent/                 # LangGraph Agent 核心 (graph.py, nodes.py, state.py)
│   │   ├── api/                   # REST & SSE 接口 (chat.py, auth.py, files.py)
│   │   ├── db/                    # 关系数据库持久层 (PostgreSQL ORM & CRUD)
│   │   ├── rag/                   # 检索增强生成 (retriever.py, embeddings.py, prompts.py)
│   │   └── schemas/               # Pydantic DTO 数据契约 (chat.py, auth.py)
│   ├── docs/adr/                  # 4 大企业级架构决策记录 (ADR 0001–0004)
│   ├── tests/                     # TDD 单元测试套件 (21 passed tests)
│   ├── scripts/                   # 初始化与 PDF 数据清洗向量入库脚本
│   └── requirements.txt           # 后端 Python 依赖清单
└── PP2026-test/                    # E2E Playwright 自动化测试脚本与测试报告
```

---

## 📦 跨机打包迁移与新电脑部署全流程指南 (Migration & Deployment Guide)

当准备将本项目打包迁移到新电脑（Target PC）继续开发或部署时，请严格按照以下步骤操作：

### 阶段一：源电脑打包准备 (Packaging)
1. 在源电脑运行打包清理脚本 `clean_project.ps1`，彻底清理非移植二进制依赖（`node_modules`、`venv`、`dist`、`.angular`、`__pycache__` 等）：
   ```powershell
   .\clean_project.ps1
   ```
2. 将整套 `PP26` 项目文件夹打成 `.zip` 压缩包并复制到新电脑。

---

### 阶段二：新电脑基础设施与环境准备 (Deployment on New PC)

#### 1. 必备软件环境
- **Node.js**: `>= 18.0.0`
- **Python**: `>= 3.10`（推荐 3.14）
- **Docker Desktop**: 用于运行 PostgreSQL、Redis、Qdrant 数据库服务

#### 2. 启动 Docker 数据库基础设施
在新电脑解压 `PP26.zip` 后打开终端，进入项目根目录：
```bash
docker compose up -d
```
*这会自动启动 `itu-postgres` (端口 5432)、`itu-redis` (端口 6379) 和 `itu-qdrant` (端口 6333/6334)。*

---

### 阶段三：后端服务部署 (Backend Setup)

```bash
cd backend/pp-docs-agent

# 1. 创建全新的 Python 虚拟环境
python -m venv venv

# 2. 激活虚拟环境 (Windows PowerShell)
.\venv\Scripts\activate
# (Linux/macOS: source venv/bin/activate)

# 3. 安装依赖库
pip install -r requirements.txt

# 4. 配置环境变量
# 复制并配置 .env 文件，填入你的 OPENAI_API_KEY
cp .env.example .env

# 5. 初始化 PostgreSQL 数据库表
python -m scripts.init_db

# 6. (可选) 运行测试验证环境
python -m pytest tests/ -v

# 7. 启动 FastAPI 后端服务 (端口 8001)
python -m uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```

---

### 阶段四：前端服务部署 (Frontend Setup)

打开新的终端窗口，进入项目根目录：
```bash
# 1. 安装前端 npm 依赖
npm install

# 2. 启动前端开发服务器 (端口 4200)
npm start
# 或 ng serve
```

访问网页 **[http://localhost:4200](http://localhost:4200)** 即可开始使用！

---

## 🔮 后续待完善与改进方向 (Future Roadmap)

1. **落地实施 4 大 ADR 方案**：
   - **ADR 0001**：在 `app/rag/retriever.py` 中引入 BM25 稀疏检索与 `bge-reranker` 交叉注意力重排序模型。
   - **ADR 0002**：在 `scripts/ingest.py` 中实现结构感知切片与 `[Context Path: ...]` 面包屑前缀注入。
   - **ADR 0003**：在 `app/agent/graph.py` 中将路由节点重构为具名 `ToolCalling` 节点。
   - **ADR 0004**：使用 `Ragas` 评测框架与黄金数据集（50 组问答）进行召回率与准确率打分。
2. **双 Token 认证安全升级**：
   - 引入 Access Token (60分钟) + Refresh Token (7天) 旋转刷新策略。
3. **容器化 Docker 编排打包**：
   - 完善 `Dockerfile` 实现后端 FastAPI 与前端 Angular 的全量 Docker 容器化构建与发布。

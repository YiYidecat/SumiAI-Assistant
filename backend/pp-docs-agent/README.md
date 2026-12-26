# PP Documents Agent — ITU AI Platform Backend

> **ITU 全权代表大会（PP-22）文档智能问答 Agent 后端微服务**

基于 **FastAPI + LangGraph + Qdrant + PostgreSQL + Redis** 构建的混合 RAG（检索增强生成）系统。提供用户认证鉴权、多会话历史持久化、文档在线上传解析缓存、SSE 实时流式响应与 RAG 引用文献溯源。

---

## 📌 技术栈与组件

| 层级 | 技术 / 库 | 说明 |
| :--- | :--- | :--- |
| **运行环境** | Python 3.10+ / 3.14, Uvicorn | 高性能 Async ASGI Web 服务 |
| **Web 框架** | FastAPI (≥0.115.0) | OpenAPI 交互文档、Pydantic DTO 校验、CORS |
| **认证与安全** | PyJWT (≥2.9.0), bcrypt | Bearer JWT 令牌验证、密码 Salt 哈希 |
| **关系数据库** | PostgreSQL 16 + SQLAlchemy 2.0 (asyncpg) | 异步 ORM 操作，UUID 主键，`selectinload` 预防懒加载崩溃 |
| **向量数据库** | Qdrant (qdrant-client ≥1.12.0) | 向量相似度搜索 (`query_points` API) |
| **会话与缓存** | Redis 7 (redis-py ≥5.0) | 会话文件缓存 (`session:{id}:files`) 与 TTL 管理 |
| **AI / Agent 编排** | LangChain (≥0.3.0) & LangGraph (≥0.4.0) | StateGraph 工作流编排、LLM 节点控制 |
| **LLM** | Kimi（Moonshot AI，OpenAI 兼容接口） | 默认 `kimi-k2.6`，经 `base_url` 接入 |
| **Embedding** | sentence-transformers / BAAI/bge-m3 | 本地推理（Moonshot 无 Embedding API），数据不出网 |
| **文档解析** | pdfplumber | PDF 纯文本提取与解析 |

---

## 🛠️ 后端文件目录架构

```text
backend/pp-docs-agent/
├── app/
│   ├── main.py                 # FastAPI 应用入口与中间件注册
│   ├── config.py               # Pydantic BaseSettings 环境变量加载单例
│   ├── dependencies.py         # Request 依赖注入 (get_db, get_current_user)
│   ├── agent/                  # LangGraph Agent 推理引擎
│   │   ├── state.py            # AgentState TypedDict 定义（显式状态治理：route_decision/retrieval_attempts/retrieval_grade）
│   │   ├── grader.py           # 检索质量确定性评分器（精排分数阈值，R5 自检回路）
│   │   ├── nodes.py            # 节点函数 (router/retrieve/grade_retrieval/generate_rag/generate_direct)
│   │   └── graph.py            # StateGraph 状态图编译单例（含 Retrieve→Grade→重试回路）
│   ├── api/                    # REST 与 SSE 路由端点
│   │   ├── router.py           # 路由汇总入口
│   │   ├── auth.py             # /auth/register, /auth/login, /auth/me
│   │   ├── chat.py             # /pp-docs/sessions (CRUD 及 /stream SSE 流)
│   │   ├── files.py            # /pp-docs/sessions/{id}/files 文件上传解析与 Redis 缓存
│   │   └── health.py           # /health 系统健康度检查
│   ├── auth/                   # 认证鉴权核心逻辑
│   │   ├── jwt_handler.py      # PyJWT 编码与解码
│   │   ├── password.py         # bcrypt 密码校验与哈希
│   │   └── schemas.py          # 认证 DTOs
│   ├── db/                     # 关系数据库持久化
│   │   ├── database.py         # SQLAlchemy 异步 Engine 与 Session Maker
│   │   ├── models.py           # User, ChatSession, Message 模型
│   │   └── crud.py             # 异步 CRUD 查询 (create_session, get_session, create_message)
│   ├── rag/                    # 检索增强生成层
│   │   ├── embeddings.py       # 本地 BGE-M3 Embeddings（sentence-transformers 单例）
│   │   ├── retriever.py        # Qdrant 向量检索器 (支持 category 过滤)
│   │   └── prompts.py          # 系统提示词模板 (Router, RAG, Direct)
│   └── schemas/                # Pydantic DTO 数据契约
│       ├── chat.py             # ChatRequest, StreamChunk, SourceDocument
│       └── common.py           # Standard SuccessResponse
├── docs/adr/                   # 4 大企业级架构决策记录 (ADR 0001–0004)
├── benchmarks/                 # 评测脚本目录 (R4/R5 使用)
├── tests/                      # Pytest 单元与行为测试套件 (R5 收尾时 169 passed)
│   ├── test_agent_nodes.py     # Agent 节点、Prompt 花括号防崩溃、Router 正则提取
│   ├── test_retrieval_loop.py  # 检索自检回路：重试/上限/fail-open/direct 路由回归（8）
│   ├── test_grader.py          # 检索质量评分器规则（10）
│   ├── test_chat_history.py    # 多轮历史组装、Redis 降级、JWT 密钥校验
│   ├── test_chat_sources.py    # RAG 引用源序列化、去重、SSE 显式 state 通道流式
│   ├── test_retriever.py       # Qdrant 检索与分类过滤
│   ├── test_chunker.py         # 结构感知分块器（14）
│   ├── test_ingest_ids.py      # 稳定 ID / 增量 upsert / 孤儿清理（15）
│   ├── test_baseline.py        # manifest 数据基线校验（8）
│   └── test_embedding_dimension.py # 维度映射与推断（9）
├── scripts/
│   ├── ingest.py               # 离线 PDF 向量提取入库脚本（结构感知，支持 --full-rebuild）
│   ├── chunker.py              # SectionAwareChunker 结构感知分块器（ADR 0002）
│   ├── init_db.py              # PostgreSQL 建表脚本
│   └── checks/
│       └── verify_baseline.py  # corpus–index 对齐检查（漂移 exit 1）
├── data/processed/manifest.json# 数据基线（chunk 快照 + ingest_version）
├── requirements.txt            # Python 依赖包配置
└── README.md                   # 本说明文档
```

---

## 🚀 快速启动与迁移部署指南

### 1. 启动 Docker 基础设施
基础设施容器（旧 compose 项目 `pp26` 创建）直接启动已存在的容器即可：
```bash
docker start itu-qdrant itu-postgres itu-redis
```
> 勿 `docker compose up`（不带服务名会尝试构建 backend 镜像并因拉不到
> python:3.12-slim 失败；新 compose 项目与旧容器撞名）。详见根目录 HANDOFF §2。

### 2. 创建 Python 虚拟环境并安装依赖
```bash
cd backend/pp-docs-agent

# 创建虚拟环境
python -m venv venv

# 激活虚拟环境 (Windows PowerShell)
.\.venv\Scripts\activate
# (Linux/macOS: source venv/bin/activate)

# 本地完整开发（含本地 BGE-M3 / sentence-transformers）
pip install -r requirements.txt
# 生产精简环境 / 无 torch 快速测试环境（精确锁定版本，不含 torch）
# pip install -r requirements-prod.lock
```

### 3. 配置环境变量 `.env`
复制配置模板并填入你的 Kimi（Moonshot）API Key 及数据库连接串：
```bash
cp .env.example .env
```
> LLM 已切换为 Kimi（`KIMI_API_KEY`）；Embedding 为本地 BGE-M3，首次运行需下载模型（约 2GB），
> 国内网络建议先设置 `HF_ENDPOINT=https://hf-mirror.com`。
> 注意：Embedding 模型变更后必须删除旧 Qdrant collection 并重新执行 `python -m scripts.ingest`。

### 4. 初始化数据库
```bash
python -m scripts.init_db
```

### 5. 执行 TDD 测试用例 (回归测试)
运行自动化测试套件确保所有节点正常运行（未安装 `sentence_transformers`/torch 时 `tests/conftest.py` 自动提供轻量 stub）：
```bash
python -m pytest tests/ -q
```

### 5.1 用户反馈与查询向量缓存
- `POST /api/v1/feedback`：侧边栏反馈入库（`feedback` 表，`init_db` 自动创建），支持可选 JWT（游客也可提交），Redis 固定窗口限流（默认每 IP 每 10 分钟 5 次，429）。站长查看反馈：
  `docker exec pp26-postgres psql -U $POSTGRES_USER -d $POSTGRES_DB -c "SELECT created_at, user_id, tags, text, page FROM feedback ORDER BY created_at DESC LIMIT 20;"`
- 查询向量缓存：`EMBEDDING_CACHE_TTL_SECONDS`（默认 1800s）、`ENABLE_EMBEDDING_CACHE`（默认 true），仅缓存 `embed_query` 且异常自动降级。
- 生产备份、恢复演练、监控与 UptimeRobot 一键开通见根目录 `README.md` 第 7 节「数据备份、恢复演练与宕机监控」。

### 6. 启动后端服务
```bash
python -m uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```
访问自动生成的 OpenAPI 交互文档：
- **Swagger UI**: [http://localhost:8001/docs](http://localhost:8001/docs)

---

## 🏛️ 架构决策记录 (ADRs)

后端重构与落地路线遵循以下 ADR 指导规范：
- [ADR 0001: 混合检索与重排序](docs/adr/0001-hybrid-search-and-reranking.md)
- [ADR 0002: 结构感知条款切片与面包屑元数据注入](docs/adr/0002-structured-chunking-and-breadcrumbs.md)
- [ADR 0003: LangGraph 工作流引导的 ToolCalling Agent 复合架构](docs/adr/0003-workflow-guided-tool-calling-agent.md)
- [ADR 0004: Ragas 自动化质量评估套件与黄金数据集](docs/adr/0004-rag-evaluation-with-ragas-and-golden-dataset.md)

---

## 📈 工程进展（逐轮记录）

### 第 0 轮：基线建立（2026-10-13）
- 基线 commit 固化既有变更（路由解析加固、SSE sources 支持、RAG prompt KeyError 修复）。
- 新建 `benchmarks/` 与 `scripts/checks/` 目录，供后续评测轮次使用。

### 第 1 轮：正确性与安全修复 + 模型国产化切换（2026-10-13）
- **API 切换（OpenAI → Kimi）**：`config.py` 以 `kimi_api_key` / `kimi_base_url` / `kimi_chat_model`
  替换原 `openai_*` 配置，默认模型 `kimi-k2.6`；`nodes.py` 的 `ChatOpenAI` 经
  `base_url` 指向 Moonshot 兼容接口。
- **Embedding 本地化**：Moonshot 无 Embedding API，`app/rag/embeddings.py` 改为本地
  BGE-M3（sentence-transformers，模块级单例 + 异步线程封装）；`scripts/ingest.py` 的向量
  维度改为从实际 embedding 结果推断，不再硬编码 1536。⚠️ 旧 collection（1536 维）必须重建并重索引。
- **R1.1 多轮记忆**：`crud.get_session_messages` 按时间升序取历史；`chat.py` 新增
  `build_message_history`（最近 `max_history_turns` 轮 + 会话首条用户消息 + 单条
  `max_message_chars` 截断），generate 节点改为传入完整消息序列。
- **R1.2 JWT fail-fast**：`Settings.validate_jwt_secret` 在生产模式下对默认/过短密钥拒绝启动，dev 模式仅警告。
- **R1.3 Redis 复用**：`dependencies.get_redis` 应用级单例（`decode_responses=True`），
  lifespan 关闭；`chat.py` 删除裸 `except: pass`，失败降级为空并打 warning。
- **R1.4 LLM 单例**：`nodes.get_llm()` 模块级缓存复用。
- 新增 `tests/test_chat_history.py`（历史组装 / Redis 降级 / JWT 校验三组）。

### 第 2 轮：结构感知切片与元数据体系（ADR 0002 落地，2026-10-15）
- **R2.1 结构感知分块器**（`scripts/chunker.py`）：按文档类别识别标题层级——
  Resolutions 识别 `RESOLUTION n`（H1）、条款行 `1 to continue...`（数字+空格+小写）
  与决议动词行（recalling/resolves/instructs...）；Constitution/Convention 识别
  独立成行的 `CHAPTER`/`ARTICLE`。每 chunk 注入面包屑
  `[Context Path: ITU PP-22 > {section_path}]` 并携带 `section_path` /
  `heading_level` / `page` 元数据。标题命中 <2 自动回退滑窗并告警。
- **真实 PDF 适配**：目录页过滤（单页 H1 ≥4 + 目录行导符/页码签名双重识别）；
  条款/ARTICLE 为语义原子不参与小章合并；Basic Texts 面包屑补 doc_title 前缀；
  Convention 起点按折行标题页探测（封面行内提及不误判）。
- **R2.2 稳定 ID 与增量更新**：`point_id = hash(source_file::chunk_index::content_hash)`，
  upsert + 旧 point 快照 + 孤儿清理；`--full-rebuild` 显式全量重建；
  payload 新增 `section_path`/`heading_level`/`page`/`embedding_model`/`ingest_version`。
- **R2.3 维度配置化**：`EMBEDDING_DIMENSIONS_MAP`（bge-m3=1024 等），未知模型从实际
  结果推断并告警；检索端启动时检查 collection 模型与配置一致性，不一致打醒目 WARNING。
- **R2.4 数据基线**：ingest 落盘 `data/processed/manifest.json`；
  新增 `scripts/checks/verify_baseline.py`（重新提取分块与基线逐 chunk 比对，
  漂移时 exit 1）。官方 DOCX 源暂无，记 TODO。
- 测试：新增 `test_chunker.py`（14）、`test_ingest_ids.py`（15）、
  `test_baseline.py`（8）、`test_embedding_dimension.py`（9），合计 **84 passed**。
- **收尾验证（2026-10-15，commit `77d6ecb`）**：10 chunk 抽查（面包屑/条款边界/
  页码全部合理）；`verify_baseline` exit 0；端到端注册→登录→category 过滤流式
  提问通过。验证中发现并修复一处补漏：`SourceDocument` schema 未暴露 R2 新增的
  `section_path`/`heading_level`/`page`，SSE sources 丢失新字段——已在
  `app/schemas/chat.py` 与 `app/api/chat.py` 补齐（含向后兼容默认值）。

### 第 3 轮：混合检索 + RRF + 重排序（ADR 0001 落地，2026-10-15）
- **双路召回**（`app/rag/hybrid_retriever.py`）：稠密 top-20（Qdrant 向量）+
  应用层 BM25 top-20（`rank-bm25`，语料 = Qdrant 全量 scroll 缓存，ingest 后可
  `refresh_corpus()` 刷新）→ **RRF k=60** 融合（`app/rag/rrf.py`）。
- **查询职责分离**（`app/rag/query_rewriter.py`）：稠密路用 LLM 语义改写 query，
  BM25 稀疏路强制使用用户原始 query；改写 3s 超时/异常降级原始 query。
- **精排**（`app/rag/reranker.py`）：`RerankerClient` 双后端 local（sentence-
  transformers CrossEncoder，CPU）/ vllm（部署环境）/ none；逐级降级不丢文档。
  本地模型经 ModelScope 下载至 `models/bge-reranker-v2-m3`（已 gitignore）。
- **retrieve_node 接入**：graph 检索节点改走 `get_hybrid_retriever()`，
  top-10 候选精排后取 top-5 喂给 LLM（`config.py` 新增 R3 参数组可调）。
- 测试：新增 `test_rrf`(7) / `test_hybrid_retriever`(11) / `test_reranker`(11) /
  `test_query_rewriter`(6)，`test_agent_nodes` 适配新接口，合计 **117 passed**。
- 延迟实测（`benchmarks/latency_probe.py`，CPU）：dense ~170ms + BM25 ~20ms +
  精排 ~2.1s（10 候选×512 字符截断），合计 P50 ≈ 2.3s；端到端"网络安全相关决议"
  冒烟命中 Resolution 130 ✓。

### 第 4 轮：RAG 自动化评测与黄金数据集（ADR 0004 落地，2026-10-18）
- **黄金数据集**（`data/golden/golden_dataset.json`，72 题）：锚定生成——LLM
  从指定 chunk 出题，gold label = Qdrant point id；分层 tune/holdout ×
  resolutions/constitution/convention × exact_lookup/clause_location/semantic。
  生成器 `build_golden_dataset.py`（Kimi 429 退避内置）→ 人工抽查 →
  `freeze_golden_dataset.py` 冻结。已知局限（v1）：部分题目带生成措辞痕迹，
  自然化列为 v2 改进项（见 ADR 0004 实施记录）。
- **检索侧**（`retrieval_eval.py` + `metrics.py` 纯函数）：真实管道全量评测，
  MRR/Recall@10/NDCG@10/Hit@10，分 split 报告。**基线（2026-10-18，k=10）**：
  Holdout n=36 → Hit@10 **0.806** / Recall@10 **0.679** / MRR@10 **0.685** /
  NDCG@10 **0.640**；Tune n=36 → Hit@10 0.694 / Recall@10 0.617 /
  MRR@10 0.553 / NDCG@10 0.534（调参参考，对外只报 Holdout）。
- **回答侧**（`answer_eval.py` + `judge.py`）：检索→RAG 生成→LLM-as-Judge
  （faithfulness/relevance/completeness 各 1~5）；judge 可经
  `JUDGE_MODEL/JUDGE_API_KEY/JUDGE_BASE_URL` 指向独立服务（本地默认同
  vendor 不同角色）。Kimi 组织级限流 **RPM=3/并发=1**，评测串行 + 429 退避。
  **基线（2026-10-18，holdout n=36，5 题评审超时未计分）**：faithfulness
  **4.94** / relevance **4.90** / completeness **4.32**（满分 5）。
- **报告**（`make_report.py`）：结果 JSON → 单文件 HTML（Holdout 主口径 +
  逐题明细附录），产物在 `benchmarks/results/report-*.html`。

### 第 5 轮：检索自检回路 + SSE sources 显式 state 通道（ADR 0003 落地，2026-10-18）
- **回路结构**：`Retrieve → Grade` 后条件分流——通过直接生成；未通过且未达
  `retrieval_max_attempts`（默认 2）重试（禁用 query 改写，稠密路回退原始 query）；
  达上限仍生成但附加"检索置信度低"提示。Grade 为确定性评分器
  （`app/agent/grader.py`，精排分数阈值 `retrieval_pass_threshold`，零 LLM）；
  精排降级无分数时 fail-open。
- **状态治理修复**：`AgentState` 显式声明 `route_decision`——langgraph 静默丢弃
  未声明的节点返回 key，此前 direct 路由恒不生效（隐藏 bug，已修复并有回归测试）；
  新增 `retrieval_attempts` / `retrieval_grade` 迁移轨迹。
- **sources 通道**：SSE 改走 `astream(stream_mode=["messages","values"])`，
  sources 取自最终 values state 的 `retrieved_docs`，移除对 `astream_events` v2
  内部 metadata key 的依赖（LangGraph 升级脆断隐患）。
- **精排分数落盘**：`RerankerClient.rerank()` 正常路径附加 `score`
  （支撑评分器与 sources 展示；降级路径无 score）。
- **回路评测**（`retrieval_loop_eval.py`）：黄金集上对比基线 vs 回路指标 +
  重试率 + top1 分数分布（阈值标定依据）。
- 测试：新增 `test_metrics`(12) / `test_judge`(12)，合计 **141 passed**。

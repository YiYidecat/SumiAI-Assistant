[![Enterprise CI-CD](https://github.com/YiYidecat/YiYiCatAI-Assistant/actions/workflows/ci-cd.yml/badge.svg?branch=main)](https://github.com/YiYidecat/YiYiCatAI-Assistant/actions/workflows/ci-cd.yml)

# ITU AI Platform — PP26（前后端一体化 AI 协作平台）

> **ITU 全权代表大会（PP-22/26）文档智能助手与 AI 协作平台**
> 前端：**Angular 18 / Carbon Components / Tailwind CSS**（`src/`）
> 后端：**FastAPI / LangGraph / Qdrant / PostgreSQL / Redis**（`backend/pp-docs-agent/`）
> 支持多会话问答、SSE 流式响应、RAG 引用文献卡片溯源、文档上传解析与 JWT 认证。

---

## 📖 文档导航（先读哪份）

| 需求 | 文档 |
|---|---|
| **接续开发 / 当前进度** | [HANDOFF_当前进度_2026-10-15.md](HANDOFF_当前进度_2026-10-15.md)（唯一进度事实源，含环境踩坑记录） |
| 项目架构与术语 | [CONTEXT.md](CONTEXT.md) |
| 后端运行手册 / ADR 索引 | [backend/pp-docs-agent/README.md](backend/pp-docs-agent/README.md) |
| 前端 ↔ 后端 SSE 接口契约 | [INTEGRATION_GUIDE.md](INTEGRATION_GUIDE.md) |
| 产品需求与验收标准 | [prd.md](prd.md) |
| E2E 自动化测试 | [PP2026-test/](PP2026-test/) |

---

## 🛠️ 仓库结构

```text
PP26V2.0/
├── src/                        # 前端 Angular 18 Standalone（详见 CONTEXT.md §2）
│   ├── app/
│   │   ├── components/         # app-shell / sidebar / pages(9) / ui
│   │   ├── services/           # ChatRealApiService(生效) / ChatApiService(token) / auth…
│   │   ├── guards/  interceptors/  pipes/  directives/  models/  types/
│   ├── environments/
│   └── main.ts                 # DI 绑定 + authInterceptor 注册
├── backend/pp-docs-agent/      # 后端 FastAPI + LangGraph 微服务（见后端 README）
│   ├── app/                    # agent/ api/ auth/ db/ rag/ schemas/
│   ├── scripts/                # ingest.py  chunker.py  init_db.py  checks/
│   ├── tests/                  # pytest 套件（R2 收尾时 84 passed）
│   ├── docs/adr/               # ADR 0001–0004
│   └── data/processed/         # manifest.json 数据基线
├── PP2026-test/                # Playwright E2E 测试与报告
├── docker-compose.yml          # 基础设施（PostgreSQL 16 / Redis 7 / Qdrant）
├── proxy.conf.json             # 开发代理：/api → http://localhost:8001
└── clean_project.ps1           # 跨机打包迁移前清理脚本
```

---

## 🚀 快速开始

```bash
# 1. 基础设施（旧 compose 项目创建的容器，直接启动即可；勿直接 docker compose up）
docker start itu-qdrant itu-postgres itu-redis

# 2. 后端（务必使用项目 .venv，见 HANDOFF §2）
cd backend/pp-docs-agent
.venv/Scripts/python -m uvicorn app.main:app --port 8001

或（担心激活的环境还是在base下的话，使用以下命令）
cd backend/pp-docs-agent
PYTHONUTF8=1 HF_HUB_OFFLINE=1 KIMI_CHAT_MODEL=kimi-k2.6 \
  EMBEDDING_MODEL=".../models/bge-m3" RERANK_MODEL=".../models/bge-reranker-v2-m3" \
  .venv/Scripts/python -m uvicorn app.main:app --port 8001

# 3. 前端（新终端，项目根目录）
npm install && npm start        # http://localhost:4200
```

完整的后端部署、依赖安装、测试与排障步骤见 **[backend/pp-docs-agent/README.md](backend/pp-docs-agent/README.md)**。

---

## 📌 当前状态（2026-10）

- **后端**：R0 基线 ✅ / R1 正确性与安全 ✅ / Kimi + 本地 BGE-M3 切换 ✅ / R2 结构感知切片 ✅（ADR 0002）/ R3 混合检索 + RRF + 精排 ✅（ADR 0001）/ R4 评测体系 + 黄金数据集 ✅（ADR 0004，72 题，检索 Holdout MRR@10=0.685，回答 faithfulness=4.94/5）。
- **前端**：已接入真实后端（`ChatRealApiService` + JWT 登录/注册）；聊天组件统一经 `ChatApiService` 接缝注入，chat-landing 假会话与 category 过滤链路已修复。
- **测试**：后端 pytest 173 全绿；E2E 见 `PP2026-test/`；前端暂无单元测试运行器。
- **下一步**：R5 ToolCalling Agent 复合架构 + 检索质量自检回路（ADR 0003），任务见 HANDOFF §4。

# YiYiCat AI — RAG Document Intelligence Assistant

[![Enterprise CI-CD](https://github.com/YiYidecat/YiYiCatAI-Assistant/actions/workflows/ci-cd.yml/badge.svg?branch=main)](https://github.com/YiYidecat/YiYiCatAI-Assistant/actions/workflows/ci-cd.yml)

> 面向会议决议与基础文本领域知识库的智能问答与协作平台：支持 JWT 用户认证、多会话管理与历史记录、SSE 流式输出、RAG 引用文献溯源、分类过滤检索、文档上传解析，以及完整的 Docker 容器化与 GitHub Actions CI/CD 自动化上线链路。

## 访问入口与项目地址

| 资源 | 地址 |
|---|---|
| **线上生产站点（主域名）** | **https://www.yiyicat-ai.online** |
| 主域名（裸域） | https://yiyicat-ai.online |
| PP Info Desk 智能问答 | https://www.yiyicat-ai.online/ai-agent |
| PP Documents 分类知识库问答（需登录） | https://www.yiyicat-ai.online/pp-documents-agent |
| 文案编辑 / 翻译工具 | https://www.yiyicat-ai.online/editing-tool 、https://www.yiyicat-ai.online/translate |
| **GitHub 代码仓库** | **https://github.com/YiYidecat/YiYiCatAI-Assistant** |
| GitHub Actions 流水线 | https://github.com/YiYidecat/YiYiCatAI-Assistant/actions |
| GHCR 容器镜像仓库 | https://github.com/YiYidecat?tab=packages |

---

## 1. 技术栈与系统架构

### 技术栈总览

| 分层 | 技术选型 |
|---|---|
| **前端** | Angular 18（Standalone Components、Signals、函数式路由守卫与拦截器）、TypeScript、Tailwind CSS 3、Carbon Icons、自绘主题 Token 与响应式抽屉 |
| **后端** | Python 3.12、FastAPI、LangGraph（自包含检索回路 `Retrieve → Grade → Retry/Generate`）、SQLAlchemy Async + AsyncPG、Redis 7、PyJWT + bcrypt |
| **检索与模型** | 本地 BGE-M3（1024 维向量）、bge-reranker-v2-m3 CrossEncoder 重排、稠密向量 + BM25 稀疏混合检索（RRF 融合）、Kimi（Moonshot OpenAI 兼容接口，默认 `kimi-k2.6`） |
| **数据基础设施** | Qdrant `v1.18.3`（向量库）、PostgreSQL 16（会话、消息、用户）、Redis 7（分类会话缓存、文件上下文、重排降级保护） |
| **容器与网关** | Docker Compose、前端多阶段镜像（Node 20 构建 → Nginx 稳定版 `stable-alpine` [nginx 1.30.x / Alpine 3.24，固定摘要+apk upgrade] 托管 SPA 与 `/api/` SSE 反代）、后端多阶段 Python 精简镜像（按 `requirements-prod.lock` 精确锁定安装，生产不安装 torch） |
| **HTTPS 与网络** | 宿主机 Caddy 2（Let's Encrypt 自动签发/续期证书、TLS 1.3、HTTP/2、HSTS、HTTP 308 强制跳转 HTTPS） |
| **远程模型调用（方案三）** | Tailscale（WireGuard 私网隧道）+ 本地推理微服务（Bearer Token 鉴权、恒定时间比对、并发限制、仅绑定 Tailscale IP） |
| **CI/CD** | GitHub Actions、Gitleaks 密钥扫描、Trivy 漏洞扫描、GitHub Container Registry（GHCR）不可变镜像标签（`sha-<full-commit>`）、SSH 非 root 自动发布与失败自动回滚、Dependabot |

### 生产与推理拓扑

```mermaid
flowchart TB
    U[公网用户浏览器] -->|HTTPS 443 / HTTP 308 跳转| C[Caddy 宿主机 TLS 终结\nLet's Encrypt 自动续期 + HSTS]
    C -->|127.0.0.1:8080| W[pp26-web 容器\nNginx 静态 SPA + try_files]
    W -->|/api/ 反代，SSE 关闭缓冲| A[pp26-api 容器\nFastAPI + LangGraph RAG]
    subgraph VPS["VPS 内网（data-net / web-net 隔离）"]
        A --> Q[(Qdrant v1.18.3\n不暴露宿主机端口)]
        A --> PG[(PostgreSQL 16\n不暴露宿主机端口)]
        A --> R[(Redis 7\n不暴露宿主机端口)]
    end
    A -->|出站 HTTPS| K[Kimi LLM API\napi.moonshot.cn]
    A -->|Tailscale WireGuard 私网\nBearer Token 鉴权| L[本地开发电脑推理服务\nBGE-M3 + bge-reranker-v2-m3]
    A -->|向量检索只发送向量/文本结果| Q
```

- **深模块与接口边界**：前端所有聊天组件统一依赖抽象接口 `ChatApiService`，在 `src/main.ts` 通过依赖注入绑定生效适配器 `ChatRealApiService`（`HttpClient` REST + 原生 `fetch` ReadableStream SSE）。右侧历史栏模块 `ConversationHistoryPanelComponent` 自己拥有右栏生命周期状态，切换按钮由 `HistoryToggleComponent` 统一提供，避免跨页面复制接线。
- **SSE 契约与鉴权细节**：`authInterceptor` 为 HttpClient 请求自动附加 JWT；SSE 原生 `fetch` 在拦截器外手动读取 `yiyicat_access_token` 附加 Bearer 头。未登录用户在公开页看到登录引导且不会发出 `/sessions` 请求；401 只在已有会话 Token 失效（非登录/注册接口）时才清空登录态跳转登录页。详见 `INTEGRATION_GUIDE.md`。

---

## 2. 核心功能与路由

| 路径 | 页面模块 | 鉴权守卫 | 说明 |
|---|---|---|---|
| `/login`、`/register` | Login / Register | 公开 | 登录默认进入 `/pp-documents-agent`；携带白名单 `redirect` 参数时登录后回原页，获取 `/auth/me` 用户资料 |
| `/ai-agent` | ChatLanding | 公开 | PP Info Desk 问答首页；登录态与右栏历史可展开/收起 |
| `/ai-agent/chat/:sessionId` | ChatConversation | 公开（调用后端会话接口需有效 JWT） | SSE 流式问答、引用文献卡片、点赞/点踩/复制、文件上传 |
| `/pp-documents-agent` | PpDocumentsAgent | `authGuard` | 支持分类过滤（Resolutions / Contributions / Constitution / Convention）的 RAG 入口与右侧历史栏 |
| `/pp-documents-agent/chat/:sessionId` | ChatConversation | `authGuard` | 携带分类过滤的会话问答；跨会话记忆与 Redis 分类缓存 |
| `/editing-tool`、`/translate` | EditingTool / Translate | 公开 | 编辑与翻译工作台，右侧设置/历史抽屉可通过顶部开关开合 |
| `/disclaimer`、`/**` | Disclaimer / ErrorPage | 公开 | 免责声明与自定义 404 页面 |

### 右侧历史栏与通知体验

- **移动端（`≤768px`）**：右栏默认以抽屉形式隐藏在屏幕外，主对话区域保持 100% 宽度不被挤压；顶部右侧按钮打开抽屉，点击遮罩、面板关闭按钮或选中历史项后自动收起。
- **桌面端**：右栏默认展开（宽度 `16–20rem`，充满右侧上下与右边缘），可通过 `History` 按钮一键收起为全宽主区并随时展开还原；历史点击在当前业务模块内跳转（不串模块）。
- **全局通知与反馈**：自绘 `.app-toast` 卡片，视口顶部居中、不透明白底、成功/失败/警告/信息四类配色与图标，高于抽屉和遮罩层，不会被底层内容穿透或遮挡。侧边栏 `Feedback` 通过 `FeedbackService` 提交到后端 `POST /api/v1/feedback`（写入 Postgres `feedback` 表、支持游客或登录用户、Redis 按客户端 IP 限流默认每 10 分钟 5 次，超限返回 429），失败保留草稿并提示错误，不再只存本地浏览器。
- **登录安全与网关限流**：`authGuard` 与 401 跳转携带经白名单校验的 `redirect` 参数（拦截外部 URL、`//`、反斜杠等开放重定向）。Nginx 基于真实客户端 IP（`real_ip_header X-Forwarded-For`）对 `/api/v1/auth/login` 和 `/api/v1/auth/register` 启用 `limit_req` 5r/m（突发 4，超限返回 429），并全路径输出 CSP、COOP、CORP、nosniff 等安全响应头。

---

## 3. 已验证成果与质量指标

### RAG 检索与回答质量（Holdout 评测基线）

- **黄金评测集**：72 题冻结评测集（含 Holdout 子集），Kimi 组织限流保护下串行调用并内置 429 退避。
- **检索指标（k=10，两次复跑一致）**：Hit@10 = **0.806**、Recall@10 = **0.679**、MRR@10 = **0.685**、NDCG@10 = **0.640**；结构感知分块覆盖决议与宪章条款（稳定哈希 ID 与孤儿清理，Manifest 基线校验漂移自动报错）。
- **回答评测（满分 5）**：Faithfulness = **5.0**、Relevance = **4.90**、Completeness = **4.32**。
- **知识库规模**：Qdrant `pp_documents` 共 **3,986** 个文档块（1024 维向量，已通过官方快照跨机器无损迁移验证）。

### 测试、构建与线上运行实测

- **后端自动化测试**：本地与 GitHub Actions CI 全量 `pytest` **258 passed**（覆盖会话 CRUD、SSE 引用来源、检索回路、RRF 融合、精排降级、分块/灌库基线、JWT 启动校验、反馈接口校验与限流、查询向量缓存命中/降级、远程推理客户端安全错误脱敏、本地推理服务鉴权与并发保护等）。CI 采用锁定依赖 `requirements-prod.lock`（不含 torch/sentence-transformers，`sentence_transformers` 用轻量 stub），测试安装与执行大幅提速。
- **浏览器 UI 回归（E2E）**：根目录 `e2e/` 15 个 Playwright 用例固化历史栏对齐/移动端宽度/抽屉开合/上下文跳转/Toast 不透明与防遮挡/未登录不误踢/登录回跳/反馈提交，纳入 CI 必过门禁 `E2E UI Tests`。
- **镜像漏洞硬门禁**：前后端镜像在 PR 与 main 上均由 Trivy 扫描 HIGH/CRITICAL（`ignore-unfixed: true`），`exit-code: '1'` 阻断高危漏洞合并与发布；Web（nginx 1.30.9/Alpine 3.24 + `apk upgrade`）与 API（`langchain-core` 1.9.6、升级 setuptools、清除 pip SBOM 误报清单）均已实测 **0** 高危/严重可修复漏洞。
- **前端质量门禁**：`npm run typecheck`（TypeScript `tsc --noEmit`）与 `npm run build`（AOT production 构建）全绿；生产首屏初始包 **471.49 kB**（估算传输约 **125.84 kB**，低于 500 kB 预算警告线），路由全部懒加载。
- **CI/CD 端到端实测**：两次合并 `main` 后自动构建推 GHCR → Trivy 扫描 → SSH 自动发布均一次通过（单次全流程约 **7～9 分钟**）；真实回滚到上一不可变版本再切回最新版本的演练在 **50 秒内**完成且公网 HTTPS 持续可用。
- **VPS 资源与安全基线**（2 vCPU / 标称 2 GiB 内存 / 40 GB 盘 / 4 GB Swap）：
  - 生产 5 个容器总常驻内存约 **285 MB**，VPS 整机剩余可用内存约 **790 MB**；
  - 数据库（5432/6379）与 Qdrant（6333/6334）仅容器内网 `data-net` 互通，公网扫描全部不可达；Web 仅绑定回环 `127.0.0.1:8080`；
  - 生产环境 `/docs`、`/redoc`、`/openapi.json` 在后端直接访问均为 404，CORS 仅放行正式域名（白名单外来源预检返回 400）。

---

## 4. 仓库结构

```text
YiYiCatAI-Assistant/
├── src/                                 # Angular 18 前端（Standalone）
│   ├── app/
│   │   ├── components/
│   │   │   ├── app-shell/                # 应用外壳：移动端顶栏 + 全局 Toast 容器（.app-toast）
│   │   │   ├── sidebar/                  # 左侧导航、用户卡片、Feedback 与无障碍开关
│   │   │   ├── pages/                    # chat-landing / chat-conversation / login / register /
│   │   │   │                             # pp-documents-agent / editing-tool / translate /
│   │   │   │                             # disclaimer / error-page
│   │   │   └── ui/                       # conversation-history-panel（自管右栏生命周期）、
│   │   │                                 # history-toggle（统一历史开关模块）、file-dropzone、carbon-icon 等
│   │   ├── services/                     # chat-api.service.ts（接口）、chat-real-api.service.ts（生效适配器）、
│   │   │                                 # auth.service.ts、right-sidebar.service.ts、notification.service.ts 等
│   │   ├── interceptors/                 # auth.interceptor.ts（JWT 附加与收敛 401 处理）
│   │   ├── guards/ pipes/ directives/ models/ types/
│   │   └── app.routes.ts                 # 路由与懒加载配置
│   ├── environments/                     # 开发/生产环境配置（fileReplacements 生效）
│   ├── favicon.svg                       # YiYiCat 品牌图标
│   └── styles.css                        # Tailwind、主题 Token、Toast 与通用样式
├── backend/pp-docs-agent/                # FastAPI + LangGraph RAG 微服务
│   ├── app/                              # agent/ api/ auth/ db/ rag/ schemas/
│   ├── scripts/                          # ingest.py、chunker.py、init_db.py、local_inference_server.py（本机推理服务）
│   ├── tests/                            # pytest 测试套件（258 项，conftest 提供无 torch 时的轻量 stub）
│   ├── requirements.txt                  # 本地完整依赖（含 sentence-transformers）
│   ├── requirements-prod.txt / .lock     # 生产精简依赖清单与精确锁定文件（无 torch，Docker 与 CI 共用 lock）
│   └── Dockerfile                        # 多阶段镜像，默认 INSTALL_LOCAL_MODELS=false 构建精简版
├── e2e/ + playwright.config.ts           # 正式 Playwright UI 回归套件（默认打本地 127.0.0.1:4200，API 全部 mock）
├── PP2026-test/                          # 早期历史 Playwright 套件（baseURL 已默认改为本地 localhost:4200，可用 BASE_URL 覆盖）
├── .github/
│   ├── workflows/ci-cd.yml               # Enterprise CI-CD：PR 门禁 + GHCR 构建 + Trivy + 自动发布与回滚
│   └── dependabot.yml                    # 依赖升级自动检查配置
├── scripts/                              # deploy-prod.sh（发布+自动回滚+cron安装）、backup-prod.sh（每日备份）、
│                                         # verify-backup-restore.sh（临时容器恢复演练）、monitor-prod.sh（5分钟监控）、
│                                         # setup-uptimerobot.sh（UptimeRobot 监控一键开通）
├── Dockerfile.frontend                   # 前端多阶段生产镜像构建
├── nginx.prod.conf + nginx/              # SPA 回退 + /api/ 反代 + 登录限流 + real_ip + 安全响应头片段
├── docker-compose.prod.yml               # 生产编排（仅引用预构建镜像、数据服务不映射公网端口、内存上限）
└── start-local-inference.bat             # Windows 双击启动本机推理服务（自动绑定 Tailscale IP）
```

---

## 5. 本地开发快速开始

### 环境准备

- Node.js ≥ 18、npm ≥ 9；Python ≥ 3.12；Docker Desktop（PostgreSQL / Redis / Qdrant 基础设施）。
- 复制 `backend/pp-docs-agent/.env.example` 为 `backend/pp-docs-agent/.env` 并填入你自己的 `KIMI_API_KEY` 等配置（`.env` 已被 gitignore，切勿提交）。
- 默认登录态存储键：`yiyicat_access_token`、`yiyicat_user_info`。

### 启动步骤

```bash
# 1. 启动基础设施容器（如果已有本地 itu-* 容器，也可直接 docker start itu-qdrant itu-postgres itu-redis）
docker start itu-qdrant itu-postgres itu-redis

# 2. 启动后端（使用项目专属 .venv；在 backend/pp-docs-agent 目录下）
cd backend/pp-docs-agent
PYTHONUTF8=1 HF_HUB_OFFLINE=1 .venv/Scripts/python -m uvicorn app.main:app --host 127.0.0.1 --port 8001
# 后端 Swagger（仅本地 dev 模式开启）：http://localhost:8001/docs

# 3. 新开终端启动前端（根目录；npm ci 按已提交的 lockfile 干净安装）
npm ci
npm start        # http://localhost:4200 ，/api 经 proxy.conf.json 代理到 8001
```

### 常用检查命令

```bash
# 前端类型检查与生产构建
npm run typecheck
npm run build

# 后端全量测试（在 backend/pp-docs-agent 目录下）
.venv/Scripts/python -m pytest tests/ -q

# 正式浏览器 E2E 回归（根目录执行；自动启动本地 ng serve 或设置 E2E_BASE_URL 打线上只读 mock 校验）
npx playwright install chromium
npm run test:e2e
```

> 说明：`PP2026-test` 为早期历史测试资料，其 `baseURL` 默认已改为 `process.env.BASE_URL || 'http://localhost:4200'`，不再指向外部 `itu.int` 旧站；CI 与日常回归请使用根目录 `npm run test:e2e`。

---

## 6. 方案三：本地模型推理机与 Tailscale 远程调用

为了在 2 GB（系统可见约 1.6 GiB）内存的 VPS 上稳定运行全栈容器而不加载 6.5 GB 本地模型，生产后端通过 `EMBEDDING_BACKEND=remote`、`RERANK_BACKEND=remote` 经 Tailscale 私网调用本地电脑上的模型服务：

1. 电脑保持 Tailscale 客户端为 **Connected**（电脑与 VPS 需在同一 Tailscale 私有网络中）。
2. 双击根目录 `start-local-inference.bat`（或在 `backend/pp-docs-agent` 下执行 `.venv/Scripts/python.exe -m scripts.local_inference_server`）。
   - 脚本自动定位 Tailscale 安装路径并获取 `tailscale ip -4`，**代码硬禁止绑定 `0.0.0.0`/`::` 通配地址**（只允许 Tailscale IP 或回环测试）；
   - 自动在本地 `.env` 生成 ≥32 位随机 `INFERENCE_API_KEY`（明文不打印到终端），请求通过 `Authorization: Bearer` 与 `hmac.compare_digest` 恒定时间校验；
   - 限制单次文本条数/字符数与并发=1，模型离线加载并预热；演示结束按 `Ctrl+C` 或关闭窗口即释放内存。
3. VPS 侧远程重排或向量请求失败时**绝不回退在 VPS 本地加载模型**，只走安全的排序降级或返回可读离线提示。

---

## 7. CI/CD 自动化与部署流程

### 分支与合并规则（Trunk-Based）

- `main` 受 GitHub Ruleset **`protect-main`** 保护：禁止直接 push 到 `main`、禁止 force push 和删除分支；所有变更从 `main` 拉取短分支（`feat/...`、`fix/...`、`chore/...`）提 PR。
- 分支保护要求 **`Secret Scan`、`Frontend Build`、`Backend Pytest`、`E2E UI Tests`、`Build Images & Scan`** 全绿且分支与 `main` 同步后才能合并（个人项目 Required approvals 为 0）。

### 流水线阶段（`.github/workflows/ci-cd.yml`）

1. **PR 门禁（并行）**
   - `Secret Scan`：Gitleaks 全历史提交扫描（`.gitleaksignore` 管理历史测试占位误报指纹）；
   - `Frontend Build`：`npm ci` → `npm run typecheck` → `npm run build -- --configuration production`；
   - `Backend Pytest`：挂 Postgres 16 / Redis 7 / Qdrant `v1.18.3` 服务容器，按 `requirements-prod.lock` 安装无 torch 的锁定依赖后运行 `pytest tests/ -q`（`tests/conftest.py` 自动注入 `sentence_transformers` 轻量 stub），并做运维脚本 `bash -n` 语法检查；
   - `E2E UI Tests`：安装 Chromium 后运行根目录 Playwright UI 回归（`npm run test:e2e`），失败时上传 `playwright-report` 与 trace 产物。
2. **镜像构建与漏洞硬门禁（PR 与 `main` / tag 均执行；`Build Images & Scan`）**
   - PR 上构建并 `load` 到本地（不推送），`main`/`v*.*.*` 推送 GHCR（`sha-<完整 commit SHA>` 与 `latest`，镜像包为 Public）；构建开启 `pull: true` 避免复用陈旧 OS 基础层；
   - 用 Trivy `v0.36.0` 对 API 与 Web 两个镜像扫描 HIGH/CRITICAL（`ignore-unfixed: true`），**`exit-code: '1'` 作为必过门禁阻断高危漏洞合并或上线**。
3. **自动发布与回滚（`deploy-production`）**
   - 通过非 root 用户 `deploy` SSH 登录 VPS（Secrets 配置 `VPS_SSH_KEY` 等），同步 `docker-compose.prod.yml` 与备份/监控/演练脚本；
   - GHCR 包已公开，直接匿名拉取镜像（服务器自动清除缓存的旧 `ghcr.io` PAT，**不再依赖 `GHCR_PULL_TOKEN`**，杜绝 PAT 90 天过期导致发版中断），`docker compose up -d --remove-orphans` 滚动更新；
   - 在最长 5 分钟宽限期内同时检查容器内健康接口（含 `"healthy"`）、本机回环 `127.0.0.1:8080` 和公网 HTTPS 冒烟；**任一失败自动切回上一个成功版本标签**（回滚目标取自 `.deployed_tag` 或 `.env` 的 `IMAGE_TAG`），成功后原子更新 `.env` 与 `.deployed_tag`。
   - 自动部署检查不依赖演示用本地模型电脑是否在线。

### 数据备份、恢复演练与宕机监控

- **每日自动备份（已入 `deploy` 用户 crontab，`17 3 * * *`）**：`/opt/pp26/backup-prod.sh` 通过 `docker exec pg_dump -Fc` 导出 Postgres，经内网 `pp26-api` 调 Qdrant API 生成并下载快照，连同备份时刻的表行数与 `points_count` 基线、`sha256` 清单保存到 `/opt/pp26/backups/YYYYMMDD_HHMMSS/`（目录 700、文件 600），本地自动保留 7 天。
- **异地同步（可选）**：在无 sudo 环境可将 rclone 二进制放到 `/opt/pp26/bin/rclone`，在 `/opt/pp26/backup.env`（不入库）写入 `RCLONE_REMOTE=r2:bucket/pp26-backups`（及对应 rclone 配置环境变量），备份脚本会自动 `rclone copy` 上传并清理远端 7 天前文件；未配置时明确记录跳过。
- **恢复演练（临时容器，绝不动生产数据）**：在 VPS 上执行 `bash /opt/pp26/verify-backup-restore.sh`（默认取最新备份，也可 `BACKUP_DIR=/opt/pp26/backups/<目录>` 指定），串行拉起受限内存的临时 `postgres:16-alpine` 和 `qdrant:v1.18.3` 容器恢复备份并核对行数/向量点数与基线一致，结束后自动销毁临时容器。
- **宕机监控与告警（已入 crontab，`*/5 * * * *`）**：`/opt/pp26/monitor-prod.sh` 每 5 分钟探测 `https://www.yiyicat-ai.online/`、`/ai-agent` 与 `/api/v1/pp-docs/health`（含 `"healthy"`）。连续 2 次失败告警一次、恢复时通知；在 `/opt/pp26/monitor/monitor.env` 配置 `TELEGRAM_BOT_TOKEN`+`TELEGRAM_CHAT_ID` 或 `ALERT_WEBHOOK_URL` 即外发推送，状态与日志存于 `/opt/pp26/monitor/`。
- **UptimeRobot 外部监控（可选）**：登录 UptimeRobot 获取 Main API Key 后执行 `UPTIMEROBOT_API_KEY=<key> bash scripts/setup-uptimerobot.sh`，一键创建首页（HTTP 200）与 `/api/v1/pp-docs/health`（关键字 `"healthy"` 缺失告警）两个 5 分钟监控。

### 常用运维入口

- 线上首页：https://www.yiyicat-ai.online
- 查看部署流水线：https://github.com/YiYidecat/YiYiCatAI-Assistant/actions/workflows/ci-cd.yml
- 本机远程预览回环 Web 容器（HTTPS 外的备用检查方式）：`ssh -i ~/.ssh/pp26_deploy -L 8080:127.0.0.1:8080 -N deploy@<VPS_IP>`

## 相关文档导航

- 接口契约与 SSE 细节：`INTEGRATION_GUIDE.md`
- 领域术语与架构上下文：`CONTEXT.md`
- 后端运行手册与 ADR 索引：`backend/pp-docs-agent/README.md`

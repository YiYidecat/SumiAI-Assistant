# Project Context — YiYiCat AI (PP26V2.0)

This document is the project-level domain glossary and architecture map. It is read automatically by the `/project-memory` skill at the start of every session — **keep it in sync with the code**. The live progress tracker is `HANDOFF_当前进度_2026-10-15.md`; this file describes stable architecture, not session state.

---

## 1. Project Overview & Architecture

The **ITU AI Platform** is a full-stack application for the ITU Plenipotentiary Conference (PP-22/PP-26) document intelligence assistant:

- **Frontend**: Angular 18 (Standalone Components, Signals, standalone routing), Tailwind CSS v3 + Carbon Components, in `src/`.
- **Backend**: FastAPI + LangGraph + Qdrant + PostgreSQL + Redis, in `backend/pp-docs-agent/`.
- **History**: the project began as a frontend-only prototype driven by `ChatMockService` (in-memory mock SSE). After `pp-docs-agent` was built, the frontend switched to the real backend API. Any doc still describing the mock as "active" is outdated.

### Key Technical Specs
- **Core Framework**: Angular 18, fully standalone (no NgModules).
- **Brand & Styling**: Brand renamed to **YiYiCat AI** (de-branded from ITU logo/wordmark). Tailwind CSS v3 + custom CSS (`clamp()` sizing), Claude-inspired warm palette (cream paper `#F5F3EE`, terracotta accent `#D97757`/`#C96442`, warm charcoal `#1F1E1B`, custom warm `neutral` palette in `tailwind.config.js`, HSL tokens in `src/styles.css`), frosted glass surfaces (`.surface-card`, `.search-glass`, translucent sidebar/right-side panels with `backdrop-filter: blur(...)`, warm ambient radial-gradient washes on `.app-shell__ai-window`), system sans-serif font stack (`font-sans`). `localStorage` auth keys are `yiyicat_access_token` and `yiyicat_user_info`.
- **UI Components**: IBM Carbon Components Angular + `@carbon/icons`.
- **LLM**: Kimi (Moonshot OpenAI-compatible API), default model `kimi-k2.6`.
- **LangChain / LangGraph deps**: top-level `langchain` and `langchain-qdrant` were removed (unused in code; `langchain-qdrant` constrains `qdrant-client`/`langchain-core` incompatibly). Locked stack in `requirements-prod.lock`: `langchain-core` 1.9.6 (>=1.2.22 clears CVE-2026-34070), `langchain-openai` 1.8.11, `langchain-text-splitters` 1.2.0, `langgraph` 1.3.6, `qdrant-client` 1.18.0. `requirements-prod.lock` (Linux/py3.12 exact pins, no torch/sentence-transformers) is used by BOTH the production Docker image and CI pytest.
- **Query embedding cache**: `app/rag/query_cache.py` caches `embed_query` results in Redis (`emb:q:<sha256>` keyed by backend/base_url/model + normalized query, TTL `EMBEDDING_CACHE_TTL_SECONDS` default 1800s, only queries <= `EMBEDDING_CACHE_MAX_QUERY_CHARS` default 256; Redis errors fail open to inference, never caches `embed_documents`). Controlled by `ENABLE_EMBEDDING_CACHE`. Compose passes through `ENABLE_QUERY_REWRITE` (default `true`, set false in `.env` to skip LLM query rewrite for demos).
- **Embedding**: default local BGE-M3 (1024-dim) via sentence-transformers, model cached under `backend/pp-docs-agent/models/bge-m3`. Low-RAM VPS mode ("方案三"): `EMBEDDING_BACKEND=remote` + `RERANK_BACKEND=remote` with `INFERENCE_BASE_URL` / `INFERENCE_API_KEY` routes queries over a Tailscale private IP to the local PC service `scripts/local_inference_server.py` (double-click root `start-local-inference.bat`). That service binds ONLY to a Tailscale IP (wildcard `0.0.0.0` refused; `--host 127.0.0.1` for loopback tests), auto-creates a ≥32-char `INFERENCE_API_KEY` in local `.env`, enforces Bearer token via `hmac.compare_digest`, limits concurrency to 1 and input sizes, disables `/docs`, and `remote` rerank NEVER falls back to loading local models on the VPS.

---

## 2. Directory Layout & Key Entrypoints (verified 2026-10)

```text
src/
├── main.ts                          # Bootstrap: routes, HttpClient + authInterceptor,
│                                    #   DI binding { provide: ChatApiService, useExisting: ChatRealApiService }
├── app/
│   ├── app.routes.ts                # All routes (see §3); lazy-loaded via loadComponent
│   ├── guards/auth.guard.ts         # Protects pp-documents-agent routes (JWT check)
│   ├── interceptors/auth.interceptor.ts  # Attaches Bearer token (localStorage key: yiyicat_access_token)
│   ├── directives/auto-resize.directive.ts
│   ├── pipes/markdown.pipe.ts       # marked + DOMPurify
│   ├── components/
│   │   ├── app-shell/               # Root shell: responsive sidebar + mobile header
│   │   ├── sidebar/                 # Navigation + history panel + accessibility buttons
│   │   ├── pages/
│   │   │   ├── chat-landing/        # /ai-agent — PP Info Desk landing
│   │   │   ├── chat-conversation/   # Streaming chat room (shared by both agents)
│   │   │   ├── login/  register/    # JWT auth pages
│   │   │   ├── translate/  editing-tool/
│   │   │   ├── pp-documents-agent/  # Category-filtered RAG entry
│   │   │   ├── disclaimer/  error-page/  # ** wildcard → Unplug 404 design
│   │   └── ui/                      # carbon-icon, file-badge, file-dropzone,
│   │                                #   conversation-history-panel, button, input
│   ├── models/                      # chat.model.ts, content.model.ts, navigation.model.ts, index.ts
│   ├── services/                    # chat-api.service.ts (抽象 token，全部组件统一注入),
│   │                                #   chat-real-api.service.ts (生效 adapter), chat-mock.service.ts (dev 回退),
│   │                                #   auth.service.ts, landing-content.service.ts,
│   │                                #   app-navigation.service.ts, notification.service.ts,
│   │                                #   right-sidebar.service.ts
│   └── types/
```

Backend layout: see `backend/pp-docs-agent/README.md` (agent/ api/ auth/ db/ rag/ schemas/, plus `scripts/ingest.py`, `scripts/chunker.py`, `scripts/checks/verify_baseline.py`).

---

## 3. Routes

| Path | Page | Guard |
|---|---|---|
| `/login`, `/register` | LoginComponent, RegisterComponent | — |
| `/ai-agent` | ChatLandingComponent | — |
| `/ai-agent/chat/:sessionId` | ChatConversationComponent | — |
| `/pp-documents-agent` (+ `/chat/:sessionId`) | PpDocumentsAgent / ChatConversation | authGuard (redirects `/login?redirect=<state.url>`) |
| `/editing-tool`, `/translate` | EditingToolComponent, TranslateComponent | — |
| `/disclaimer`, `**` | DisclaimerComponent, ErrorPageComponent | — |

---

## 4. Data Flow & Backend Integration Boundary

- **`ChatApiService` (abstract token)**: the data boundary for all chat features. Bound in `src/main.ts` to **`ChatRealApiService`** — the real backend adapter (REST via HttpClient for sessions, `fetch` + ReadableStream for POST SSE). All chat consumers (chat-landing, chat-conversation, pp-documents-agent, conversation-history-panel) inject this token; the contract includes the async variants (`createSessionAsync`, `getSessionFromBackend`, `loadAllSessionsFromBackend`, `uploadFile`) implemented by both adapters.
  - To revert to mock for local UI work: in `main.ts` swap `useExisting: ChatRealApiService` → `ChatMockService`.
- **Live API contract** (`/api/v1/pp-docs`, proxied to `localhost:8001`):
  - `POST /sessions` `{first_question}` → session; `GET /sessions`, `GET /sessions/{id}`, `DELETE /sessions/{id}`
  - `POST /sessions/{id}/messages/stream` `{content, category?}` → SSE, `data: {id, content, done, error?}` chunks; final chunk carries RAG `sources` (cited documents with breadcrumb metadata)
  - `POST /sessions/{id}/files` (multipart upload)
  - `POST /api/v1/feedback` (`{tags[], text, page}` → 201 `{id, created_at}`): persisted to Postgres `feedback` table; optional JWT links `user_id` (guests allowed); Redis fixed-window rate limit per client IP (`FEEDBACK_RATE_LIMIT_MAX` default 5 per `FEEDBACK_RATE_LIMIT_WINDOW_SECONDS` default 600s, 429 + `Retry-After`, Redis failure fails open). Table auto-created by `init_db()` (`Base.metadata.create_all`). Owner views via `docker exec pp26-postgres psql ... -c "SELECT created_at, tags, text, page FROM feedback ORDER BY created_at DESC LIMIT 20;"`.
  - Auth: `POST /auth/register`, `POST /auth/login` → JWT; `authInterceptor` attaches it to all HttpClient calls. Note: the SSE `fetch()` bypasses interceptors and reads the token from `localStorage` directly.
- **ChatMockService**: dormant in-memory implementation, kept as a dev fallback / future test double.
- **Integration details**: `INTEGRATION_GUIDE.md` (SSE contract), `proxy.conf.json` (`/api` → `http://localhost:8001`).

---

## 5. Key Layout & Positioning Specifications

To maintain layout integrity across devices and browser scales:

### A. Wildcard Error Page (`ErrorPageComponent`)
- **Desktop (`min-width: 769px`)**: container center at `61%` from the right edge (accounts for the `23.8%` sidebar). `right: 61%; transform: translate(50%, -50%); top: 50%;`.
- **Mobile (`max-width: 768px`)**: horizontal centering (`left: 50%; translate(-50%, -50%)`), width capped at `22rem`.

### B. Workspace Width (`EditingToolComponent`)
- `width: min(100%, 43.125rem)` inside `.editing-tool__workspace` — scaled 1.25× from `34.5rem` so 100% zoom matches the 125%-zoom reference proportions.

### C. Mobile Settings/History Drawers (`EditingTool` & `Translate`)
- Viewports `<= 768px`: right panel is `position: fixed`, off-screen (`translateX(100%)`), toggled via `RightSidebarService` (shared with the AppShell header button), auto-dismisses on backdrop click/swipe.

### D. Conversation History Panel & Toast Notifications
- `ConversationHistoryPanelComponent` is shared on chat conversations (`/ai-agent/chat/:id`, `/pp-documents-agent/chat/:id`) and both landings (`/ai-agent`, `/pp-documents-agent`). It is driven by `RightSidebarService`: mobile `isOpen` (off-canvas drawer default closed, `hasSidebar=true` shows shell mobile header toggle) and desktop `desktopOpen` (default expanded `16–20rem`, collapsed via `.history-toggle-btn`).
- Parent grids use `grid-template-columns: minmax(0,1fr) auto` (mobile `minmax(0,1fr)`); for landings wrap col 1 `<section>` and `<app-conversation-history-panel>` in a dedicated unpadded outer grid (`.landing-layout` / `.pp-docs-layout`) so the panel is NOT inset by section padding and fills top/bottom/right flush. Never add `col-start-2` to page templates — panel `:host` owns responsive layout. Desktop toggle button is `HistoryToggleComponent` (`app-history-toggle`) and right-sidebar `RightSidebarService` lifecycle (`setHasSidebar`/`setOpen` reset) is owned solely by `ConversationHistoryPanelComponent`, NOT duplicated in page classes.
- Panel only requests `/sessions` when `auth.isLoggedIn()` (guests see Sign In prompt without calling backend). `authInterceptor` only clears session/redirects on 401 when a token existed and URL is not login/register (redirects to `/login?reason=session_expired&redirect=<current url>`). Sidebar Feedback (`FeedbackService`) POSTs to `/api/v1/feedback` (never localStorage), with `isSubmitting` guard; on success shows toast and resets panel, on error keeps draft and shows error toast. `src/app/utils/safe-redirect.ts` (`resolveSafeRedirect`/`redirectQueryParams`) whitelists same-site paths for login/register return URLs (blocks `//`, backslashes, encoded `/%2F`, `/login`, external URLs). Navigation inside history resolves base path from current module (`/ai-agent` vs `/pp-documents-agent`) and closes mobile drawer after selection.
- Global notifications use custom `.app-toast` cards rendered by `AppShellComponent` outside `<main>` (`position: fixed`, top-center, `z-index: 10000`, opaque 4-type theme). Do **not** use `<ibm-toast>` — Carbon global CSS is intentionally not imported.

---

## 6. Development & Run Commands

### Prerequisites
- Node.js `>= 18`, npm `>= 9`; Python `>= 3.10` (backend venv); Docker Desktop (postgres/redis/qdrant).
- **Git**: `origin` = `https://github.com/YiYidecat/YiYiCatAI-Assistant` (public); single trunk branch `main` (local legacy branches consolidated in Day 1 stage-0 cleanup).

### Commands
- **Frontend**: `npm ci` (lockfile committed) → `npm start` (port 4200, proxies `/api` → 8001); CI/local gates: `npm run typecheck` + `npm run build` (production `fileReplacements` active). Browser E2E: `npm run test:e2e` (root `playwright.config.ts` + `e2e/` — 15 Playwright tests mocking `/api/**` via `page.route`, auto-start `ng serve` on 127.0.0.1:4200 unless `E2E_BASE_URL` set; chromium only). `PP2026-test/playwright.config.ts` baseURL defaults to `process.env.BASE_URL || 'http://localhost:4200'` (no longer `itu.int`).
- **Backend** (from `backend/pp-docs-agent`, use the project `.venv`):
  - Infra: `docker start itu-qdrant itu-postgres itu-redis` (see HANDOFF §2 for the docker-compose gotcha).
  - Tests: `.venv/Scripts/python -m pytest tests/ -v` (258 tests; `tests/conftest.py` stubs `sentence_transformers` when absent and disables query cache by default via `ENABLE_EMBEDDING_CACHE=false` env; cache tests opt in explicitly)
  - Serve: `PYTHONUTF8=1 HF_HUB_OFFLINE=1 .venv/Scripts/python -m uvicorn app.main:app --port 8001`
  - CORS & docs: `CORS_ORIGINS` (comma-separated, default `http://localhost:4200`) drives `allow_origins`; `/docs`, `/redoc`, `/openapi.json` only enabled when `Settings.is_dev_mode` is true (disabled in production `APP_ENV != dev` with `DEBUG=false`).

### Production containerization (Day 2–3, adapted for 方案三 on 2GB VPS)
- `Dockerfile.frontend` (multi-stage `node:20-bookworm-slim` → digest-pinned `nginx:stable-alpine` [1.30.9 / Alpine 3.24.4] with `RUN apk upgrade --no-cache`) + `nginx.prod.conf` (SPA `try_files`, `/api/` reverse proxy via snippet `/etc/nginx/snippets/proxy-api-common.inc` to `http://pp-docs-agent:8001` with NO trailing slash on `proxy_pass`, SSE `proxy_buffering off` + 600s read timeout). Nginx security snippet `/etc/nginx/snippets/security-headers.conf` is included at server level AND in every location that declares `add_header` (child `add_header` otherwise cancels server-level inheritance). It sets nosniff, X-Frame-Options SAMEORIGIN, Referrer-Policy, Permissions-Policy, COOP same-origin, CORP same-origin, and enforcing `Content-Security-Policy` (`default-src 'self'; script-src 'self'; script-src-attr 'unsafe-hashes' 'sha256-MhtPZXr7+LpJUY5qtMutB+qWfQtMaPccfe7QXtCcEYc='` [only matches Angular critical-CSS `<link onload="this.media='all'">`]; `style-src 'self' 'unsafe-inline'` [Angular component `<style>` injection + inline style bindings]; `img-src 'self' data: blob:`; `font-src 'self' data:`; `connect-src 'self'` [covers same-origin API + SSE]; `object-src 'none'`; `base-uri 'self'`; `form-action 'self'`; `frame-ancestors 'self'`; `upgrade-insecure-requests`). Verified on production Report-Only then enforced simulation with 0 violations. Login/register protection: `limit_req_zone` 5r/m (`zone=yiyicat_auth`, `burst=4 nodelay`, `limit_req_status 429`) on exact `/api/v1/auth/login` & `/register` locations with `real_ip_header X-Forwarded-For` + `real_ip_recursive on` trusting loopback/RFC1918 hops. Root `.dockerignore` and backend `.dockerignore` exclude models/venv/.env.
- `docker-compose.prod.yml` (`name: pp26-prod`): images `ghcr.io/${GHCR_OWNER}/pp26-{web,api}:${IMAGE_TAG}`, `pull_policy: missing` (works with manual `docker save`→`docker load` transfers and later CI `compose pull`). `web` binds `127.0.0.1:8080:80` only (for host Caddy on Day 4); Postgres/Redis/Qdrant live on `data-net` only with NO host port mappings; Qdrant pinned `v1.18.3` (matches local snapshot source version). Memory caps + tuned Postgres buffers for 2GB RAM.
- Backend production image installs `requirements-prod.lock` when `INSTALL_LOCAL_MODELS=false` (upgrades pip & setuptools>=78.1.1 in venv, and removes pip `_vendor` `vendor.txt`/`bom.cdx.json` SBOM manifests that falsely declare vendored setuptools 70.3.0 to Trivy; no torch/sentence-transformers) and compose injects `EMBEDDING_BACKEND=remote`, `RERANK_BACKEND=remote`, `INFERENCE_BASE_URL=http://100.98.203.54:18081`, `INFERENCE_API_KEY` from `/opt/pp26/.env` (chmod 600). Vectors are migrated via Qdrant snapshot restore, so no models or ingest run on the VPS.
- Public HTTPS (Day 4 AM, live): host **Caddy 2.11.9** (official apt repo, `systemctl` enabled, config `/etc/caddy/Caddyfile`) terminates TLS for `yiyicat-ai.online` and `www.yiyicat-ai.online` (separate Let's Encrypt certs) and reverse-proxies to `127.0.0.1:8080` (`flush_interval -1`, HSTS `max-age=31536000; includeSubDomains`, `-Server`). Public `http://` returns 308 → `https://`. `CORS_ORIGINS` includes `https://yiyicat-ai.online,https://www.yiyicat-ai.online` (untrusted origins rejected 400). VPS DNS was moved off timing-out Alibaba VPC resolvers to `223.5.5.5`/`119.29.29.29` via `/etc/netplan/99-public-dns.yaml` (mode 600).
- CI/CD (`.github/workflows/ci-cd.yml` + `scripts/deploy-prod.sh` + `.github/dependabot.yml`): Actions upgraded to `checkout@v7`/`setup-node@v7`/`setup-python@v7`/`docker/*@v4,v7` (Node 24 actions, no Node 20 deprecation), `trivy-action@v0.36.0`, `upload-artifact@v7`. Ruleset `protect-main` requires 5 checks on PR: `Secret Scan`, `Frontend Build`, `Backend Pytest` (installs `requirements-prod.lock` — no torch; bash syntax check on `scripts/*.sh`), `E2E UI Tests` (chromium Playwright suite against `ng serve` + API mocks, uploads report artifact), and `Build Images & Scan`. `build-and-scan` runs on PRs too (`load: true`, `pull: true`, `push: false`) and runs Trivy on BOTH images with `severity: CRITICAL,HIGH`, `ignore-unfixed: true`, `exit-code: '1'` (`!cancelled()` on Web scan so both report even if API fails). Push to `main` → GHCR `sha-<full sha>` + `latest` → `deploy-production` SSH (`deploy`@VPS) scp's compose + `backup-prod.sh`/`monitor-prod.sh`/`verify-backup-restore.sh` and runs `deploy-prod.sh` via `bash -s`. GHCR packages are **public**: deploy skips token login and runs `docker logout ghcr.io` to clear stale cached PATs (anonymous pull verified) — **`GHCR_PULL_TOKEN` expiry can no longer break deploys**. `deploy-prod.sh` rolls back on health/smoke failure and, on success, idempotently installs `deploy` crontab entries (7-day retention): `17 3 * * * backup-prod.sh` (pg_dump custom format + Qdrant snapshot via `data-net` + baseline counts/manifest; optional rclone sync & remote 7d cleanup via `/opt/pp26/backup.env` `RCLONE_REMOTE`) and `*/5 * * * * monitor-prod.sh` (checks `/`, `/ai-agent`, `/api/v1/pp-docs/health`, 2 consecutive failures alert once + recovery alert, Telegram/webhook via `/opt/pp26/monitor/monitor.env`, state/log in `/opt/pp26/monitor/`). `verify-backup-restore.sh` restores latest/specific backup into throwaway memory-capped temp PG (no host ports) and Qdrant (`127.0.0.1:16333`) containers and asserts exact row/points counts against backup-time baselines. `scripts/setup-uptimerobot.sh` provisions UptimeRobot 5-min monitors via official API v2 when `UPTIMEROBOT_API_KEY` is supplied. Auto smoke intentionally checks infra/health only (not PC inference).
- **Backend docs**: `backend/pp-docs-agent/README.md` (runbook + ADR index), `HANDOFF_当前进度_2026-10-15.md` (live progress + environment gotchas).

---

## 7. Domain Glossary

| Term | Meaning |
|---|---|
| **Chunk** | A retrieval unit produced by `scripts/chunker.py` (SectionAwareChunker) — carries `section_path`, `heading_level`, `page`, breadcrumb prefix `[Context Path: ITU PP-22 > …]`. |
| **Manifest** | `data/processed/manifest.json` — versioned data baseline for corpus–index drift checks (`scripts/checks/verify_baseline.py`). |
| **SourceDocument** | A cited reference attached to the final SSE chunk; rendered as "References & Cited Documents" cards in chat. |
| **ChatApiService** | Abstract DI token for all chat data access. Active adapter: `ChatRealApiService`. |
| **Category filter** | Optional `category` field (resolutions / contributions / constitution / convention) passed to the stream endpoint; backend filters Qdrant payload. Wired end-to-end: pp-documents-agent sends it per session via queryParams, chat-conversation applies it to every message in that conversation. Session-level persistence: the backend caches the category per session in Redis (`session:{id}:category`, 7-day TTL) and falls back to it when a message arrives without one — reopened sessions keep the filter (fixed 2026-10-19). |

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
| `/pp-documents-agent` (+ `/chat/:sessionId`) | PpDocumentsAgent / ChatConversation | authGuard |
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
- Panel only requests `/sessions` when `auth.isLoggedIn()` (guests see Sign In prompt without calling backend). `authInterceptor` only clears session/redirects on 401 when a token existed and URL is not login/register. Navigation inside history resolves base path from current module (`/ai-agent` vs `/pp-documents-agent`) and closes mobile drawer after selection.
- Global notifications use custom `.app-toast` cards rendered by `AppShellComponent` outside `<main>` (`position: fixed`, top-center, `z-index: 10000`, opaque 4-type theme). Do **not** use `<ibm-toast>` — Carbon global CSS is intentionally not imported.

---

## 6. Development & Run Commands

### Prerequisites
- Node.js `>= 18`, npm `>= 9`; Python `>= 3.10` (backend venv); Docker Desktop (postgres/redis/qdrant).
- **Git**: `origin` = `https://github.com/YiYidecat/YiYiCatAI-Assistant` (public); single trunk branch `main` (local legacy branches consolidated in Day 1 stage-0 cleanup).

### Commands
- **Frontend**: `npm ci` (lockfile committed) → `npm start` (port 4200, proxies `/api` → 8001); CI/local gates: `npm run typecheck` + `npm run build` (production `fileReplacements` active).
- **Backend** (from `backend/pp-docs-agent`, use the project `.venv`):
  - Infra: `docker start itu-qdrant itu-postgres itu-redis` (see HANDOFF §2 for the docker-compose gotcha).
  - Tests: `.venv/Scripts/python -m pytest tests/ -v`
  - Serve: `PYTHONUTF8=1 HF_HUB_OFFLINE=1 .venv/Scripts/python -m uvicorn app.main:app --port 8001`
  - CORS & docs: `CORS_ORIGINS` (comma-separated, default `http://localhost:4200`) drives `allow_origins`; `/docs`, `/redoc`, `/openapi.json` only enabled when `Settings.is_dev_mode` is true (disabled in production `APP_ENV != dev` with `DEBUG=false`).

### Production containerization (Day 2–3, adapted for 方案三 on 2GB VPS)
- `Dockerfile.frontend` (multi-stage `node:20-bookworm-slim` → `nginx:1.27-alpine`) + `nginx.prod.conf` (SPA `try_files`, `/api/` reverse proxy to `http://pp-docs-agent:8001` with NO trailing slash on `proxy_pass`, SSE `proxy_buffering off` + 600s read timeout). Root `.dockerignore` and backend `.dockerignore` exclude models/venv/.env.
- `docker-compose.prod.yml` (`name: pp26-prod`): images `ghcr.io/${GHCR_OWNER}/pp26-{web,api}:${IMAGE_TAG}`, `pull_policy: missing` (works with manual `docker save`→`docker load` transfers and later CI `compose pull`). `web` binds `127.0.0.1:8080:80` only (for host Caddy on Day 4); Postgres/Redis/Qdrant live on `data-net` only with NO host port mappings; Qdrant pinned `v1.18.3` (matches local snapshot source version). Memory caps + tuned Postgres buffers for 2GB RAM.
- Backend production image defaults `INSTALL_LOCAL_MODELS=false` (`requirements-prod.txt`, no torch/sentence-transformers) and compose injects `EMBEDDING_BACKEND=remote`, `RERANK_BACKEND=remote`, `INFERENCE_BASE_URL=http://100.98.203.54:18081`, `INFERENCE_API_KEY` from `/opt/pp26/.env` (chmod 600). Vectors are migrated via Qdrant snapshot restore, so no models or ingest run on the VPS.
- Public HTTPS (Day 4 AM, live): host **Caddy 2.11.9** (official apt repo, `systemctl` enabled, config `/etc/caddy/Caddyfile`) terminates TLS for `yiyicat-ai.online` and `www.yiyicat-ai.online` (separate Let's Encrypt certs) and reverse-proxies to `127.0.0.1:8080` (`flush_interval -1`, HSTS `max-age=31536000; includeSubDomains`, `-Server`). Public `http://` returns 308 → `https://`. `CORS_ORIGINS` includes `https://yiyicat-ai.online,https://www.yiyicat-ai.online` (untrusted origins rejected 400). VPS DNS was moved off timing-out Alibaba VPC resolvers to `223.5.5.5`/`119.29.29.29` via `/etc/netplan/99-public-dns.yaml` (mode 600).
- CI/CD (Day 4 PM–Day 6, `.github/workflows/ci-cd.yml` + `scripts/deploy-prod.sh` + `.github/dependabot.yml`): PR gates = Gitleaks full-history secret scan, Frontend typecheck+prod build, Backend pytest (CPU torch install; services pg/redis/qdrant `v1.18.3`), then image build on runner (push only on `main`/tags). Push to `main` → GHCR tags `sha-<full sha>` + Trivy (`exit-code: 0` initially) → `deploy-production` SSH (`deploy`@VPS) to `/opt/pp26` (`scp` compose + `bash -s` script) pulling `web`/`api` tags via `GHCR_PULL_TOKEN` (`read:packages` PAT) and rolling back on container-health OR public-smoke failure; persists `IMAGE_TAG` in `.env` and `.deployed_tag`. Auto smoke intentionally checks infra/health only (not PC inference) so releases succeed when demo model PC is off. `qdrant-client` pinned `>=1.18.0,<1.19.0`.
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

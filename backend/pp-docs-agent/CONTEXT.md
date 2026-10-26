# PP Documents Agent — Backend Technical Context & Architecture Documentation

## 1. Project Overview

`pp-docs-agent` is the backend microservice powering the **ITU AI Platform — PP Documents Agent**. It provides:
- User authentication & authorization (JWT, bcrypt password hashing, PostgreSQL persistent user storage).
- Multi-session chat management and persistent conversation memory in PostgreSQL.
- Hybrid Retrieval-Augmented Generation (RAG) agent driven by **LangGraph** with dynamic intent routing (`Router Node` → `Retrieve → Grade` self-check loop with bounded retry vs `Direct Generation`, R5).
- Session-level file upload (PDF / TXT parsing via `pdfplumber`) cached in **Redis** for contextual LLM queries.
- Real-time response streaming over **Server-Sent Events (SSE)**.

---

## 2. Technology Stack & Infrastructure

| Layer | Technology / Library | Description |
|---|---|---|
| **Language & Runtime** | Python 3.12 / Uvicorn | Async ASGI Server |
| **Web Framework** | FastAPI (≥0.115.0) | OpenAPI, Pydantic validation, CORS middleware |
| **Authentication & Security** | PyJWT (≥2.9.0), bcrypt | Bearer token authentication (HS256), salted hash verification |
| **Database (Relational)** | PostgreSQL + SQLAlchemy 2.0 (asyncpg) | Async ORM with UUID primary keys and `selectinload` |
| **Database Migration** | Alembic | DB schema migration management |
| **Vector Database** | Qdrant (client ≥1.12.0) | Vector similarity search (`query_points` API) |
| **Session Cache & Memory** | Redis (redis-py ≥5.0) | Session file storage & transient data cache |
| **AI / Agent Framework** | LangChain (≥0.3.0) & LangGraph (≥0.4.0) | StateGraph execution; LLM = Kimi (Moonshot OpenAI-compatible, default `kimi-k2.6`) |
| **Document Ingestion** | pdfplumber | Pure-Python PDF text extraction |

---

## 3. System Architecture & Data Flow

```
[ Frontend (Angular) ]
       │
       │ HTTP / REST / SSE (Bearer Token)
       ▼
[ FastAPI App (app/main.py) ]
       │
       ├──────► [ Auth Middleware / Dependencies (app/dependencies.py) ]
       │              └─ JWT Token verification (PyJWT) & User DB Lookup
       │
       ├──────► [ User & Session Management (app/api/auth.py, chat.py) ]
       │              └─ PostgreSQL (Users, ChatSessions, Messages)
       │
       ├──────► [ Session File Storage (app/api/files.py) ]
       │              └─ Parse PDF/TXT ──► Cache Extracted Text in Redis (session:{id}:files)
       │
       └──────► [ LangGraph Agent Stream (app/agent/graph.py) ]
                      │
                      ▼
               [ Router Node (LLM Intent Decision) ]
                      ├──────────────────────────┐
                      ▼                          ▼
               (Route: Retrieve)          (Route: Direct)
                      │                          │
                      ▼                          │
             [ Retrieve Node ]                   │
             (Hybrid: Dense+BM25→RRF→Rerank)    │
                      │                          │
                      ▼                          │
             [ Grade Node (R5) ]                 │
             (deterministic score threshold)     │
                 ├─ pass ──► [ Generate RAG Node ]
                 └─ fail ─── retry retrieve      │
                     (max attempts)      │       │
                                        ▼       ▼
             [ Generate RAG Node ]  [ Generate Direct Node ]
             (Docs + Redis Files)   (Redis Files Context)
                      │                          │
                      └────────────┬─────────────┘
                                   ▼
                       [ SSE Stream Chunk Output ]
                       (sources from final state via
                        astream messages+values, R5)
```

---

## 4. Key Directory Structure

```
backend/pp-docs-agent/
├── app/
│   ├── main.py              # Application entrypoint & CORS setup
│   ├── config.py            # Pydantic Settings & environment variables
│   ├── dependencies.py      # FastAPI Dependency Injections (Async DB Session, get_current_user)
│   ├── agent/               # LangGraph Agent Core
│   │   ├── state.py         # AgentState TypedDict (explicit keys: route_decision/retrieval_attempts/retrieval_grade)
│   │   ├── grader.py        # Deterministic retrieval grader (rerank-score threshold, fail-open)
│   │   ├── nodes.py         # Router, Retrieve, Grade, RAG & Direct LLM Nodes
│   │   ├── streaming.py     # AgentStreamRunner: graph → StreamChunk 流（写库先于 done 时序契约）
│   │   └── graph.py         # LangGraph StateGraph builder & singletons (self-check retry loop)
│   ├── api/                 # REST & SSE Endpoint Handlers
│   │   ├── router.py        # Master APIRouter aggregator
│   │   ├── auth.py          # /auth/register, /auth/login, /auth/me
│   │   ├── chat.py          # /pp-docs/sessions (CRUD & /stream SSE 薄壳，编排见 agent/streaming.py)
│   │   ├── files.py         # /pp-docs/sessions/{id}/files (PDF/TXT parser & Redis cache)
│   │   └── health.py        # /health check endpoint
│   ├── auth/                # Auth Logic
│   │   ├── jwt_handler.py   # JWT encoding & decoding via PyJWT
│   │   ├── password.py      # bcrypt password hashing
│   │   └── schemas.py       # Pydantic auth DTOs
│   ├── db/                  # Relational Database Layer
│   │   ├── database.py      # Async SQLAlchemy engine & sessionmaker
│   │   ├── models.py        # User, ChatSession, Message ORM models
│   │   └── crud.py          # Async CRUD queries (user, session, messages)
│   ├── rag/                 # Retrieval Augmented Generation Infrastructure
│   │   ├── embeddings.py    # Local BGE-M3 embeddings (sentence-transformers singleton)
│   │   ├── retriever.py     # Qdrant vector search wrapper (`query_points`)
│   │   └── prompts.py       # System prompts for Router, RAG, and Direct nodes
│   └── schemas/             # Pydantic DTOs
│       ├── chat.py          # ChatRequest, StreamChunk, SourceDocument
│       └── common.py        # Standard SuccessResponse
├── scripts/
│   ├── ingest.py            # PDF dataset parser & Qdrant vector store builder
│   ├── chunker.py           # SectionAwareChunker (structured chunking, ADR 0002)
│   ├── init_db.py           # PostgreSQL table initializer
│   └── checks/verify_baseline.py  # corpus–index drift check
├── tests/                   # pytest suite (214 passed after 候选 2/5 follow-up)
├── requirements.txt         # Python dependencies
├── .env                     # Local environment configurations (API keys, DSNs)
└── CONTEXT.md               # Context & Architecture documentation (this file)
```

---

## 5. API Endpoints Contract

### Authentication (`/api/v1/auth`)
- `POST /api/v1/auth/register` — Create a new user account (returns User object).
- `POST /api/v1/auth/login` — Authenticate credentials (returns `{ access_token, token_type: "bearer" }`).
- `GET /api/v1/auth/me` — Fetch currently authenticated user profile (requires `Authorization: Bearer <token>`).

### Chat & Sessions (`/api/v1/pp-docs/sessions`)
- `POST /api/v1/pp-docs/sessions` — Create a new chat session (Payload: `{ first_question: string }`).
- `GET /api/v1/pp-docs/sessions` — List all chat sessions for current user (ordered by `updated_at` desc).
- `GET /api/v1/pp-docs/sessions/{session_id}` — Get single session details including full message history.
- `DELETE /api/v1/pp-docs/sessions/{session_id}` — Delete a session and cascade delete its messages.
- `POST /api/v1/pp-docs/sessions/{session_id}/messages/stream` — SSE endpoint for sending user question and receiving streaming response chunk by chunk (`data: { id, content, done, error }`).

### Session Files (`/api/v1/pp-docs/sessions`)
- `POST /api/v1/pp-docs/sessions/{session_id}/files` — Upload PDF/TXT file (`multipart/form-data`). Text is extracted via `pdfplumber` and stored in Redis under `session:{session_id}:files`.

---

## 6. Critical Engineering Notes & Caveats

1. **PyJWT Usage**:
   - `python-jose` was replaced with `PyJWT` due to compatibility issues with newer Python (3.12+).
   - Exceptions are caught using `jwt.exceptions.InvalidTokenError`.

2. **Qdrant Client API Updates**:
   - `qdrant-client` ≥1.9 removed the legacy `.search()` method.
   - Use `client.query_points(collection_name=..., query=query_vector, ...).points` instead.

3. **SQLAlchemy Async Lazy Loading**:
   - Explicit `options(selectinload(ChatSession.messages))` is enforced in `crud.py` to prevent `MissingGreenlet` async lazy load crashes.

4. **Redis Key Expiry & Scope**:
   - Uploaded files in Redis use key `session:{session_id}:files` with a 24-hour TTL (`ex=86400`).
   - Single file extraction is capped at 10,000 characters to manage LLM context window cost.

5. **Token Expiration Policy**:
   - JWT access tokens expire after **60 minutes** by default (`JWT_ACCESS_TOKEN_EXPIRE_MINUTES`, `app/config.py`);
     override via env (e.g. 480 for 8 hours) in deployments that need longer sessions.

---

## 7. Architectural Decision Records (ADRs)

Key architectural decisions made for the production-ready evolution of `pp-docs-agent`:

- [ADR 0001: Hybrid Search & Re-ranking](docs/adr/0001-hybrid-search-and-reranking.md) — Two-stage retrieval (Dense + BM25 RRF fusion -> BGE-Reranker) to eliminate losses on ITU document/resolution numbers.
- [ADR 0002: Structured Section Chunking & Breadcrumbs](docs/adr/0002-structured-chunking-and-breadcrumbs.md) — Heading-aware section splitting with breadcrumb path headers (`[Context Path: ...]`) injected into every chunk.
- [ADR 0003: Workflow-guided ToolCalling Agent](docs/adr/0003-workflow-guided-tool-calling-agent.md) — LangGraph StateGraph orchestration combined with bounded LLM Function/Tool Calling nodes.
- [ADR 0004: Ragas Evaluation & Golden Dataset](docs/adr/0004-rag-evaluation-with-ragas-and-golden-dataset.md) — Quantitative RAG metrics (Faithfulness, Answer Relevance, Context Recall/Precision) with a 50+ item ITU Golden Dataset.

---

## 8. Roadmap & Enterprise Production Steps

Implementation status (updated 2026-10):
- [x] **ADR 0001**: Implemented — R3 hybrid retrieval (dense + app-layer BM25 → RRF → BGE-Reranker dual-backend with graceful degradation).
- [x] **ADR 0002**: Implemented — `scripts/chunker.py` structured chunking + breadcrumb metadata + manifest data baseline (R2, 2026-10-15).
- [x] **ADR 0003**: Partially implemented — R5 (2026-10-18) retrieval self-check/retry loop + explicit state governance + SSE sources via explicit state channel (full node-level Tool Calling remains open).
- [x] **ADR 0004**: Implemented — R4 evaluation framework (golden dataset, retrieval/answer evals, LLM-as-Judge, 2026-10-18).
- [ ] **Refresh Token Strategy**: Dual-token architecture (Access Token 60min + Refresh Token 7 days with DB/Redis rotation).
- [ ] **Redis LangGraph Checkpointer**: Integrate `langgraph-checkpoint-redis` for state checkpointing across multi-turn agent graphs.
- [ ] **Docker Containerization**: Finalize `docker-compose.yml` packaging PostgreSQL, Redis, Qdrant, and FastAPI into unified production deployment.

> 逐轮任务分解与进度坐标见根目录 `HANDOFF_当前进度_2026-10-15.md`（唯一活进度文档）。

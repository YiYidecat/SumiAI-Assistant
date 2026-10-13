# Handoff Document — PP26 ITU AI Platform

**Project Name**: ITU AI Platform — PP Documents Agent  
**Current Phase Completed**: Frontend-Backend API Integration & Joint Debugging (前后端接口对齐与初步联调)  
**Target Next Phase**: Agent Functional Testing & Answer Quality Evaluation (Agent 功能性测试与回答效果评估)  
**Date**: 2026-08-14  

---

## 1. Project Context & Current Progress Summary

### Completed Accomplishments
1. **Frontend (Angular 18 / Carbon Components / Tailwind CSS)**:
   - Built full AI Agent workspace UI including Navigation Sidebar, Mobile Drawer, Chat Conversation Page, File Dropzone, and Settings/History Panel.
   - **RAG Citation Cards**: Added dynamic **References & Cited Documents** component to display document titles, categories, source filenames, and match scores.
   - Unified design system targeting **Gibson typography** and ITU brand styling.
2. **Backend Microservice (`backend/pp-docs-agent`)**:
   - Implemented FastAPI async REST API with JWT bearer authentication (`PyJWT` + `bcrypt`).
   - Integrated PostgreSQL (`asyncpg` + `SQLAlchemy 2.0`) for user accounts, session state, and message history.
   - Built hybrid RAG Agent workflow using **LangGraph** (Router → Retrieve / Direct LLM → Stream Chunk).
   - **TDD Test Suite (21 passed tests)**: Created pytest test suites in `tests/` covering agent nodes, prompt safety against `{...}` KeyError crashes, router regex extraction, and source metadata schemas.
   - **Enterprise RAG ADRs (ADR 0001–0004)**: Architected 4 core ADRs for Enterprise production readiness (Hybrid Search, Section Chunking, ToolCalling Agent, Ragas Eval).
3. **Packaging & Migration Tooling**:
   - Created `clean_project.ps1` script to automate removal of non-portable binary caches (`node_modules`, `venv`, `dist`, `.angular`, `__pycache__`) before zipping for cross-PC migration.

---

## 2. Next Phase Focus & Recommended Skills

### Primary Objectives for Next Session:
1. **Agent Graph & Router Prompt Tuning (路由与问答节点调优)**:
   - Evaluate LLM Router decision accuracy (`retrieve` vs `direct`) under ambiguous domain queries.
   - Optimize RAG System Prompts (`app/rag/prompts.py`) to reduce hallucinations and enforce strict citation formatting.
2. **RAG Vector Search Recall & Precision Evaluation (检索精准度评估)**:
   - Test Qdrant vector retrieval (`app/rag/retriever.py`) top-k parameters and metadata filtering by document category (`resolutions`, `contributions`, `constitution`, `convention`).
   - Validate PDF ingestion chunking parameters (`chunk_size=1000`, `chunk_overlap=200`) in `scripts/ingest.py`.
3. **Edge Case & Error Handling Verification (边界与异常测试)**:
   - Test LLM timeouts, stream interruptions, large file extractions (>10,000 chars), and invalid JWT tokens.
   - Run pytest test suites in `backend/pp-docs-agent/tests`.

### Suggested Skills for Fresh Agent:
- `tdd`: Use for writing test-driven unit tests for agent nodes and RAG retriever functions.
- `diagnosing-bugs`: Use if LLM streaming breaks or vector retrieval quality degrades.
- `codebase-design`: Use if refactoring agent nodes or introducing multi-turn memory checkpointers.
- `project-memory`: Use to maintain `CONTEXT.md` synchronization as prompt or architecture changes occur.

---

## 3. Comprehensive Backend Architecture & File Role Breakdown

Below is the complete, file-by-file breakdown of the microservice located at `backend/pp-docs-agent/`.

```
backend/pp-docs-agent/
├── .env                     # [Config] Environment variables (API keys, DSNs, ports)
├── .env.example             # [Config] Template environment variable file
├── Dockerfile               # [Deploy] Container packaging script
├── CONTEXT.md               # [Doc] Microservice architecture & technical context
├── README.md                # [Doc] Developer setup & deployment guide
├── pyrightconfig.json       # [Dev] Python type checking configuration
├── requirements.txt         # [Dep] Python third-party dependencies
├── app/                     # [Core Application Source Code]
│   ├── main.py              # 1. FastAPI app entrypoint & middleware setup
│   ├── config.py            # 2. Pydantic environment configuration loader
│   ├── dependencies.py      # 3. Request dependency injectors (DB Session & Auth User)
│   ├── agent/               # [LangGraph Core]
│   │   ├── state.py         # 4. AgentState TypedDict definition
│   │   ├── nodes.py         # 5. Graph node handlers (Router, Retrieve, RAG, Direct)
│   │   └── graph.py         # 6. LangGraph StateGraph builder & execution singleton
│   ├── api/                 # [API Routes / Endpoints]
│   │   ├── router.py        # 7. Aggregator for all sub-routers
│   │   ├── auth.py          # 8. User registration, login, and /me endpoints
│   │   ├── chat.py          # 9. Chat session management & SSE stream endpoint
│   │   ├── files.py         # 10. Session file parser & Redis cache endpoint
│   │   └── health.py        # 11. System status check endpoint (DB/Redis/Qdrant)
│   ├── auth/                # [Authentication Logic]
│   │   ├── jwt_handler.py   # 12. PyJWT token encoder & decoder
│   │   ├── password.py      # 13. Bcrypt password hashing helper
│   │   └── schemas.py       # 14. Pydantic DTOs for Auth requests
│   ├── db/                  # [Persistence Layer]
│   │   ├── database.py      # 15. Async SQLAlchemy Engine & Session Maker
│   │   ├── models.py        # 16. User, ChatSession, Message ORM models
│   │   └── crud.py          # 17. Database async CRUD operations
│   ├── rag/                 # [RAG & Vector Search Layer]
│   │   ├── embeddings.py    # 18. OpenAI Embeddings wrapper (text-embedding-3-small)
│   │   ├── retriever.py     # 19. Qdrant vector similarity search client wrapper
│   │   └── prompts.py       # 20. System prompt templates (Router, RAG, Direct)
│   └── schemas/             # [Data Transfer Objects]
│       ├── chat.py          # 21. Chat request/response & SSE StreamChunk models
│       └── common.py        # 22. Standard SuccessResponse model
├── data/
│   └── raw/                 # [Raw Data Store] Storage for PDF ITU documents
├── scripts/
│   ├── ingest.py            # [ETL Pipeline] Offline PDF parsing, chunking & Qdrant ingestion
│   └── init_db.py           # [Init] PostgreSQL database table initializer
└── tests/                   # [Test Suite] Pytest integration test files
```

---

## 4. Detailed File Role & Execution Pipeline Analysis

### A. Initialization & Setup Phase (系统启动与初始化阶段)
1. **`app/config.py`**: Reads `.env` using Pydantic `BaseSettings`. Exports singleton `get_settings()` holding DB URLs, secret keys, and Qdrant DSNs.
2. **`app/db/database.py`**: Initializes SQLAlchemy `create_async_engine` and `async_sessionmaker` targeting PostgreSQL (`asyncpg`).
3. **`app/main.py`**: Creates the `FastAPI()` application instance, registers CORS middleware, executes `init_db` on startup lifespan, and mounts `/api/v1` routes via `app/api/router.py`.

### B. Data Ingestion Phase (离线数据清洗与向量入库阶段)
1. **`data/raw/`**: Contains ITU source documents (`Resolutions`, `Constitution & Convention`).
2. **`scripts/ingest.py`**: 
   - Uses `pdfplumber` to extract plain text from PDFs and `BeautifulSoup` to scrape ITU web links.
   - Splits text using `RecursiveCharacterTextSplitter` (`chunk_size=1000`, `chunk_overlap=200`).
   - Generates 1536-dimensional embeddings via `app/rag/embeddings.py` (`text-embedding-3-small`).
   - Creates collection in Qdrant and batch upserts `PointStruct` vectors with metadata payloads (`doc_title`, `category`, `source_file`).

### C. Authentication & Request Inspection Phase (鉴权与请求拦截阶段)
1. **`app/auth/password.py`**: Hashes raw passwords using `bcrypt` and verifies hash on login.
2. **`app/auth/jwt_handler.py`**: Encodes JWT payload with 8-hour expiry using `PyJWT` and decodes tokens from request HTTP headers.
3. **`app/api/auth.py`**: Handles `/api/v1/auth/register`, `/api/v1/auth/login`, and `/api/v1/auth/me`.
4. **`app/dependencies.py`**: FastAPI dependency injector `get_current_user` extracts `Authorization: Bearer <token>`, decodes JWT via `jwt_handler`, looks up user via `app/db/crud.py`, and blocks invalid requests with HTTP 401.

### D. Chat & Session Management Phase (会话状态与文件缓存阶段)
1. **`app/db/models.py`**: Defines SQLAlchemy models: `User` (1) ── (N) `ChatSession` (1) ── (N) `Message`.
2. **`app/db/crud.py`**: Provides async database operations (`create_session`, `get_session`, `create_message`, `delete_session`) enforcing explicit `selectinload` to prevent async greenlet crashes.
3. **`app/api/files.py`**: Handles PDF/TXT uploads for session scope. Parses document text with `pdfplumber` and caches parsed text in Redis under key `session:{session_id}:files` with a 24-hour TTL.
4. **`app/api/chat.py`**: Exposes `/api/v1/pp-docs/sessions` endpoints.

### E. Agent Reasoning & RAG Flow (Agent 智能体推理与 RAG 检索流转)
When a user submits a question to `/api/v1/pp-docs/sessions/{session_id}/messages/stream`:

```
               [ User Sends Message ]
                         │
                         ▼
        [ app/api/chat.py: send_message_stream ]
                         │
        1. Save User Message to PostgreSQL (crud.py)
        2. Fetch Uploaded Session Files from Redis
        3. Invoke LangGraph State Graph (graph.py)
                         │
                         ▼
             [ app/agent/graph.py ]
                         │
                         ▼
             [ Node 1: Router Node (nodes.py) ]
          Evaluates question intent using LLM
                         │
            ┌────────────┴────────────┐
            ▼                         ▼
   [ Route: Retrieve ]       [ Route: Direct ]
            │                         │
            ▼                         │
   [ Node 2: Retrieve Node ]          │
   Calls app/rag/retriever.py         │
   Executes Qdrant similarity search  │
            │                         │
            ▼                         │
   [ Node 3: Generate RAG ]           ▼
   Formats RAG_SYSTEM_PROMPT     [ Node 4: Generate Direct ]
   with Qdrant Docs + Redis      Formats DIRECT_SYSTEM_PROMPT
            │                    with Redis Files Context
            └────────────┬────────────┘
                         ▼
         [ LLM Stream Token Generator ]
                         │
                         ▼
         [ SSE Response: data: StreamChunk ]
                         │
                         ▼
        4. Save Complete Answer to PostgreSQL (crud.py)
```

1. **`app/agent/state.py`**: Defines `AgentState` containing `messages`, `category`, `retrieved_docs`, `uploaded_files`.
2. **`app/rag/prompts.py`**: Holds specialized system prompts for `ROUTER_SYSTEM_PROMPT`, `RAG_SYSTEM_PROMPT`, and `DIRECT_SYSTEM_PROMPT`.
3. **`app/rag/retriever.py`**: Executes vector similarity search against Qdrant (`qdrant_client.query_points`).
4. **`app/agent/nodes.py`**: 
   - `router_node`: LLM evaluates if ITU official domain knowledge is required.
   - `retrieve_node`: Fetches top-5 vector chunks from Qdrant.
   - `generate_rag_node`: Combines Qdrant vector chunks + Redis uploaded files + System Prompt into LLM streaming context.
   - `generate_direct_node`: Combines Redis uploaded files + System Prompt into LLM streaming context.
5. **`app/api/chat.py (event_generator)`**: Subscribes to `graph.astream_events()`, filters token stream events (`on_chat_model_stream`), yields SSE `data: {"id":..., "content":..., "done": false}`, and finally writes the full assistant response back to PostgreSQL.

---

## 5. Next Steps Action Plan for Fresh Agent

1. **Review Architecture**: Read `CONTEXT.md` and `HANDOFF.md`.
2. **Launch Backend Environment**:
   ```bash
   cd backend/pp-docs-agent
   # Verify virtual environment & environment variables
   python -m scripts.init_db
   python -m uvicorn app.main:app --reload --port 8000
   ```
3. **Execute Evaluation Tests**:
   - Run test suite: `pytest tests/`
   - Test RAG Retrieval accuracy by querying ITU PP-22 resolutions and comparing retrieved vector chunks in Qdrant.
   - Benchmark LLM latency and stream stability.

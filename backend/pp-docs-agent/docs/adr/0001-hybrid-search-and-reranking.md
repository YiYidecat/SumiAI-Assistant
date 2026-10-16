# ADR 0001: 采用混合检索 (Hybrid Search) 与重排序 (Re-ranking) 架构

## 状态 (Status)
Implemented（2026-10-15，R3 落地；实施记录见文末）

## 上下文 (Context)
在 ITU 政策与决议文档问答场景中，单纯依赖稠密向量检索（Dense Vector Search，如 `text-embedding-3-small`）存在明显缺陷：
1. **专有名词与编号失真**：ITU 领域充斥着精确代号（如 `Resolution 130 (Rev. Bucharest, 2022)`、`Article 48 §1`、`WTSA-24`），稠密向量容易将其泛化为宽泛的语义，无法保证精确命中特定条款。
2. **长文本向量稀释**：段落中包含大量背景叙述时，核心关键结论的向量相似度会被平均化。
3. **缺乏精排阶段**：Bi-Encoder（双塔向量模型）在海量召回阶段计算速度快，但无法捕捉 Query 与 Document 之间的深层交叉注意力（Cross-Attention）。

## 决策 (Decision)
升级 RAG 检索管道为 **两阶段检索体系 (Two-Stage Retrieval Pipeline)**：
1. **初筛阶段（召回 - Retrieval）**：采用 **混合检索（Hybrid Search）**
   - **Dense 向量检索**：捕获意图与模糊语义（Top-20）。
   - **Sparse 稀疏关键词检索（BM25）**：精确捕获决议编号、专有名词、机构缩写（Top-20）。
   - **RRF（Reciprocal Rank Fusion）倒数排名融合**：合并两路召回结果。
2. **精排阶段（重排序 - Re-ranking）**：采用 **Cross-Encoder 模型（如 BGE-Reranker）**
   - 对初筛出的候选切片进行 Query-Document 交叉打分，选出相关度最高的 Top-5 提供给 LLM。

## 后果 (Consequences)
- **正面影响**：
  - 极大提升对 ITU 决议编号、条文条款、专业术语的命中精度。
  - 减少喂给大模型的上下文噪声，降低幻觉率并节省 Token 消耗。
- **代价与权衡**：
  - 增加重排序模型的推理耗时（通常增加 50~150ms 延迟）。
  - 需要在 Qdrant 中配置稀疏向量或在应用层维护 BM25 索引。

## 实施记录 (Implementation Notes, R3)

- **召回（`app/rag/hybrid_retriever.py`）**：稠密 top-20（Qdrant）+ 应用层 BM25 top-20
  （`rank-bm25` 的 BM25Okapi，语料来自 Qdrant 全量 scroll 缓存，`refresh_corpus()`
  供 ingest 重建后刷新）→ RRF k=60 融合（`app/rag/rrf.py`，按排名融合规避两路分值尺度问题）。
- **查询改写（`app/rag/query_rewriter.py`）**：稠密路使用 LLM 改写后的语义 query；
  **BM25 稀疏路必须使用用户原始 query**（精确命中决议编号/术语，BRRag 已验证结论）。
  改写超时（默认 3s）或异常一律降级为原始 query。
- **精排（`app/rag/reranker.py`）**：`RerankerClient` 双后端——
  `local`（默认，sentence-transformers CrossEncoder 跑 CPU，适配无 NVIDIA GPU 的
  开发机：Intel Arc 核显不被 vLLM 支持）/ `vllm`（GPU 服务器部署）/ `none`。
  降级链：后端失败 → vllm 尝试本地模型 → 仍失败返回 RRF 融合顺序，不丢文档。
- **CPU 延迟实测**（`benchmarks/latency_probe.py`，3986 chunks）：
  稠密 ~170ms + 稀疏 ~20ms + 融合 ~0ms + 精排（10 候选 × 512 字符截断）~2.1s，
  合计 P50 ≈ 2.3s；生产 GPU/vLLM 后端预期回落到百毫秒级。

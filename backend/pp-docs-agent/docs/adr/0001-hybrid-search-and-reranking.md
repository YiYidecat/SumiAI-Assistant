# ADR 0001: 采用混合检索 (Hybrid Search) 与重排序 (Re-ranking) 架构

## 状态 (Status)
Accepted (已采纳)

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

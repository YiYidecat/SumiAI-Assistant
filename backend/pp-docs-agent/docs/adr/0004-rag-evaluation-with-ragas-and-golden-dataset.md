# ADR 0004: 采用 Ragas 自动化质量评估套件与黄金数据集

## 状态 (Status)
Implemented（2026-10-18，R4 落地；实施记录见文末）

> 注：实现采用自研轻量评测脚本（benchmarks/）而非 Ragas 框架——Ragas 的
> LLM 调用并发与 Kimi 组织并发=1 冲突，且仅需 4 个指标，自研更可控。
> 口径与 Ragas 对齐（faithfulness / relevance / completeness ≈ faithfulness /
> answer relevance / context recall），检索侧用精确 rank 指标（MRR/Recall/
> NDCG/Hit）替代采样式 context precision。

## 上下文 (Context)
在 RAG 系统从原型迈向生产落地的过程中，缺乏可量化的评估指标是导致研发效率低下的主要瓶颈：
1. **主观体感评价不可靠**：仅凭人工抽测几条提问无法代表系统对整体知识库的召回与回答质量。
2. **缺乏回归测试能力**：当更新向量模型、调整 Prompt 模板或修改数据切片参数时，无法判断变更导致整体回答质量提升还是下降。

## 决策 (Decision)
建立 **RAG 自动化量化评估与黄金数据集体系 (Automated RAG Evaluation & Golden Dataset)**：
1. **构建 Golden Dataset（黄金测试集）**：建立包含 50~100 组真实 ITU 问答的基准测试集，每条数据包含：
   - `question`: 用户提问
   - `ground_truth`: 专家给出的标准回答
   - `reference_contexts`: 标准出处切片/文档路径
2. **集成 Ragas 评估指标框架**：自动化计算 4 大核心维度量化得分（0.0 ~ 1.0）：
   - **Faithfulness (忠实度)**：检验回答是否 100% 忠实于检索到的上下文（抑制幻觉）。
   - **Answer Relevance (回答相关度)**：检验回答是否紧扣用户提问（无冗余废话）。
   - **Context Recall (检索召回率)**：检验黄金标准答案所需的知识点是否全部被检索出来。
   - **Context Precision (检索精确率)**：检验检索回来的切片中有效信息的排名位置。

## 后果 (Consequences)
- **正面影响**：
  - 拥有了客观、可重现的研发测量尺（Metric Benchmark），实现数据与算法迭代的 CI/CD 化。
  - 能在上线前自动化检测出大模型幻觉与检索丢失风险。
- **代价与权衡**：
  - 需前期人工或半自动化（用 LLM 辅助生成）构建黄金数据集。
  - 跑全量评测脚本时需要消耗一定数量的 LLM 评估 API Token。

## 实施记录 (Implementation Notes, R4)

- **黄金数据集**（`data/golden/golden_dataset.json`，72 题）：锚定生成——
  每题由 LLM 从指定 chunk 生成，gold label = 该 chunk 的 Qdrant point id；
  分层抽样 tune/holdout × resolutions/constitution/convention ×
  exact_lookup/clause_location/semantic，每格 12 题。生成器与冻结脚本：
  `benchmarks/build_golden_dataset.py` / `benchmarks/freeze_golden_dataset.py`。
  - **已知局限（数据集 v1）**：部分题目措辞带生成痕迹（"according to the
    excerpt"），不如真人提问自然——对检索指标影响微小，回答指标轻微偏乐观。
    题目自然化为 v2 改进项（不改动 gold label 即可重出基线）。
- **检索侧**（`benchmarks/retrieval_eval.py`）：真实混合检索管道跑全量，
  MRR / Recall@10 / NDCG@10 / Hit@10（`benchmarks/metrics.py` 纯函数），
  分 split 报告，对外只报 Holdout。
- **回答侧**（`benchmarks/answer_eval.py` + `benchmarks/judge.py`）：
  检索→RAG 生成→LLM-as-Judge 三段串行（Kimi 组织并发=1），
  faithfulness / relevance / completeness 各 1~5 分。
  Judge 与生成模型错开原则：本地仅 Kimi API 时为同 vendor 不同角色；
  `JUDGE_MODEL / JUDGE_API_KEY / JUDGE_BASE_URL` 可指向独立评审服务。
- **报告**（`benchmarks/make_report.py`）：结果 JSON → 单文件 HTML，
  Holdout 为主口径、Tune 附录，零部署。
- **评测配置化**：AutoBenchmark 思路——参数（top_k/rrf_k/是否改写）走
  `app/config.py` 环境变量，评测脚本零改动可复跑对比。

# ADR 0003: 采用 LangGraph 工作流引导的 ToolCalling 复合智能体架构

## 状态 (Status)
Accepted (已采纳)

## 上下文 (Context)
系统原有的单步路由架构（Router Node → Retrieve/Direct Node）为静态二选一流程：
1. 无法应对复杂的复合型提问（如多决议对比、跨章节追溯、外部 API 数据补全）。
2. 若直接改为纯自主型 ReAct 单体 Agent（Autonomous ReAct Loop），在生产环境中面临响应延迟不可控、Token 消耗剧增、易陷入死循环以及缺乏明确状态治理等严重问题。

## 决策 (Decision)
升级 Agent 编排模式为 **工作流引导的 ToolCalling 复合智能体 (Workflow-guided ToolCalling Agent Architecture)**：
1. **LangGraph StateGraph 控制主干**：通过显式状态图定义清晰的系统级工作流节点（用户鉴权 → 意图分支与任务拆解 → 执行节点 → 结果审核/格式化 → 响应输出）。
2. **节点内 Tool Calling / Function Calling**：在特定的执行节点中，为大模型配备具名工具函数（如 `qdrant_hybrid_search_tool`、`document_compare_tool`），大模型在限定的状态节点范围内自主决定调用哪些工具及其参数。
3. **状态机强类型治理**：在 `AgentState` 中显式维护 `messages`、`tools_executed`、`retrieved_docs`、`is_satisfied` 等状态迁移轨迹。

## 后果 (Consequences)
- **正面影响**：
  - 兼顾了商业级工程的**确定性（可预测、防死循环）**与大模型的**灵活性（动态工具调用）**。
  - 方便针对特定节点实施调试、重试（Retry）、人工介入（Human-in-the-loop）或针对性 Prompt 优化。
- **代价与权衡**：
  - 状态图设计复杂度上升，需要定义明确的节点迁移条件（Conditional Edges）。
  - 需要规范管理各 Tool 的描述词（Tool Description）与输入 Pydantic Schema。

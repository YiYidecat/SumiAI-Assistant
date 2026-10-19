"""LangGraph 状态图定义 - PP Documents Agent 的核心工作流

工作流结构（R5：检索质量自检回路，ADR 0003）：
    START → Router → [需要检索?]
        ├─ No  → Generate (Direct) → END
        └─ Yes → Retrieve → Grade ──通过──→ Generate (RAG) → END
                      ↑            └─未通过 & 未达上限──┘（重试：禁用 query 改写）
                      └─未通过 & 达上限 → Generate (RAG，附低置信提示) → END
"""

from langgraph.graph import StateGraph, END

from app.config import get_settings
from app.agent.state import AgentState
from app.agent.nodes import (
    router_node,
    retrieve_node,
    grade_retrieval_node,
    generate_rag_node,
    generate_direct_node,
)

settings = get_settings()


def route_decision(state: AgentState) -> str:
    """
    条件边：根据 Router 节点的决策结果选择下一个节点
    """
    decision = state.get("route_decision", "retrieve")
    if decision == "direct":
        return "generate_direct"
    return "retrieve"


def grade_decision(state: AgentState) -> str:
    """
    条件边：检索质量自检（R5）
    - 通过（或无分数 fail-open）→ 生成
    - 未通过且未达尝试上限 → 重试检索（retrieve 节点对重试禁用 query 改写）
    - 未通过且已达上限 → 仍生成，但 generate_rag 会附加低置信提示
    """
    grade = state.get("retrieval_grade") or {}
    if grade.get("passed", True):
        return "generate_rag"
    if state.get("retrieval_attempts", 0) < settings.retrieval_max_attempts:
        return "retrieve"
    return "generate_rag"


def build_agent_graph() -> StateGraph:
    """
    构建 PP Documents Agent 的 LangGraph 状态图

    Returns:
        编译后的可运行图
    """
    # 创建状态图
    workflow = StateGraph(AgentState)

    # 添加节点
    workflow.add_node("router", router_node)
    workflow.add_node("retrieve", retrieve_node)
    workflow.add_node("grade_retrieval", grade_retrieval_node)
    workflow.add_node("generate_rag", generate_rag_node)
    workflow.add_node("generate_direct", generate_direct_node)

    # 设置入口
    workflow.set_entry_point("router")

    # 添加条件边：Router → Retrieve 或 Generate Direct
    workflow.add_conditional_edges(
        "router",
        route_decision,
        {
            "retrieve": "retrieve",
            "generate_direct": "generate_direct",
        },
    )

    # 自检回路：Retrieve → Grade →（重试 Retrieve | 生成）
    workflow.add_edge("retrieve", "grade_retrieval")
    workflow.add_conditional_edges(
        "grade_retrieval",
        grade_decision,
        {
            "retrieve": "retrieve",
            "generate_rag": "generate_rag",
        },
    )

    # 添加固定边
    workflow.add_edge("generate_rag", END)
    workflow.add_edge("generate_direct", END)

    # 编译图
    compiled_graph = workflow.compile()
    return compiled_graph


# 模块级别单例
_graph = None


def get_agent_graph():
    """获取编译后的 Agent 图单例"""
    global _graph
    if _graph is None:
        _graph = build_agent_graph()
    return _graph

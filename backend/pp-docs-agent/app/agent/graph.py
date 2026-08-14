"""LangGraph 状态图定义 - PP Documents Agent 的核心工作流

工作流结构：
    START → Router → [需要检索?]
        ├─ Yes → Retrieve → Generate (RAG) → END
        └─ No  → Generate (Direct) → END
"""

from langgraph.graph import StateGraph, END

from app.agent.state import AgentState
from app.agent.nodes import (
    router_node,
    retrieve_node,
    generate_rag_node,
    generate_direct_node,
)


def route_decision(state: AgentState) -> str:
    """
    条件边：根据 Router 节点的决策结果选择下一个节点
    """
    decision = state.get("route_decision", "retrieve")
    if decision == "direct":
        return "generate_direct"
    return "retrieve"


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

    # 添加固定边
    workflow.add_edge("retrieve", "generate_rag")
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

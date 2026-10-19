"""Agent State 定义 - LangGraph 状态图的核心数据结构"""

from typing import Annotated, Sequence

from typing_extensions import TypedDict
from langchain_core.messages import BaseMessage
from langgraph.graph.message import add_messages


class AgentState(TypedDict):
    """
    Agent 工作状态

    Attributes:
        messages: 对话消息历史（自动累加）
        category: 前端传入的文档分类筛选条件
        retrieved_docs: 从 Qdrant 检索到的相关文档片段
        uploaded_files: 本会话用户上传的文件内容
        route_decision: Router 节点的路由决策（"retrieve" / "direct"）。
            必须显式声明——langgraph 会静默丢弃未声明的节点返回 key，
            不声明将导致 direct 路由永远不生效（R5 修复）
        retrieval_attempts: 已执行的检索次数（自检回路重试计数）
        retrieval_grade: 检索质量评分结果
            {"passed": bool, "top_score": float | None, "reason": str}
    """
    messages: Annotated[Sequence[BaseMessage], add_messages]
    category: str | None
    retrieved_docs: list[dict]
    uploaded_files: list[dict]
    route_decision: str
    retrieval_attempts: int
    retrieval_grade: dict | None

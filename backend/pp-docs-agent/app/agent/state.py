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
    """
    messages: Annotated[Sequence[BaseMessage], add_messages]
    category: str | None
    retrieved_docs: list[dict]
    uploaded_files: list[dict]

"""Agent 节点 - LangGraph 状态图中的各个处理节点"""

import logging
import re

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI

from app.config import get_settings
from app.agent.state import AgentState
from app.agent.grader import grade_retrieval
from app.rag.hybrid_retriever import get_hybrid_retriever
from app.rag.query_rewriter import rewrite_query
from app.rag.prompts import (
    RAG_SYSTEM_PROMPT,
    ROUTER_SYSTEM_PROMPT,
    DIRECT_SYSTEM_PROMPT,
)

logger = logging.getLogger(__name__)
settings = get_settings()

# 模块级缓存单例：ChatOpenAI 无状态，graph 内只读复用
_llm: ChatOpenAI | None = None


def get_llm() -> ChatOpenAI:
    """获取 LLM 实例单例（Kimi，OpenAI 兼容接口）"""
    global _llm
    if _llm is None:
        if not settings.kimi_api_key:
            raise RuntimeError(
                "KIMI_API_KEY 未配置，请在 .env 中设置后重启服务"
            )
        _llm = ChatOpenAI(
            model=settings.kimi_chat_model,
            api_key=settings.kimi_api_key,
            base_url=settings.kimi_base_url,
            # 注意：kimi-k2.6 等推理模型仅允许 temperature=1，故不显式指定
            streaming=True,
        )
    return _llm


def parse_router_decision(raw_text: str) -> str:
    """
    清洗并提取 Router LLM 的分类结果 ('retrieve' 或 'direct')。
    若存在前后缀、标点符号或代码块，进行正则匹配；无法识别时安全降级为 'retrieve'。
    """
    text = raw_text.strip().lower()
    if re.search(r"\bdirect\b", text):
        return "direct"
    if re.search(r"\bretrieve\b", text):
        return "retrieve"
    return "retrieve"


async def router_node(state: AgentState) -> dict:
    """
    路由节点：判断用户意图——是否需要检索 ITU 文档
    
    根据用户最新消息，让 LLM 判断应该走"检索"路径还是"直接回答"路径。
    """
    llm = get_llm()
    
    # 获取最后一条用户消息
    last_message = state["messages"][-1]
    
    response = await llm.ainvoke([
        SystemMessage(content=ROUTER_SYSTEM_PROMPT),
        HumanMessage(content=last_message.content),
    ])
    
    # 解析路由决策
    decision = parse_router_decision(str(response.content))
    
    return {"route_decision": decision}


async def retrieve_node(state: AgentState) -> dict:
    """
    检索节点：混合检索（稠密 + BM25 → RRF 融合 → 精排，ADR 0001）

    自检回路语义（R5）：retrieval_attempts > 0 表示重试——传 rewrite=False，
    稠密路回退原始 query（改写漂移是低分检索的常见成因）。改写开关是调用参数，
    不触碰共享单例状态，并发会话互不踩踏。
    """
    hybrid = get_hybrid_retriever()

    # 装配期挂载改写器（幂等，仅首次）：运行时的按次开关走 retrieve(rewrite=...)
    if settings.enable_query_rewrite and hybrid.rewriter is None:
        hybrid.set_rewriter(lambda q: rewrite_query(q, get_llm()))

    attempts = state.get("retrieval_attempts", 0)

    # 获取最后一条用户消息
    last_message = state["messages"][-1]
    category = state.get("category")

    docs = await hybrid.retrieve(
        user_query=last_message.content,
        category=category,
        rewrite=(attempts == 0),
    )

    return {"retrieved_docs": docs, "retrieval_attempts": attempts + 1}


async def grade_retrieval_node(state: AgentState) -> dict:
    """
    检索质量自检节点（ADR 0003）：确定性评分（精排分数阈值），零 LLM 调用。
    结果写入 state["retrieval_grade"]，由条件边决定重试或生成。
    """
    grade = grade_retrieval(
        state.get("retrieved_docs", []),
        threshold=settings.retrieval_pass_threshold,
    )
    if not grade["passed"]:
        logger.warning(
            "retrieval self-check failed: reason=%s top_score=%s attempt=%s",
            grade["reason"], grade["top_score"], state.get("retrieval_attempts"),
        )
    return {"retrieval_grade": grade}


async def generate_rag_node(state: AgentState) -> dict:
    """
    RAG 生成节点：基于检索到的文档以及会话上传的文件生成回答
    """
    llm = get_llm()
    docs = state.get("retrieved_docs", [])
    uploaded_files = state.get("uploaded_files", [])
    
    # 拼接向量库检索上下文
    context_parts = []
    for i, doc in enumerate(docs, 1):
        context_parts.append(
            f"[Document {i}] ({doc['doc_title']} - {doc['category']})\n{doc['text']}"
        )
    
    # 拼接用户上传的文件上下文
    for f in uploaded_files:
        context_parts.append(
            f"[User Uploaded File: {f.get('filename')}]\n{f.get('content')}"
        )

    context = "\n\n---\n\n".join(context_parts) if context_parts else "No relevant documents found."
    
    # 构建带上下文的 System Prompt
    system_prompt = RAG_SYSTEM_PROMPT.replace("{context}", context)

    # 检索自检未通过（重试达上限）：明示上下文置信度低，要求模型谨慎作答
    grade = state.get("retrieval_grade")
    if grade is not None and grade.get("passed") is False:
        system_prompt += (
            "\n\nNote: The retrieved documents have low confidence of relevance "
            "to the user's question. Answer cautiously based only on the context; "
            "if the context does not support an answer, clearly state that the "
            "documents do not contain enough information."
        )

    # 传入完整多轮历史（末条为当前用户消息），保证多轮记忆
    response = await llm.ainvoke([
        SystemMessage(content=system_prompt),
        *state["messages"],
    ])
    
    return {"messages": [response]}


async def generate_direct_node(state: AgentState) -> dict:
    """
    直接生成节点：包含会话上传文件（如有），回答用户的通用问题
    """
    llm = get_llm()
    uploaded_files = state.get("uploaded_files", [])
    
    system_content = DIRECT_SYSTEM_PROMPT
    if uploaded_files:
        files_text = "\n\n---\n\n".join(
            [f"[User Uploaded File: {f.get('filename')}]\n{f.get('content')}" for f in uploaded_files]
        )
        system_content += f"\n\nContext from user uploaded files:\n{files_text}"

    response = await llm.ainvoke([
        SystemMessage(content=system_content),
        *state["messages"],
    ])
    
    return {"messages": [response]}

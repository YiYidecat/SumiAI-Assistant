"""Agent 节点单元测试 (TDD) — 验证节点逻辑、Prompt 注入与异常防御"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from langchain_core.messages import AIMessage, HumanMessage

from app.agent.nodes import (
    router_node,
    retrieve_node,
    generate_rag_node,
    generate_direct_node,
)
from app.agent.state import AgentState


class TestRouterNode:
    """Router 决策节点测试"""

    @pytest.mark.asyncio
    @pytest.mark.parametrize(
        "llm_output, expected_route",
        [
            ("retrieve", "retrieve"),
            ("direct", "direct"),
            ("RETRIEVE", "retrieve"),
            ("Direct", "direct"),
            ("retrieve.", "retrieve"),
            ("Decision: retrieve", "retrieve"),
            ("```\ndirect\n```", "direct"),
            ("Based on the input, I choose: retrieve", "retrieve"),
            ("unknown gibberish", "retrieve"),  # 默认安全降级到 retrieve
        ],
    )
    async def test_router_decision_parsing(self, llm_output, expected_route):
        """测试 Router 对各类大模型返回格式（含标点、前后缀、大小写）的清洗提取"""
        mock_llm = MagicMock()
        mock_llm.ainvoke = AsyncMock(return_value=AIMessage(content=llm_output))

        state: AgentState = {
            "messages": [HumanMessage(content="What is Resolution 130?")],
            "category": None,
            "retrieved_docs": [],
            "uploaded_files": [],
        }

        with patch("app.agent.nodes.get_llm", return_value=mock_llm):
            result = await router_node(state)
            assert result["route_decision"] == expected_route


class TestRetrieveNode:
    """Retrieve 检索节点测试"""

    @pytest.mark.asyncio
    async def test_retrieve_node_invokes_retriever(self):
        """测试 retrieve_node 正确提取末条用户消息并调用混合检索器（R3）"""
        mock_retriever = MagicMock()
        mock_docs = [
            {
                "text": "Resolution 130 text",
                "category": "resolutions",
                "doc_title": "Res 130",
                "source_file": "res130.pdf",
                "chunk_index": 0,
                "score": 0.95,
            }
        ]
        mock_retriever.retrieve = AsyncMock(return_value=mock_docs)

        state: AgentState = {
            "messages": [
                HumanMessage(content="Previous message"),
                HumanMessage(content="Tell me about cybersecurity in Res 130"),
            ],
            "category": "resolutions",
            "retrieved_docs": [],
            "uploaded_files": [],
        }

        with patch("app.agent.nodes.get_hybrid_retriever", return_value=mock_retriever):
            result = await retrieve_node(state)

            mock_retriever.retrieve.assert_awaited_once_with(
                user_query="Tell me about cybersecurity in Res 130",
                category="resolutions",
                rewrite=True,
            )
            assert result["retrieved_docs"] == mock_docs


class TestGenerateRAGNode:
    """Generate RAG 生成节点测试"""

    @pytest.mark.asyncio
    async def test_generate_rag_node_basic(self):
        """测试基础 RAG 生成与上下文格式化"""
        mock_llm = MagicMock()
        mock_llm.ainvoke = AsyncMock(
            return_value=AIMessage(content="Resolution 130 deals with cybersecurity.")
        )

        state: AgentState = {
            "messages": [HumanMessage(content="Explain Res 130")],
            "category": "resolutions",
            "retrieved_docs": [
                {
                    "text": "Cybersecurity mandate of ITU",
                    "category": "resolutions",
                    "doc_title": "Resolution 130",
                    "source_file": "res130.pdf",
                    "chunk_index": 1,
                    "score": 0.9,
                }
            ],
            "uploaded_files": [
                {
                    "filename": "notes.txt",
                    "content": "Supplementary meeting notes.",
                }
            ],
        }

        with patch("app.agent.nodes.get_llm", return_value=mock_llm):
            result = await generate_rag_node(state)

            assert "messages" in result
            assert len(result["messages"]) == 1
            assert result["messages"][0].content == "Resolution 130 deals with cybersecurity."

            # 检查传给 LLM 的 prompt 是否包含了检索文档与上传文件
            call_messages = mock_llm.ainvoke.call_args[0][0]
            system_msg = call_messages[0].content
            assert "Resolution 130" in system_msg
            assert "Supplementary meeting notes." in system_msg

    @pytest.mark.asyncio
    async def test_generate_rag_node_handles_curly_braces_in_docs_without_crashing(self):
        """
        防崩溃测试：当检索文档或上传文件中含有花括号（如 JSON、模板变量）时，
        节点应正常工作，不得因 str.format() 抛出 KeyError 异常。
        """
        mock_llm = MagicMock()
        mock_llm.ainvoke = AsyncMock(
            return_value=AIMessage(content="Handled special characters safely.")
        )

        state: AgentState = {
            "messages": [HumanMessage(content="Parse this payload")],
            "category": None,
            "retrieved_docs": [
                {
                    "text": 'Sample JSON payload: {"key": "{value}", "format_test": 123}',
                    "category": "technical",
                    "doc_title": "Payload Doc",
                    "source_file": "test.pdf",
                    "chunk_index": 0,
                    "score": 0.8,
                }
            ],
            "uploaded_files": [
                {
                    "filename": "code.py",
                    "content": 'def test(): return f"{template_var}"',
                }
            ],
        }

        with patch("app.agent.nodes.get_llm", return_value=mock_llm):
            # 如果存在 format() 缺陷，此处会直接抛出 KeyError
            result = await generate_rag_node(state)
            assert result["messages"][0].content == "Handled special characters safely."


class TestGenerateDirectNode:
    """Generate Direct 直接生成节点测试"""

    @pytest.mark.asyncio
    async def test_generate_direct_node_without_files(self):
        """测试无上传文件时的直接回答"""
        mock_llm = MagicMock()
        mock_llm.ainvoke = AsyncMock(return_value=AIMessage(content="Hello! How can I assist you?"))

        state: AgentState = {
            "messages": [HumanMessage(content="Hello")],
            "category": None,
            "retrieved_docs": [],
            "uploaded_files": [],
        }

        with patch("app.agent.nodes.get_llm", return_value=mock_llm):
            result = await generate_direct_node(state)
            assert result["messages"][0].content == "Hello! How can I assist you?"

    @pytest.mark.asyncio
    async def test_generate_direct_node_with_uploaded_files(self):
        """测试附带上传文件时的直接回答"""
        mock_llm = MagicMock()
        mock_llm.ainvoke = AsyncMock(return_value=AIMessage(content="Based on your file..."))

        state: AgentState = {
            "messages": [HumanMessage(content="Summarize my uploaded file")],
            "category": None,
            "retrieved_docs": [],
            "uploaded_files": [{"filename": "brief.txt", "content": "Project brief content"}],
        }

        with patch("app.agent.nodes.get_llm", return_value=mock_llm):
            result = await generate_direct_node(state)
            call_messages = mock_llm.ainvoke.call_args[0][0]
            system_msg = call_messages[0].content
            assert "Project brief content" in system_msg

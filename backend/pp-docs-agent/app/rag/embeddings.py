"""Embedding 封装 - 使用 OpenAI text-embedding-3-small"""

from langchain_openai import OpenAIEmbeddings

from app.config import get_settings

settings = get_settings()


def get_embeddings() -> OpenAIEmbeddings:
    """获取 OpenAI Embedding 模型实例"""
    return OpenAIEmbeddings(
        model=settings.openai_embedding_model,
        openai_api_key=settings.openai_api_key,
    )

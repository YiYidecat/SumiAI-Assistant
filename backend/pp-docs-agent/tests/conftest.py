"""测试全局配置：未安装 sentence-transformers/torch 时提供轻量模块 stub。

CI 使用无 torch 的 requirements-ci.lock 运行 pytest；涉及本地 CrossEncoder /
SentenceTransformer 的单测均通过 monkeypatch 替换其类，因此这里只需保证模块与
属性存在，使 monkeypatch.setattr(..., raising=True) 正常工作。
"""

import sys
from types import ModuleType

import pytest

try:
    import sentence_transformers  # noqa: F401
except ImportError:
    stub = ModuleType("sentence_transformers")

    class SentenceTransformer:
        def __init__(self, *args, **kwargs):
            raise RuntimeError("sentence-transformers stub: model loading disabled in unit tests")

    class CrossEncoder:
        def __init__(self, *args, **kwargs):
            raise RuntimeError("sentence-transformers stub: model loading disabled in unit tests")

    stub.SentenceTransformer = SentenceTransformer
    stub.CrossEncoder = CrossEncoder
    sys.modules["sentence_transformers"] = stub


@pytest.fixture(autouse=True)
def _disable_query_cache_by_default(monkeypatch):
    """单测默认关闭查询向量缓存，避免共享 Redis 造成跨用例污染；缓存测试显式开启"""
    monkeypatch.setenv("ENABLE_EMBEDDING_CACHE", "false")

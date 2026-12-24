"""RerankerClient —— Cross-Encoder 精排（ADR 0001），多后端 + 逐级降级

后端：
- local（默认）：本地 sentence-transformers CrossEncoder 跑 CPU。
- vllm：调用 vLLM/TEI rerank 服务（部署环境），失败可尝试本地模型兜底。
- remote：通过私网隧道（Tailscale）调用本地推理机的 rerank 接口，失败绝不回退本地模型。
- none：关闭精排（直接返回输入）。

降级链：后端失败 →（仅 vllm 时尝试本地模型）→ 仍失败则原样返回融合顺序，
绝不丢文档、绝不向外抛异常。
"""

import logging

import httpx

from app.config import get_settings
from app.rag.remote_inference import bearer_headers, normalize_inference_base_url

logger = logging.getLogger(__name__)


class RerankerClient:
    """Cross-Encoder 精排客户端（模型懒加载，模块内按需复用）"""

    def __init__(
        self,
        backend: str | None = None,
        model: str | None = None,
        vllm_url: str | None = None,
        fallback_model: str | None = None,
        device: str | None = None,
        inference_base_url: str | None = None,
        inference_api_key: str | None = None,
        inference_timeout: float | None = None,
    ):
        s = get_settings()
        self.backend = (backend if backend is not None else s.rerank_backend).lower()
        self.model = model if model is not None else s.rerank_model
        self.vllm_url = vllm_url if vllm_url is not None else s.vllm_rerank_url
        self.fallback_model = fallback_model if fallback_model is not None else self.model
        self.device = device if device is not None else "cpu"
        base = normalize_inference_base_url(
            inference_base_url if inference_base_url is not None else s.inference_base_url
        )
        self.remote_rerank_url = f"{base}/v1/rerank" if base else ""
        self.inference_api_key = (
            inference_api_key if inference_api_key is not None else s.inference_api_key
        )
        self.inference_timeout = (
            inference_timeout if inference_timeout is not None else s.inference_timeout
        )
        self._encoder = None

    def _load_encoder(self, model: str):
        """懒加载本地 CrossEncoder（延迟 import，避免无模型环境启动即炸）"""
        import sentence_transformers

        return sentence_transformers.CrossEncoder(model, device=self.device)

    def _local_scores(self, query: str, docs: list[dict], model: str | None = None) -> list[float]:
        model = model or self.model
        if self._encoder is None:
            self._encoder = self._load_encoder(model)
        # CPU 推理延迟控制：只拿每条 chunk 的前 N 字符打分（chunk 首段即面包屑+核心内容）
        max_chars = get_settings().rerank_max_chars
        pairs = [(query, d.get("text", "")[:max_chars]) for d in docs]
        return list(self._encoder.predict(pairs))

    def _vllm_scores(self, query: str, docs: list[dict]) -> list[float]:
        resp = httpx.post(
            self.vllm_url,
            json={"query": query, "documents": [d.get("text", "") for d in docs]},
            timeout=30.0,
        )
        resp.raise_for_status()
        results = resp.json()["results"]
        scores = [0.0] * len(docs)
        for r in results:
            scores[r["index"]] = r["relevance_score"]
        return scores

    def _remote_scores(self, query: str, docs: list[dict]) -> list[float]:
        """调用本地推理机的远程重排接口（带 Token 与短超时，不加载任何本地模型）"""
        if not self.remote_rerank_url:
            raise RuntimeError("RERANK_BACKEND=remote 时必须配置 INFERENCE_BASE_URL")
        max_chars = get_settings().rerank_max_chars
        resp = httpx.post(
            self.remote_rerank_url,
            headers=bearer_headers(self.inference_api_key),
            json={
                "model": self.model,
                "query": query,
                "documents": [d.get("text", "")[:max_chars] for d in docs],
            },
            timeout=self.inference_timeout,
        )
        resp.raise_for_status()
        results = resp.json()["results"]
        scores = [0.0] * len(docs)
        for r in results:
            scores[r["index"]] = float(r["relevance_score"])
        return scores

    def rerank(self, query: str, docs: list[dict], top_n: int) -> list[dict]:
        """按相关度降序返回 top_n 文档；任何失败路径降级为融合顺序截断。"""
        if not docs:
            return []
        if self.backend == "none":
            return docs[:top_n]

        scores: list[float] | None = None
        try:
            if self.backend == "vllm":
                scores = self._vllm_scores(query, docs)
            elif self.backend == "remote":
                scores = self._remote_scores(query, docs)
            else:
                scores = self._local_scores(query, docs)
        except Exception:
            logger.warning("rerank backend [%s] failed", self.backend, exc_info=True)
            if self.backend == "vllm":
                # 部署服务器不可达时尝试本地模型兜底
                try:
                    scores = self._local_scores(query, docs, model=self.fallback_model)
                except Exception:
                    logger.warning("local rerank fallback failed, using fused order", exc_info=True)
            # backend == "remote" 时绝不回退本地模型（低配 VPS 加载 CrossEncoder 会 OOM）

        if scores is None:
            return docs[:top_n]

        order = sorted(range(len(docs)), key=lambda i: scores[i], reverse=True)[:top_n]
        return [{**docs[i], "score": float(scores[i])} for i in order]

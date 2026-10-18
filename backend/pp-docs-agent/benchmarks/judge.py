"""LLM-as-a-Judge —— 回答侧质量评分（ADR 0004：faithfulness / relevance / completeness）

注意（BRRag 结论 #4）：judge 模型应与生成模型错开。本地仅 Kimi API 时
默认同 vendor 不同角色（独立 judge prompt），settings 可提供独立
judge_model / judge_api_key / judge_base_url 指向其他模型服务。

每个维度输出 1~5 整数分；解析失败重试一次，仍失败记 None（不计入均值）。
"""

import json
import logging
import re
from dataclasses import dataclass, field

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI

from app.config import get_settings

logger = logging.getLogger(__name__)

RUBRIC = """You are a strict evaluator for an ITU document QA system.
Score the ASSISTANT ANSWER on three dimensions, each 1-5 (integers only):

1. faithfulness: Is every claim in the answer grounded in the CONTEXT? (5=all grounded, 1=hallucinated)
2. relevance: Does the answer address the QUESTION directly? (5=fully on-topic, 1=irrelevant)
3. completeness: Does the answer cover what the REFERENCE ANSWER covers (same key points)? (5=covers all, 1=misses everything)

Rules:
- Judge ONLY from the given CONTEXT, QUESTION, and REFERENCE ANSWER.
- Do not use outside knowledge.
- Output STRICT JSON only: {{"faithfulness": <1-5>, "relevance": <1-5>, "completeness": <1-5>}}

QUESTION:
{question}

CONTEXT (retrieved documents):
{context}

REFERENCE ANSWER:
{reference}

ASSISTANT ANSWER:
{answer}"""

SCORE_RE = re.compile(r'"?(faithfulness|relevance|completeness)"?\s*:\s*(\d)')


@dataclass
class JudgeResult:
    faithfulness: int | None = None
    relevance: int | None = None
    completeness: int | None = None

    def as_dict(self) -> dict:
        return {
            "faithfulness": self.faithfulness,
            "relevance": self.relevance,
            "completeness": self.completeness,
        }


def get_judge_llm() -> ChatOpenAI:
    """Judge 专用 LLM 客户端：默认与生成模型同 vendor（本地约束），可独立配置"""
    s = get_settings()
    return ChatOpenAI(
        model=s.judge_model or s.kimi_chat_model,
        api_key=s.judge_api_key or s.kimi_api_key,
        base_url=s.judge_base_url or s.kimi_base_url,
    )


def parse_scores(raw: str) -> JudgeResult | None:
    """从 judge 输出解析三分；解析失败返回 None"""
    pairs = dict((k, int(v)) for k, v in SCORE_RE.findall(raw))
    if not pairs:
        return None
    result = JudgeResult(
        faithfulness=pairs.get("faithfulness"),
        relevance=pairs.get("relevance"),
        completeness=pairs.get("completeness"),
    )
    # 至少解析出两个维度才算成功
    return result if sum(v is not None for v in result.as_dict().values()) >= 2 else None


async def judge_answer(
    llm,
    question: str,
    context: str,
    reference: str,
    answer: str,
) -> JudgeResult:
    """评分单条回答；任何失败路径返回全 None（评测不中断）"""
    prompt = RUBRIC.format(question=question, context=context, reference=reference, answer=answer)
    for attempt in range(2):
        try:
            resp = await llm.ainvoke([
                SystemMessage(content="You output strict JSON only."),
                HumanMessage(content=prompt),
            ])
            result = parse_scores(str(resp.content))
            if result:
                return result
        except Exception:
            logger.warning("judge attempt %d failed", attempt + 1, exc_info=True)
    return JudgeResult()


def mean_or_none(values: list[int | None]) -> float | None:
    valid = [v for v in values if v is not None]
    return round(sum(valid) / len(valid), 3) if valid else None

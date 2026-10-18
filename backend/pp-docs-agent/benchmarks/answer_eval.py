"""回答侧评测 —— 对黄金数据集走"检索→生成→LLM-as-Judge"全链路

ADR 0004 口径：
- 检索用真实混合检索管道（与线上一致）
- 生成用 RAG_SYSTEM_PROMPT（与 generate_rag_node 同 prompt，非流式）
- Judge 评分 faithfulness / relevance / completeness（1-5）
- 只对外报 Holdout；Tune 用于调参防过拟合

注意：每题 3 次 LLM 调用（改写 + 生成 + 评审），Kimi 组织并发=1，全程串行。
Holdout 30 题预计 10~15 分钟。

用法（需 Qdrant + 已冻结的黄金数据集）：
    .venv/Scripts/python -m benchmarks.answer_eval --split holdout
"""

import argparse
import asyncio
import json
import time
from collections import defaultdict
from pathlib import Path

from langchain_core.messages import HumanMessage, SystemMessage

from app.config import get_settings
from app.agent.nodes import get_llm
from app.rag.hybrid_retriever import get_hybrid_retriever
from app.rag.prompts import RAG_SYSTEM_PROMPT
from benchmarks.golden import load_golden
from benchmarks.judge import JudgeResult, get_judge_llm, judge_answer, mean_or_none


def _build_context(docs: list[dict]) -> str:
    parts = [
        f"[Document {i}] ({d['doc_title']} - {d['category']})\n{d['text']}"
        for i, d in enumerate(docs, 1)
    ]
    return "\n\n---\n\n".join(parts) if parts else "No relevant documents found."


async def _with_rl_retry(coro_fn, retries: int = 4):
    """Kimi 组织级限流 RPM=3 / 并发=1：429 时退避重试，其余异常向上抛"""
    for attempt in range(retries):
        try:
            return await coro_fn()
        except Exception as e:
            if "429" in str(e) or "rate_limit" in str(e):
                wait = 20.0 * (attempt + 1)
                print(f"  [429] retry in {wait:.0f}s (attempt {attempt + 1})")
                await asyncio.sleep(wait)
                continue
            raise
    raise RuntimeError("LLM call failed after 429 retries")


async def run(split: str | None, verbose: bool = False) -> dict:
    settings = get_settings()
    items = load_golden()
    if split:
        items = [i for i in items if i["split"] == split]

    llm = get_llm()          # 生成模型（与线上一致）
    judge = get_judge_llm()  # 评审模型（可独立配置，见 ADR 0004 口径）
    hybrid = get_hybrid_retriever()

    per_split: dict[str, dict[str, list]] = defaultdict(lambda: defaultdict(list))
    details = []
    t0 = time.perf_counter()
    for n, item in enumerate(items, 1):
        try:
            # 1) 检索（真实管道；本脚本未挂 rewriter，检索侧不调 LLM）
            docs = await hybrid.retrieve(user_query=item["question"], category=None)
            context = _build_context(docs)

            # 2) 生成（与 generate_rag_node 同 prompt）
            prompt = RAG_SYSTEM_PROMPT.replace("{context}", context)
            resp = await _with_rl_retry(lambda: llm.ainvoke([
                SystemMessage(content=prompt),
                # 单轮：仅当前问题（历史影响属 R1 范畴，不在 R4 评测面）
                HumanMessage(content=item["question"]),
            ]))
            answer = str(resp.content)

            # 3) 评审
            score = await _with_rl_retry(lambda: judge_answer(
                judge,
                question=item["question"],
                context=context,
                reference=item["reference_answer"],
                answer=answer,
            ))
        except Exception as e:
            print(f"[{n}/{len(items)}] {item['id']} FAILED: {type(e).__name__}: {str(e)[:120]}")
            score = JudgeResult()

        bucket = per_split[item["split"]]
        bucket["faithfulness"].append(score.faithfulness)
        bucket["relevance"].append(score.relevance)
        bucket["completeness"].append(score.completeness)
        details.append({
            "id": item["id"], "split": item["split"], "question": item["question"],
            "scores": score.as_dict(),
        })
        if verbose:
            print(f"[{n}/{len(items)}] {item['id']} {score.as_dict()}")

    elapsed = time.perf_counter() - t0
    report = {"n_queries": len(items), "elapsed_s": round(elapsed, 1), "splits": {}, "details": details}
    for sp, bucket in per_split.items():
        report["splits"][sp] = {
            "n": len(bucket["faithfulness"]),
            "faithfulness": mean_or_none(bucket["faithfulness"]),
            "relevance": mean_or_none(bucket["relevance"]),
            "completeness": mean_or_none(bucket["completeness"]),
        }
    return report


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--split", choices=["tune", "holdout"], default="holdout")
    parser.add_argument("--verbose", action="store_true")
    parser.add_argument("--output", default=None, help="默认 benchmarks/results/answer_eval_<split>.json")
    args = parser.parse_args()

    report = asyncio.run(run(args.split, args.verbose))

    out = Path(args.output or f"benchmarks/results/answer_eval_{args.split}.json")
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    print(f"\n=== 回答侧评测（{report['n_queries']} queries，{report['elapsed_s']}s）===")
    for sp, r in report["splits"].items():
        print(f"  [{sp}] n={r['n']} faithfulness={r['faithfulness']} "
              f"relevance={r['relevance']} completeness={r['completeness']}")
    print(f"→ {out.resolve()}")


if __name__ == "__main__":
    main()

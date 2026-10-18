"""黄金数据集生成器 —— 锚定真实 chunk 的 LLM 出题（ADR 0004）

每个 QA 对从指定 chunk 生成，gold label = 该 chunk 的 Qdrant point id
（semantic 类型额外纳入同 section 的兄弟 chunk）。题目分三类：
exact_lookup（精确编号查找）/ clause_location（条款定位）/ semantic（语义综合）。

用法（在 backend/pp-docs-agent 下，需 Qdrant + KIMI_API_KEY）：
    .venv/Scripts/python -m benchmarks.build_golden_dataset
    .venv/Scripts/python -m benchmarks.build_golden_dataset --per-cell 4

产出：
    data/golden/candidates.json        候选数据集（人工抽查后由 freeze 转为正式集）
    benchmarks/results/golden_review.md  人读抽查表（markdown 表格）
"""

import argparse
import asyncio
import json
import logging
import random
import re
from pathlib import Path

from langchain_core.messages import HumanMessage, SystemMessage
from langchain_openai import ChatOpenAI
from qdrant_client import QdrantClient

from app.config import get_settings
from benchmarks.golden import DEFAULT_PER_STRATUM, VALID_QUESTION_TYPES

logging.basicConfig(level=logging.INFO, format="[%(levelname)s] %(message)s")
logger = logging.getLogger(__name__)

CATEGORIES = ["resolutions", "constitution", "convention"]
SPLITS = ["tune", "holdout"]

PROMPTS = {
    "exact_lookup": (
        "You create evaluation questions for an ITU document QA system.\n"
        "Below is an excerpt from ITU document \"{doc_title}\", section \"{section_path}\" (page {page}):\n\n"
        "\"\"\"\n{text}\n\"\"\"\n\n"
        "Write ONE factual lookup question whose answer is found precisely in this excerpt — "
        "asking for a specific number, name, date, edition, or title mentioned here "
        "(e.g. about a resolution number, conference city/year, or article reference).\n"
        "The question must be fully answerable from this text alone.\n"
        'Output STRICT JSON only: {{"question": "...", "reference_answer": "..."}} '
        "(reference_answer ≤ 50 words, English)."
    ),
    "clause_location": (
        "You create evaluation questions for an ITU document QA system.\n"
        "Below is an excerpt from ITU document \"{doc_title}\", section \"{section_path}\" (page {page}):\n\n"
        "\"\"\"\n{text}\n\"\"\"\n\n"
        "Write ONE question asking WHAT this clause/section stipulates, instructs, resolves, or establishes. "
        "The answer must be grounded in this excerpt.\n"
        'Output STRICT JSON only: {{"question": "...", "reference_answer": "..."}} '
        "(reference_answer ≤ 50 words, English)."
    ),
    "semantic": (
        "You create evaluation questions for an ITU document QA system.\n"
        "Below is an excerpt from ITU document \"{doc_title}\", section \"{section_path}\" (page {page}):\n\n"
        "\"\"\"\n{text}\n\"\"\"\n\n"
        "Write ONE natural question a delegate at the ITU Plenipotentiary Conference might ask, "
        "that this section (together with its immediate context in the same section) can answer. "
        "It may require light synthesis but must NOT go beyond what such sections typically contain.\n"
        'Output STRICT JSON only: {{"question": "...", "reference_answer": "..."}} '
        "(reference_answer ≤ 50 words, English)."
    ),
}


def _parse_json_object(raw: str) -> dict | None:
    """从 LLM 输出中提取第一个 JSON 对象（容忍 code fence 与前后缀）"""
    text = raw.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*?\})\s*```", text, re.DOTALL)
    if fence:
        text = fence.group(1)
    else:
        match = re.search(r"\{.*\}", text, re.DOTALL)
        if not match:
            return None
        text = match.group(0)
    try:
        data = json.loads(text)
        return data if isinstance(data, dict) else None
    except json.JSONDecodeError:
        return None


def select_seeds(client: QdrantClient, collection: str, per_cell: int, seed: int = 42) -> list[dict]:
    """分层抽样种子 chunk（split×category×type 每格 per_cell 个）。

    约束：文本 80–1200 字符；同一 section_path 不重复出题。
    """
    from qdrant_client.models import FieldCondition, Filter, MatchValue

    rng = random.Random(seed)
    seeds = []
    for split in SPLITS:
        for category in CATEGORIES:
            points, _ = client.scroll(
                collection_name=collection,
                scroll_filter=Filter(must=[FieldCondition(key="category", match=MatchValue(value=category))]),
                limit=500,
                with_payload=True,
                with_vectors=False,
            )
            pool = []
            seen_sections = set()
            for p in points:
                pl = p.payload or {}
                text = pl.get("text", "")
                sec = pl.get("section_path", "")
                if not (80 <= len(text) <= 1200) or not sec or sec in seen_sections:
                    continue
                seen_sections.add(sec)
                pool.append({
                    "point_id": p.id,
                    "text": text,
                    "category": category,
                    "doc_title": pl.get("doc_title", ""),
                    "source_file": pl.get("source_file", ""),
                    "chunk_index": pl.get("chunk_index", 0),
                    "section_path": sec,
                    "page": pl.get("page"),
                })
            rng.shuffle(pool)
            idx = 0
            for qtype in VALID_QUESTION_TYPES:
                for _ in range(per_cell):
                    if idx >= len(pool):
                        logger.warning("pool exhausted: %s/%s/%s", split, category, qtype)
                        break
                    seeds.append({**pool[idx], "split": split, "question_type": qtype})
                    idx += 1
    logger.info("seeds selected: %d", len(seeds))
    return seeds


def _section_sibling_ids(client: QdrantClient, collection: str, section_path: str, source_id, limit: int = 10) -> list:
    from qdrant_client.models import FieldCondition, Filter, MatchValue

    points, _ = client.scroll(
        collection_name=collection,
        scroll_filter=Filter(must=[FieldCondition(key="section_path", match=MatchValue(value=section_path))]),
        limit=limit,
        with_payload=False,
        with_vectors=False,
    )
    ids = [p.id for p in points]
    return ids if source_id in ids else ids + [source_id]


async def _generate_one(llm, seed: dict) -> dict | None:
    prompt = PROMPTS[seed["question_type"]].format(
        doc_title=seed["doc_title"],
        section_path=seed["section_path"],
        page=seed.get("page"),
        text=seed["text"],
    )
    max_attempts = 5
    for attempt in range(max_attempts):
        try:
            resp = await llm.ainvoke([
                SystemMessage(content="You output strict JSON only."),
                HumanMessage(content=prompt),
            ])
            data = _parse_json_object(str(resp.content))
            if data and data.get("question", "").strip() and data.get("reference_answer", "").strip():
                return {
                    "id": "",
                    "split": seed["split"],
                    "category": seed["category"],
                    "question_type": seed["question_type"],
                    "question": data["question"].strip(),
                    "reference_answer": data["reference_answer"].strip(),
                    "gold_chunk_ids": [seed["point_id"]],
                    "gold_section_paths": [seed["section_path"]],
                    "source_file": seed["source_file"],
                    "chunk_index": seed["chunk_index"],
                    "page": seed.get("page"),
                }
            logger.warning("unparseable response (attempt %d): %s", attempt + 1, seed["section_path"])
        except Exception as e:
            # Kimi 组织并发限制 = 1：429 是常态，退避后重试
            wait = 2.0 * (attempt + 1)
            logger.warning("generate failed (attempt %d, retry in %.0fs): %s",
                           attempt + 1, wait, seed["section_path"])
            await asyncio.sleep(wait)
    return None


async def build(args) -> None:
    settings = get_settings()
    client = QdrantClient(host=settings.qdrant_host, port=settings.qdrant_port)
    llm = ChatOpenAI(
        model=settings.kimi_chat_model,
        api_key=settings.kimi_api_key,
        base_url=settings.kimi_base_url,
    )

    seeds = select_seeds(client, settings.qdrant_collection, per_cell=args.per_cell, seed=args.seed)
    # Kimi 组织并发上限为 1，信号量压到 1，靠退避重试消化 429
    semaphore = asyncio.Semaphore(1)

    async def guarded(seed):
        async with semaphore:
            return await _generate_one(llm, seed)

    results = await asyncio.gather(*[guarded(s) for s in seeds])
    items = [r for r in results if r]
    for i, item in enumerate(items, 1):
        item["id"] = f"gd-{i:03d}"

    # semantic 类型：gold 扩为同 section 兄弟 chunk
    for item in items:
        if item["question_type"] == "semantic":
            siblings = _section_sibling_ids(client, settings.qdrant_collection, item["gold_section_paths"][0], item["gold_chunk_ids"][0])
            item["gold_chunk_ids"] = siblings

    out_dir = Path("data/golden")
    out_dir.mkdir(parents=True, exist_ok=True)
    with open(out_dir / "candidates.json", "w", encoding="utf-8", newline="\n") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)

    # 人读抽查表
    lines = [
        "# 黄金数据集候选抽查表（ADR 0004）",
        "",
        f"共 {len(items)} 题（种子 {len(seeds)}，失败 {len(seeds) - len(items)}）。"
        "请抽查 question 是否成立、reference_answer 是否与 gold section 吻合。",
        "冻结：确认后运行 freeze_golden_dataset.py 生成正式集。",
        "",
        "| id | split | category | type | question | gold section (page) | reference answer |",
        "|---|---|---|---|---|---|---|",
    ]
    for it in items:
        sec = f"{it['gold_section_paths'][0]} (p{it['page']})"[:70].replace("|", "/")
        q = it["question"][:90].replace("|", "/")
        a = it["reference_answer"][:80].replace("|", "/")
        lines.append(f"| {it['id']} | {it['split']} | {it['category']} | {it['question_type']} | {q} | {sec} | {a} |")

    res_dir = Path("benchmarks/results")
    res_dir.mkdir(parents=True, exist_ok=True)
    with open(res_dir / "golden_review.md", "w", encoding="utf-8", newline="\n") as f:
        f.write("\n".join(lines) + "\n")

    logger.info("candidates: %d → data/golden/candidates.json", len(items))
    logger.info("review table → benchmarks/results/golden_review.md")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--per-cell", type=int, default=DEFAULT_PER_STRATUM // 3,
                        help="每 (split×category×type) 格出题数，默认 4（合计 72）")
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    asyncio.run(build(args))

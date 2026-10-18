"""黄金数据集 schema 与校验 —— benchmarks/ 与 tests/ 共用

黄金数据集（ADR 0004）：锚定真实 chunk 的 QA 对。
- exact_lookup：精确编号/名称查找（如 "Resolution 130 是哪届修订的"）
- clause_location：条款定位（如 "宪章第 X 条规定了什么"）
- semantic：语义综合（锚定 chunk + 同 section 兄弟 chunk 均为 gold）
"""

import json
from pathlib import Path

VALID_SPLITS = ("tune", "holdout")
VALID_QUESTION_TYPES = ("exact_lookup", "clause_location", "semantic")
VALID_CATEGORIES = ("resolutions", "constitution", "convention", "contributions", "all")

# 默认生成规模：每 (split × category) 12 题 = 2×3×12 = 72 候选，冻结时择优
DEFAULT_PER_STRATUM = 12

GOLDEN_PATH = Path(__file__).resolve().parent.parent / "data" / "golden" / "golden_dataset.json"


def validate_item(item: dict, seen_ids: set) -> list[str]:
    """返回该条目的问题列表（空 = 合法）"""
    problems = []
    iid = item.get("id", "")
    if not iid:
        problems.append("缺少 id")
    elif iid in seen_ids:
        problems.append(f"id 重复: {iid}")
    for field in ("split", "category", "question_type", "question", "gold_chunk_ids"):
        if field not in item:
            problems.append(f"缺少字段: {field}")
    if item.get("split") not in VALID_SPLITS:
        problems.append(f"split 非法: {item.get('split')}")
    if item.get("question_type") not in VALID_QUESTION_TYPES:
        problems.append(f"question_type 非法: {item.get('question_type')}")
    if item.get("category") not in VALID_CATEGORIES:
        problems.append(f"category 非法: {item.get('category')}")
    if not item.get("question", "").strip():
        problems.append("question 为空")
    if not item.get("gold_chunk_ids"):
        problems.append("gold_chunk_ids 为空")
    return problems


def validate_dataset(items: list[dict]) -> list[str]:
    """校验整个数据集；返回问题列表（空 = 合法）"""
    problems = []
    seen_ids: set = set()
    for item in items:
        problems.extend(validate_item(item, seen_ids))
        seen_ids.add(item.get("id", ""))
    for split in VALID_SPLITS:
        n = sum(1 for i in items if i.get("split") == split)
        if n == 0:
            problems.append(f"split [{split}] 无条目")
    return problems


def load_golden(path: Path | None = None) -> list[dict]:
    path = path or GOLDEN_PATH
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_golden(items: list[dict], path: Path | None = None) -> None:
    path = path or GOLDEN_PATH
    problems = validate_dataset(items)
    if problems:
        raise ValueError(f"数据集不合法: {problems}")
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)

"""冻结黄金数据集 —— 候选（candidates.json）经人工抽查后转为正式集

用法：
    .venv/Scripts/python -m benchmarks.freeze_golden_dataset                 # 全部冻结
    .venv/Scripts/python -m benchmarks.freeze_golden_dataset --drop gd-003 gd-017   # 剔除指定 id
"""

import argparse
import json
from collections import Counter
from pathlib import Path

from benchmarks.golden import save_golden, validate_item, VALID_SPLITS


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--drop", nargs="*", default=[], help="要剔除的候选 id 列表")
    parser.add_argument("--input", default="data/golden/candidates.json")
    args = parser.parse_args()

    with open(args.input, encoding="utf-8") as f:
        candidates = json.load(f)

    kept, dropped, problems = [], [], []
    seen: set = set()
    for item in candidates:
        if item["id"] in args.drop:
            dropped.append(item["id"])
            continue
        problems.extend(validate_item(item, seen))
        seen.add(item["id"])
        kept.append(item)

    if problems:
        raise ValueError(f"候选存在 schema 问题，请先修正生成器: {problems}")

    counts = Counter(i["split"] for i in kept)
    print(f"冻结 {len(kept)} 题（剔除 {len(dropped)}: {dropped}）")
    for split in VALID_SPLITS:
        print(f"  {split}: {counts.get(split, 0)}")

    # 冻结前最后校验（两个 split 都必须非空）
    save_golden(kept)
    print(f"→ {Path('data/golden/golden_dataset.json').resolve()}")


if __name__ == "__main__":
    main()

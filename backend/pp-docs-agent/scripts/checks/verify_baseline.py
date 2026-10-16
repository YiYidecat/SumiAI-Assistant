"""数据基线校验脚本（R2.4）

重新执行 文本提取 → 结构感知分块（不生成 embedding），与最近一次 ingest
落盘的 data/processed/manifest.json 逐 chunk content_hash 比对，
输出差异清单（新增/变更/丢失），有差异时 exit code 1（CI 可用）。

TODO(R2.4 / 交接文档 0.3 结论 6): 若后续获取到官方 DOCX 版 Basic Texts /
Resolutions，应新增 extract_docx_text（python-docx，需加入 requirements）
并优先于 PDF 路径；当前 data/raw/ 仅有 PDF，保持现状。

用法:
    cd backend/pp-docs-agent
    python -m scripts.checks.verify_baseline
"""

import json
import sys
from pathlib import Path

script_dir = Path(__file__).resolve().parent
project_root = script_dir.parent.parent
sys.path.insert(0, str(project_root))

from scripts.ingest import (
    PROCESSED_DIR,
    build_manifest,
    chunk_documents,
    process_basic_texts,
    process_contributions,
    process_resolutions,
)

MANIFEST_PATH = PROCESSED_DIR / "manifest.json"


def collect_current_manifest() -> list[dict]:
    """重新提取 + 分块当前原始数据，生成现行 manifest（不生成 embedding）"""
    documents = []
    documents.extend(process_resolutions())
    documents.extend(process_contributions())
    documents.extend(process_basic_texts())
    if not documents:
        raise RuntimeError("没有提取到任何文档，请检查 data/raw/ 目录")
    chunks = chunk_documents(documents)
    return build_manifest(chunks)


def diff_manifest(current: list[dict], baseline: list[dict]) -> dict:
    """逐 source_file 比对 content_hashes，返回差异清单"""
    base = {m["source_file"]: m for m in baseline}
    curr = {m["source_file"]: m for m in current}

    added = sorted(set(curr) - set(base))
    missing = sorted(set(base) - set(curr))

    changed = []
    change_details: dict[str, dict] = {}
    for src in sorted(set(curr) & set(base)):
        new_hashes = curr[src]["content_hashes"]
        old_hashes = base[src]["content_hashes"]
        if new_hashes == old_hashes:
            continue
        diff_positions = [
            i for i, (a, b) in enumerate(zip(old_hashes, new_hashes)) if a != b
        ]
        # 长度不一致时，尾部差异也要计入
        tail = abs(len(new_hashes) - len(old_hashes))
        changed.append(src)
        change_details[src] = {
            "old_chunks": len(old_hashes),
            "new_chunks": len(new_hashes),
            "diff_positions": len(diff_positions) + tail,
        }

    return {
        "added": added,
        "changed": changed,
        "missing": missing,
        "change_details": change_details,
        "clean": not (added or changed or missing),
    }


def main() -> int:
    if not MANIFEST_PATH.exists():
        print(f"[ERR] 基线不存在: {MANIFEST_PATH}\n请先运行 python -m scripts.ingest 生成基线")
        return 1

    baseline = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    print("[CHK] 正在重新提取原始文档并分块（不生成 embedding）...")
    current = collect_current_manifest()

    report = diff_manifest(current, baseline)

    print("\n" + "=" * 60)
    if report["clean"]:
        print("[OK] 数据基线一致：所有 chunk content_hash 均未变化")
        return 0

    print("[DIFF] 数据基线发生漂移：")
    for src in report["added"]:
        print(f"  [新增] {src}")
    for src in report["missing"]:
        print(f"  [丢失] {src}")
    for src in report["changed"]:
        d = report["change_details"][src]
        print(f"  [变更] {src}: chunk {d['old_chunks']} → {d['new_chunks']}（约 {d['diff_positions']} 处差异）")
    print("=" * 60)
    print("提示：若源文档确有更新，请重新执行 python -m scripts.ingest 并复核新基线")
    return 1


if __name__ == "__main__":
    sys.exit(main())

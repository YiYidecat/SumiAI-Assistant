"""评测报告生成器 —— 读取 retrieval_eval / answer_eval 结果 JSON，产出单文件 HTML

ADR 0004 的"展示层"：零部署、单文件、可随 commit 存档或邮件分发。
对外只引用 Holdout 数字（Tune 仅作调参参考，在附录展示）。

用法：
    .venv/Scripts/python -m benchmarks.make_report
    .venv/Scripts/python -m benchmarks.make_report --open   # 生成后用浏览器打开
"""

import argparse
import json
import subprocess
import sys
import time
from pathlib import Path

RESULTS_DIR = Path("benchmarks/results")


def _load(name: str) -> dict | None:
    path = RESULTS_DIR / name
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def _metric_card(title: str, value, suffix: str = "") -> str:
    display = f"{value:.3f}" if isinstance(value, float) else ("—" if value is None else str(value))
    return (
        f'<div class="metric"><div class="metric-value">{display}{suffix}</div>'
        f'<div class="metric-label">{title}</div></div>'
    )


def build_html(retrieval: dict | None, answer: dict | None) -> str:
    now = time.strftime("%Y-%m-%d %H:%M")
    cards = []
    body_parts = []

    if retrieval:
        for sp in ("holdout", "tune"):
            r = retrieval.get("splits", {}).get(sp)
            if not r:
                continue
            cards.append(
                f'<div class="split-block {"primary" if sp == "holdout" else "secondary"}">'
                f'<h3>{"Holdout（对外口径）" if sp == "holdout" else "Tune（调参参考）"} · n={r["n"]}</h3>'
                '<div class="metric-row">'
                + _metric_card("Hit@10", r["hit_at_10"])
                + _metric_card("Recall@10", r["recall_at_10"])
                + _metric_card("MRR@10", r["mrr_at_10"])
                + _metric_card("NDCG@10", r["ndcg_at_10"])
                + "</div></div>"
            )
        body_parts.append(f"<h2>检索侧（混合检索 + RRF + 精排，k=10）</h2>{''.join(cards)}")

    if answer:
        cards = []
        for sp in ("holdout", "tune"):
            r = answer.get("splits", {}).get(sp)
            if not r:
                continue
            cards.append(
                f'<div class="split-block {"primary" if sp == "holdout" else "secondary"}">'
                f'<h3>{"Holdout（对外口径）" if sp == "holdout" else "Tune（调参参考）"} · n={r["n"]}</h3>'
                '<div class="metric-row">'
                + _metric_card("Faithfulness", r["faithfulness"], "/5")
                + _metric_card("Relevance", r["relevance"], "/5")
                + _metric_card("Completeness", r["completeness"], "/5")
                + "</div></div>"
            )
        details_rows = "".join(
            f"<tr><td>{d['id']}</td><td>{d['split']}</td><td>{d['question'][:80]}</td>"
            f"<td>{d['scores']['faithfulness']}</td><td>{d['scores']['relevance']}</td>"
            f"<td>{d['scores']['completeness']}</td></tr>"
            for d in answer.get("details", [])
        )
        body_parts.append(
            f"<h2>回答侧（LLM-as-Judge）</h2>{''.join(cards)}"
            "<details><summary>逐题明细</summary><table><tr><th>id</th><th>split</th><th>question</th>"
            "<th>faith</th><th>rel</th><th>comp</th></tr>"
            f"{details_rows}</table></details>"
        )

    return f"""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<title>PP26 RAG 评测报告 — {now}</title>
<style>
  body{{font-family:"Segoe UI","Microsoft YaHei",sans-serif;background:#f6f7fb;color:#1a2233;max-width:960px;margin:0 auto;padding:2rem}}
  h1{{font-size:1.6rem}} h2{{font-size:1.15rem;margin-top:2rem;border-left:4px solid #3730a3;padding-left:.6rem}}
  .split-block{{background:#fff;border-radius:12px;padding:1rem 1.2rem;margin:1rem 0;box-shadow:0 1px 3px rgba(20,30,60,.08)}}
  .split-block.primary{{border:1.5px solid #22c55e}} .split-block.secondary{{border:1.5px solid #cbd5e1;opacity:.85}}
  .split-block h3{{margin:.2rem 0 .8rem;font-size:.95rem}}
  .metric-row{{display:flex;gap:1rem;flex-wrap:wrap}}
  .metric{{flex:1;min-width:110px;text-align:center;background:#f8fafc;border-radius:8px;padding:.7rem 0}}
  .metric-value{{font-size:1.4rem;font-weight:700;color:#3730a3}}
  .metric-label{{font-size:.72rem;color:#64748b;margin-top:.2rem}}
  table{{border-collapse:collapse;width:100%;font-size:.78rem;margin-top:.5rem}}
  th,td{{border:1px solid #e2e8f0;padding:.3rem .5rem;text-align:left}}
  footer{{margin-top:3rem;font-size:.72rem;color:#94a3b8}}
</style></head><body>
<h1>PP26 RAG 评测报告 <span style="font-size:.8rem;color:#64748b">ADR 0004 · {now}</span></h1>
{''.join(body_parts) if body_parts else '<p>未找到评测结果（先运行 retrieval_eval / answer_eval）。</p>'}
<footer>生成：benchmarks/make_report.py · 评测配置与口径见 ADR 0004 与 benchmarks/ 源码</footer>
</body></html>"""


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true", help="生成后用默认浏览器打开")
    args = parser.parse_args()

    retrieval = _load("retrieval_eval.json")
    answer = None
    for name in ("answer_eval_holdout.json", "answer_eval_tune.json"):
        if (RESULTS_DIR / name).exists():
            answer = _load(name)
            break

    html = build_html(retrieval, answer)
    stamp = time.strftime("%Y%m%d-%H%M")
    out = RESULTS_DIR / f"report-{stamp}.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(html, encoding="utf-8")
    print(f"→ {out.resolve()}")

    if args.open:
        if sys.platform.startswith("win"):
            subprocess.Popen(["cmd", "/c", "start", "", str(out.resolve())])
        else:
            subprocess.Popen(["xdg-open", str(out)])


if __name__ == "__main__":
    main()

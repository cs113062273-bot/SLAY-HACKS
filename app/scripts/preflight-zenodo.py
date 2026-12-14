"""paper-preflight 1.0.0 on the Badalova & Mayr 104-reference set, from the same reference strings BibWarden reads.

  .runs/preflight/venv/Scripts/python.exe -I app/scripts/preflight-zenodo.py
A reference counts as flagged when paper-preflight raises an error or warning from its own any_issue rule set.
"""

import json
import re
from pathlib import Path

from paper_preflight.api import check_paper
from paper_preflight.evaluation.hallmark import ANY_ISSUE_RULES

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / "data" / "zenodo" / "preflight"


def repair(s: str) -> str:  # as app/scripts/bench-data.ts: the CSV lost curly quotes and dashes
    s = re.sub(r"(\d)\?(\d)", "\\1–\\2", s)
    s = re.sub(r"([^\W\d_])\?(t|s|ll|re|ve|d|m)\b", "\\1’\\2", s)
    s = re.sub(r"(^|[\s.(])\?([^?]{6,}?)\?(?=[.,\s]|$)", "\\1“\\2”", s)
    return re.sub(r" \? (?=[A-Z])", " … ", s)


rows = json.loads((ROOT / "data" / "zenodo" / "refs.json").read_text(encoding="utf-8"))
OUT.mkdir(exist_ok=True)
lock = OUT / "run.lock"
if lock.exists():
    raise SystemExit("already run (run.lock)")
lock.write_text("started\n")
# one reference per file, so a reference can never run into the next one
flags = []
for i, r in enumerate(rows):
    path = OUT / "refs" / f"{i:03d}.txt"
    path.parent.mkdir(exist_ok=True)
    path.write_text(repair(r["reference"]) + "\n", encoding="utf-8")
    report = check_paper(path, cache=OUT / "cache.sqlite3", settings=None)
    hit = [f.rule for f in report.findings if f.rule in ANY_ISSUE_RULES and f.severity != "info"]
    flags.append({"doc": r["document_id"], "num": r["reference_number"], "label": r["manual_label"], "refs_read": len(report.references), "verdicts": [x.verdict for x in report.references], "rules": hit})
(OUT / "outcomes.json").write_text(json.dumps(flags, indent=1), encoding="utf-8")
tp = sum(1 for f in flags if f["rules"] and f["label"] == "problematic")
fp = sum(1 for f in flags if f["rules"] and f["label"] != "problematic")
pos = sum(f["label"] == "problematic" for f in flags)
p, rc = tp / max(tp + fp, 1), tp / pos
line = f"paper-preflight on {len(flags)} references: TP {tp} FP {fp} of {len(flags) - pos} genuine, P {p:.3f} R {rc:.3f} F1 {2 * p * rc / (p + rc):.3f}"
(OUT / "scores.txt").write_text(line + "\n", encoding="utf-8")
print(line)

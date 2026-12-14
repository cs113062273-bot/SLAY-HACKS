"""List paper-preflight's error and warning findings on the eighth-audit papers, for manual adjudication.

  python -X utf8 -I app/scripts/preflight-blind8-findings.py > data/blind8/preflight/findings.tsv

Advice that is not a citation error under the blind8 protocol (REF015 published preprint, REF016 identifier
available, REF017 identifier written so that links break) is listed with kind=advice and counted apart, and
LaTeX citation-command findings (CIT*) with kind=citation.
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
PF = ROOT / "data" / "blind8" / "preflight"
ADVICE = {"REF015", "REF016", "REF017"}

results = json.load((ROOT / "data" / "blind8" / "results.json").open(encoding="utf-8"))
print("paper\tform\trule\tseverity\tkind\tkey\tmessage")
for paper in results["papers"]:
    base = paper["file"].removesuffix(".pdf")
    for form in ("arxiv", "pdf"):
        path = PF / f"{base}.{form}.json"
        if not path.exists():
            continue
        report = json.load(path.open(encoding="utf-8"))
        for f in report["findings"]:
            if f["severity"] == "info":
                continue
            kind = "advice" if f["rule"] in ADVICE else "check" if f["rule"].startswith("REF") else "citation"
            msg = f["message"]["en"].replace("\t", " ").replace("\n", " ")
            print(f"{base}\t{form}\t{f['rule']}\t{f['severity']}\t{kind}\t{f['key']}\t{msg}")
sys.stdout.flush()

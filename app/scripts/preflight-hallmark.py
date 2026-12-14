"""paper-preflight 1.0.0 and BibWarden on HALLMARK v1.2.3 test_public, under paper-preflight's own scorer.

Run once with the preflight venv (no email, no API keys, fresh cache):
  .runs/preflight/venv/Scripts/python.exe -I app/scripts/preflight-hallmark.py run
Score both tools from the saved outcomes (no network):
  .runs/preflight/venv/Scripts/python.exe -I app/scripts/preflight-hallmark.py score
"""

import json
import sys
from pathlib import Path

from paper_preflight.api import check_paper
from paper_preflight.evaluation import hallmark as hm

ROOT = Path(__file__).resolve().parents[2]
DATA = ROOT / "data" / "hallmark-v1.2.3"
OUT = DATA / "preflight"
examples = hm.load(DATA / "test_public.jsonl")


def run() -> None:
    OUT.mkdir(exist_ok=True)
    lock = OUT / "run.lock"
    if lock.exists():
        sys.exit("already run (run.lock)")
    lock.write_text("started\n")
    bib = OUT / "test_public.bib"
    bib.write_text("\n".join(hm.to_bibtex(e) for e in examples), encoding="utf-8")
    report = check_paper(bib, cache=OUT / "cache.sqlite3", settings=None)
    outcomes = {
        mode: {a.key: hm.predict(a, rules) for a in report.result.verdicts.values()}
        for mode, rules in hm.MODES.items()
    }
    (OUT / "outcomes.json").write_text(json.dumps({"complete": report.complete, "outcomes": outcomes}, indent=1))
    (OUT / "report.json").write_text(json.dumps(report.to_dict(), indent=1, default=str), encoding="utf-8")
    score()


def bibwarden_outcomes() -> dict[str, dict[str, str]]:
    rows = [json.loads(l) for l in (ROOT / "data" / "hallmark_test_public_hallmark-v1.2.3_veracite.jsonl").open(encoding="utf-8")]
    out = {}
    for r in rows:
        out[r["bibtex_key"]] = "flag" if r["label"] == "HALLUCINATED" else "abstain" if r["verdict"] == "unchecked" else "clean"
    return {"any_issue": out}


def score() -> None:
    saved = json.loads((OUT / "outcomes.json").read_text())
    pf = hm.score(examples, saved["outcomes"])
    bw = hm.score(examples, bibwarden_outcomes())
    keys = len(saved["outcomes"]["any_issue"])
    text = hm.render_markdown(pf, {"tool": "paper-preflight 1.0.0", "entries scored": str(keys), "complete": str(saved["complete"])})
    text += "\n" + hm.render_markdown(bw, {"tool": "BibWarden 6b9e7b2 (flag = flagged verdict, abstain = unchecked)", "entries scored": str(len(examples))})
    (OUT / "scores.md").write_text(text, encoding="utf-8")
    print(text)


if __name__ == "__main__":
    {"run": run, "score": score}[sys.argv[1]]()

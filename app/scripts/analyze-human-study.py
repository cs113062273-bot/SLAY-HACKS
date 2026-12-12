"""Analysis of the preliminary usability study (docs/HUMAN_STUDY.md). Standard library only.
Conditions: tool (BibWarden), manual, llm. BibWarden is compared with each other condition, paired per participant."""
import csv
import sys
from math import comb
from statistics import median

CAP = 900.0
MEASURES = ["first_actionable_s", "errors_found", "new_errors_confirmed", "false_corrections", "ease_1to7", "confidence_1to7"]


def sign_test(diffs):
    pos, neg = sum(d > 0 for d in diffs), sum(d < 0 for d in diffs)
    n = pos + neg
    if n == 0:
        return 1.0
    k = min(pos, neg)
    return min(1.0, 2 * sum(comb(n, i) for i in range(k + 1)) / 2 ** n)


def val(r, measure):
    v = r.get(measure, "").strip()
    if measure == "first_actionable_s":
        return CAP if v == "" else min(float(v), CAP)
    return float(v) if v else None


rows = [r for r in csv.DictReader(open(sys.argv[1], encoding="utf-8")) if not r["participant"].startswith("P00")]
failed = sorted({r["participant"] for r in rows if r["technical_failure"].strip().lower() == "yes"})
rows = [r for r in rows if r["participant"] not in failed]
by = {}
for r in rows:
    by.setdefault(r["participant"], {})[r["condition"]] = r
print(f"participants: {len(by)}; excluded for recorded technical failure: {failed or 'none'}")

for cond in ["tool", "manual", "llm"]:
    rs = [r for r in rows if r["condition"] == cond]
    if rs:
        timeouts = sum(val(r, "first_actionable_s") >= CAP for r in rs)
        print(f"timeouts ({cond}): {timeouts}/{len(rs)}")

for other in ["manual", "llm"]:
    pairs = {p: v for p, v in by.items() if {"tool", other} <= v.keys()}
    if not pairs:
        continue
    print(f"\n=== BibWarden vs {other} ({len(pairs)} participants) ===")
    for measure in MEASURES:
        both = [(p, val(v["tool"], measure), val(v[other], measure)) for p, v in pairs.items()]
        both = [(p, t, o) for p, t, o in both if t is not None and o is not None]
        if not both:
            continue
        tool = [t for _, t, _ in both]
        oth = [o for _, _, o in both]
        diffs = [o - t for _, t, o in both]
        print(f"{measure}: tool median {median(tool):g} ({min(tool):g}-{max(tool):g}); {other} median {median(oth):g} ({min(oth):g}-{max(oth):g})")
        print(f"  {other} minus tool: {', '.join(f'{p} {d:+g}' for (p, _, _), d in zip(both, diffs))}; exact sign test p = {sign_test(diffs):.3f}")

print("\n=== paper effect: median time to first actionable error (s), by paper and condition ===")
for paper in sorted({r["paper"] for r in rows}):
    cells = []
    for cond in ["tool", "manual", "llm"]:
        vs = [val(r, "first_actionable_s") for r in rows if r["paper"] == paper and r["condition"] == cond]
        cells.append(f"{cond} {median(vs):g} (n={len(vs)})" if vs else f"{cond} -")
    print(f"{paper}: " + "; ".join(cells))

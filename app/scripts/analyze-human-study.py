"""Paired analysis of the human efficiency study (docs/HUMAN_STUDY.md). Standard library only."""
import csv
import sys
from math import comb
from statistics import median


def sign_test(diffs):
    pos, neg = sum(d > 0 for d in diffs), sum(d < 0 for d in diffs)
    n = pos + neg
    if n == 0:
        return 1.0
    k = min(pos, neg)
    return min(1.0, 2 * sum(comb(n, i) for i in range(k + 1)) / 2 ** n)


rows = [r for r in csv.DictReader(open(sys.argv[1], encoding="utf-8")) if not r["participant"].startswith("P00")]
failed = sorted({r["participant"] for r in rows if r["technical_failure"].strip().lower() == "yes"})
by = {}
for r in rows:
    if r["participant"] not in failed:
        by.setdefault(r["participant"], {})[r["condition"]] = r
pairs = {p: v for p, v in by.items() if {"tool", "manual"} <= v.keys()}
print(f"participants with both conditions: {len(pairs)}; excluded for recorded technical failure: {failed or 'none'}")
for measure, cap in [("first_actionable_s", 900.0), ("errors_found", None), ("false_corrections", None)]:
    def val(r):
        v = r[measure].strip()
        return cap if (v == "" and cap is not None) else float(v or 0)
    tool = [val(v["tool"]) for v in pairs.values()]
    manual = [val(v["manual"]) for v in pairs.values()]
    diffs = [m - t for m, t in zip(manual, tool)]
    if not diffs:
        continue
    print(f"\n{measure}: tool median {median(tool):g} (range {min(tool):g}-{max(tool):g}); manual median {median(manual):g} (range {min(manual):g}-{max(manual):g})")
    print(f"  manual minus tool, per participant: {', '.join(f'{p} {d:+g}' for p, d in zip(pairs, diffs))}")
    print(f"  exact sign test p = {sign_test(diffs):.3f}")

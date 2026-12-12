"""Claim decomposition comparison (protocol: data/claim_v2/DECOMPOSITION_PROTOCOL.md).

Splitters: heuristic (claimParts, shipped), dependency (split_dep.py, spaCy en_core_web_sm), propositionizer
(split_prop.py, Flan-T5-large). Compounds of two claims joined with one of five connectors; single claims for
over-splitting; end-to-end atomic checking with each splitter's parts (same verifier, retrieval and thresholds).

  python eval_decomposition.py --data scifact --out ../data/claim_v2/decomposition-scifact.json
  python eval_decomposition.py --data healthver --out ../data/claim_v2/decomposition-healthver.json
"""
import argparse
import csv
import json
import random
import re
import time
import zlib
from collections import Counter, defaultdict

from eval_atomic import ROOT, app, predictor
from eval_atomic_parts import SCIFACT, controlled_rows, healthver_rows, verify_texts

FORMS = ["{a}; {b}", "{a}, and {b}", "{a}, while {b}", "{a}, whereas {b}", "{a} and {b}"]
STOP = set("the and while whereas but that with for from into this these those its their are was were has have had been "
           "not can may also than which who whom whose such per via".split())
SPLITTERS = ["heuristic", "dependency", "propositionizer"]


def lower_first(s):
    return s[0].lower() + s[1:] if len(s) > 1 and s[0].isupper() and s[1].islower() else s


def form_of(parts):
    return FORMS[zlib.crc32("\n".join(parts).encode()) % len(FORMS)]


def compose(parts):
    a, b = parts[0].strip().rstrip("."), lower_first(parts[1].strip().rstrip("."))
    return form_of(parts).format(a=a, b=b)


def content(text):
    return [w for w in re.findall(r"[a-z0-9]+", text.lower()) if len(w) >= 3 and w not in STOP]


def recovered(parts, gold, purity=0.7):
    """>= 2 parts; each part's content words lie mostly (>= purity) in one gold part; both gold parts are used"""
    if len(parts) < 2:
        return False
    golds = [set(content(g)) for g in gold]
    used = set()
    for p in parts:
        words = content(p)
        if not words:
            return False
        share = [sum(w in g for w in words) / len(words) for g in golds]
        k = max(range(len(golds)), key=lambda i: share[i])
        if share[k] < purity:
            return False
        used.add(k)
    return used == set(range(len(golds)))


def singles(data, n=300):
    if data == "scifact":
        claims = [json.loads(l)["claim"] for l in (SCIFACT / "claims_dev.jsonl").read_text(encoding="utf-8").splitlines() if l]
    else:
        claims = [r["claim"] for r in csv.DictReader(open(ROOT / "data" / "healthver" / "healthver_dev.csv", encoding="utf-8"))]
    claims = sorted({c.strip() for c in claims if c.strip()})
    random.Random(20261213).shuffle(claims)
    return claims[:n]


def split_all(name, claims):
    t = time.perf_counter()
    if name == "heuristic":
        out = app("parts", [{"claim": c} for c in claims])
    elif name == "dependency":
        from split_dep import split
        out = [split(c) for c in claims]
    else:
        from split_prop import split_many
        out = split_many(claims)
    return out, (time.perf_counter() - t) / max(1, len(claims))


def end_to_end(predict, rows, whole, assessed, splits):
    flat = [{"claim": p, "passages": r["passages"]} for r, ps in zip(rows, splits) for p in ps]
    scored = iter(verify_texts(predict, flat))
    combine_in = []
    for r, w, a, ps in zip(rows, whole, assessed, splits):
        probs = [next(scored)["probs"] for _ in ps]
        usable = bool(ps) and all(p is not None for p in probs) and w["probs"] is not None
        combine_in.append({"claim": r["claim"], "passages": [], "label": a["label"], "parts": [{"probs": p} for p in probs] if usable else []})
    return [c["label"] for c in app("combine", combine_in)]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", choices=["scifact", "healthver"], required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--splitters", default=",".join(SPLITTERS))
    a = ap.parse_args()
    names = a.splitters.split(",")
    rows = controlled_rows() if a.data == "scifact" else healthver_rows()
    for r in rows:
        r["claim"] = compose(r["parts_gold"])
        r["form"] = form_of(r["parts_gold"])
    single = singles(a.data)
    predict = predictor()
    whole = verify_texts(predict, rows)
    assessed = app("assess", [{"claim": r["claim"], "passages": w["passages"], "probs": w["probs"]} for r, w in zip(rows, whole)])
    summary = {"data": a.data, "compounds": len(rows), "by_type": dict(Counter(r["type"] for r in rows)),
               "by_form": dict(Counter(r["form"] for r in rows)), "singles": len(single), "splitters": {}}
    neg = [i for i, r in enumerate(rows) if r["gold"] == "not_supported"]
    pos = [i for i, r in enumerate(rows) if r["gold"] == "supported"]
    summary["whole"] = {"false_supported": sum(assessed[i]["label"] == "supported" for i in neg),
                        "retained": sum(assessed[i]["label"] == "supported" for i in pos), "negatives": len(neg), "positives": len(pos)}
    per_row = [{k: r[k] for k in ["type", "gold", "form", "claim", "parts_gold"]} | {"whole": a_["label"]} for r, a_ in zip(rows, assessed)]
    per_single = [{"claim": c} for c in single]
    for name in names:
        splits, sec = split_all(name, [r["claim"] for r in rows])
        s_splits, _ = split_all(name, single)
        labels = end_to_end(predict, rows, whole, assessed, splits)
        rec = [recovered(p, r["parts_gold"]) for p, r in zip(splits, rows)]
        by_form = defaultdict(list)
        for r, ok in zip(rows, rec):
            by_form[r["form"]].append(ok)
        summary["splitters"][name] = {
            "part_recovery": round(sum(rec) / len(rows), 4),
            "two_parts": round(sum(len(p) == 2 for p in splits) / len(rows), 4),
            "recovery_by_form": {f: round(sum(v) / len(v), 4) for f, v in by_form.items()},
            "single_split_rate": round(sum(bool(p) for p in s_splits) / len(single), 4),
            "false_supported": sum(labels[i] == "supported" for i in neg),
            "retained": sum(labels[i] == "supported" for i in pos),
            "seconds_per_claim": round(sec, 4),
        }
        for row, p, ok, lab in zip(per_row, splits, rec, labels):
            row[name] = {"parts": p, "recovered": ok, "label": lab}
        for row, p in zip(per_single, s_splits):
            row[name] = p
        print(name, json.dumps(summary["splitters"][name]), flush=True)
    print(json.dumps(summary, indent=1))
    json.dump({"summary": summary, "compounds": per_row, "singles": per_single}, open(a.out, "w", encoding="utf-8"), indent=1)


if __name__ == "__main__":
    main()

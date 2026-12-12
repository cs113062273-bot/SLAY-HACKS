"""Paired evaluation of atomic claim checking (data/claim_v2/ATOMIC_PROTOCOL.md).

Arm "whole": the browser pipeline on the whole citing sentence (BM25 top-k, shipped 4-bit verifier, calibrated label).
Arm "atomic": the same, then every part from claimParts() is retrieved and verified on its own passages and
combineParts() may lower a supported sentence. Same model, inputs and thresholds in both arms.

  python -I ml/eval_atomic_parts.py controlled data/claim_v2/atomic-parts-controlled.json
  python -I ml/eval_atomic_parts.py natural .runs/reference-error/dataset/ReferenceErrorDetection_data.xlsx data/claim_v2/atomic-parts-natural.json
"""
import argparse
from collections import Counter, defaultdict
import json
from pathlib import Path
import random
import re

import numpy as np

from eval_atomic import ROOT, app, predictor

SCIFACT = ROOT / "data" / "scifact" / "data"


def words(text):
    return set(re.findall(r"[a-z0-9]+", text.lower()))


def jaccard(a, b):
    a, b = words(a), words(b)
    return len(a & b) / max(1, len(a | b))


def join(first, second):
    first = first.strip().rstrip(".")
    second = second.strip()
    if len(second) > 1 and second[0].isupper() and second[1].islower():
        second = second[0].lower() + second[1:]
    return f"{first}; {second}"


def controlled_rows(cap=150):
    """Compounds of two SciFact-dev claims (dev is not used in training or threshold tuning)."""
    claims = [json.loads(line) for line in (SCIFACT / "claims_dev.jsonl").read_text(encoding="utf-8").splitlines() if line]
    corpus = {}
    for line in (SCIFACT / "corpus.jsonl").read_text(encoding="utf-8").splitlines():
        if line:
            d = json.loads(line)
            corpus[str(d["doc_id"])] = d
    support, contradict = defaultdict(list), defaultdict(list)
    for c in claims:
        ev = c["evidence"]
        if len(ev) != 1:
            continue
        (doc, sets), = ev.items()
        labels = {s["label"] for s in sets}
        if labels == {"SUPPORT"}:
            support[doc].append(c["claim"])
        elif labels == {"CONTRADICT"}:
            contradict[doc].append(c["claim"])
    # nearest other document (TF-IDF cosine over title + abstract) among documents with a supported claim
    from sklearn.feature_extraction.text import TfidfVectorizer
    docs = sorted(support)
    texts = [corpus[d]["title"] + " " + " ".join(corpus[d]["abstract"]) for d in docs]
    m = TfidfVectorizer(stop_words="english", sublinear_tf=True).fit_transform(texts)
    sim = (m @ m.T).toarray()
    np.fill_diagonal(sim, -1)
    nearest = {d: docs[int(sim[i].argmax())] for i, d in enumerate(docs)}

    rows = []
    for d in docs:
        a = support[d]
        for x, y in zip(a, a[1:]):
            if jaccard(x, y) <= 0.6:
                rows.append({"type": "both_supported", "gold": "supported", "doc": d, "parts_gold": [x, y], "claim": join(x, y)})
        for c in contradict.get(d, []):
            if jaccard(a[0], c) <= 0.6:
                rows.append({"type": "one_contradicted", "gold": "not_supported", "doc": d, "parts_gold": [a[0], c], "claim": join(a[0], c)})
        # the same compound sentence against two passage sets: the first work only (its second part is unsupported),
        # and both works (every part supported); the claim text is identical, only the evidence differs
        other = support[nearest[d]][0]
        if jaccard(a[0], other) <= 0.6:
            pair = {"doc": d, "other_doc": nearest[d], "parts_gold": [a[0], other], "claim": join(a[0], other)}
            rows.append({"type": "one_unrelated", "gold": "not_supported", **pair})
            rows.append({"type": "both_sources", "gold": "supported", **pair})
    rng = random.Random(20261212)
    out = []
    for t in ["both_supported", "one_contradicted", "one_unrelated"]:
        group = [r for r in rows if r["type"] == t]
        rng.shuffle(group)
        group = group[:cap]
        # the unsupported part goes second in half of the rows, first in the other half
        for i, r in enumerate(group):
            if i % 2 == 1:
                r["parts_gold"] = r["parts_gold"][::-1]
                r["claim"] = join(*r["parts_gold"])
            r["passages"] = corpus[r["doc"]]["abstract"]
            if t == "one_unrelated":
                twin = next(x for x in rows if x["type"] == "both_sources" and x["doc"] == r["doc"])
                out.append({**twin, "parts_gold": r["parts_gold"], "claim": r["claim"],
                            "passages": corpus[r["doc"]]["abstract"] + corpus[r["other_doc"]]["abstract"]})
        out += group
    return out


def healthver_rows(cap=150):
    """Amendment 1: the same construction on HealthVer dev (not used to train the shipped model)."""
    import csv
    data = list(csv.DictReader(open(ROOT / "data" / "healthver" / "healthver_dev.csv", encoding="utf-8")))
    support, refute = defaultdict(list), defaultdict(list)
    for r in data:
        (support if r["label"] == "Supports" else refute if r["label"] == "Refutes" else defaultdict(list))[r["evidence"]].append(r["claim"].strip())
    from sklearn.feature_extraction.text import TfidfVectorizer
    evs = sorted(support)
    m = TfidfVectorizer(stop_words="english", sublinear_tf=True).fit_transform(evs)
    sim = (m @ m.T).toarray()
    np.fill_diagonal(sim, -1)
    nearest = {e: evs[int(sim[i].argmax())] for i, e in enumerate(evs)}
    rows = []
    for e in evs:
        a = support[e]
        for x, y in zip(a, a[1:]):
            if jaccard(x, y) <= 0.6:
                rows.append({"type": "both_supported", "gold": "supported", "doc": e, "parts_gold": [x, y], "claim": join(x, y)})
        for c in refute.get(e, []):
            if jaccard(a[0], c) <= 0.6:
                rows.append({"type": "one_refuted", "gold": "not_supported", "doc": e, "parts_gold": [a[0], c], "claim": join(a[0], c)})
        other = support[nearest[e]][0]
        if nearest[e] != e and jaccard(a[0], other) <= 0.6:
            pair = {"doc": e, "other_doc": nearest[e], "parts_gold": [a[0], other], "claim": join(a[0], other)}
            rows.append({"type": "one_unrelated", "gold": "not_supported", **pair})
    rng = random.Random(20261212)
    out = []
    for t in ["both_supported", "one_refuted", "one_unrelated"]:
        group = [r for r in rows if r["type"] == t]
        rng.shuffle(group)
        group = group[:cap]
        for i, r in enumerate(group):
            if i % 2 == 1:
                r["parts_gold"] = r["parts_gold"][::-1]
                r["claim"] = join(*r["parts_gold"])
            r["passages"] = [r["doc"]]
            if t == "one_unrelated":
                out.append({**r, "type": "both_sources", "gold": "supported", "passages": [r["doc"], r["other_doc"]]})
        out += group
    for r, sents in zip(out, app("sentences", out), strict=True):
        r["passages"] = sents
    return out


def verify_texts(predict, items):
    """items: [{claim, passages}] -> probs (None when nothing fits the input limit), as in the browser."""
    ranks = app("rank", items)
    out = []
    for item, rank in zip(items, ranks, strict=True):
        probs, used = None, []
        for count in range(len(rank), 0, -1):
            chosen = sorted(rank[:count])
            probs = predict(item["claim"], " ".join(item["passages"][j] for j in chosen))
            if probs is not None:
                used = [item["passages"][j] for j in rank[:count]]
                break
        out.append({"probs": probs, "passages": used})
    return out


def run_arms(rows):
    predict = predictor()
    whole = verify_texts(predict, rows)
    assessed = app("assess", [{"claim": r["claim"], "passages": w["passages"], "probs": w["probs"]} for r, w in zip(rows, whole, strict=True)])
    splits = app("parts", rows)
    flat = [{"claim": p, "passages": r["passages"]} for r, ps in zip(rows, splits, strict=True) for p in ps]
    scored = iter(verify_texts(predict, flat))
    combine_in, results = [], []
    for r, w, a, ps in zip(rows, whole, assessed, splits, strict=True):
        part_probs = [next(scored)["probs"] for _ in ps]
        usable = bool(ps) and all(p is not None for p in part_probs) and w["probs"] is not None
        combine_in.append({"claim": r["claim"], "passages": [], "label": a["label"], "parts": [{"probs": p} for p in part_probs] if usable else []})
        results.append({"whole": a["label"], "probs": w["probs"], "split": ps, "part_probs": part_probs})
    combined = app("combine", combine_in)
    for res, c in zip(results, combined, strict=True):
        res["atomic"] = c["label"]
        # exploratory, not pre-registered as a rule: a sentence whose every part is supported
        parts_ok = res["split"] and all(p is not None and p[0] >= 0.5 and p[0] >= max(p[1], p[2]) for p in res["part_probs"])
        res["upgrade"] = "supported" if parts_ok else res["atomic"]
    return results


def mcnemar_exact(b, c):
    """two-sided exact McNemar p-value for b vs c discordant pairs"""
    from math import comb
    n = b + c
    if n == 0:
        return 1.0
    k = min(b, c)
    return min(1.0, 2 * sum(comb(n, i) for i in range(k + 1)) / 2 ** n)


def bootstrap_diff(x, y, reps=10000, seed=7):
    x, y = np.asarray(x, float), np.asarray(y, float)
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(x), (reps, len(x)))
    d = (y[idx] - x[idx]).mean(1)
    return [float(np.quantile(d, 0.025)), float(np.quantile(d, 0.975))]


def summarize(rows, results, gold_key="gold"):
    s = {"rows": len(rows), "split": sum(bool(r["split"]) for r in results)}
    by = defaultdict(list)
    for row, res in zip(rows, results, strict=True):
        by[row.get("type", row[gold_key])].append(res)
    s["by_type"] = {t: {"n": len(v), "split": sum(bool(x["split"]) for x in v),
                        **{arm: dict(Counter(x[arm] for x in v)) for arm in ["whole", "atomic", "upgrade"]}} for t, v in by.items()}
    return s


def controlled(output, data="scifact"):
    rows = controlled_rows() if data == "scifact" else healthver_rows()
    results = run_arms(rows)
    summary = summarize(rows, results)
    neg = [(r, x) for r, x in zip(rows, results) if r["gold"] == "not_supported"]
    pos = [(r, x) for r, x in zip(rows, results) if r["gold"] == "supported"]
    fs_whole = [x["whole"] == "supported" for _, x in neg]
    fs_atomic = [x["atomic"] == "supported" for _, x in neg]
    ret_whole = [x["whole"] == "supported" for _, x in pos]
    ret_atomic = [x["atomic"] == "supported" for _, x in pos]
    summary["primary"] = {
        "false_supported_whole": f"{sum(fs_whole)}/{len(fs_whole)}",
        "false_supported_atomic": f"{sum(fs_atomic)}/{len(fs_atomic)}",
        "false_supported_diff_ci95": bootstrap_diff(fs_whole, fs_atomic),
        "false_supported_mcnemar_p": mcnemar_exact(sum(a and not b for a, b in zip(fs_whole, fs_atomic)), sum(b and not a for a, b in zip(fs_whole, fs_atomic))),
        "retention_whole": f"{sum(ret_whole)}/{len(ret_whole)}",
        "retention_atomic": f"{sum(ret_atomic)}/{len(ret_atomic)}",
        "retention_diff_ci95": bootstrap_diff(ret_whole, ret_atomic),
    }
    fs_up = [x["upgrade"] == "supported" for _, x in neg]
    ret_up = [x["upgrade"] == "supported" for _, x in pos]
    summary["exploratory_upgrade" if data == "scifact" else "combined"] = {
        "false_supported": f"{sum(fs_up)}/{len(fs_up)}", "false_supported_diff_ci95": bootstrap_diff(fs_whole, fs_up),
        "false_supported_mcnemar_p": mcnemar_exact(sum(a and not b for a, b in zip(fs_whole, fs_up)), sum(b and not a for a, b in zip(fs_whole, fs_up))),
        "retention": f"{sum(ret_up)}/{len(ret_up)}", "retention_diff_ci95": bootstrap_diff(ret_whole, ret_up)}
    out = [{k: r[k] for k in ["type", "gold", "claim", "parts_gold", "doc"]} | x for r, x in zip(rows, results)]
    Path(output).write_text(json.dumps({"summary": summary, "rows": out}, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=1))


def natural(workbook, output):
    from eval_natural_citations import normalized_key, seen_claims, source_rows
    seen = seen_claims()
    rows = [r for r in source_rows(workbook) if normalized_key(r["claim"]) not in seen]
    for row, parts in zip(rows, app("sentences", rows), strict=True):
        row["passages"] = parts
    rows = [r for r in rows if r["passages"]]
    results = run_arms(rows)
    summary = summarize(rows, results)
    sup = lambda arm, gold: sum(x[arm] == "supported" and r["gold"] == gold for r, x in zip(rows, results))
    summary["supported_precision"] = {arm: f"{sup(arm, 'supported')}/{sum(x[arm] == 'supported' for x in results)}" for arm in ["whole", "atomic", "upgrade"]}
    summary["changed"] = [{"row": r["row"], "gold": r["gold"], "claim": r["claim"], "split": x["split"], "whole": x["whole"], "atomic": x["atomic"],
                           "part_support": [None if p is None else round(p[0], 3) for p in x["part_probs"]]}
                          for r, x in zip(rows, results) if x["whole"] != x["atomic"]]
    out = [{k: r[k] for k in ["row", "gold", "claim"]} | x for r, x in zip(rows, results)]
    Path(output).write_text(json.dumps({"summary": summary, "rows": out}, indent=1) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description=__doc__)
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("controlled")
    c.add_argument("output")
    c.add_argument("--data", choices=["scifact", "healthver"], default="scifact")
    n = sub.add_parser("natural")
    n.add_argument("workbook")
    n.add_argument("output")
    c2 = sub.add_parser("build")
    c2.add_argument("output")
    c2.add_argument("--data", choices=["scifact", "healthver"], default="scifact")
    a = ap.parse_args()
    if a.cmd == "controlled":
        controlled(a.output, a.data)
    elif a.cmd == "build":
        rows = controlled_rows() if a.data == "scifact" else healthver_rows()
        splits = app("parts", rows)
        print(Counter(r["type"] for r in rows), "split:", Counter(r["type"] for r, s in zip(rows, splits) if s))
        Path(a.output).write_text(json.dumps([{**r, "split": s} for r, s in zip(rows, splits)], indent=1), encoding="utf-8")
    else:
        natural(a.workbook, a.output)

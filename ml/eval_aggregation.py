"""Passage aggregation on Citation-Integrity full texts (protocol: data/claim_v2/AGGREGATION_PROTOCOL.md).

  concat5     browser: top 5 sentences joined, longest prefix within 512 tokens, one verifier call
  max_sent5   each of the top 5 sentences scored alone; the passage with the highest P(accurate) gives the label
  max_ctx5    each of the top 5 sentences with its neighbours, scored alone; same aggregation
  max_sent10  each of the top 10 sentences scored alone; same aggregation

Usage: python eval_aggregation.py --split dev [--out ../data/claim_v2/aggregation-dev.json]
       python eval_aggregation.py --split test --arms concat5,max_ctx5 --out ../data/claim_v2/aggregation-test.json
"""
import argparse
import json
from collections import Counter

import numpy as np
import torch

from ci_data import load
from eval_atomic import predictor
from eval_retrieval_variants import PREFILTER, fuse, label
from retrieval import Dense, bm25_scores

ARMS = ["concat5", "max_sent5", "max_ctx5", "max_sent10"]


def concat(predict, claim, sents, ranked):
    for count in range(len(ranked), 0, -1):
        used = sorted(ranked[:count])
        probs = predict(claim, " ".join(sents[j] for j in used))
        if probs is not None:
            return probs, used, 1 + len(ranked) - count
    return None, [], len(ranked)


def best_of(predict, claim, sents, groups):
    best, used, calls = None, [], 0
    for g in groups:
        probs = predict(claim, " ".join(sents[j] for j in g))
        calls += 1
        if probs is not None and (best is None or probs[0] > best[0]):
            best, used = probs, g
    return best, used, calls


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", default="dev")
    ap.add_argument("--out")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--arms", default=",".join(ARMS))
    ap.add_argument("--engine", choices=["harness", "browser"], default="harness", help="browser: rank with browser_pipeline.Pipeline")
    a = ap.parse_args()
    arms = a.arms.split(",")
    assert set(arms) <= set(ARMS), arms
    data = load(a.split)[: a.limit]
    if a.engine == "browser":
        from browser_pipeline import Pipeline
        pipe = Pipeline()
    else:
        dense = Dense("intfloat/e5-small-v2", "cuda" if torch.cuda.is_available() else "cpu")
    predict = predictor()
    rows = []
    for n, x in enumerate(data):
        sents, claim, gold = x["sents"], x["claim"], x["gold"]
        if not sents:
            continue
        if a.engine == "browser":
            rank = [j for _, j in pipe.rank(claim, sents, PREFILTER, 10)[0]]
        else:
            cand = np.argsort(-bm25_scores(claim, sents))[:PREFILTER].tolist()
            rank = fuse(claim, sents, dense, cand)
        ctx = lambda j: [k for k in (j - 1, j, j + 1) if 0 <= k < len(sents)]
        run = {
            "concat5": lambda: concat(predict, claim, sents, rank[:5]),
            "max_sent5": lambda: best_of(predict, claim, sents, [[j] for j in rank[:5]]),
            "max_ctx5": lambda: best_of(predict, claim, sents, [ctx(j) for j in rank[:5]]),
            "max_sent10": lambda: best_of(predict, claim, sents, [[j] for j in rank[:10]]),
        }
        out = {arm: run[arm]() for arm in arms}
        row = {"id": x["id"], "gold_label": x["label"], "has_gold": bool(gold)}
        for arm, (probs, used, calls) in out.items():
            row[arm] = {"label": label(probs) if probs is not None else "unclear",
                        "probs": None if probs is None else [round(float(p), 4) for p in probs],
                        "input_has_gold": bool(set(used) & gold), "calls": calls}
        rows.append(row)
        if n % 50 == 0:
            print(n, flush=True)
    summary = {"split": a.split, "engine": a.engine, "claims": len(rows), "claims_with_gold": sum(r["has_gold"] for r in rows), "arms": {}}
    acc = [r for r in rows if r["gold_label"] == "ACCURATE"]
    for arm in arms:
        sup = [r for r in rows if r[arm]["label"] == "supported"]
        g = [r for r in rows if r["has_gold"]]
        summary["arms"][arm] = {
            "chosen_passage_has_gold": round(float(np.mean([r[arm]["input_has_gold"] for r in g])), 4),
            "calls_per_claim": round(float(np.mean([r[arm]["calls"] for r in rows])), 2),
            "labels_by_gold": {lab: dict(Counter(r[arm]["label"] for r in rows if r["gold_label"] == lab)) for lab in sorted({r["gold_label"] for r in rows})},
            "supported_precision": round(sum(r["gold_label"] == "ACCURATE" for r in sup) / max(1, len(sup)), 4),
            "supported_recall": round(sum(r[arm]["label"] == "supported" for r in acc) / max(1, len(acc)), 4),
            "review_on_accurate": round(sum(r[arm]["label"] == "review" for r in acc) / max(1, len(acc)), 4),
        }
    print(json.dumps(summary, indent=1))
    if a.out:
        json.dump({"summary": summary, "rows": rows}, open(a.out, "w", encoding="utf-8"), indent=0)


if __name__ == "__main__":
    main()

"""Evidence retrieval variants on Citation-Integrity full texts, scored at the shipped verifier's input budget.

Every variant ends the same way as the browser: passages are added in rank order while claim + passages (in source
order) fit the verifier's 512 tokens, and the shipped 4-bit verifier labels the claim with the shipped thresholds.

  browser       BM25 top 40, re-scored by e5-small-v2, fused by RRF, top 5 sentences (what the app does)
  no_prefilter  the same fusion over every sentence (does the BM25 prefilter lose the evidence?)
  k10           browser ranking, up to 10 sentences (more passages only; a control, not a method)
  neighbors     browser ranking, each sentence read with the sentence before and after it
  windows       3-sentence windows ranked by the same fusion (paragraph-style retrieval)

Reported per variant: share of claims whose verifier input contains a gold evidence sentence, and the labels by
gold class (Supported precision and recall for ACCURATE; Needs review on ACCURATE claims).
Usage: python eval_retrieval_variants.py --split dev [--out ../data/claim_v2/retrieval-variants-dev.json] [--engine browser]
--engine browser ranks with browser_pipeline.Pipeline (the browser's BM25, q8 e5 ONNX and fusion, checked for parity
against the TypeScript code); the default "harness" engine is the original rank_bm25 + PyTorch e5 approximation.
"""
import argparse
import json
from collections import Counter

import numpy as np
import torch

from ci_data import load
from eval_atomic import predictor
from retrieval import Dense, bm25_scores, rrf

PREFILTER, TOPK = 40, 5
T_SUPPORTED, T_REVIEW = 0.5, 0.98


def label(p):
    acc, nacc, nei = p
    if acc >= T_SUPPORTED and acc >= nacc and acc >= nei:
        return "supported"
    return "review" if nacc + nei >= T_REVIEW else "unclear"


def fuse(claim, texts, dense, cand=None):
    idx = np.arange(len(texts)) if cand is None else np.asarray(cand)
    bm = bm25_scores(claim, [texts[i] for i in idx])
    q = dense.enc([dense.qp + claim])[0]
    d = dense.enc([dense.dp + texts[i] for i in idx]) @ q
    fused = rrf(bm, d)
    return [int(idx[i]) for i in np.argsort(-fused)]


def verify(predict, claim, passages):
    """passages: ranked lists of sentence positions; keep the longest prefix that fits, read in source order."""
    for count in range(len(passages), 0, -1):
        sents = sorted({j for p in passages[:count] for j in p})
        probs = predict(claim, " ".join(SENTS[j] for j in sents))
        if probs is not None:
            return probs, sents
    return None, []


SENTS: list[str] = []


def main():
    global SENTS
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", default="dev")
    ap.add_argument("--out")
    ap.add_argument("--limit", type=int)
    ap.add_argument("--engine", choices=["harness", "browser"], default="harness")
    a = ap.parse_args()
    data = load(a.split)[: a.limit]
    if a.engine == "browser":
        from browser_pipeline import Pipeline
        pipe = Pipeline()
    else:
        dense = Dense("intfloat/e5-small-v2", "cuda" if torch.cuda.is_available() else "cpu")
    predict = predictor()
    variants = ["browser", "no_prefilter", "k10", "neighbors", "windows"]
    rows = []
    prefilter_hits = []
    for n, x in enumerate(data):
        SENTS = x["sents"]
        claim, gold = x["claim"], x["gold"]
        if not SENTS:
            continue
        windows = [list(range(i, min(i + 3, len(SENTS)))) for i in range(0, max(1, len(SENTS) - 2))]
        wtexts = [" ".join(SENTS[j] for j in w) for w in windows]
        if a.engine == "browser":
            order, cand = pipe.rank(claim, SENTS, PREFILTER, 10)
            browser = [j for _, j in order]
            full = [j for _, j in pipe.rank(claim, SENTS, len(SENTS), TOPK)[0]]
            wrank = [j for _, j in pipe.rank(claim, wtexts, PREFILTER, TOPK)[0]]
        else:
            bm_all = bm25_scores(claim, SENTS)
            cand = np.argsort(-bm_all)[:PREFILTER].tolist()
            browser = fuse(claim, SENTS, dense, cand)
            full = fuse(claim, SENTS, dense)
            wcand = np.argsort(-bm25_scores(claim, wtexts))[:PREFILTER].tolist()
            wrank = fuse(claim, wtexts, dense, wcand)
        if gold:
            prefilter_hits.append(bool(set(cand) & gold))
        ranked = {
            "browser": [[j] for j in browser[:TOPK]],
            "no_prefilter": [[j] for j in full[:TOPK]],
            "k10": [[j] for j in browser[:10]],
            "neighbors": [[k for k in (j - 1, j, j + 1) if 0 <= k < len(SENTS)] for j in browser[:TOPK]],
            "windows": [windows[i] for i in wrank[:TOPK]],
        }
        row = {"id": x["id"], "gold_label": x["label"], "has_gold": bool(gold)}
        for v in variants:
            probs, used = verify(predict, claim, ranked[v])
            row[v] = {"label": label(probs) if probs is not None else "unclear", "probs": None if probs is None else [round(float(p), 4) for p in probs],
                      "input_has_gold": bool(set(used) & gold), "sentences": len(used)}
        rows.append(row)
        if n % 50 == 0:
            print(n, flush=True)
    summary = {"split": a.split, "engine": a.engine, "claims": len(rows), "claims_with_gold": sum(r["has_gold"] for r in rows),
               "bm25_prefilter_recall": float(np.mean(prefilter_hits)) if prefilter_hits else None, "variants": {}}
    for v in variants:
        g = [r for r in rows if r["has_gold"]]
        acc = [r for r in rows if r["gold_label"] == "ACCURATE"]
        sup = [r for r in rows if r[v]["label"] == "supported"]
        summary["variants"][v] = {
            "input_has_gold": round(float(np.mean([r[v]["input_has_gold"] for r in g])), 4),
            "mean_sentences_read": round(float(np.mean([r[v]["sentences"] for r in rows])), 2),
            "labels_by_gold": {lab: dict(Counter(r[v]["label"] for r in rows if r["gold_label"] == lab)) for lab in sorted({r["gold_label"] for r in rows})},
            "supported_precision": round(sum(r["gold_label"] == "ACCURATE" for r in sup) / max(1, len(sup)), 4),
            "supported_recall": round(sum(r[v]["label"] == "supported" for r in acc) / max(1, len(acc)), 4),
            "review_on_accurate": round(sum(r[v]["label"] == "review" for r in acc) / max(1, len(acc)), 4),
        }
    print(json.dumps(summary, indent=1))
    if a.out:
        json.dump({"summary": summary, "rows": rows}, open(a.out, "w", encoding="utf-8"), indent=0)


if __name__ == "__main__":
    main()

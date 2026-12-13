"""Claim decomposition with semantic fidelity (protocol: data/claim_v2/DECOMPOSITION_V2_PROTOCOL.md).

  python eval_decomposition_v2.py natural --gold ../data/claim_v2/natural-compounds/gold.json --out ../data/claim_v2/decomposition-v2-natural-a.json
  python eval_decomposition_v2.py synthetic --out ../data/claim_v2/decomposition-v2-scifact.json
Arms: heuristic, dep_web, dep_sci, propositionizer, llm, llm_guarded (--arms to choose).
"""
import argparse
import json
import time
from collections import Counter

import torch

ARMS = ["heuristic", "dep_web", "dep_sci", "propositionizer", "llm", "llm_guarded"]


def split_with(arm, sentences, nli):
    t = time.perf_counter()
    if arm == "heuristic":
        from eval_atomic import app
        out = app("parts", [{"claim": s} for s in sentences])
    elif arm in ("dep_web", "dep_sci"):
        import split_dep
        split_dep.use("en_core_web_sm" if arm == "dep_web" else "en_core_sci_md")
        out = [split_dep.split(s) for s in sentences]
    elif arm == "propositionizer":
        from split_prop import split_many
        out = split_many(sentences)
    else:
        import split_llm
        out = split_llm.split_many(sentences)
        if arm == "llm_guarded":
            out = split_llm.guard(sentences, out, nli)
    return out, (time.perf_counter() - t) / max(1, len(sentences))


def score(rows, splits, nli):
    from fidelity import assess
    res = [assess(r["claim"], p, r["parts_gold"], nli) for r, p in zip(rows, splits)]
    comp = [x for r, x in zip(rows, res) if r["parts_gold"]]
    single = [x for r, x in zip(rows, res) if not r["parts_gold"]]
    produced = sum(x["n_parts"] for x in res)
    cats = Counter(k for x in comp for issues in (x.get("marker_issues") or {}).values() for k in issues)
    summary = {
        "compounds": len(comp),
        "faithful": round(sum(x["correct"] for x in comp) / max(1, len(comp)), 4),
        "aligned": round(sum(bool(x.get("recovered")) for x in comp) / max(1, len(comp)), 4),
        "aligned_but_markers": sum(bool(x.get("recovered")) and bool(x.get("marker_issues")) for x in comp),
        "aligned_but_not_equivalent": sum(bool(x.get("recovered")) and not x.get("marker_issues") and not x.get("nli_equivalent") for x in comp),
        "marker_issue_categories": dict(cats),
        "singles": len(single),
        "singles_kept_whole": round(sum(x["correct"] for x in single) / max(1, len(single)), 4),
        "parts_produced": produced,
        "ungrounded_parts": sum(len(x["ungrounded"]) for x in res),
        "ungrounded_rate": round(sum(len(x["ungrounded"]) for x in res) / max(1, produced), 4),
    }
    return summary, res


def free():
    import gc
    for mod in ("split_prop", "split_llm"):
        try:
            m = __import__(mod)
            m._model = None
        except ImportError:
            pass
    gc.collect()
    torch.cuda.empty_cache()


def natural(a):
    from fidelity import NLI
    rows = json.load(open(a.gold, encoding="utf-8"))
    nli = NLI()
    out = {"gold": a.gold, "sentences": len(rows), "arms": {}}
    per = [{"n": r["n"], "claim": r["claim"], "parts_gold": r["parts_gold"]} for r in rows]
    for arm in a.arms.split(","):
        splits, sec = split_with(arm, [r["claim"] for r in rows], nli)
        summary, res = score(rows, splits, nli)
        summary["seconds_per_sentence"] = round(sec, 4)
        out["arms"][arm] = summary
        for p, s, x in zip(per, splits, res):
            p[arm] = {"parts": s, **{k: v for k, v in x.items() if k in ("correct", "reason", "marker_issues", "ungrounded")}}
        print(arm, json.dumps(summary), flush=True)
        free()
    json.dump({"summary": out, "rows": per}, open(a.out, "w", encoding="utf-8"), indent=1, ensure_ascii=False)


def synthetic(a):
    from eval_atomic import app, predictor
    from eval_atomic_parts import controlled_rows, verify_texts
    from eval_decomposition import compose, end_to_end, form_of, singles
    from fidelity import NLI
    rows = controlled_rows()
    for r in rows:
        r["claim"] = compose(r["parts_gold"])
        r["form"] = form_of(r["parts_gold"])
    single = [{"claim": c, "parts_gold": []} for c in singles("scifact")]
    everything = rows + single
    predict = predictor()
    whole = verify_texts(predict, rows)
    assessed = app("assess", [{"claim": r["claim"], "passages": w["passages"], "probs": w["probs"]} for r, w in zip(rows, whole)])
    neg = [i for i, r in enumerate(rows) if r["gold"] == "not_supported"]
    pos = [i for i, r in enumerate(rows) if r["gold"] == "supported"]
    out = {"compounds": len(rows), "singles": len(single), "arms": {},
           "whole": {"false_supported": sum(assessed[i]["label"] == "supported" for i in neg), "retained": sum(assessed[i]["label"] == "supported" for i in pos), "negatives": len(neg), "positives": len(pos)}}
    nli = NLI()
    per = [{"claim": r["claim"], "parts_gold": r["parts_gold"], "type": r.get("type", "single")} for r in everything]
    for arm in a.arms.split(","):
        splits, sec = split_with(arm, [r["claim"] for r in everything], nli)
        summary, res = score(everything, splits, nli)
        labels = end_to_end(predict, rows, whole, assessed, splits[: len(rows)])
        summary.update(seconds_per_sentence=round(sec, 4), false_supported=sum(labels[i] == "supported" for i in neg), retained=sum(labels[i] == "supported" for i in pos))
        out["arms"][arm] = summary
        for p, s, x in zip(per, splits, res):
            p[arm] = {"parts": s, **{k: v for k, v in x.items() if k in ("correct", "reason", "marker_issues", "ungrounded")}}
        print(arm, json.dumps(summary), flush=True)
        free()
    json.dump({"summary": out, "rows": per}, open(a.out, "w", encoding="utf-8"), indent=1, ensure_ascii=False)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    n = sub.add_parser("natural")
    n.add_argument("--gold", required=True)
    n.add_argument("--out", required=True)
    n.add_argument("--arms", default=",".join(ARMS))
    s = sub.add_parser("synthetic")
    s.add_argument("--out", required=True)
    s.add_argument("--arms", default=",".join(ARMS))
    a = ap.parse_args()
    natural(a) if a.cmd == "natural" else synthetic(a)

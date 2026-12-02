"""Evaluate the frozen margin on author-written citing sentences and released source abstracts."""
import argparse
from collections import Counter
import json
from pathlib import Path
import re

from openpyxl import load_workbook

from ci_data import ROOT as CI_ROOT, normalize_claim
from eval_atomic import ROOT, app, predictor
from eval_effect_probe import paired_intervals

GOLD = {"Fully substantiate": "supported", "Partially substantiate": "partial", "Unsubstantiate": "unsupported"}
WORKBOOK_MARKER = re.compile(r"\[citations?\s+[^\]]+\]", re.IGNORECASE)


def normalized_key(text):
    return " ".join(re.findall(r"\w+", clean_claim(text).casefold()))


def clean_claim(text):
    return normalize_claim(WORKBOOK_MARKER.sub(" ", text))


def seen_claims():
    ci = [CI_ROOT / f"claims-{split}.jsonl" for split in ["train", "dev"]]
    ci.append(ROOT / "data/scifact/data/claims_train.jsonl")
    seen = {
        normalized_key(json.loads(line)["claim"])
        for file in ci for line in file.read_text(encoding="utf-8").splitlines() if line
    }
    sc = ROOT / "data/semanticcite/SemanticCite_dataset.json"
    seen.update(normalized_key(row["citation_text"]) for row in json.loads(sc.read_text(encoding="utf-8")))
    return seen


def source_rows(path):
    workbook = load_workbook(path, read_only=True, data_only=True)
    records = workbook["data"].values
    header = next(records)
    for i, values in enumerate(records, 2):
        source = dict(zip(header, values, strict=True))
        abstract = source["Reference Article Abstract"] or ""
        yield {
            "row": i, "report": source["Citing Article DOI"] or f"row-{i}",
            "reference": source["Reference Article DOI"], "source": source["Source"],
            "gold": GOLD[source["Label"]], "claim": clean_claim(source["Statement with Citation"]),
            "passages": [abstract] if re.search(r"\w{3}", abstract) and abstract.casefold() not in {"not available", "no abstract"} else [],
        }
    workbook.close()


def run(path, output):
    seen = seen_claims()
    rows = list(source_rows(path))
    excluded = [row["row"] for row in rows if normalized_key(row["claim"]) in seen]
    rows = [row for row in rows if row["row"] not in excluded]
    sentences = app("sentences", rows)
    for row, parts in zip(rows, sentences, strict=True):
        row["passages"] = parts
    old, guarded, ranks = (app(mode, rows) for mode in ["probe", "main-probe", "rank"])
    predict = predictor()
    for row, rank in zip(rows, ranks, strict=True):
        row["probs"] = None
        for count in range(len(rank), 0, -1):
            chosen = sorted(rank[:count])
            context = " ".join(row["passages"][i] for i in chosen)
            if (probs := predict(row["claim"], context)) is not None:
                row.update(probs=probs, passages=[row["passages"][i] for i in chosen])
                break
        else:
            row["passages"] = []
    baseline = app("assess", rows)
    results = []
    for row, old_claim, main_claim, verdict in zip(rows, old, guarded, baseline, strict=True):
        assert main_claim is None or main_claim == old_claim
        alternative = predict(old_claim, " ".join(row["passages"])) if old_claim and verdict["label"] == "supported" else None
        shift = alternative is not None and alternative[0] >= .5 and alternative[0] - row["probs"][0] >= .05
        results.append({
            **{key: row[key] for key in ["row", "report", "reference", "source", "gold"]},
            "baseline": verdict["modelLabel"], "prose": verdict["label"],
            "legacy": "unclear" if shift else verdict["label"],
            "guarded": "unclear" if shift and main_claim else verdict["label"],
            "eligible_legacy": old_claim is not None, "eligible_guarded": main_claim is not None,
            "probs": row["probs"], "alternate_probs": alternative, "passages": len(row["passages"]),
        })
    stages = ["baseline", "prose", "legacy", "guarded"]
    labels = list(GOLD.values())
    summary = {
        "rows": len(rows), "papers": len({r["report"] for r in rows}), "excluded_overlap": excluded,
        "without_passages": sum(not r["passages"] for r in results),
        "eligible_legacy": sum(r["eligible_legacy"] for r in results),
        "eligible_guarded": sum(r["eligible_guarded"] for r in results),
        "alternates_computed": sum(r["alternate_probs"] is not None for r in results),
        "counts": {
            stage: {label: dict(Counter(r[stage] for r in results if r["gold"] == label)) for label in labels}
            for stage in stages
        },
    }
    if any(r["prose"] == "supported" and r["gold"] == "supported" for r in results):
        binary = [{**r, "gold": "Entailment" if r["gold"] == "supported" else "Contradiction"} for r in results]
        summary["guarded_vs_prose_intervals"] = paired_intervals(binary, "guarded")
    output.write_text(json.dumps({"summary": summary, "rows": results}, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workbook", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    run(args.workbook, args.output)

"""Compare a signed-effect counterfactual against unchanged browser triage on real paper evidence."""
import argparse
from collections import defaultdict
import csv
import io
import json
from pathlib import Path
import sys
from zipfile import ZipFile

import numpy as np

from eval_atomic import app, metrics, predictor


def pairs(archive, split):
    root = "evidence-inference-2.0/annotations/"
    with ZipFile(archive) as source:
        def read(path):
            return source.read(root + path).decode("utf-8-sig")

        ids = set(read(f"splits/{split}_article_ids.txt").split())
        annotations = defaultdict(list)
        for row in csv.DictReader(io.StringIO(read("annotations_merged.csv"))):
            if row["PMCID"] in ids and row["Valid Label"] == row["Valid Reasoning"] == "True":
                annotations[row["PromptID"]].append(row)
        for prompt in csv.DictReader(io.StringIO(read("prompts_merged.csv"))):
            rows = annotations[prompt["PromptID"]]
            votes = {row["Label Code"] for row in rows}
            fields = {key: " ".join(prompt[key].split()).strip(" .") for key in ("Comparator", "Intervention", "Outcome")}
            if len({row['UserID'] for row in rows}) < 2 or len(votes) != 1 or not all(fields.values()):
                continue
            evidence = next((" ".join(r["Annotations"].split()) for r in rows if r["Annotations"].strip()), "")
            if not evidence:
                continue
            for verb, code in [("increased", "1"), ("decreased", "-1")]:
                yield {
                    "id": prompt["PromptID"], "report": prompt["PMCID"],
                    "claim": f"Compared with {fields['Comparator']}, {fields['Intervention']} significantly {verb} {fields['Outcome']}.",
                    "passages": [evidence],
                    "gold": "Entailment" if code in votes else "Contradiction",
                }


def evaluate(archive, split, output, margins):
    examples = list(pairs(archive, split))
    probes = app("probe", examples)
    predict = predictor()
    lookup = {}
    decisions = []
    for i, (row, probe) in enumerate(zip(examples, probes, strict=True), 1):
        evidence = row["passages"][0]

        def scores(claim):
            key = (row["id"], claim)
            if key not in lookup:
                lookup[key] = predict(claim, evidence)
            return lookup[key]

        probs = scores(row["claim"])
        alternate = scores(probe) if probe and probs and probs[0] >= 0.5 else None
        decisions.append({**row, "probs": probs, "alternate": None if alternate is None else alternate[0], "probe": bool(probe)})
        if i % 500 == 0:
            print(f"{split}: {i}/{len(examples)} assertions", file=sys.stderr, flush=True)
    assessments = app("assess", decisions)
    rows = [{
        "id": row["id"], "report": row["report"], "gold": row["gold"],
        "baseline": result["modelLabel"], "prose": result["label"],
        "original": row["probs"][0] if row["probs"] else None, "alternate": row["alternate"], "probe": row["probe"],
    } for row, result in zip(decisions, assessments, strict=True)]
    results = {"baseline": metrics(rows, "baseline"), "previous_alignment": metrics(rows, "prose")}
    for margin in margins:
        for row in rows:
            shift = row["prose"] == "supported" and row["alternate"] is not None and row["alternate"] >= 0.5 and row["alternate"] - row["original"] >= margin
            row[str(margin)] = "unclear" if shift else row["prose"]
        results[str(margin)] = metrics(rows, str(margin))
    summary = {
        "split": split, "examples": len(rows), "papers": len({r["report"] for r in rows}),
        "prompts": len({r["id"] for r in rows}), "fit_failures": sum(r["original"] is None for r in rows),
        "probes": sum(r["probe"] for r in rows), "compared": sum(r["alternate"] is not None for r in rows),
        "results": results,
        "paired_intervals": {str(margin): paired_intervals(rows, str(margin)) for margin in margins},
    }
    output.write_text(json.dumps({"summary": summary, "rows": rows}, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


def paired_intervals(rows, verdict_key, draws=3000):
    """Resample whole reports since each contributes several prompts and both directions."""
    reports = defaultdict(lambda: np.zeros(4, dtype=int))
    for row in rows:
        label_index = int(row["gold"] == "Contradiction")
        if row["prose"] == "supported":
            reports[row["report"]][label_index] += 1
        if row[verdict_key] == "supported":
            reports[row["report"]][2 + label_index] += 1
    counts = np.array(list(reports.values()))
    rng = np.random.default_rng(20261202)
    sampled = counts[rng.integers(len(counts), size=(draws, len(counts)))].sum(axis=1)
    baseline_tp, baseline_fp, result_tp, result_fp = sampled.T
    delta = result_tp / (result_tp + result_fp) - baseline_tp / (baseline_tp + baseline_fp)
    retention = result_tp / baseline_tp
    return {
        "precision_delta": np.quantile(delta, [0.025, 0.975]).tolist(),
        "entailment_retention": np.quantile(retention, [0.025, 0.975]).tolist(),
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--split", choices=["validation", "test"], default="validation")
    parser.add_argument("--margin", type=float, nargs="+", required=True)
    args = parser.parse_args()
    evaluate(args.archive, args.split, args.output, args.margin)

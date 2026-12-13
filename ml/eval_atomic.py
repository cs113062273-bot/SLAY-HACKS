"""Paired, offline evaluation of unchanged browser triage and contextual effect alignment."""
import argparse
from collections import Counter
import json
from pathlib import Path
import subprocess
from zipfile import ZipFile

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

ROOT = Path(__file__).resolve().parents[1]
APP = ROOT / "app"
NODE = APP / "node_modules" / "tsx" / "dist" / "cli.mjs"
MODEL = APP / "public" / "models" / "veracite-verifier"


def app(mode, rows):
    run = subprocess.run(
        ["node", str(NODE), "scripts/eval-claim-alignment.ts", mode],
        cwd=APP, input=json.dumps(rows), capture_output=True, check=True, encoding="utf-8",
    )
    return json.loads(run.stdout)


def predictor():
    tokenizer = Tokenizer.from_file(str(MODEL / "tokenizer.json"))
    # tokenizer.json truncates the evidence to 512 tokens; the browser measures the full length and drops whole
    # passages until the pair fits (ml.worker.ts verifyPassages), so the length check below must see the full length
    tokenizer.no_truncation()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    options.log_severity_level = 3
    session = ort.InferenceSession(str(MODEL / "onnx" / "model_q4.onnx"), options, providers=["CPUExecutionProvider"])
    input_names = {tensor.name for tensor in session.get_inputs()}

    def predict(claim, evidence):
        encoding = tokenizer.encode(claim, evidence)
        if len(encoding.ids) > 512:
            return None
        feed = {"input_ids": encoding.ids, "attention_mask": encoding.attention_mask, "token_type_ids": encoding.type_ids}
        logits = session.run(None, {name: np.asarray([feed[name]], dtype=np.int64) for name in input_names})[0][0]
        exp = np.exp(logits - max(logits))
        return (exp / exp.sum()).tolist()

    return predict


def verify(rows):
    ranks = app("rank", rows)
    predict = predictor()
    inference = []
    for row, rank in zip(rows, ranks, strict=True):
        used = []
        probs = None
        for count in range(len(rank), 0, -1):
            ordered = [row["passages"][j] for j in sorted(rank[:count])]
            probs = predict(row["claim"], " ".join(ordered))
            if probs is None:
                continue
            used = [row["passages"][j] for j in rank[:count]]
            break
        inference.append({"claim": row["claim"], "passages": used, "probs": probs})
    return [{**decision, "passages": len(inp["passages"])} for inp, decision in zip(inference, app("assess", inference), strict=True)]


def metrics(items, label):
    counts = Counter((row[label], row["gold"]) for row in items)
    return {verdict: {gold: counts[verdict, gold] for gold in ("Entailment", "Contradiction")} for verdict in ("supported", "unclear", "review")}


def evaluate(directory, output, split):
    gold = json.loads((directory / split).read_text(encoding="utf-8"))
    selected = [(key, row) for key, row in gold.items() if row["Type"] == "Single" and row["Section_id"] == "Results"]
    with ZipFile(directory / "training_data.zip") as source:
        reports = {
            key: json.loads(source.read(f"CT json/{key}.json"))["Results"]
            for key in sorted({row["Primary_id"] for _, row in selected})
        }
    rows = [{"claim": row["Statement"], "passages": [line.strip() for line in reports[row["Primary_id"]] if line.strip()]} for _, row in selected]
    predictions = [{
        "id": key, "report": row["Primary_id"], "gold": row["Label"], "intervention": row.get("Intervention"),
        **decision,
    } for (key, row), decision in zip(selected, verify(rows), strict=True)]

    groups = {"all": predictions, "numerical": [row for row in predictions if str(row["intervention"]).lower().startswith("numerical")]}
    summary = {
        "split": split,
        "reports": len(reports),
        "examples": len(predictions),
        "inference_missing": sum(not row["passages"] for row in predictions),
        "frames_extracted": sum(row["extracted"] for row in predictions),
        "candidates_aligned": sum(row["comparable"] for row in predictions),
        "groups": {key: {"NLI": metrics(items, "modelLabel"), "alignment": metrics(items, "label")} for key, items in groups.items()},
        "changed": [row for row in predictions if row["modelLabel"] != row["label"]],
    }
    output.write_text(json.dumps({"summary": summary, "predictions": predictions}, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


def controlled(source, output):
    cases = json.loads(source.read_text(encoding="utf-8"))
    rows = [
        {"case": case["case"], "claim": case["claim"], "passages": evidence, "gold": gold}
        for case in cases
        for evidence, gold in [(case["aligned"], "Entailment"), (case["altered"], "Contradiction")]
    ]
    predictions = [{**row, **decision} for row, decision in zip(rows, verify(rows), strict=True)]
    summary = {name: metrics(predictions, label) for name, label in [("NLI", "modelLabel"), ("alignment", "label")]}
    output.write_text(json.dumps({"summary": summary, "predictions": predictions}, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("directory", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--split", default="gold_test.json", choices=["gold_test.json", "gold_practice_test.json"])
    parser.add_argument("--controlled", action="store_true", help="interpret the first argument as a controlled fixture JSON file")
    args = parser.parse_args()
    if args.controlled:
        controlled(args.directory, args.output)
    else:
        evaluate(args.directory, args.output, args.split)

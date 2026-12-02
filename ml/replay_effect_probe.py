"""Apply the shipped eligibility gate to the saved Evidence Inference test scores."""
import argparse
import json
from pathlib import Path

from eval_atomic import app, metrics
from eval_effect_probe import paired_intervals, pairs


def replay(archive, predictions, output):
    original = json.loads(predictions.read_text(encoding="utf-8"))
    assert original["summary"]["split"] == "test"
    cases = list(pairs(archive, "test"))
    rows = original["rows"]
    requests = []
    for case, row in zip(cases, rows, strict=True):
        assert all(case[key] == row[key] for key in ("id", "report", "gold")), "Archive order or labels differ"
        requests.append({"claim": case["claim"], **row})
    decisions = app("probe-replay", requests)
    scored = []
    for i, (row, decision) in enumerate(zip(rows, decisions, strict=True)):
        assert row["probe"] == decision["legacyEligible"] and row["0.05"] == decision["legacy"]
        assert not (decision["guardedEligible"] and row["prose"] == "supported" and row["alternate"] is None)
        scored.append({
            **row, **decision, "direction": "increase" if i % 2 == 0 else "decrease",
        })
    excluded = [{
        key: row[key] for key in ("id", "report", "direction", "gold", "original", "alternate", "legacy", "guarded")
    } for row in scored if row["legacyEligible"] and not row["guardedEligible"]]
    summary = {
        "rows": len(scored), "papers": len({row["report"] for row in scored}),
        "legacy_eligible": sum(row["legacyEligible"] for row in scored),
        "guarded_eligible": sum(row["guardedEligible"] for row in scored),
        "legacy_inferences": sum(row["alternate"] is not None for row in scored),
        "guarded_inferences": sum(row["guardedEligible"] and row["alternate"] is not None for row in scored),
        "legacy_reproduction_disagreements": 0,
        "changed_from_legacy": sum(row["legacy"] != row["guarded"] for row in scored),
        "counts": {key: metrics(scored, key) for key in ("prose", "legacy", "guarded")},
        "guarded_vs_prose_intervals": paired_intervals(scored, "guarded"),
    }
    output.write_text(json.dumps({"summary": summary, "excluded_by_gate": excluded}, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("predictions", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    replay(args.archive, args.predictions, args.output)

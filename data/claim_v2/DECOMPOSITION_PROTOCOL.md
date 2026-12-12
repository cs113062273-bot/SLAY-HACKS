# Claim decomposition: protocol (committed before any run on the data below, December 12, 2026)

## Question

BibWarden splits a compound citing sentence into separate assertions (`claimParts`, a rule-based splitter) and checks each one, so that one supported half cannot carry an unsupported half. The [atomic study](ATOMIC_PROTOCOL.md) tested that on compounds joined with "; ", which the rules split by construction. This study asks whether a dependency parser or a small trained model splits real-looking compounds better, with varied connectors, and whether better splits change the end result.

## Splitters

| Arm | What | Runs in the browser today |
|---|---|---|
| heuristic | `claimParts` (app/src/core/claimParts.ts), shipped | yes |
| dependency | `ml/split_dep.py`: spaCy `en_core_web_sm`; splits at clauses conjoined to the main verb, at semicolons and at "while/whereas" clauses, inside a that-clause with its frame kept; a subject-less second verb takes the main subject | no |
| propositionizer | `ml/split_prop.py`: the Dense X Retrieval propositionizer (Flan-T5-large, 780M parameters), prompt and greedy decoding as on its model card | no |

All three return two to four parts or nothing. The dependency rules were written by looking only at compounds built from SciFact **train** claims. A scispaCy biomedical parser was considered and not used, because installing it was not permitted in this environment.

## Data

- **Selection: SciFact dev.** The atomic study's controlled compounds (two claims about the same abstract, both supported / one contradicted / one about a neighbouring abstract, plus the twin of the last with both abstracts as evidence), rebuilt with one of five connectors chosen by a hash of the two claims: "A; b", "A, and b", "A, while b", "A, whereas b", "A and b". Plus 300 single SciFact dev claims.
- **Confirmation, run once after the choice is committed: HealthVer dev.** The same construction (both supported / one refuted / one unrelated) and 300 single HealthVer dev claims.

Neither set was used to write the two new splitters; the heuristic already saw the "; " SciFact compounds in the atomic study, which favours it on that connector. The shipped verifier was trained on SciFact train; dev is not used in training or threshold tuning.

## Measures

1. **Part recovery** on compounds: at least two parts; every part has at least 70% of its content words (lowercase tokens of three or more characters, minus a short stop list) in one gold claim; both gold claims receive a part. Reported by connector.
2. **Split rate on single claims**: a cost. A single claim can hold two assertions, so this is a proxy for over-splitting, reported with the rows.
3. **End to end** (atomic checking with each splitter's parts; the same retrieval, verifier, thresholds and `combineParts` rule): false Supported on compounds whose gold is not supported, and Supported retained on compounds whose gold is supported. The whole-sentence label is reported as the reference.
4. Seconds per claim and whether the splitter can run in the browser.

All arms use the corrected Python predictor (full-length check, as in the browser; see the aggregation study's note of December 12).

## Decision rule (fixed now)

On SciFact dev, an arm replaces the heuristic only if all three hold:
- part recovery rises by at least 10 points;
- split rate on single claims rises by no more than 5 points;
- false Supported is no higher than the heuristic's, and Supported retained falls by no more than 2 points of the positives.

If both arms qualify, the one with higher recovery is chosen; within 2 points, the dependency splitter (smaller and cheaper). The chosen arm and the heuristic are then run once on HealthVer dev and both are reported. The arm counts as confirmed only if the first and third conditions also hold there.

A confirmed arm still needs a browser implementation that reproduces its splits before it can ship. If none fits the zero-budget and download constraints, the result is reported and the heuristic stays. If no arm qualifies, HealthVer is not run.

## Script

`ml/eval_decomposition.py --data scifact|healthver --out data/claim_v2/decomposition-<data>.json [--splitters heuristic,dependency]`

## SciFact dev result and choice (committed before the HealthVer run)

240 compounds (124 not supported, 116 supported) and 300 single claims. Whole-sentence checking: 13 false Supported, 55 retained.

| Arm | Part recovery | Exactly two parts | Single claims split | False Supported | Supported retained | Seconds per claim | Meets rule |
|---|---:|---:|---:|---:|---:|---:|---|
| heuristic | 39.2% | 39.2% | 0.0% | 10 | 49 | 0.002 | baseline |
| dependency | 63.3% (+24.2) | 62.5% | 2.3% (+2.3) | 9 | 47 (−1.7 points) | 0.05 | **yes** |
| propositionizer | 95.0% (+55.8) | 59.6% | 28.7% (+28.7) | 1 | 43 (−5.2 points) | 0.50 (GPU) | no: splits single claims |

Recovery by connector (heuristic / dependency / propositionizer): "; " 75 / 88 / 88%; ", and" 3 / 88 / 100%; " and" 7 / 17 / 93%; ", while" 59 / 56 / 94%; ", whereas" 77 / 70 / 100%.

The dependency splitter is chosen. The propositionizer recovers nearly every compound and cuts false Supported to 1, but it also splits 29% of single claims (it decomposes relative clauses into separate propositions) and loses more supported compounds, so it fails the over-splitting condition. Raw rows: [decomposition-scifact.json](decomposition-scifact.json). HealthVer dev is run once with `--splitters heuristic,dependency`.

## HealthVer dev confirmation (run once)

600 compounds (300 not supported, 300 supported), 300 single claims. Whole-sentence checking: 55 false Supported, 101 retained.

| Arm | Part recovery | Single claims split | False Supported | Supported retained |
|---|---:|---:|---:|---:|
| heuristic | 12.2% | 0.0% | 52 | 100 |
| dependency | 34.0% (+21.8) | 6.1% | 45 | 83 (−5.7 points) |

The dependency splitter is **not confirmed**: it fails the retention condition (−5.7 points against a limit of 2). The heuristic stays. Rows: [decomposition-healthver.json](decomposition-healthver.json).

HealthVer dev was also used to choose the atomic-checking rule, so this is a cross-dataset check of the splitters, not an untouched test of the whole claim pipeline.

## Known gap in this protocol (external review, December 13)

Part recovery is measured by content-word overlap with a stop list that drops "not", "may" and "can". A part that loses a negation, a modal, a number or a population ("X does not reduce mortality" → "X reduces mortality") can still count as recovered. The follow-up study ([DECOMPOSITION_V2_PROTOCOL.md](DECOMPOSITION_V2_PROTOCOL.md)) adds semantic-fidelity checks and author-written compounds; the numbers above are recovery only.

# Passage aggregation: protocol (committed before any run, December 12, 2026)

## Question

The retrieval comparison ([protocol](RETRIEVAL_PROTOCOL.md), [results](../../docs/CLAIM_ALIGNMENT.md)) found that putting more text in front of the verifier raised the share of claims whose input contains a gold sentence (59.6% → 72.6% on Citation-Integrity dev), but lowered Supported recall. The browser joins its top passages into a single 512-token input. Document-level fact checkers such as SummaC and MiniCheck score each passage separately and aggregate. This study asks whether scoring passages separately recovers that lost support without adding false Supported labels.

## Data

- **Selection:** Citation-Integrity dev, the same 316 claims as the retrieval study.
- **Confirmation, run once after the choice is committed:** Citation-Integrity test (606 claims). It has been used only to report the shipped verifier, never to choose retrieval or aggregation.

## Arms

All arms use the browser ranking (BM25 top 40 → e5-small-v2 → RRF), the shipped 4-bit verifier and its thresholds (Supported: P(accurate) ≥ .5 and the largest; Needs review: P(not accurate) + P(unrelated) ≥ .98).

| Arm | Verifier input | Aggregation |
|---|---|---|
| concat5 | top 5 sentences joined, longest prefix within 512 tokens (the browser) | one score |
| max_sent5 | each of the top 5 sentences alone | the passage with the highest P(accurate) gives the label |
| max_ctx5 | each of the top 5 sentences with its neighbours before and after | the same |
| max_sent10 | each of the top 10 sentences alone | the same |

The best passage's probabilities give the label, so an arm returns Needs review only when even its best-supporting passage points away from the claim.

## Measures

Supported precision; Supported recall and Needs review on ACCURATE claims; labels by gold class; verifier calls per claim, as a cost.

## Decision rule (fixed now)

On dev, an arm replaces concat5 only if it meets all three conditions:
- Supported recall on ACCURATE claims rises by at least 5 points;
- Supported precision does not fall by more than 2 points;
- Needs review on ACCURATE claims does not rise by more than 1 point.

If several arms qualify, the one with the higher Supported recall is chosen; on a tie within 1 point, the one with fewer verifier calls. The chosen arm and concat5 are then run once on test, and both are reported whatever the outcome. The arm ships only if it also meets the first two conditions on test. If no arm qualifies on dev, test is not run and the browser is unchanged.

Taking the best of several passages gives a weak passage more chances to look supportive. The precision condition is there to catch that.

## Script

`ml/eval_aggregation.py --split dev|test --out data/claim_v2/aggregation-<split>.json`. Python BM25 and PyTorch e5 stand in for the browser's implementations, as in the retrieval study.

## Dev result and choice (committed before the test run)

| Arm | Supported precision | Supported recall | Needs review on ACCURATE | Calls per claim | Meets rule |
|---|---|---|---|---|---|
| concat5 (browser) | 75.4% | 72.3% | 0.5% | 1 | baseline |
| max_sent5 | 71.3% (−4.1) | 72.8% (+0.5) | 0.5% | 5 | no |
| max_ctx5 | 73.8% (−1.6) | 78.0% (+5.8) | 0.0% | 5 | **yes** |
| max_sent10 | 69.3% (−6.1) | 74.4% (+2.1) | 0.5% | 10 | no |

Only max_ctx5 qualifies, so it is the chosen arm. Raw rows: [aggregation-dev.json](aggregation-dev.json). Test is run once with `--arms concat5,max_ctx5`.

## Correction: the choice above was made on a faulty baseline (December 12, 23:50)

The test run crashed on its first claims with a tokenizer error and wrote nothing. The error showed that the Python predictor truncated over-long inputs to 512 tokens, where the browser drops whole passages until the pair fits; the length check never fired. The predictor was fixed (`427806e`) and dev was rerun with all four arms, unchanged otherwise:

| Arm | Supported precision | Supported recall | Needs review on ACCURATE | Calls per claim | Meets rule |
|---|---|---|---|---|---|
| concat5 (browser) | 75.5% | 72.8% | 0.5% | 1.04 | baseline |
| max_sent5 | 71.3% (−4.3) | 72.8% (+0.0) | 0.5% | 5 | no |
| max_ctx5 | 73.6% (−1.9) | 77.5% (**+4.7**) | 0.0% | 5 | **no**: recall gain below 5 points |
| max_sent10 | 69.6% (−5.9) | 74.4% (+1.6) | 0.5% | 10 | no |

The fix moved one ACCURATE claim to Supported under concat5 and one away from Supported under max_ctx5, so the recall gain fell from 5.8 to 4.7 points. The rule is applied as written: no arm qualifies, test is not run, and the browser is unchanged. Both runs are kept: [before the fix](aggregation-dev.json), [after](aggregation-dev-fixed.json). Scoring each passage with its neighbours is the closest candidate; it would need a new pre-registration on fresh data, not a second look at this one.

# Evidence retrieval variants: protocol (committed before the full runs, December 12, 2026)

## Question

Does the browser's evidence retrieval miss support that a different passage unit would find? The current method takes the BM25 top 40 sentences, re-scores them with e5-small-v2 and fuses the two rankings by RRF into the top 5 sentences. The alternatives must be compared at the same verifier input budget. Simply reading more text is reported as a control, not counted as a method.

## Data

- **Selection:** Citation-Integrity dev, multivers format (316 claims; the cited papers' full texts with gold evidence sentences).
- **Confirmation, run once after the choice is committed:** Citation-Integrity test (606 claims). The test split has been used to report the shipped verifier, never to choose retrieval.
- The natural-citation set has abstracts only, so it cannot separate these variants and is not used here.

## Variants

All variants share the shipped 4-bit verifier, its thresholds (Supported: P(accurate) ≥ .5 and the largest; Needs review: P(not accurate) + P(unrelated) ≥ .98), and the browser's budget rule: passages are added in rank order while claim and passages, in source order, fit 512 tokens.

| Variant | Passages |
|---|---|
| browser | current method, top 5 sentences |
| no_prefilter | the same fusion over every sentence |
| k10 | current ranking, up to 10 sentences (control) |
| neighbors | current ranking, each sentence with its neighbours before and after |
| windows | 3-sentence windows ranked by the same BM25 prefilter and fusion |

## Measures

- Share of claims with gold evidence whose verifier input contains a gold sentence.
- BM25 top-40 prefilter recall.
- Labels by gold class; Supported precision and Supported recall on ACCURATE claims; Needs review on ACCURATE claims.

## Decision rule (fixed now)

On dev, a variant replaces the browser method only if it meets all three conditions:
- Supported recall on ACCURATE claims rises by at least 5 points;
- Supported precision does not fall by more than 2 points;
- Needs review on ACCURATE claims does not rise.

If several variants qualify, the one with the higher Supported recall is chosen; on a tie, the one that reads less text. k10 is a control and cannot be chosen. The chosen variant and the browser method are then run once on test, and both are reported whatever the outcome. The variant ships only if it also meets the first two conditions on test.

## Script

`ml/eval_retrieval_variants.py --split dev|test --out data/claim_v2/retrieval-variants-<split>.json`. Python BM25 (rank_bm25) and PyTorch e5 stand in for the browser's TypeScript BM25 and ONNX e5, so absolute numbers can differ slightly from the app's.

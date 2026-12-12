# Atomic claim check: protocol (written before any model run, December 12, 2026)

## Question

A citing sentence often makes two assertions ("X reduces A and increases B"). The verifier scores the whole sentence, so one supported half can carry an unsupported half. Does checking each part separately reduce false "Supported" labels on such sentences, and how many correctly supported sentences does it cost?

## Rule under test (fixed in this commit)

- `app/src/core/claimParts.ts` splits a sentence into 2–4 clauses. It splits at a semicolon, at ", while/whereas/but", at "and" followed by a new subject, and at a coordinated finding verb with a shared subject. A pronoun subject ("they", "it" before a verb) takes the first clause's subject, and a "that"-clause keeps its reporting frame. Every part must have its own subject and finite verb, or the sentence stays whole.
- Each part is retrieved on its own: BM25 top 5 in this offline harness, hybrid BM25 plus dense retrieval in the browser. It is then verified by the shipped 4-bit verifier with the same input-limit fallback as the whole sentence.
- `combineParts` in `app/src/engine/claimConfig.ts` can only lower a label. A sentence labelled Supported becomes Inconclusive when any part is not Supported on its own passages. It becomes Needs review when that part meets the review threshold (P(not accurate) + P(unrelated) ≥ .98). A sentence never gains support from its parts.
- Upgrading a sentence whose parts are all supported is reported as exploratory only.

## Data

1. **Controlled compounds from SciFact dev.** Dev was not used in training (the shipped model used SciFact train) or in threshold tuning (Citation-Integrity dev and SemanticCite). `ml/eval_atomic_parts.py` builds the set deterministically (seed 20261212). Only claims with a single evidence document are used.
   - `one_unrelated` (gold: not supported): claim A is supported by document d. Claim B is supported by the most similar other document (TF-IDF over title and abstract). Passages are d's abstract only.
   - `both_sources` (gold: supported): the same sentence "A; B", with the abstracts of both documents as passages. The sentence text is identical to its `one_unrelated` twin; only the evidence differs.
   - `one_contradicted` (gold: not supported): a supported and a contradicted claim on the same document, with that document's abstract.
   - `both_supported` (gold: supported): two supported claims on the same document.
   - Near-duplicate pairs (word Jaccard > .6) are dropped. The unsupported part comes second in half the rows and first in the other half.
   - Before any model run, the set has 114 + 114 + 10 + 2 rows. claimParts splits 72 + 72 + 8 + 2 of them. A row that is not split is identical in both arms.
2. **Natural citations** (`ml/eval_natural_citations.py` source rows: author-written citing sentences with released source abstracts, labelled fully, partially or not substantiated). Claims seen in training are excluded, as in that evaluation. This set is reported descriptively, because few of its sentences are compound.

## Pre-registered outcomes

- **Primary, controlled set:**
  - (a) The false-Supported rate on gold not-supported rows (`one_unrelated` + `one_contradicted`) is lower with atomic checking, and the paired bootstrap 95% interval of the difference excludes zero.
  - (b) The Supported rate on gold supported rows (`both_sources` + `both_supported`) drops by at most 5 percentage points.
- **Reported in full whatever the outcome:** both arms per row type, McNemar exact p, the split rate, the exploratory upgrade variant, and on natural citations the label counts per gold class and every changed row.
- If (a) or (b) fails, the browser rule is either reverted to display-only parts or kept with the failure stated in the evaluation docs. Thresholds are not tuned on these sets.

## Limits stated in advance

- The controlled compounds are constructed, not written by authors. Retrieval here is BM25 only.
- Abstract passages are short, so retrieval differs from full text.
- SciFact claims are already short and atomic, so the split is easier than on real citing sentences. The natural set is the realistic check, and it is small.

## Result on the pre-registered sets (December 12, run after the protocol commit `476302c`)

- **Controlled (SciFact dev, 240 rows, 154 split):**
  - (a) passed. False Supported fell from 24/124 to 11/124: −10.5 points, paired bootstrap 95% CI −16.1 to −5.6, McNemar exact p = .0002.
  - (b) failed. Supported retention fell from 63/116 to 53/116: −8.6 points, CI −13.8 to −4.3, beyond the 5-point limit.
  - Every lowered supported row became Inconclusive. None became Needs review.
  - On gold not-supported rows, Needs review rose from 48 to 58.
  - Exploratory upgrade variant: 12/124 false Supported, 60/116 retention.
- **Natural citations (242 rows):** 4 sentences split and no label changed (supported precision 28/35 in both arms).
- **Decision under the protocol's failure clause:** the downgrade rule stays in the browser, with the failure of (b) stated in the evaluation docs. The reason is that its cost is a Supported → Inconclusive change, not a new review alert. This choice was made after seeing the results.

## Amendment 1: replication of the combined rule on HealthVer dev (written before any HealthVer run)

- **Rule:** downgrade as above, plus upgrade. A sentence that is not Supported as a whole becomes Supported when every part is Supported on its own passages: P(accurate) ≥ .5 and the largest of the three scores. This is the exploratory variant above, now pre-specified.
- **Data:** HealthVer dev (`data/healthver/healthver_dev.csv`), which was not used to train the shipped model, with the same construction as the SciFact set. Evidence snippets play the role of abstracts:
  - `one_unrelated`: A is supported by evidence e. B is supported by the most similar other evidence e′, which is a different text. Passages are e.
  - `both_sources`: the same sentence with passages e + e′.
  - `one_refuted`: a supported and a refuting claim on the same evidence.
  - `both_supported`: two supported claims on the same evidence.
  - Jaccard ≤ .6, seed 20261212, at most 150 rows per type.
- **Outcomes:** (a) and (b) as above, for the combined rule and for downgrade-only, each against the whole-sentence arm.
- **Shipping:** the combined rule replaces downgrade-only in the browser only if it passes both (a) and (b) on HealthVer. Otherwise the browser keeps downgrade-only.

### Amendment 1 result (HealthVer dev, 600 rows, 114 split)

| Arm | False Supported (gold not supported, n=300) | Supported retention (gold supported, n=300) |
|---|---|---|
| Whole sentence | 72 | 121 |
| Downgrade only | 64: −2.7 points, 95% CI −4.7 to −1.0, McNemar p = .008 | 115: −2.0 points, CI −3.7 to −0.7 |
| Downgrade + upgrade | 64: −2.7 points, CI −4.7 to −1.0, p = .008 | 117: −1.3 points, CI −3.3 to +0.3 |

- The combined rule passes (a) and (b), so it replaces downgrade-only in the browser.
- One gold-supported row went from Supported to Needs review, through a part that met the review threshold.
- The effects are smaller than on SciFact because fewer HealthVer claims split (19% against 64%). Rows that are not split are identical in both arms.
- The browser adds one guard that the harness does not have: it does not upgrade a sentence whose review label comes from the quantitative effect alignment. This can only keep a label lower.

# Opposite-effect check on naturally written citations

## Evaluation protocol

Use every row in the journal citation workbook released with Zhang and Abernethy's *Detecting Reference Errors in Scientific Literature with Large Language Models*, except exact normalized matches against Citation-Integrity train/dev, SciFact train or the SemanticCite calibration data. The workbook preserves statements from journal articles and provides expert labels about the referenced paper. It was released with 250 pairs across thirteen fields. Match text after stripping citation markers, case and punctuation. The Citation-Integrity test split is outside this evaluation. [Study](https://pmc.ncbi.nlm.nih.gov/articles/PMC12919499/), [pinned workbook and license](https://github.com/tianmai-zhang/ReferenceErrorDetection/tree/0202bff68010301f0b84ce5ce8f8f6a9c10eb4de/dataset)

Use each reference abstract supplied in the workbook. Split it with the app's sentence splitter and select up to five complete passages by BM25. Preserve the original order when passing them to the shipped CPU verifier. If necessary, shorten the ranked list to fit 512 tokens. Count missing and overlength evidence as inconclusive. The paired comparison holds the model, weights, passages and decision thresholds fixed. Abstract-level evidence can omit details used in the workbook's whole-paper labels.

Compare whole-claim NLI, explicit effect alignment, the original probe at the frozen margin of 0.05, and the same probe with a main-clause gate. The gate only permits an already selected edit if it is a finite effect predicate or the main clause's copular comparative. It leaves both hypotheses and the scoring threshold unchanged on eligible claims. Test the gate on explicit modifier, cohort, comparator and embedded-clause fixtures before scoring the workbook.

Report all verdicts by gold class, probe eligibility, alternative inferences, and Supported precision, coverage and retention relative to effect alignment alone. Count both partial and unsubstantiated citations as outside Fully substantiate, and report their counts separately. Inspect cases the original generator proposes, including skipped cases, for edits to the study population, comparison conditions and embedded claims. Keep the workbook as a single independent evaluation.

```console
python ml/eval_natural_citations.py .runs/reference-error/dataset/ReferenceErrorDetection_data.xlsx .runs/natural-citations.json
```

Use the released workbook plus the original Citation-Integrity train/dev, SciFact train, and SemanticCite inputs linked in the repository's evaluation documentation. Python requires the existing local inference dependencies and OpenPyXL.

The first workbook run retained its custom `[citation n]` markers because the shared normalizer understood ordinary citation indices only. The corrected run strips those custom markers as specified above. The gate, threshold, split and evidence policy are fixed across both runs.

## Results

The corrected run included all 250 citations from 180 citing-paper groups. There were no exact citance overlaps against the specified inputs. Eight pairs supplied no passage within the inference policy. The original generator proposed five edits, and the main-clause gate accepted one. None of the five pairs had a Supported baseline after marker normalization, so all four arms gave the same decisions and no alternate inference was needed.

| Expert label | Supported | Inconclusive | Needs review |
|---|---:|---:|---:|
| Fully substantiated (124) | 28 | 63 | 33 |
| Partially substantiated (14) | 2 | 8 | 4 |
| Unsubstantiated (112) | 5 | 34 | 73 |

Supported precision was 80.0% with 14.0% Supported coverage. The natural test found no verdict gain from probing. Its one guarded candidate was a main-clause comparison of film strain. The other four edits occurred within a compound reported claim (row 5), a qualified interpretation (136), a reporting complement (168), or a multi-sentence statement (249). Ten focused fixtures separately exercise the reviewed baseline-risk example, subordinate effects, nominal effects and valid active, passive and copular comparisons. [Per-row results](../data/claim_v2/natural-citations-test.json)

The marker-retaining diagnostic had 33 fully substantiated Supported cases and nine other Supported cases before probing. Its only transition was a legacy downgrade of a fully substantiated multi-sentence statement, row 249. The guarded version kept the initial verdict. In the corrected run, the unprobed verdict on this row was already Inconclusive. The two runs document input sensitivity and the scope protection. The previously published Evidence Inference result continues to describe its frozen generator and task.

On desktop the original and opposite scores are visible together below the manuscript claim whenever the probe changes the decision. The verifier uses the same passages for both scores.

# Claim alignment evaluation

## Paired protocol

The independent set is all 778 single-report Results statements in the official [NLI4CT 2024 test data](https://github.com/ai-systems/Task-2-SemEval-2024). These statements and report sections come from the shared task on inference using clinical trial reports. Its Results subset probes numerical and semantic changes in registry text. The product's existing Citation-Integrity test split remains sealed.

Both arms use the same shipped 4-bit verifier, thresholds, input text and evidence. BM25 selects up to five complete lines from the report's Results section. Lines enter the model in report order. The longest prefix of ranked lines that fits within 512 tokens is used for both methods, and a case without a fitting line counts as inconclusive. The only intervention is the contextual alignment applied to baseline Supported verdicts. The benchmark supplies the relevant report section to both arms and uses BM25 alone. Live Veracite resolves the cited work and uses hybrid retrieval. The official leaderboard uses the broader benchmark and different evidence access.

Report raw counts for Supported, Inconclusive and Needs review by official binary label, both for the complete subset and its numerical interventions. Count Supported contradictions and the corresponding cost in Supported entailments. Include all rows in coverage and abstention denominators, independent of extraction or inference success. Use the development data or explicit controlled cases for parser iteration.

Run locally with Python, NumPy, ONNX Runtime and Tokenizers, and with the app's Node dependencies installed. Supply the upstream `gold_test.json` and `training_data.zip` as local inputs.

```console
python ml/eval_atomic.py /path/to/nli4ct .runs/atomic-nli4ct.json
```

## Independent results

The order and outcomes were identical for both methods on 778 statements from 32 reports. All statements fit with at least one retrieved line. The rules extracted 11 claim structures and found zero comparable effects in the evidence lines. This test found no improvement. Clinical registry results put arm names, endpoints and values in separate fields that the prose rules do not bind.

| Scope | Verdict | Entailment | Contradiction |
|---|---|---:|---:|
| All 778 | Supported | 90 | 177 |
| All 778 | Inconclusive | 121 | 260 |
| All 778 | Needs review | 43 | 87 |
| Numerical interventions, 148 | Supported | 11 | 50 |
| Numerical interventions, 148 | Inconclusive | 13 | 47 |
| Numerical interventions, 148 | Needs review | 6 | 21 |

## Controlled prose cases

The [24 controlled cases](../data/claim_v2/atomic_controls.json) pair twelve supported claims with a single alteration per case. They cover subject, endpoint, direction, units, comparator, population, sample size, time, experimental conditions, causation, significance and negation. The same CPU model, input and thresholds were used for both arms. The controls were authored for these rules and also caught a bug in aligned negations.

| Method | Supported entailments | Supported contradictions | Inconclusive contradictions | Review contradictions |
|---|---:|---:|---:|---:|
| Whole-claim NLI | 11 of 12 | 2 of 12 | 4 of 12 | 6 of 12 |
| NLI with alignment | 11 of 12 | 0 of 12 | 6 of 12 | 6 of 12 |

The two changes were percentage points versus percent, and association versus causation. Both shifted to Inconclusive. One entailment stayed Inconclusive in both arms.

```console
python ml/eval_atomic.py data/claim_v2/atomic_controls.json .runs/atomic-controls.json --controlled
```

## Citation-Integrity external baselines

The [published label mapping](https://academic.oup.com/bioinformatics/article/40/7/btae420/7699794) assigns ETIQUETTE to Not accurate and IRRELEVANT to NEI. The dev loader recovered 37 ETIQUETTE records previously counted as NEI. The resulting dev set has 191 Accurate, 101 Not accurate and 24 NEI. The historical shipped weights were trained under the old mapping. This comparison assesses ranking from existing support probabilities and uses the same cached top-five passages for each model, with each model's own tokenization. Veracite used this set for development. The CI test split was excluded from this work.

| Model | Accurate vs rest AUROC | Accurate vs Not accurate AUROC |
|---|---:|---:|
| Veracite 4-bit NLI | .765 | .749 |
| MiniCheck RoBERTa-L | .659 | .641 |
| MiniCheck DeBERTa-v3-L | .702 | .693 |
| MiniCheck Flan-T5-L | .708 | .696 |
| DeBERTa-v3-large NLI | .725 | .690 |

The four open scores come from the existing zero-shot runs, rescored with the corrected labels using `python ml/zeroshot.py --rescore-paper` and the local dev cache. [MiniCheck paper](https://aclanthology.org/2024.emnlp-main.499/)

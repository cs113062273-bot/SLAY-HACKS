# Claim alignment evaluation

## Paired protocol

The independent set is all 778 single-report Results statements in the official [NLI4CT 2024 test data](https://github.com/ai-systems/Task-2-SemEval-2024). These statements and report sections come from the shared task on inference using clinical trial reports. Its Results subset probes numerical and semantic changes in registry text. The product's existing Citation-Integrity test split remains sealed.

Both arms use the same shipped 4-bit verifier, thresholds, input text and evidence. BM25 selects up to five complete lines from the report's Results section. Lines enter the model in report order. The longest prefix of ranked lines that fits within 512 tokens is used for both methods, and a case without a fitting line counts as inconclusive. The only intervention is the contextual alignment applied to baseline Supported verdicts. The benchmark supplies the relevant report section to both arms and uses BM25 alone. Live BibWarden resolves the cited work and uses hybrid retrieval. The official leaderboard uses the broader benchmark and different evidence access.

Report raw counts for Supported, Inconclusive and Needs review by official binary label, both for the complete subset and its numerical interventions. Count Supported contradictions and the corresponding cost in Supported entailments. Include all rows in coverage and abstention denominators, independent of extraction or inference success. Use the development data or explicit controlled cases for parser iteration.

Run locally with Python, NumPy, ONNX Runtime and Tokenizers, and with the app's Node dependencies installed. Supply the upstream `gold_test.json` and `training_data.zip` as local inputs.

```console
python ml/eval_atomic.py /path/to/nli4ct .runs/atomic-nli4ct.json
```

## Independent results

The order and outcomes at `356bee0` were identical for both methods on 778 statements from 32 reports. All statements fit with at least one retrieved line. The rules extracted 11 claim structures and found zero comparable effects in the evidence lines. This test found no improvement. Clinical registry results put arm names, endpoints and values in separate fields that the prose rules do not bind.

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

The newer prose comparison also retains hazard ratios, odds ratios and risk ratios as distinct quantities. Reported confidence intervals stay attached to their estimates and their passage. The implementation compares explicit values in context and flags a changed or omitted interval for review.

```console
python ml/eval_atomic.py data/claim_v2/atomic_controls.json .runs/atomic-controls.json --controlled
```

## Atomic check of compound sentences (December 12)

A citing sentence that makes two assertions is split into clauses (`app/src/core/claimParts.ts`). Every part must have its own subject and finite verb, or the sentence stays whole. On 2,757 Citation-Integrity and SciFact claims it splits 34, and every split was read by hand. Each part is retrieved and verified on its own passages. A part that is not supported lowers a supported sentence. A sentence whose parts are all supported on their own passages is raised to Supported, except over a quantitative mismatch. The report lists each part with its label, score and closest passage. The rule, data and outcomes were committed before any run: [protocol](../data/claim_v2/ATOMIC_PROTOCOL.md).

| Set | Arm | False Supported | Supported retention |
|---|---|---|---|
| SciFact dev compounds (240, 154 split) | whole sentence | 24/124 | 63/116 |
| | downgrade only (pre-registered) | 11/124 (CI −16.1 to −5.6 points) | 53/116 (−8.6 points, over the 5-point limit) |
| HealthVer dev compounds (600, 114 split) | whole sentence | 72/300 | 121/300 |
| | downgrade + upgrade (Amendment 1, shipped) | 64/300 (CI −4.7 to −1.0 points, p = .008) | 117/300 (CI −3.3 to +0.3 points) |

- The compounds are constructed: two annotated claims joined by a semicolon. The same sentence is scored against one source (its second part unsupported) and against both sources (fully supported).
- The downgrade-only rule failed its retention limit on SciFact. The combined rule was then pre-specified and passed both outcomes on HealthVer, which the shipped model never saw.
- On 242 author-written citing sentences only 4 split, and no label changed. Most real citing sentences are single assertions, or compounds the splitter declines to cut.
- Retrieval in the harness is BM25. The browser adds dense retrieval.
- Attribution comes before verification (December 12, after the review of `919d0fb`). In a sentence citing several works, the verifier sees only the part(s) the citation covers, located by the marker's exact offset (`Citance.offset`), not the whole sentence. A part that ties between markers is checked and marked as possibly shared. Each part now gets its own quantitative and effect-direction checks. A part that fails is shown as unchecked and is never counted as support. A sentence too long for the verifier is labelled from its parts. A sentence citing several works under one marker also gets a joint check on their pooled passages. These changes came after the pre-registered evaluation above and have not been measured on independent data yet; attribution accuracy is part of the next independent evaluation.
- [SciFact rows](../data/claim_v2/atomic-parts-controlled.json) · [HealthVer rows](../data/claim_v2/atomic-parts-healthver.json) · [Natural rows](../data/claim_v2/atomic-parts-natural.json)

## Evidence retrieval variants (December 12)

Does the verifier miss support because retrieval picks the wrong passages? Five passage strategies were compared on Citation-Integrity dev (316 claims, 255 with gold evidence sentences in the cited full text). All five used the shipped verifier, its thresholds and the 512-token input budget. The decision rule was committed before the full run: a variant replaces the browser method only if Supported recall on ACCURATE claims rises by at least 5 points, Supported precision falls by no more than 2 points, and Needs review on ACCURATE claims does not rise. [Protocol](../data/claim_v2/RETRIEVAL_PROTOCOL.md) · [Dev output](../data/claim_v2/retrieval-variants-dev.json)

| Variant | Gold sentence in verifier input | Supported precision | Supported recall (ACCURATE) | Needs review on ACCURATE |
|---|---:|---:|---:|---:|
| **browser** (BM25 top 40 → e5 → RRF, top 5 sentences) | 59.6% | 75.4% | **72.3%** | 0.5% |
| no prefilter (fusion over every sentence) | 59.2% | 75.8% | 70.7% | 0.5% |
| top 10 sentences (control) | 72.6% | 78.7% | 69.6% | 2.1% |
| each sentence with its neighbours | 66.7% | 78.4% | 55.0% | 2.1% |
| 3-sentence windows | 57.7% | 77.5% | 59.7% | 2.6% |

No variant qualified, so the browser method stays and the test split was not used. Reading more text does put the gold sentence in front of the verifier more often (59.6% → 72.6%), but Supported recall falls and Needs review on accurate claims rises. The 512-token verifier handles longer, mixed passages worse, so a larger K is not an improvement. The BM25 prefilter keeps the gold sentence in its top 40 for 83.5% of claims, and removing the prefilter does not help. The remaining gap is in the verifier's reading of the retrieved text more than in retrieval. Python BM25 and PyTorch e5 stand in for the browser's implementations, so absolute numbers can differ slightly from the app's.

## Scoring passages separately (December 12)

Document-level checkers such as SummaC and MiniCheck score each passage alone and aggregate, where the browser joins its top five sentences into one 512-token input. Three aggregation arms were compared with the browser on Citation-Integrity dev under a [pre-registered rule](../data/claim_v2/AGGREGATION_PROTOCOL.md): Supported recall +5 points or more, precision −2 points at most, Needs review on accurate claims +1 point at most.

| Arm | Supported precision | Supported recall (ACCURATE) | Needs review on ACCURATE | Verifier calls |
|---|---:|---:|---:|---:|
| **browser** (top 5 joined) | 75.5% | 72.8% | 0.5% | 1 |
| each of the top 5 sentences, best one | 71.3% | 72.8% | 0.5% | 5 |
| each of the top 5 with its neighbours, best one | 73.6% | 77.5% | 0.0% | 5 |
| each of the top 10 sentences, best one | 69.6% | 74.4% | 0.5% | 10 |

No arm qualified, so the test split was not used and the browser is unchanged. Sentences with their neighbours came closest (+4.7 recall points for −1.9 precision). A first run had chosen that arm at +5.8; it used a Python predictor that truncated long inputs instead of dropping passages as the browser does. The bug surfaced when the test run crashed before writing anything; after the fix, dev was rerun and the arm fell below the threshold. Both runs are published.

## Citation-Integrity external baselines

The [published label mapping](https://academic.oup.com/bioinformatics/article/40/7/btae420/7699794) assigns ETIQUETTE to Not accurate and IRRELEVANT to NEI. The dev loader recovered 37 ETIQUETTE records previously counted as NEI. The resulting dev set has 191 Accurate, 101 Not accurate and 24 NEI. The historical shipped weights were trained under the old mapping. This comparison assesses ranking from existing support probabilities and uses the same cached top-five passages for each model, with each model's own tokenization. BibWarden used this set for development. The CI test split was excluded from this work.

| Model | Accurate vs rest AUROC | Accurate vs Not accurate AUROC |
|---|---:|---:|
| BibWarden 4-bit NLI | .765 | .749 |
| MiniCheck RoBERTa-L | .659 | .641 |
| MiniCheck DeBERTa-v3-L | .702 | .693 |
| MiniCheck Flan-T5-L | .708 | .696 |
| DeBERTa-v3-large NLI | .725 | .690 |

The four open scores come from the existing zero-shot runs, rescored with the corrected labels using `python ml/zeroshot.py --rescore-paper` and the local dev cache. [MiniCheck paper](https://aclanthology.org/2024.emnlp-main.499/)

## Opposite-direction hypotheses on research prose

The previous experiment found that exact prose frames rarely matched clinical registry tables. The follow-up tests whether the same local verifier judges two incompatible effect directions differently when the study context is held fixed. Either direction changes one token. The original intervention, comparator, endpoint and evidence remain identical. A strong opposite reading can change Supported to Inconclusive.

Evidence Inference 2.0 provides intervention, comparator and outcome prompts from trial papers with expert-annotated evidence passages and signed results. Use the official article-level validation and test splits. Include prompts with at least two distinct annotators who provided valid labels and reasoning, unanimous direction, all three prompt fields, and an evidence span. Take the first nonempty expert passage in release order. Generate one increase and one decrease assertion. Null results yield two contradictions. Keep input-limit failures in the denominator.

Evaluate unchanged NLI, the existing prose comparison, and the direction probe using exactly the same passages and thresholds otherwise. Select one margin on validation from −.15, −.10, −.05, 0, .05 and .10. Prefer the largest reduction in Supported contradictions subject to retaining at least 95% of the existing Supported entailments and increasing Supported precision. Record separately any assertion whose direction cannot be probed. Freeze the margin before the official test. These are prompted assertions evaluated on expert-selected passages from real papers. Full-document retrieval and independently written manuscript claims have different demands. [Evidence Inference 2.0 paper](https://aclanthology.org/2020.bionlp-1.13/)

The validation split produced 2,008 assertions from 1,004 prompts and 308 articles. Baseline Supported precision was 70.5% (337 entailments and 141 contradictions). At the selected margin of .05, precision was 75.5% (323 entailments and 105 contradictions), retaining 95.8% of the baseline Supported entailments. A zero margin retained 320/337, just below the 95% floor. The official test uses .05 alone. Enable the probe only if the test also improves precision and retains at least 95% of its baseline Supported entailments.

### Held-out result

| Method | Supported entailments | Supported contradictions | Supported precision | Supported coverage |
|---|---:|---:|---:|---:|
| Whole-claim NLI | 335 | 147 | 69.5% | 23.9% |
| NLI with explicit effect comparison | 335 | 147 | 69.5% | 23.9% |
| NLI with effect comparison and original direction probe | 331 | 94 | 77.9% | 21.0% |

The test contains 2,020 assertions from 1,010 prompts and 318 papers. All fit the model input. The original probe moved 53 contradictions and four entailments from Supported to Inconclusive. Supported precision rose by 8.4 percentage points (95% paired article-bootstrap interval +6.2 to +10.5). Retention of previously Supported entailments was 98.8% (95% interval 97.6% to 99.7%). The model assessed an alternative for 482 assertions. Baseline Needs review counts were retained.

The product checks an opposite direction only for eligible single-source claims that the baseline still supports. It uses the exact same complete passages for the alternate and records that hypothesis in the report and JSON if it changes the verdict. A desktop browser smoke test passed with a validation example and two displayed passages. The model and downloads are unchanged. The measured gain concerns effect directions in article evidence supplied by the benchmark.

```console
python ml/eval_effect_probe.py .runs/evidence-inference-2.0.zip .runs/effect-probe-heldout.json --split test --margin 0.05
```

Use the [author's v2.0 release archive](https://github.com/jayded/evidence-inference/archive/refs/tags/v2.0.zip). The analysis resamples all assertions from each sampled article together.

### Published inference records

The [2,020-row inference artifact](../data/claim_v2/evidence-inference-test.json) is the JSON written by the original held-out run. Each row records the prompt ID, PMC report ID, gold label, baseline and prose verdicts, original Supported score, opposite Supported score when evaluated, and decision at the frozen `.05` margin. Each included prompt occurs twice in source order, first for the increase hypothesis and then for the decrease hypothesis. This joins back to the author's data using `ml/eval_effect_probe.py` and the selection protocol above. The archived run records support scores for each hypothesis and its verdict.

The run used the repository's **deb_base_sf_k26** DeBERTa-v3-base checkpoint, 4-bit ONNX build, with CPUExecutionProvider and a 512-token budget. The [frozen model and evaluator source](https://github.com/cs113062273-bot/SLAY-HACKS/tree/4fbc6f7e2801e64808ec11c0d80b1adb720262a8) pin the exact tokenizer, weights, label order, selection, and probe code. The paper-level interval uses 3,000 resamples with seed 20261202. Reproduce using that revision and the command above.

### Product compatibility replay

The shipped main-clause gate in `f23085b` accepted 1,758 of the 2,020 original hypotheses. It accepted 415 of the 482 hypotheses with a recorded alternate score. The replay checks that each accepted hypothesis is exactly the one scored in the original run. It reproduced all 2,020 published original decisions and then applied the shipped gate and the unchanged `.05` margin to the saved scores.

| Method | Supported entailments | Supported contradictions | Supported precision | Supported coverage |
|---|---:|---:|---:|---:|
| NLI with explicit effect comparison | 335 | 147 | 69.5% | 23.9% |
| Original probe | 331 | 94 | 77.9% | 21.0% |
| Shipped probe with main-clause gate | 331 | 100 | 76.8% | 21.3% |

On the original 2,020 assertions, the shipped rule removes 47 of the 147 baseline false Supported verdicts (32.0%) and retains 331 of the 335 baseline Supported entailments (98.8%). Precision increases by 7.3 percentage points (95% paired article-bootstrap interval +5.2 to +9.4). The six decisions that differ from the original probe are contradictions that return to Supported because the gate skips their hypotheses. The [replay artifact](../data/claim_v2/evidence-inference-product-replay.json) lists all 262 excluded hypotheses by prompt, paper and direction. This is a paired score replay on the original test set. The [separate natural citation evaluation](NATURAL_CITATIONS.md) found zero changed verdicts on 250 journal citations.

```console
python ml/replay_effect_probe.py .runs/evidence-inference-2.0.zip data/claim_v2/evidence-inference-test.json data/claim_v2/evidence-inference-product-replay.json
```

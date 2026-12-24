# Evaluation

Two kinds of evidence: public benchmarks with clean reference strings, and PDFs nobody had opened before the test.

## Reference benchmarks

**Badalova & Mayr 2026** ([10.5281/zenodo.21457492](https://doi.org/10.5281/zenodo.21457492)): 104 hand-verified references, 33 of them problematic. We used this set during development ([run output](../data/zenodo/bibwarden_run.txt)).

| Tool | Recall | Specificity | Precision | F1 |
|---|---:|---:|---:|---:|
| **BibWarden** | **1.000** | **.972** | **.943** | **.971** |
| paper-preflight 1.0.0 (run by us) | .818 | .901 | .794 | .806 |
| Hallucinator | .879 | .606 | .509 | .644 |
| RefChecker | .970 | .493 | .471 | .634 |
| CheckIfExist | .939 | .521 | .477 | .633 |
| HalluCiteChecker | .545 | .718 | .474 | .507 |
| HalRef | .727 | .254 | .312 | .436 |

**HALLMARK** (Reizinger et al., [arXiv:2607.18360](https://arxiv.org/abs/2607.18360)): held out. We developed on `dev_public` and ran each `test_public` release once.

| Release | Tool | Detection | False positives | F1 |
|---|---|---:|---:|---:|
| v1.2 (825 citations) | **BibWarden** | .949 | .054 | **.959** |
| v1.2.3 (831 citations) | BibWarden | .904 | .042 | .937 |
| v1.2.3 | paper-preflight 1.0.0, run within the hour | .913 | .019 | **.949** |

On v1.2, the benchmark paper reports .916 for Claude Sonnet 4.6, .895 for Claude Opus 4.7, .815 for GPT-5.4 and .986 for a paid agent pipeline. On v1.2.3, two indexes did not answer for 30 fabricated entries. BibWarden marked them *unchecked*, which the score counts as misses.

## Unseen PDFs

Each round took 14 new papers by a selection rule fixed in advance, ran once on frozen code, and had every flag judged by hand against the PDF and the publisher's record.

| Round | Frozen code | References read | Verified | Real errors / uncertain / false alarms | False-alarm rate |
|---|---|---:|---:|---:|---:|
| 1 (Nov 20) | [`ade23ce`](https://github.com/cs113062273-bot/SLAY-HACKS/tree/ade23ce87e5df3794191915c0905c1d8d728af81) | 635 extracted | 79.7% | 4 / 1 / 87 | 13.7% |
| 2 (Nov 20) | [`63bbe46`](https://github.com/cs113062273-bot/SLAY-HACKS/tree/63bbe466fd86cbd00aa9f365f302954fa5313204) | 465 extracted | 77.8% | 7 / 2 / 54 | 11.6% |
| 3 (Nov 21) | [`c6afdd3`](https://github.com/cs113062273-bot/SLAY-HACKS/tree/c6afdd3fb0e4565fe6131c09c7aafc907074170f) | 964 of 969 | 81.1% | 1 / 2 / 98 | 10.2% |
| 4 (Dec 1) | [`ef4cb1d`](https://github.com/cs113062273-bot/SLAY-HACKS/tree/ef4cb1dc93777666162375a181e9dea0112bd0bd) | 469 of 589 | 79.5% | 7 / 0 / 18 | 3.8% |
| 5 (Dec 2, stopped after 10 papers) | | 503 extracted | 77.1% | 3 / 3 / 59 | 11.7% |
| 6 (Dec 4) | | 783 of 786 | 90.2% | 5 / 1 / 26 | 3.3% |
| 7 (Dec 12) | [`4cf7295`](https://github.com/cs113062273-bot/SLAY-HACKS/tree/4cf7295ab089384fffaaa59e29b2c0d156c92f0d) | 717 of 727 | 87.3% | 5 / 1 / 39 | 5.4% |
| **8 (Dec 13)** | [`4b6ea89`](https://github.com/cs113062273-bot/SLAY-HACKS/tree/4b6ea89245c86b81bfcaabe1371f83f4a8cabfe2) | **772 of 778** | **92.7%** | 1 / 0 / 35 | 4.5% |

Rates are shares of all extracted references. Round 8 met its [registered targets](https://github.com/cs113062273-bot/SLAY-HACKS/blob/4b6ea89245c86b81bfcaabe1371f83f4a8cabfe2/data/blind8/PROTOCOL.md) for reading (98%) and verification (90%) and missed the 2% false-alarm target, as did every earlier round. Half of its 35 false alarms were works no index returned, mostly bare arXiv numbers in one physics paper. Among 42 randomly sampled verified references, none hid an error.

paper-preflight 1.0.0 on the same 14 papers:

| | BibWarden (PDF) | paper-preflight (arXiv source, 12 papers) | paper-preflight (PDF) |
|---|---:|---:|---:|
| References read | 772 | 667 | 703 |
| Verified | **716 (92.7%)** | 389 (58.3%) | 457 (65.0%) |
| False alarms | **35 (4.5%)** | 33 (4.9%) | 73 (10.4%) |
| Real errors found | 1 | 1 | 1 |

Each tool found one real error that the other missed.

## Claim checks

- **Direction of effect.** On 2,020 test assertions built from 318 trial papers (Evidence Inference 2.0), comparing each claim with its opposite raised the precision of *Supported* from 69.5% to 76.8% and kept 331 of 335 correct verdicts. This replays the shipped rule on saved model scores.
- **Citations from published articles.** On 250 expert-labelled citations read from abstracts (Zhang & Abernethy), 28 of the 35 marked *Supported* were fully substantiated. The model marked 14% of all citations *Supported*.
- **Suggested fixes.** All four planted errors in the sample manuscript were repaired and the correct claim was left alone. On 93 natural misstatements it offered one edit, partly right, and on 124 accurate claims none. It targets clinical and trial wording.
- **Citation trail.** Across 1,269 expert-labelled claims (Citation-Integrity train and test), it never suggested citing the original for a citation the experts had marked inaccurate. It is selective: it found 2 of the 19 claims labelled as indirect citations in the train split.

## Limits

- Claim checks often have only the abstract, unless the full text is open or you attach the PDF.
- When an index does not answer, a reference is *unchecked*, never *fabricated*.
- Most remaining false alarms come from reading PDFs and from works the indexes do not hold.

## Reproduce

```bash
cd app
npx tsx scripts/bench-refs.ts                                                          # 104 references
npx tsx scripts/bench-hallmark.ts --split test_public --data ../data/hallmark-v1.2.3   # HALLMARK v1.2.3
```

Live results move with index availability. Selections, judgements and summaries for each round are in `data/blind*`; benchmark inputs and outputs are in `data/hallmark*` and `data/zenodo`; per-claim results are in `data/claim_v2`. Files written before the rename call the tool Veracite. Raw run dumps are left out for size.

History was consolidated on December 25, 2026. Commits keep their original dates, and the table above links the frozen code. `freezeCommit` values in the data files are the hashes from before consolidation.

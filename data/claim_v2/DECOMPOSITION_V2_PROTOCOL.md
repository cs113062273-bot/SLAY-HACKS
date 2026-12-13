# Claim decomposition with semantic fidelity: protocol (committed before any run on sets A or B, December 13, 2026)

## Why a second study

The [first study](DECOMPOSITION_PROTOCOL.md) measured part recovery by word overlap, with a stop list that dropped "not", "may" and "can". A split that loses a negation, a hedge, a number or a population could still count as recovered. Its compounds were also synthetic: two SciFact or HealthVer claims joined by a connector. This study scores meaning, uses author-written sentences, and adds stronger splitters, including a local language model as a teacher.

## Data

- **Set A (selection): 130 author-written citing sentences** from Citation-Integrity train, 44 of them compounds, with gold decompositions ([README](natural-compounds/README.md)).
- **Set B (confirmation, run once after the choice is committed): 100 further sentences**, 33 compounds, same source and guideline, disjoint from A.
- **SciFact dev synthetic compounds** (the 240 of the first study, five connectors) and 300 single SciFact dev claims: fidelity, and end-to-end atomic checking with the shipped verifier.

Both natural sets were annotated by the development agent before any splitter ran on them. Citation-Integrity train was used to train the shipped verifier, so no claim-verification result is measured on these sentences; only the splits are.

## Arms

| Arm | What | In the browser |
|---|---|---|
| heuristic | `claimParts`, shipped | yes |
| dep_web | `ml/split_dep.py` with spaCy `en_core_web_sm` | no |
| dep_sci | the same rules with scispaCy `en_core_sci_md` (GENIA biomedical parser) | no |
| propositionizer | Dense X propositionizer, Flan-T5-large | no |
| llm | Qwen3-4B-Instruct-2507, 4-bit, greedy, prompted with the annotation guideline and six examples written for the prompt (`ml/split_llm.py`) | no |
| llm_guarded | llm, keeping a split only when the original sentence entails every part | no |

Splitter rules and the prompt were developed on SciFact train compounds and Citation-Integrity train sentences outside A and B only.

## Measures (`ml/fidelity.py`)

For a compound, a split is **faithful** only if all of these hold:
- every part aligns to a gold assertion, and every assertion is covered;
- the parts covering an assertion carry exactly its markers in eight categories: negation, modality, number, population, time, causality, direction/comparison, condition. Inflection is ignored;
- the assertion and its parts entail each other (DeBERTa-v3-large NLI, P(entailment) ≥ .5 both ways).

For a single-assertion sentence, the right answer is no split. **Ungrounded parts** are produced parts that the original sentence does not entail. They are counted over every output and are the strongest sign of an invented or distorted claim.

Also reported: alignment alone, marker failures by category, NLI failures, seconds per sentence, and, on SciFact dev, end-to-end false Supported and Supported retained (`combineParts`, as shipped).

## Decision rule (fixed now)

On set A, an arm replaces the heuristic only if all of these hold:
1. faithful decomposition of compounds rises by at least 15 points;
2. single sentences kept whole falls by no more than 5 points;
3. ungrounded parts are at most 2% of the parts it produces;
4. on SciFact dev, end-to-end false Supported is no higher than the heuristic's, and Supported retained falls by no more than 2 points of the positives.

If several arms qualify, the one with the highest faithful rate is chosen. Within 3 points, the cheaper one wins, in this order: rules, then small model, then LLM. The chosen arm and the heuristic are then run once on set B, and both are reported. The arm is confirmed only if conditions 1–3 also hold on B.

## Deployment

None of the challengers runs in a browser today. A confirmed rules or LLM arm would be distilled into a small sequence-to-sequence student (Flan-T5-small or -base, ONNX, quantized). The student is trained on the teacher's splits of Citation-Integrity train sentences outside A and B and of SciFact train compounds, with its training fixed before it is scored. It is evaluated once on set B under conditions 1–3. Only a student that passes, and whose size and latency suit the browser (at most about 100 MB, about 1 s per sentence on WASM), can ship. Otherwise the result is reported and the heuristic stays.

## Scripts

`ml/eval_decomposition_v2.py natural --gold data/claim_v2/natural-compounds/gold.json` (set A; `gold-b.json` for B) and `ml/eval_decomposition_v2.py synthetic` (SciFact dev).

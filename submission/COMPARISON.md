# How Veracite compares

Each benchmark identifies its dataset, method and available comparison. Product capabilities are based on public documentation.

## Accuracy on shared benchmarks

### Reference verification: Badalova & Mayr (2026), 104 manually verified references

Five checkers, published results (arXiv:2607.22693, Zenodo 10.5281/zenodo.21457492). Veracite ran on the same 104 references.

| Tool | Recall | Specificity | Precision | F1 | Genuine references falsely flagged |
|---|---|---|---|---|---|
| CheckIfExist | .939 | .521 | .477 | .633 | 34 of 71 |
| HalluCiteChecker | .545 | .718 | .474 | .507 | 20 of 71 |
| Hallucinator | .879 | .606 | .509 | .644 | 28 of 71 |
| HalRef | .727 | .254 | .312 | .436 | 53 of 71 |
| RefChecker | .970 | .493 | .471 | .634 | 36 of 71 |
| **Veracite** | **1.000** | **.972** | **.943** | **.971** | **2 of 71** |

The benchmark supplies clean reference strings and was used during development. In the sixth independent PDF audit, 783 of 786 bibliography entries were recovered, 706 of 783 were verified and 26 of 783 were confirmed false alarms. The 32 flags included five real errors and one unresolved case. [PDF evaluation](../docs/EVALUATION.md)

### Hallucinated-citation detection: HALLMARK v1.2 `test_public`, 825 citations, held out

Published results from Reizinger et al. (arXiv:2607.18360). The historical Veracite test run was scored once; later parser changes were checked on dev only.

| System | Needs a paid LLM | Detection rate | False-positive rate | F1 |
|---|---|---|---|---|
| bibtex-updater + Claude Sonnet 4.6 agent | yes | .990 | .033 | .986 |
| **Veracite** | **no** | .949 | .054 | .959 |
| Claude Sonnet 4.6 | yes | .919 | .158 | .916 |
| Claude Opus 4.7 | yes | .895 | .184 | .895 |
| bibtex-updater | no | .835 | .074 | .890 |
| GPT-5.4 | yes | .774 | .221 | .815 |

Among the systems in this table, Veracite scores highest without a paid LLM. One paid agent cascade scores higher.

### Claim support on common evidence

With corrected labels and the same top-five retrieved passages, Veracite reached .749 AUROC for Accurate vs. Not accurate on the Citation-Integrity development split. Four open baselines ranged from .641 to .696. Veracite used this split for development. The independent NLI4CT Results comparison found zero verdict changes from contextual alignment. See the [paired results and protocol](../docs/CLAIM_ALIGNMENT.md).

## Capabilities

| | Existence checkers (CheckIfExist, Hallucinator, HalRef, HalluCiteChecker, RefChecker) | GPTZero Hallucination Check | scite | **Veracite** |
|---|---|---|---|---|
| Checks that a reference exists | yes | yes | n/a | yes |
| Checks every field (title, each author, year, venue, ID) against the same record | partial | not documented | n/a | **yes, with a per-field diff** |
| Detects a DOI / arXiv ID that resolves to a different paper | rare | not documented | n/a | **yes** |
| Separates *unverifiable* (software, standards, books, archives) from *fabricated* | no; this is the main false-alarm source in Badalova & Mayr | not documented | n/a | **yes** |
| Checks whether the cited work supports the citing sentence | no | no | classifies citation context, not support | **yes, with the evidence passage** |
| Retraction notices | no | no | yes | yes (Crossref, OpenAlex) |
| Corrected BibTeX built from the published record | no | no | no | **yes** |
| Document stays on the user's device | CLI tools: yes | no (cloud upload) | no | **yes** |
| Cost and setup | install; some need GROBID or API keys | paid tiers | paid tiers | **free, no account, no install** |

"Not documented" means we found no public statement either way; it does not mean the feature is absent.

### Research systems from 2026 that use an LLM

These three systems put an LLM in the verification loop:

- **CiteCheck** (arXiv:2605.27700): candidates from scholarly sources, then a structured LLM verifier; labels Exact / Minor / Major. Reports 88.7 macro-F1 on its own 982-citation physics benchmark with controlled corruptions. No public tool is linked from the paper page.
- **CiteAudit v3** benchmarks fabricated references and uses a multi-agent workflow for metadata extraction, memory lookup, web retrieval and judgment. It supplies a comparison for reference verification. [Paper](https://arxiv.org/abs/2602.23452v3)
- **Hallucination Detector on AtomGPT.org** (arXiv:2607.09774): LLM field extraction plus Semantic Scholar retrieval, scoring title, authors and venue; a web tool. Its abstract reports that it flags "the great majority" of the NeurIPS 2025 hallucinated citations, without numbers.

**Manusights** documents per-citation support labels, some based on open-access full text. **CiteSight** documents claim review with local source files, including a CLI and checks that in-text markers map to bibliography entries. Veracite combines field-by-field identity verification, local browser inference and direct PDF page links for the passages read. The three products have not been scored on a shared dataset. [Manusights sample report](https://manusights.com/downloads/manusights-sample-ai-report.pdf), [CiteSight repository](https://github.com/michael-borck/cite-sight)

**Cite & Slayy** documents DOI mismatches, retractions and claim support for uploaded manuscripts. Its policy describes server-side document storage and model-provider processing. Veracite runs document parsing and claim inference in the browser and links the passages used to their PDF pages. [Citation checker](https://citeslayy.com/citation-checker), [Privacy policy](https://citeslayy.com/privacy)

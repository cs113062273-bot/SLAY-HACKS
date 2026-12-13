# How BibWarden compares

Each benchmark identifies its dataset, method and available comparison. Product capabilities are based on public documentation.

## Accuracy on shared benchmarks

### Reference verification: Badalova & Mayr (2026), 104 manually verified references

Five checkers, published results (arXiv:2607.22693, Zenodo 10.5281/zenodo.21457492). BibWarden ran on the same 104 references.

| Tool | Recall | Specificity | Precision | F1 | Genuine references falsely flagged |
|---|---|---|---|---|---|
| CheckIfExist | .939 | .521 | .477 | .633 | 34 of 71 |
| HalluCiteChecker | .545 | .718 | .474 | .507 | 20 of 71 |
| Hallucinator | .879 | .606 | .509 | .644 | 28 of 71 |
| HalRef | .727 | .254 | .312 | .436 | 53 of 71 |
| RefChecker | .970 | .493 | .471 | .634 | 36 of 71 |
| paper-preflight 1.0 (its author's run, published in its README) | .879 | — | .725 | .795 | 11 of 71 |
| **BibWarden** | **1.000** | **.972** | **.943** | **.971** | **2 of 71** |

The benchmark supplies clean reference strings and was used during development. In the eighth frozen PDF audit, 772 of 778 bibliography entries were recovered, 716 of 772 were verified and 35 of 772 were false alarms. The 36 flags included one real error. [PDF evaluation](../docs/EVALUATION.md)

### Hallucinated-citation detection: HALLMARK v1.2 `test_public`, 825 citations, held out

Published results from Reizinger et al. (arXiv:2607.18360). The historical BibWarden test run was scored once; later parser changes were checked on dev only.

| System | Needs a paid LLM | Detection rate | False-positive rate | F1 |
|---|---|---|---|---|
| bibtex-updater + Claude Sonnet 4.6 agent | yes | .990 | .033 | .986 |
| **BibWarden** | **no** | .949 | .054 | .959 |
| Claude Sonnet 4.6 | yes | .919 | .158 | .916 |
| Claude Opus 4.7 | yes | .895 | .184 | .895 |
| bibtex-updater | no | .835 | .074 | .890 |
| GPT-5.4 | yes | .774 | .221 | .815 |

Among the systems in this table, BibWarden scores highest without a paid LLM. One paid agent cascade scores higher.

### Claim support on common evidence

With corrected labels and the same top-five retrieved passages, BibWarden reached .749 AUROC for Accurate vs. Not accurate on the Citation-Integrity development split. Four open baselines ranged from .641 to .696. BibWarden used this split for development. The independent NLI4CT Results comparison found zero verdict changes from contextual alignment. See the [paired results and protocol](../docs/CLAIM_ALIGNMENT.md).

## The two strongest current competitors

Both appeared after the main comparison above was written. Neither has been run by us on the same data yet, so every number below is the competitor's own, on its own data and definitions.

**paper-preflight 1.0** (open source, PyPI) checks LaTeX, Word, Markdown, Typst, BibTeX and PDF against Crossref, dblp, arXiv, DataCite, PubMed and OpenAlex, without a paid model. It is the strongest open reference checker we know of, and its precision is better than ours on real papers:

| Measure | paper-preflight 1.0 (published) | BibWarden |
|---|---|---|
| Real papers, false alarms per 100 references | **0.79** (60 held-out arXiv papers, 2,714 references) | 4.53 (eighth frozen audit, 14 PDFs, 772 references) |
| HALLMARK `test_public`, any issue | P .985, R .935, F1 .959, FPR .019 (v1.2.3, 831 entries, three stress types and abstentions left out) | DR .949, FPR .054, F1 .959 (v1.2, 825 entries, all types, historical run) |
| Badalova & Mayr, 104 references | P .725, R .879, F1 .795 | P .943, R 1.000, F1 .971 |
| Claim support | experimental passage finder | local verifier, five passages, opposite-direction check |
| Interface | command line, MCP server | browser, review queue, field-by-field corrections |

The rows are not like-for-like. paper-preflight reads LaTeX sources or `.bbl` files when it can, where BibWarden reads the PDF. Its 409 "real problems" include 220 preprints since published and 149 identifiers written so that links break, which BibWarden does not count as errors. HALLMARK versions and scoring differ as noted. The gap on real papers is still large, and lowering false alarms is our main open problem. A head-to-head run on identical inputs and one scorer is planned for the eighth frozen audit and HALLMARK v1.2.3. [paper-preflight](https://github.com/amos689/paper-preflight)

**Google Antigravity Citation Checker** (December 1, 2026) is a skill in Google's agentic science workbench. It checks references against Crossref, OpenAlex and web search, tests claims against open-access or user-uploaded full texts, and highlights claims and evidence on the manuscript PDF. Google reports 90.2% precision and 70.1% recall for problematic references on 17 papers (969 references, labels from GPTZero flags and published controls), and 95.1% precision, 76.2% recall and 86.0% accuracy for attributed-claim verification, with Gemini 4 models. It runs as a desktop app with Google's models. BibWarden runs in a browser tab with no account, sends no manuscript text off the device and uses no hosted language model. The two have not been compared on shared data. [Google DeepMind post](https://deepmind.google/blog/scientific-data-curation-citation-verification-with-google-antigravity/)

## Capabilities

| | Existence checkers (CheckIfExist, Hallucinator, HalRef, HalluCiteChecker, RefChecker) | GPTZero Hallucination Check | scite | **BibWarden** |
|---|---|---|---|---|
| Checks that a reference exists | yes | yes | n/a | yes |
| Checks every field (title, each author, year, venue, ID) against the same record | partial | not documented | n/a | **yes, with a per-field diff** |
| Detects a DOI / arXiv ID that resolves to a different paper | rare | not documented | n/a | **yes** |
| Separates *unverifiable* (software, standards, books, archives) from *fabricated* | no; this is the main false-alarm source in Badalova & Mayr | not documented | n/a | **yes** |
| Checks whether the cited work supports the citing sentence | no | no | classifies citation context, not support | **yes, with the evidence passage** |
| Retraction notices | no | no | yes | yes (Crossref, OpenAlex) |
| Corrected BibTeX built from the published record | no | no | no | **yes** |
| Rewrites a misstated claim from the cited text, re-verified | no | no | no | **yes, copy-only edits, approved by the user** |
| Follows a claim to the work the cited paper credits, and checks the original | no | not documented | no | **yes, from the cited paper's own reference list** |
| Returns a Word manuscript with corrections as tracked changes | no | not documented | no | **yes** |
| Document stays on the user's device | CLI tools: yes | no (cloud upload) | no | **yes** |
| Cost and setup | install; some need GROBID or API keys | paid tiers | paid tiers | **free, no account, no install** |

"Not documented" means we found no public statement either way; it does not mean the feature is absent.

### Research systems from 2026 that use an LLM

These three systems put an LLM in the verification loop:

- **CiteCheck** (arXiv:2605.27700): candidates from scholarly sources, then a structured LLM verifier; labels Exact / Minor / Major. Reports 88.7 macro-F1 on its own 982-citation physics benchmark with controlled corruptions. No public tool is linked from the paper page.
- **CiteAudit v3** benchmarks fabricated references and uses a multi-agent workflow for metadata extraction, memory lookup, web retrieval and judgment. It supplies a comparison for reference verification. [Paper](https://arxiv.org/abs/2602.23452v3)
- **Hallucination Detector on AtomGPT.org** (arXiv:2607.09774): LLM field extraction plus Semantic Scholar retrieval, scoring title, authors and venue; a web tool. Its abstract reports that it flags "the great majority" of the NeurIPS 2025 hallucinated citations, without numbers.

**Manusights** documents per-citation support labels, some based on open-access full text. **CiteSight** documents claim review with local source files, including a CLI and checks that in-text markers map to bibliography entries. BibWarden combines field-by-field identity verification, local browser inference and direct PDF page links for the passages read. Manusights also offers a rewrite of a single claim, through a hosted LLM. BibWarden's correction is built only from words in the cited text, re-verified on device and applied across the manuscript. The three products have not been scored on a shared dataset. [Manusights sample report](https://manusights.com/downloads/manusights-sample-ai-report.pdf), [CiteSight repository](https://github.com/michael-borck/cite-sight)

**Cite & Slayy** documents DOI mismatches, retractions and claim support for uploaded manuscripts. Its policy describes server-side document storage and model-provider processing. BibWarden runs document parsing and claim inference in the browser and links the passages used to their PDF pages. [Citation checker](https://citeslayy.com/citation-checker), [Privacy policy](https://citeslayy.com/privacy)

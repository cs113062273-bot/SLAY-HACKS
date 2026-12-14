# How BibWarden compares

Each benchmark identifies its dataset, method and available comparison. Product capabilities are based on public documentation.

## Accuracy on shared benchmarks

### Reference verification: Badalova & Mayr (2026), 104 manually verified references

Five checkers, published results (arXiv:2607.22693, Zenodo 10.5281/zenodo.21457492). BibWarden and paper-preflight ran on the same 104 references.

| Tool | Recall | Specificity | Precision | F1 | Genuine references falsely flagged |
|---|---|---|---|---|---|
| CheckIfExist | .939 | .521 | .477 | .633 | 34 of 71 |
| HalluCiteChecker | .545 | .718 | .474 | .507 | 20 of 71 |
| Hallucinator | .879 | .606 | .509 | .644 | 28 of 71 |
| HalRef | .727 | .254 | .312 | .436 | 53 of 71 |
| RefChecker | .970 | .493 | .471 | .634 | 36 of 71 |
| paper-preflight 1.0 (its author's run, published in its README) | .879 | — | .725 | .795 | 11 of 71 |
| paper-preflight 1.0.0 (our run, December 14, same reference strings as BibWarden) | .818 | .901 | .794 | .806 | 7 of 71 |
| **BibWarden** | **1.000** | **.972** | **.943** | **.971** | **2 of 71** |

The benchmark supplies clean reference strings and was used during development. In the eighth frozen PDF audit, 772 of 778 bibliography entries were recovered, 716 of 772 were verified and 35 of 772 were false alarms. The 36 flags included one real error. [PDF evaluation](../docs/EVALUATION.md)

### Hallucinated-citation detection: HALLMARK `test_public`, held out

**v1.2.3, 831 citations, both tools run by us on December 14.** The eighth-audit freeze (`6b9e7b2`) and paper-preflight 1.0.0 checked the same entries from the same machine within the same hour, each from an empty cache with no keys or email.

| Tool | Detection rate | False-positive rate | Precision | F1 | paper-preflight's scorer (stress types apart): P / R / F1 |
|---|---|---|---|---|---|
| paper-preflight 1.0.0 | .913 | **.019** | .988 | **.949** | .984 / .911 / **.946** |
| **BibWarden** | .904 | .042 | .973 | .937 | .966 / .889 / .926 |

paper-preflight is ahead, mainly on false alarms, invented venues and plausible fabrications; BibWarden is ahead on swapped authors, wrong venues, near-miss titles and the merged-citation and partial-author types. For 30 hallucinated entries BibWarden reported *unchecked* because Semantic Scholar and OpenAlex did not answer; both scorers count those as misses. Per-type counts and the reasons are in the [README](../README.md#held-out-result-hallmark-v123-test_public-side-by-side-with-paper-preflight-december-14).

**v1.2, 825 citations, published results** from Reizinger et al. (arXiv:2607.18360), with the November BibWarden freeze scored once.

| System | Needs a paid LLM | Detection rate | False-positive rate | F1 |
|---|---|---|---|---|
| bibtex-updater + Claude Sonnet 4.6 agent | yes | .990 | .033 | .986 |
| **BibWarden** | **no** | .949 | .054 | .959 |
| Claude Sonnet 4.6 | yes | .919 | .158 | .916 |
| Claude Opus 4.7 | yes | .895 | .184 | .895 |
| bibtex-updater | no | .835 | .074 | .890 |
| GPT-5.4 | yes | .774 | .221 | .815 |

Among the systems in that paper's table, BibWarden scored highest without a paid LLM and one paid agent cascade scored higher. paper-preflight is not in that table and scores higher on v1.2.3.

### Claim support on common evidence

With corrected labels and the same top-five retrieved passages, BibWarden reached .749 AUROC for Accurate vs. Not accurate on the Citation-Integrity development split. Four open baselines ranged from .641 to .696. BibWarden used this split for development. The independent NLI4CT Results comparison found zero verdict changes from contextual alignment. See the [paired results and protocol](../docs/CLAIM_ALIGNMENT.md).

## The two strongest current competitors

Both appeared after the main comparison above was written. paper-preflight has now been run by us on the same data; Google's checker has not.

**paper-preflight 1.0** (open source, PyPI) checks LaTeX, Word, Markdown, Typst, BibTeX and PDF against Crossref, dblp, arXiv, DataCite, PubMed and OpenAlex, without a paid model. It is the strongest open reference checker we know of. On December 14 we ran it on the HALLMARK test split and on the 14 papers of the eighth frozen audit, with an empty cache and no email or keys, and judged its findings with the audit's rubric ([adjudication](../data/blind8/preflight/adjudication.json), [summary](../data/blind8/preflight/summary.json)):

| Same inputs, run by us | paper-preflight 1.0.0 | BibWarden |
|---|---|---|
| HALLMARK v1.2.3 `test_public`, 831 entries | **F1 .949**, FPR **.019** | F1 .937, FPR .042 |
| Eighth-audit papers: references read | 667 from arXiv sources (12 papers; one source gave none), 703 from the PDFs (two PDFs gave under five) | **772** from the PDFs |
| Verified | 389 (58%) from sources, 457 (65%) from PDFs | **716 (93%)** |
| Flags judged false alarms | 33 from sources (4.9 per 100 read), 73 from PDFs (10.4 per 100) | 35 (4.5 per 100) |
| The two known real errors | the HOGWILD! author order; abstained on the misdated Van Noorden title | the Van Noorden title; verified the HOGWILD! entry (a miss) |

On HALLMARK's clean BibTeX entries paper-preflight is more precise. On the unseen papers, where the references have to be read from a PDF or a LaTeX source first, BibWarden reads more of them, verifies far more and raises no more false alarms. Most of paper-preflight's PDF false alarms (44 of 73) come from two physics papers whose references print no title or run title and journal together, so journal names or author fragments were compared as titles. Each tool found one real error the other missed. paper-preflight's own report gives 0.79 false alarms per 100 references on 60 held-out arXiv papers; these 14 papers, with many physics and astronomy bibliographies, are harder for both. Advice that is not an error under the audit rubric is counted apart: 9 published-preprint notes and 17 identifiers written so that links break; 57 LaTeX citation-command findings have no BibWarden counterpart.

| Also compared | paper-preflight 1.0 | BibWarden |
|---|---|---|
| Badalova & Mayr, 104 references (our run; its own report: F1 .795) | P .794, R .818, F1 .806, 7 of 71 genuine flagged | **P .943, R 1.000, F1 .971**, 2 of 71 |
| Claim support | experimental passage finder | local verifier, five passages, opposite-direction check |
| Interface | command line, MCP server | browser, review queue, field-by-field corrections |

[paper-preflight](https://github.com/amos689/paper-preflight)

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

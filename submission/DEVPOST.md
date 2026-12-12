# BibWarden: Devpost submission text

Paste each section into the matching Devpost field.

---

## Project name
BibWarden

## Tagline (≤ 200 characters)
A free citation-integrity audit that runs in your browser. It catches fabricated and misattributed references and checks whether each cited work supports the claim, showing the evidence each time.

## Try it
- **Live app:** https://cs113062273-bot.github.io/SLAY-HACKS/. No account, no install, no API key. Upload a PDF, Word, BibTeX, text or Markdown file, paste a reference list, or import an arXiv paper by ID.
- **Source:** https://github.com/cs113062273-bot/SLAY-HACKS
- Validated on desktop Chrome. The **References** scope checks the bibliography. **References + claims** also downloads 136 MB of models once and checks claim support on the device.
- For a first look, open **Import arXiv**, enter `1706.03762` and choose **References + claims**. A full audit of a long paper can take several minutes because free indexes are rate-limited.

---

## Inspiration

In early 2026, about 1 in 277 PubMed Central papers cited at least one reference that does not exist, ten times the 2023 rate (Topaz et al., *The Lancet*). One hundred fabricated citations passed peer review into 53 papers accepted at NeurIPS 2025, each read by three to five expert reviewers. None of these were obvious fakes. Every one combined several deceptions: real authors on an invented title, or a valid arXiv ID that leads to a different paper.

We looked at the tools researchers and teachers actually have. On a public benchmark of 104 hand-verified references, the five best-known checkers wrongly flag between 20 and 53 of the 71 genuine ones (Badalova & Mayr, 2026). A tool that cries wolf that often gets ignored. And none of them asks the second question a reviewer cares about: **does the cited paper actually say what the sentence claims?** About 39% of citations in an annotated biomedical corpus get that wrong (Sarol et al., 2024).

We wanted a tool a supervisor, reviewer or student could open in a browser tab before submitting, without uploading a manuscript anywhere and without paying for it.

## What it does

Drop in a paper (PDF, DOCX, BibTeX, pasted text or an arXiv ID). BibWarden:

1. **Reads the document.** It parses two-column PDFs, finds the reference list and links every in-text citation, numeric or author–year, to its entry.
2. **Checks every reference against the scholarly record**: Crossref, OpenAlex, Semantic Scholar, DataCite and Europe PMC (INSPIRE-HEP for physics), plus GitHub and Hugging Face for software and models.
3. **Cross-verifies field by field.** The title, every author, year, venue and identifier must all point to *the same* record. This is what catches a hijacked DOI, swapped co-authors, a preprint cited as a journal paper, a near-miss title or a retracted work.
4. **Grades every flag by its evidence.** *Confirmed error* means independent fields (title plus volume and page, DOI or year) tie the record to the citation and the wrong value is printed in it. *Possible issue* means a record differs but could reflect PDF reading or an index variant. *Not located* means no index holds the work. Nothing is hidden; the queue starts with confirmed errors.
5. **Separates "unverifiable" from "fabricated".** Websites, standards, software and old books that no index covers are labelled as such and never counted as fabrications.
6. **Checks claim support.** The browser retrieves passages from the resolved work and sends whole passages to the local verifier. The report shows the manuscript page, the passages the model read and direct links to the cited PDF pages when available. If only an abstract is open, attach your own PDF of the cited paper and the claim is rechecked on it locally. Compound sentences are split into their assertions. Each part is retrieved and verified on its own, and an unsupported part removes the Supported label. In a pre-registered replication on HealthVer this cut false Supported labels from 72 to 64 of 300 at no significant cost; real citing sentences rarely split.
7. **Supports a complete review.** Compare the manuscript and published record, approve individual bibliography changes and move through flagged references. Export every entry, including retraction notes where applicable, plus the full audit record.

There are two scopes: **References** and **References + claims**. Results stream in as they arrive, and a references-only audit can check claims later.

## How we built it

- **Fully client-side.** A static React 19 + TypeScript site (Vite). There is no server, database or account. Browser and Node evaluations share the same TypeScript core; frozen commits and separate current regressions make the results reproducible.
- **PDF understanding.** pdf.js text runs are rebuilt into lines with column-gutter detection, rotated-text filtering and running-header removal. A reference parser handles numbered, author–year, Vancouver, Springer and economics styles, hyphenated initials and DOIs broken across lines.
- **Resolution and verification.** Tiered lookups start with identifiers and Crossref, then move to rate-limited indexes only when needed. Each candidate record is aligned back onto the raw reference string, field by field, and the record that agrees with the most cited fields wins. Per-host concurrency, backoff, `Retry-After`, a circuit breaker and IndexedDB caching keep it inside every free tier.
- **Claim support model.** We started from DeBERTa-v3-base (NLI) and fine-tuned it on Citation-Integrity and SciFact, with the number of evidence passages randomised so that short abstracts don't break it. We then pruned the vocabulary (128k → 45k pieces) and applied 4-bit weight-only quantization: 102 MB, with dev accuracy unchanged. It runs in ONNX Runtime WebAssembly, multi-threaded through a small cross-origin-isolation service worker. No GPU is needed.
- **Evidence retrieval.** BM25 plus e5-small-v2 embeddings, combined with reciprocal rank fusion, over the abstract or the open-access full text. On Citation-Integrity dev it reaches R@5 .36, against .31 for the paper's BM25 + MonoT5.
- **Calibrated output.** The model's "not accurate" class alone is close to chance, so the interface never shows it as a verdict. Thresholds were set using Citation-Integrity dev and SemanticCite: *Supported* at P(accurate) ≥ .5 (calibration precision .93 on SemanticCite across 8 fields) and *Needs review* at P(not accurate or unrelated) ≥ .98. SemanticCite also informed model selection, so this is not an independent new-paper estimate. Every other claim is labelled *Inconclusive*, and the evidence is still shown.

## Results (all reproducible from the repository)

| Benchmark | BibWarden | Best comparison |
|---|---|---|
| 104 hand-verified references (Badalova & Mayr 2026) | **F1 .971**, 2 of 71 genuine references flagged | Hallucinator F1 .644 (28 of 71 flagged) |
| HALLMARK v1.2 test, 825 citations, historical held-out run | **F1 .959**, no LLM | Claude Sonnet 4.6 alone .916; paid agent cascade .986 |
| Claim review workflow, local browser test | 5 of 5 passages linked to their starting PDF pages, with the same evidence in the JSON export | *Attention Is All You Need*, citation [34], in the recorded index snapshot |
| Claim effect direction, 2,020 held-out assertions | Supported precision 76.8%, with 331 of 335 baseline Supported entailments retained when replaying the shipped main-clause rule on saved scores | 69.5% from the same model and same expert-selected passages before the probe. Claims were constructed from human-annotated study prompts. |
| Manuscript review with 50 references | Both scripted routes made the same publisher-confirmed correction and preserved all 50 entries. BibWarden took 8 actions, the record-by-record route took 52 | Original ResNet manuscript with recorded lookups and a checked software citation |
| Seventh frozen PDF audit, 14 previously unseen papers | 717/727 bibliography entries recovered, 626/717 verified, 5 real errors and 39 false alarms (5.4% of extracted references); 0/42 sampled misses | Prospective run at a frozen commit, every flag reviewed by hand |

Seven frozen audits, each on 14 newly selected PDFs, track how the full pipeline behaves on papers nobody has looked at:

| Audit | Entries recovered | Verified | False alarms ÷ extracted |
|---|---:|---:|---:|
| 1 | n/a | 79.7% | 13.7% |
| 2 | n/a | 77.8% | 11.6% |
| 3 (Nov 21) | 964/969 | 81.1% | 10.2% |
| 4 (Dec 1) | 469/589 | 79.5% | 3.8% |
| 5 (Dec 2, stopped after 10 papers) | 503 extracted | 77.1% | 11.7% |
| 6 (Dec 4) | 783/786 | 90.2% | 3.3% |
| 7 (Dec 12) | 717/727 | 87.3% | 5.4% |

The registered false-alarm target is 2%, and no round has met it yet.

## Challenges we ran into

- **PDF layout changes what gets checked.** We ran seven frozen audits and reviewed every flag. Each one exposed layouts that clean reference strings never exercise: titleless single-line entries, independently numbered main and supplementary lists, paired reference columns, DOIs wrapped across lines and spaced arXiv identifiers. The last two audits recovered 99.6% and 98.6% of main-bibliography entries. Most remaining false alarms come from reading the reference correctly, not from searching for it.
- **Free APIs fail in interesting ways.** Crossref's throttle responses carry no CORS headers, so they look like network errors. OpenAlex's anonymous allowance is a daily dollar budget. A service-worker reload on first visit interrupted IndexedDB and made every lookup hang. Each one is now handled, and a reference whose indexes did not answer is shown as *unchecked*, never as fabricated.
- **Shrinking a 700 MB model to run in a browser tab.** Dynamic int8 quantization destroyed DeBERTa (macro-F1 .49 → .11), because it quantizes activations inside the disentangled attention. 4-bit weight-only quantization kept accuracy intact.
- **Being honest with ourselves.** A retrained verifier looked clearly better on our dev set (+.10 macro-F1, statistically significant), but failed our preset cross-field selection rule. We briefly shipped it and also scored the test split, where it was worse. We restored the model required by the original selection rule and disclose the extra test exposure in the README. No further model selection uses that test.

## Accomplishments that we're proud of

- Two false alarms among 71 genuine entries on the public benchmark used during development. Five published checkers flagged between 20 and 53 of those entries.
- Seven frozen PDF audits of 94 papers, with a human judgement and primary-record link for every flag.
- The strongest system without a paid LLM on the held-out HALLMARK test, ahead of every LLM evaluated on its own.
- Claim checking with evidence, running privately on the reader's own laptop.
- A production privacy audit of a three-reference DOCX with two claim tasks: zero non-GET requests and no matches for five contiguous seven-word body windows in observed requests. Bibliographic metadata reaches public indexes; the audit's scope is documented in `VALIDATION.md`.

## What we learned

Precision matters more than recall for a tool like this: one wrong accusation costs more trust than one missed typo. The hardest part of citation checking is not search but deciding *when two records are the same work*, and before that, reading the reference correctly out of a PDF. A small dev set stops predicting held-out results sooner than you expect, and only a frozen blind test on papers nobody has looked at tells you how the tool behaves for a stranger.

## What's next

- Per-sentence claim checks against full text for more publishers through Europe PMC and Unpaywall.
- A reviewer mode that audits a batch of submissions and exports one table.
- Independent field-accuracy evaluation of the newly added REVTeX and AMS parser support.
- A browser extension for Overleaf and Google Docs.

## Limitations (disclosed)

- Claim support is weakest on subtle misrepresentation ("not substantiated"), a class where GPT-4 also fails. That is why the interface never states that verdict.
- The seventh frozen audit recorded 5.4% false alarms (39 of 717 extracted references), above the 2% target. Most were reading errors in PDF layout, author boundaries and publication-version dates. Fixes made after an audit are measured only on development data until a new frozen audit runs.
- Separately numbered supplementary bibliographies are not included in the main-bibliography audit.
- Superscript citation numbers (AIP, ACS, Nature styles) are read from the PDF's type size and position, but only when the paper uses no other citation style and the numbers form a citation sequence. On development PDFs this gave 5 superscript-citing papers claim checks (25–50 citing sentences each, up from none) and changed no other paper; it has not yet been tested on independent papers.
- Coverage depends on public indexes. Archival, regional and very old literature is often *unverifiable*, and is reported that way.
- Audits use live public indexes. Free-tier rate limits slow long bibliographies, and a reference whose indexes did not answer is reported as unchecked.
- Training uses SciFact as auxiliary data. SciFact lists CC BY 4.0 for its annotations and ODC-By 1.0 for corpus abstracts. [Upstream license](https://github.com/allenai/scifact/blob/master/LICENSE.md)

## Built with
typescript, react, vite, pdf.js, onnxruntime-web, transformers.js, webassembly, deberta-v3, e5-small-v2, pytorch, hugging-face, crossref, openalex, semantic-scholar, datacite, europe-pmc, github-pages

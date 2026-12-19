# BibWarden

**Does the source say that?** A real paper can still be cited for the wrong finding. BibWarden puts the sentence next to the passage it cites, marks where the two differ and can follow a finding through a review to the study it credits. Compare proposed edits with your draft and approve them one at a time. A Word file comes back with tracked changes.

Built for SLAY HACKS 2026.

**Try it:** [cs113062273-bot.github.io/SLAY-HACKS](https://cs113062273-bot.github.io/SLAY-HACKS/). No account, install or API key. Validated on desktop Chrome. Deployed from `main` by GitHub Actions; production acceptance evidence is in `submission/VALIDATION.md`. Local setup is below.

**Start with the coffee example.** Select a marked phrase, then preview the correction. In the sample manuscript, a line ties each questioned phrase to the passage that answers it; the 30% the paper never prints is left hanging. Switch to **Trace a citation** to follow a diabetes study through a review. These are interactive examples. **Open the sample manuscript** runs the checker and local models on the full example using bundled index responses. Choose **Try your wording** on the coffee claim to test a sentence against the displayed passages without changing the manuscript. Open **Review edits** to compare the original, suggestions and approved wording.

![An interactive manuscript proof with the causal verb circled and a handwritten question about the evidence.](submission/shots/1-landing.png)

[Review the evidence](submission/shots/8-claim-repair.png) · [Follow a citation](submission/shots/9-citation-trail.png) · [Compare edits in the manuscript](submission/shots/10-manuscript.png)

| At a glance | |
|---|---|
| Reference benchmark (104 hand-verified references) | **F1 .971**; five checkers in the benchmark paper: best .644; paper-preflight, run by us: .806 |
| HALLMARK v1.2.3 held-out test (831 citations, one run at the eighth freeze) | **F1 .937** with no LLM (earlier v1.2 run: .959). paper-preflight, run the same day on the same entries: .949 |
| Eighth frozen PDF audit (14 previously unseen papers) | **772/778** main-bibliography entries recovered, **716/772** verified, **35/772** false alarms (target 2%: failed) |
| Claim support | Check an individual claim or run the batch. Compare study effects and open the cited PDF passages the on-device model read. |
| Citation trail | Reads the works the cited paper credits for the passage a claim rests on, and offers the original when it states the same finding ([method and results](docs/CITATION_TRAIL.md)). |
| Claim repair | Names the dimension a claim departs on (direction, causal certainty, population, scope, outcome, effect size). Proposes a constrained edit and checks it again against the source. On the planted sample: 4 of 4 distorted claims repaired, the correct claim untouched. On natural citations it stays conservative: no rewrite on 201 unsupported Zhang & Abernethy citations, 1 partly valid correction on 93 expert-labelled Citation-Integrity misstatements, none on 124 accurate controls ([details](docs/CLAIM_REPAIR.md)). |

## The problem

Large language models invent references, and the invented ones survive review:

- About 1 in 277 PubMed Central papers in early 2026 cited at least one fabricated reference, up from 1 in 2,828 in 2023 (Topaz et al., *The Lancet*).
- 100 fabricated citations appeared in 53 papers accepted at NeurIPS 2025, each paper reviewed by 3–5 experts (GPTZero; Ansari, arXiv:2602.05930). Every one combined several deceptions, such as a plausible title with real authors, or a valid arXiv ID pointing to a different paper.
- 39% of citations in an annotated biomedical corpus contained accuracy errors, from oversimplification to outright contradiction (Sarol et al., *Bioinformatics* 2024).

Checking a title alone misses errors in what the citing author says. On a public benchmark of 104 manually verified references, the five checkers evaluated in that study falsely flag 20 to 53 of the 71 genuine references (Badalova & Mayr, arXiv:2607.22693). None of them checks whether the cited work says what the citing sentence claims.

## What BibWarden does

1. **Reads the document.** It parses two-column PDFs, isolates the reference list and links numeric or author–year citations to identifiable bibliography entries. It also accepts DOCX, BibTeX, plain text and arXiv IDs.
2. **Resolves each reference** against Crossref, DataCite, Semantic Scholar, OpenAlex and Europe PMC (and INSPIRE-HEP for physics and astronomy), plus GitHub and Hugging Face for software and models. Lookups are tiered: identifiers and Crossref first, and rate-limited indexes only when needed.
3. **Cross-verifies field by field.** Title, every author, year, venue and identifier must point to the *same* record. The candidate record is aligned back onto the raw reference string, so a weak parse doesn't break verification. This catches:
   - fabricated works
   - a real title with swapped or invented co-authors
   - wrong venues and years
   - DOIs or arXiv IDs that resolve to a different paper
   - preprints cited as published
   - near-miss titles, incomplete author lists, placeholder text and future dates
   - retracted works (Crossref update notices, OpenAlex)

   Each flag is graded by its evidence. A **Confirmed error** has independent fields (full title plus volume and page, DOI or year) tying the record to the citation, and the disputed value is printed in the reference. Retractions, placeholder text and an identifier that resolves to an unrelated work also count as confirmed. A **Possible issue** has a record but that independent agreement is missing, so it may come from PDF reading or an index variant. **Not located** means no index holds the work. Tiers order and explain the queue; no flag is hidden. Earlier audits produced 268 reviewed flags. Re-checking them puts 15 of the 21 real errors and none of the 240 false alarms in the confirmed tier, and keeps 20 of the 21 real errors flagged in some tier. The rules were written on those flags, so this is a development figure. On the unseen papers of the eighth audit it did not hold: both confirmed flags were false alarms, and the single real error was graded possible.
4. **Checks claim support.** BM25 and e5 embeddings retrieve passages from the resolved work. A fine-tuned verifier reads as many whole passages as fit in its input and labels the claim *Supported*, *Needs review* or *Inconclusive*. The report shows every passage it read and links directly to the source PDF page when available. When only the abstract is available, you can attach your own copy of the cited paper ("Check against my PDF"); it is parsed in the browser and the claim is rechecked on its full text. A compound citing sentence is split into its separate assertions, and each is retrieved and verified on its own passages. A half-supported sentence loses its Supported label and the report names the unsupported half. On constructed compounds this cut false Supported labels with a pre-registered protocol, though author-written sentences rarely split ([details](docs/CLAIM_ALIGNMENT.md#atomic-check-of-compound-sentences-december-12)).
5. **Repairs what the source contradicts.** For a claim that departs from its evidence, BibWarden finds which dimension departs: direction of effect, causal wording for an observational study, population, scope, outcome or an unprinted effect size. It then searches for the smallest rewrite that the verifier confirms. Edits use deletions, source phrases and limited wording rules for negation, association and grammar. If no grounded rewrite passes, none is offered. Approved corrections export as a correction log and a revised manuscript; a Word upload comes back as the same .docx with each approved sentence correction as a tracked revision, formatting kept. Try **Open the sample manuscript** on the landing page ([method and results](docs/CLAIM_REPAIR.md)).
6. **Follows the citation back.** Review articles and introductions often repeat a result from an earlier study, and authors cite the review. When the passage a claim rests on itself cites other works (Europe PMC full text or arXiv PDFs), BibWarden reads up to three of them and verifies the claim against each. It reports a *secondary citation* when the original states the same finding, so you can cite it instead, or a *recovered source* when the cited paper does not support the claim but a work it credits does. A credited work counts only if its passages repeat every number and named entity in the claim, and the study-result alignment used by claim repair finds no departure (direction, certainty, population, scope, outcome, effect size). The pane shows that comparison. The candidates come from the cited paper's own bibliography, not from a search. Approving "Cite <original>" changes that sentence's marker (`[8]` → `[9]`) and adds the work to the reference list; in a Word upload both are tracked changes. Secondary citations are listed as optional, apart from real issues. On 1,269 expert-labelled claims (Citation-Integrity train and held-out test), it never marked an inaccurate citation as secondary. Its suggestions are optional and mostly land on citations experts accepted, so treat them as a reading aid, not a detector ([method and results](docs/CITATION_TRAIL.md)).
7. **Review and export.** Compare the manuscript and scholarly record, review issues in priority order, and choose which supported field changes to include in the bibliography. A BibTeX upload keeps its original keys and entries. The export labels retracted entries for manual replacement and the JSON records unfinished checks.

## Results

- The **Zenodo reference benchmark** was used during development. The **HALLMARK test** split was never used for development; it has been scored twice, once per frozen commit (v1.2 in November, v1.2.3 on December 14).
- Eight frozen audits of previously unseen PDFs, each selected by a rule committed before the papers were opened, track live performance. The share of extracted references wrongly flagged fell from 13.7% in the first round to between 3.3% and 5.4% in the four latest completed rounds. No round has met the registered 2% target.
- In the **eighth audit** (December 13), 14 PDFs yielded 772 of 778 bibliography entries and 716 were verified, passing the recall and 90% coverage targets. Flags were judged with their evidence tier hidden. Of 36 flags, 1 was a real error and 35 were false alarms (4.5%): half were works the indexes did not hold or could not be reached for, mostly bare arXiv numbers in one physics paper; the rest were PDF reading errors and accepted 2026 papers not yet indexed as published. Both *confirmed* flags were false alarms, so the confirmed tier failed its 80% precision target on unseen papers (its false-alarm rate, 0.26%, met the 1% ceiling). Running paper-preflight on the same papers afterwards exposed one real error BibWarden had verified: a HOGWILD! citation that moves the first author, Feng Niu, to last place. paper-preflight in turn abstained on the error BibWarden caught. On these papers it read fewer references (667 from arXiv sources, 703 from the PDFs) and verified fewer (58% and 65%), with 4.9 and 10.4 false alarms per 100 references read ([comparison](submission/COMPARISON.md#the-two-strongest-current-competitors)).
- In the **seventh audit** (December 12), 14 PDFs yielded 717 of 727 bibliography entries and 626 were verified. Manual review found five real errors, 39 false alarms and one unresolved flag. The false alarms came mostly from PDF layout and identifier extraction, author boundaries and publication-version dates. On the same, now spent, papers the corrected version raises 12 flags instead of 45, keeping all five real errors; this is a development result, not an independent estimate. [PDF audit protocols, results and reviews](docs/EVALUATION.md)

### Reference verification: the 104 references of the Badalova & Mayr benchmark

Badalova & Mayr (2026), Zenodo [10.5281/zenodo.21457492](https://doi.org/10.5281/zenodo.21457492). 33 problematic, 71 verified.

| Tool | Recall | Specificity | Precision | F1 |
|---|---|---|---|---|
| CheckIfExist | .939 | .521 | .477 | .633 |
| HalluCiteChecker | .545 | .718 | .474 | .507 |
| Hallucinator | .879 | .606 | .509 | .644 |
| HalRef | .727 | .254 | .312 | .436 |
| RefChecker | .970 | .493 | .471 | .634 |
| paper-preflight 1.0.0 (run by us, December 14) | .818 | .901 | .794 | .806 |
| **BibWarden** | **1.000** | **.972** | **.943** | **.971** |

Reproduce: `cd app && npx tsx scripts/bench-refs.ts`; paper-preflight: `app/scripts/preflight-zenodo.py` (outputs in `data/zenodo/preflight/`). The two remaining false positives are a workshop poster that no index covers and one entry whose cited co-authors do not match the paper. This set was used during development, so the held-out result below is the fairer test.

### Held-out result: HALLMARK v1.2.3 `test_public`, side by side with paper-preflight (December 14)

HALLMARK (Reizinger et al., arXiv:2607.18360) v1.2.3 has 831 test citations: 519 hallucinated across 14 types, and 312 valid. BibWarden was developed on a stratified sample of `dev_public` only. On December 14 the eighth-audit freeze (`6b9e7b2`) ran on `test_public` once, from an empty cache with no API keys. paper-preflight 1.0.0, the strongest open checker we know of, then ran on the same 831 entries from the same machine within the hour, with an empty cache and no email or keys. Both tools are scored two ways: by HALLMARK's own rule (every type, anything not flagged is a miss) and by paper-preflight's own scorer (three stress types reported apart, "could not check" counted as a miss).

| | Detection rate | False-positive rate | Precision | F1 | paper-preflight scorer: P / R / F1 / FPR |
|---|---|---|---|---|---|
| paper-preflight 1.0.0 | .913 (474/519) | **.019** (6/312) | .988 | **.949** | .984 / .911 / **.946** / .019 |
| **BibWarden** `6b9e7b2` | .904 (469/519) | .042 (13/312) | .973 | .937 | .966 / .889 / .926 / .042 |

paper-preflight is ahead, chiefly on false alarms and on invented venues (36 vs 29 of 37) and plausible fabrications (61 vs 46 of 68). BibWarden is ahead on swapped authors (62 vs 56 of 63), wrong venues (33 vs 30 of 34), near-miss titles (33 vs 31 of 40), placeholder authors (33 vs 31 of 33) and the merged-citation and partial-author stress types (60 vs 55 of 60). Neither has a paid model. The two catch different entries: one or the other flags 510 of the 519 hallucinated entries, and 15 of the 312 valid ones.

Most of BibWarden's drop from the November run is coverage, not wrong judgements. For 30 hallucinated entries, mostly plausible fabrications, Semantic Scholar and OpenAlex did not answer even after the delayed retry pass. Since the late-November change `3e6fa6e`, BibWarden then says *unchecked, retry later* instead of calling a reference fabricated on the evidence of the remaining indexes; both scorers count that as a miss. On the entries it judged, it made fewer errors than in November: 20 missed hallucinations and 13 false alarms, against 27 and 16. paper-preflight's run was not clean either: arXiv refused its first request and it left 25 entries undetermined. Its own published run on this split reports F1 .959.

Outputs: `data/hallmark-v1.2.3/test_public_run.txt` and `data/hallmark_test_public_hallmark-v1.2.3_veracite.jsonl` (BibWarden); `data/hallmark-v1.2.3/preflight/` (paper-preflight outcomes, JSON report and both tools' scores under its scorer, `app/scripts/preflight-hallmark.py`).

### Earlier held-out result: HALLMARK v1.2 `test_public` (November, scored once)

The v1.2 release has 825 test citations: 526 hallucinated and 299 valid. The November freeze ran on it once. Published results on the same split:

| System | Paid LLM | Detection rate | FPR | F1 |
|---|---|---|---|---|
| Cascade: bibtex-updater + Claude Sonnet 4.6 agent | yes | .990 | .033 | **.986** |
| **BibWarden** (in-browser, free indexes, no LLM) | no | .949 | .054 | **.959** |
| Claude Sonnet 4.6 | yes | .919 | .158 | .916 |
| Claude Opus 4.7 | yes | .895 | .184 | .895 |
| bibtex-updater | no | .835 | .074 | .890 |
| GPT-5.4 | yes | .774 | .221 | .815 |

In that paper's table, the November run had the highest F1 without a paid LLM and exceeded each standalone LLM result; one paid agentic cascade scored higher. paper-preflight, released later and not in that table, scores higher on v1.2.3 (above). During the November run, OpenAlex's free daily allowance was exhausted, so BibWarden ran with one index fewer than usual.

Per type: perfect on fabricated DOIs, future dates, hybrid fabrications, merged citations, placeholder authors, plausible fabrications and preprint-as-published. Weakest on nonexistent venues (26/37) and near-miss titles (34/40). Output: `data/hm_test.txt`. Current regression uses `cd app && npx tsx scripts/bench-hallmark.ts --split dev_public --per-type 15 --valid 100`.

### The first three frozen PDF audits

| | Blind 1 | Blind 2 | **Blind 3** |
|---|---|---|---|
| Code frozen at | `15daf9d` | `61f1844` | `3e47ac9` |
| PDFs that yielded no reference list | 4 of 18 (replaced) | 7 of 21 (replaced) | **0 of 14** |
| References audited | 635 | 465 | 964 (of 969 in the sources) |
| Verified coverage | 79.7% | 77.8% | **81.1%** |
| Real errors / uncertain / false alarms | 4 / 1 / 87 | 7 / 2 / 54 | 1 / 2 / 98 |
| False alarms ÷ all references | 13.7% | 11.6% | **10.2%** (median paper 3.7%) |
| Misses in a random sample of verified references | 0 / 42 | 0 / 41 | 0 / 42 |
| Field accuracy, 70 sampled references (blind 3) | | | segmentation 98.6%, year 100%, venue 91%, authors 89%, title 86% |

In this round, finding the entries was no longer the bottleneck. The remaining false alarms concentrate in two physics papers whose citation conventions the verifier did not know. One is particle physics: 52 false alarms in 150 references, from "JHEP", LaTeX in arXiv titles and collaboration names. The other is astrophysics: 18 in 164. The other twelve papers together have 28 false alarms in 650 references (4.3%). Real errors were rare in these papers, so flag precision is low, and the miss samples bound recall only loosely.

After this round, general fixes were made for the dominant causes (journal abbreviations such as JHEP and ApJ, LaTeX in index titles, collaboration names, spaced DOIs, pre-2007 arXiv identifiers, laboratory report numbers, math symbols scattered by the PDF text layer). Re-checked offline against recorded index responses, so that rate limits cannot masquerade as fixes, they leave the public benchmarks unchanged (Zenodo F1 .971, HALLMARK dev F1 .986) and keep every judged real error flagged. On the round-3 papers, flags fall from 101 to 45 and false alarms from 10.2% to about 4.4% of references, while the one real error stays flagged. A later systemic pass (evidence anchored on the raw reference text, notation and version variants, record choice, INSPIRE-HEP for physics) brings the three spent sets to 49 flags instead of 116, about 1.0%, 1.5% and 1.45% false alarms, with 57 more references verified, unchecked unchanged and every real error kept; on 1,499 references with injected errors (DOI, author, year, title, venue, invented title) F1 rose from .933 to .951 with 4 false alarms in 707 correct references. These sets were used to write the fixes, so this is development progress, not an independent result; details in [docs/EVALUATION.md](docs/EVALUATION.md).

Protocols, per-paper tables, cause tables, the development papers and the clean controls are in [docs/EVALUATION.md](docs/EVALUATION.md). Raw outputs are in `data/blind*/` (`results.json` holds every reference, its matched record and our judgement of each flag).

### Claim support

The in-browser verifier (DeBERTa-v3-base, 4-bit, 102 MB) compares a citing sentence with up to five passages selected by hybrid retrieval. Open an individual claim from its reference or check all eligible claims in a batch.

- **Supported** when P(accurate) ≥ 0.5.
- **Needs review** when P(not accurate or unrelated) ≥ 0.98.
- **Inconclusive** otherwise, with the evidence passages still shown. Citations that only name a method or give an example are labelled **Mention**.

These thresholds describe the initial model decision. The review view also surfaces concrete alignment issues such as a wrong population, even when the model alone favors support. JSON keeps the check result (`label`) and review disposition (`reviewLabel`) separate.

For a single-source claim, effect alignment can move Supported to Needs review when a comparable passage conflicts, or to Inconclusive when the source reports a different subject, endpoint or condition. For eligible effect statements, the verifier compares the original and opposite direction against the same passages. Replaying the shipped main-clause gate on saved scores from 2,020 prompted assertions with evidence from 318 papers raised Supported precision from 69.5% to 76.8% and retained 331 of 335 baseline Supported entailments. See the [paired claim evaluation](docs/CLAIM_ALIGNMENT.md) for the original ungated result, the shipped-rule replay and its evidence scope. Training and test-set history are recorded in the [claim verifier protocol](data/claim_v2/PROTOCOL.md).

On 250 natural journal citations with abstract evidence, the main-predicate gate accepted one candidate and the probe changed zero decisions. This measures the probe's applicability to an independent collection of original citing text. [Natural citation evaluation](docs/NATURAL_CITATIONS.md)

## Responsible use

- **Private by design.** Documents never leave the device. Only reference strings are sent to public scholarly indexes. Models run in the browser.
- **Evidence, not verdicts.** Every flag shows the record it was compared with, the fields that differ and the sources consulted. "Not indexed" (websites, standards, software) is kept separate from "fabricated" to avoid accusing authors of what an index simply doesn't cover. When a major index doesn't respond, BibWarden says so rather than calling a reference fabricated.
- **Honest about coverage.** Claim checks label whether they used the abstract or the full text. A claim the abstract doesn't support may still be supported in the full paper, and the interface says so.

## Network, privacy and cost

BibWarden is a static site. There is no BibWarden server, account, database or required API key. `app/scripts/privacy-audit.ts` observes browser requests; the completed production check used a three-reference DOCX with two claim tasks (details in `submission/VALIDATION.md`).

| Host | What is sent | Why |
|---|---|---|
| the site itself | nothing (downloads only) | app, the two models (e5-small-v2 34 MB and the verifier 102 MB, cached after the first visit) and the ONNX Runtime WASM |
| `api.crossref.org`, `api.datacite.org` | reference title/authors, DOIs | metadata lookup, retraction notices |
| `doi.org` (handle API) | a DOI that no metadata index knows | tells a DOI registered with a smaller agency apart from one that does not exist |
| `api.semanticscholar.org`, `api.openalex.org` | reference title, DOI or arXiv ID | broad-coverage lookup, abstracts |
| `www.ebi.ac.uk` (Europe PMC) | reference title or DOI | biomedical records, open-access full text |
| `inspirehep.net` (INSPIRE-HEP) | arXiv ID or title of a physics/astronomy reference | journal versions of preprints, collaboration author lists |
| `api.github.com`, `huggingface.co` | repository / model ID from a cited URL | software and model references |
| `arxiv.org` | arXiv ID | public PDF imports and full text of cited arXiv papers |

- **Citation trail requests.** Following a claim back sends the DOI, PMID or printed reference of a work that the *cited paper* credits to the same indexes (Europe PMC for its text). The claim and the manuscript text are not sent. At most 25 trails run automatically per audit; the rest wait for a click.
- **Observed network boundary.** The production DOCX audit found zero non-GET requests and no matches for its five contiguous seven-word body windows in URLs or request bodies. Bibliographic metadata is expected to reach public indexes. This fixture-based observation is not a universal privacy proof.
- **Free tiers only.** All indexes are used anonymously within their free limits. The optional OpenAlex and Semantic Scholar keys (Settings) are the user's own. They are stored in that browser's `localStorage` only and never leave it except to those two hosts. The repository and the built site contain no credentials.
- **Samples and live inputs are separate.** Recorded sample responses use an in-memory cache limited to that sample audit. A later upload in the same tab cannot use those recorded responses. Live inputs use public indexes and may reuse actual responses previously obtained in that browser's persistent cache.
- **Graceful degradation.** Every host has per-host concurrency limits, retries with backoff, honours `Retry-After`, and has a circuit breaker. If OpenAlex reports a spent daily allowance it is switched off for the session; nothing is ever paid for automatically. A reference whose indexes did not answer is reported as *unchecked* (never as fabricated) and can be re-checked with one click. Claim checking runs fully offline once the models are cached.
- **No GPU needed.** Inference runs on WebAssembly (multi-threaded when the page is cross-origin isolated, which a small service worker arranges). WebGPU is not required.

## Speed and the two modes

Start by uploading a file, pasting text or importing a public arXiv PDF. The **References** scope checks the bibliography first. **References + claims** also queues claim checks. After a reference audit, use **Check claim support** to compare the same manuscript with the source passages.

Measured with `app/scripts/mode-e2e.ts` on the *Attention Is All You Need* sample: 40 references, 56 claim checks. Setup: headless Chrome 157, Intel i7-12700H laptop (no GPU used), production build served locally. Times include downloading the models from the local server, but not over the internet. On a 50 Mbit/s line the 136 MB model download adds about 22 s once.

| Run | References done | First claim result | All 56 claims |
|---|---|---|---|
| Quick check, fresh profile | 3.4 s (no model requests) | 14.5 s after clicking *Check claim support* | 178 s after the click |
| Full audit, fresh profile (cold) | 3.4 s | 84 s | 261 s |
| Full audit, same profile (warm: models and cited full texts cached) | 2.2 s | | 136 s |

The sample replays recorded index responses (see above). A live paper's reference check depends on how fast the indexes respond: in blind test 1 (live, no cache, six papers at once against rate-limited free APIs) a paper took a median 101 s, from 24 s for 13 references to 16 minutes for 90 references under heavy Crossref throttling. References appear one by one as they are checked, so the first results show within seconds. With Chrome's CPU throttled 4×, a stand-in for a low-end laptop, 30 references took 98 s and 32 claim checks took 7.8 minutes. Claim checks run one after another on the CPU, at about 2.4 s each on this laptop when warm. The labels were identical in all three runs.

## Run locally

```bash
cd app
npm install
npm run dev        # http://localhost:5173
npm run build      # static site in app/dist, deployable to any static host
```

Deep links: `#sample-planted`, `#sample-neurips`, `#sample-attention`, `#arxiv-<id>`.

Optional free API keys for OpenAlex and Semantic Scholar (Settings) make large reference lists faster. BibWarden works without them.

### Training the claim verifier (optional)

```bash
cd ml
python -m venv .venv && .venv/Scripts/pip install torch --index-url https://download.pytorch.org/whl/cu126
.venv/Scripts/pip install transformers sentencepiece accelerate rank_bm25 scikit-learn "optimum[onnxruntime]"
python build_contexts.py          # retrieval contexts identical to the browser's
python train_verifier.py --model MoritzLaurer/DeBERTa-v3-base-mnli-fever-anli --k 5 --out runs/base
python export_onnx.py --run runs/base --out ../app/public/models/veracite-verifier
```

## Architecture

```
app/src/core      parse.ts (reference parser) · doc.ts (PDF lines → references, citances) · pdf.ts (pdf.js)
                  sources.ts (index adapters) · http.ts (per-host limits, backoff, cache) · verify.ts (alignment, verdicts)
                  bibtex.ts · bm25.ts · text.ts (fuzzy matching)
app/src/engine    session.ts (pipeline + store) · claims.ts (evidence retrieval + verification) · ml.worker.ts (transformers.js)
app/src/ui        Landing · Report · exports
app/scripts       bench-refs.ts · bench-hallmark.ts · build-seeds.ts
ml/               Citation-Integrity loader, retrieval experiments, verifier training, ONNX export
```

The browser and Node evaluations share the same TypeScript core. Historical frozen results measure the commits recorded with those runs; they do not automatically describe later parser changes.

## Data and licenses

Datasets include the Badalova & Mayr reference set, HALLMARK, Citation-Integrity and SciFact. The SciFact upstream license lists CC BY 4.0 for claims and evidence annotations and ODC-By 1.0 for corpus abstracts. Metadata comes from Crossref, DataCite, OpenAlex, Semantic Scholar, Europe PMC and INSPIRE-HEP. [SciFact license](https://github.com/allenai/scifact/blob/master/LICENSE.md) · [Bundled model, runtime and font notices](app/public/THIRD-PARTY-NOTICES.txt)

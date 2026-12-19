# BibWarden · Devpost submission text

Use the name and tagline in their fields. Include the trial instructions with the description once the updated build is live.

---

## Project name
BibWarden

## Tagline (≤ 200 characters)
Catch a claim that overstates its source. Trace the finding back to the study a review cites, then approve the edits you want in your Word draft.

## Try it
- **Live app:** https://cs113062273-bot.github.io/SLAY-HACKS/. No account, no install, no API key. Upload a PDF, Word, BibTeX, text or Markdown file, paste a reference list, or import an arXiv paper by ID.
- **Source:** https://github.com/cs113062273-bot/SLAY-HACKS
- Validated on desktop Chrome. The **References** scope checks the bibliography. **References + claims** also downloads 136 MB of models once and checks claim support on the device.
- Select **reduces** in the coffee example. Try **Preview correction**, then **Trace a citation**. The second example shows how a result reaches a manuscript through a review.
- Choose **Open the sample manuscript** to run the local verifier. The sample uses saved scholarly index responses and deliberately planted errors. On the coffee claim, choose **Try your wording**. Change the percentage and check the new sentence against the same passages. This experiment leaves the manuscript alone. Return to the claim and open **Review edits** to compare proposed and approved changes. Use **Export** to download the revised text.
- Or open **Import arXiv**, enter `1706.03762` and choose **References + claims**. A full audit of a long paper can take several minutes because free indexes are rate-limited.

---

## The problem

Our sample draft deliberately claims that coffee reduces mortality by 30% in all adults. The [cited paper](https://doi.org/10.1056/NEJMoa1112010) is real. The abstract describes an association in a cohort aged 50 to 71, and gives no single 30% reduction. Getting the DOI right still leaves three problems in one sentence.

Now consider a sentence that gets the finding right but cites a review. Reading the review gets you halfway there. Which study actually measured the result, and does its text support the same claim?

We built BibWarden for authors and reviewers who need to answer those questions before submitting a manuscript.

## The product

Drop in a paper (PDF, DOCX, BibTeX, pasted text or an arXiv ID). BibWarden checks it in the browser.

1. **Reads the document.** It parses two-column PDFs, finds the reference list and links recognized in-text citations (numeric, author–year or superscript) to their entries.
2. **Checks every reference against the scholarly record**: Crossref, OpenAlex, Semantic Scholar, DataCite and Europe PMC (INSPIRE-HEP for physics), plus GitHub and Hugging Face for software and models.
3. **Grades every flag by its evidence**:
   - **Confirmed error:** independent fields tie the record to the citation, and the wrong value is printed in it.
   - **Possible issue:** a record differs, but the difference could come from PDF reading or an index variant.
   - **Not located:** no index holds the work.

   The queue sorts by severity. A ready correction can open first so the author can inspect it.
4. **Separates "unverifiable" from "fabricated".** Websites, standards, software and old books that no index covers are labelled as unverifiable. A reference whose indexes did not answer stays *unchecked* and can be retried. Neither is counted as a fabrication.
5. **Checks claim support.** For each citing sentence, it finds the part of the sentence that each citation marker covers and splits compound assertions. It retrieves passages from the cited work and runs a local verifier on each part. The report shows the manuscript page, the passages the model read and links to the cited PDF pages. If only an abstract is open, you can attach your own PDF of the cited paper. BibWarden checks from its first pages that it is the cited work before using it.
6. **Proposes evidence-grounded corrections.** Take a sentence like "Drinking coffee reduces mortality by 30% in all adults [1]". BibWarden names what departs from the cited cohort study: causal wording for an observational design, "all adults" for adults aged 50 to 71, and a 30% the paper never prints. It then proposes "Drinking coffee is associated with lower mortality in adults aged 50 to 71 years [1]". A line ties each questioned phrase to the source passage that answers it. A phrase the source never states, like the 30%, is left hanging with a cross. Click a marked phrase to inspect the evidence for the edit. The verifier checks the revised wording again.
7. **Follows the citation back to the original.** A citation inside the supporting passage can point to an earlier study. BibWarden reads up to three of the credited works and verifies the claim against each. In the sample, "Intensive lifestyle counselling reduced the incidence of type 2 diabetes by 43% over a median follow-up of 7 years [8]" cites a review (Hu 2011). The review's passage credits the Finnish Diabetes Prevention Study (Lindström 2006), whose abstract reports the 43% reduction, so BibWarden offers to cite Lindström instead. The pane shows the two findings compared on direction, certainty, outcome and effect size, using the same alignment as claim repair. One click changes the sentence to cite [9] and adds Lindström 2006 to the reference list, as tracked changes in a Word upload. It is listed as an optional suggestion, not an error.
8. **Puts the edits back in context.** Switch between the original text, proposed edits and approved wording. Select a sentence to inspect the evidence in the margin, then accept the change or undo it. You can separately approve individual bibliography fixes and export a bibliography and an audit record (JSON or Markdown). A Word manuscript comes back as the same file with every approved sentence correction as a tracked change, so a co-author can accept or reject each one in Word.

## What's new

- **It follows a claim past the cited paper.** When that paper is only repeating an earlier study, BibWarden reads the works it credits for that passage and tells you whether the original says the same thing. The suggestion comes from the cited paper's own reference list, not from a search, and it is shown only when the original repeats every number and named entity of the claim. Experts call this an indirect citation; integrity offices call it misattribution. On 1,269 expert-labelled claims, none of its secondary citation suggestions involved a claim labelled inaccurate. It is quiet: 17 suggestions in train, 4 in held-out test, all optional ([method and evaluation](https://github.com/cs113062273-bot/SLAY-HACKS/blob/main/docs/CITATION_TRAIL.md), [market scan](https://github.com/cs113062273-bot/SLAY-HACKS/blob/main/research/MARKET_SCAN_DEC13.md)).
- **It proposes constrained edits.** Changes use deletions, phrases from the source and a small set of wording rules for negation, association and grammar. Every candidate is re-verified, and the smallest one that passes is shown. "Is this causal?" is judged from the study design: randomized methods vs association wording. When the source cannot support any version of the claim, BibWarden says so and offers nothing. On natural citations it is conservative. It rewrote none of 201 unsupported citations. On 93 expert-labelled misstatements it made one correction, which is only partly valid, and it made none on 124 accurate claims. On planted errors it fixed direction, causal overstatement, wrong population and overgeneralization ([method](https://github.com/cs113062273-bot/SLAY-HACKS/blob/main/docs/CLAIM_REPAIR.md)).
- **It cross-verifies field by field.** BibWarden aligns every candidate record back onto the raw reference string. The title, each author, year, venue and identifier must all point to *the same* work. This is what catches a hijacked DOI, swapped co-authors, a preprint cited as a journal paper, a near-miss title or a retracted work. It also recognizes when a difference is legitimate, such as an arXiv version's title or an online-first year.
- **Every flag carries its evidence grade.** A flag is never just "not found". The confirmed tier is reserved for cases where independent fields agree. On unseen papers this has not yet held up (eighth audit: 0 of 2 confirmed flags were real), so every tier stays visible and the evidence sentence explains each grade.
- **It checks claims scoped to their citation, on your laptop.** A sentence like "X does A [1], while Y does B [2]" is checked as two claims: A against [1] and B against [2]. A 102 MB fine-tuned DeBERTa verifier runs in WebAssembly in the tab. The manuscript text never leaves the device; only bibliographic metadata is sent to public indexes.
- **It works for anyone, at no cost.** The static site runs in a browser. Anyone can try the sample without registering or entering an API key.

## How we built it

- **Client-side only.** The app is a static React 19 + TypeScript site built with Vite. Browser and Node evaluations share the same TypeScript core.
- **PDF understanding.** pdf.js text runs are rebuilt into lines, with column-gutter detection, rotated-text filtering and running-header removal. Superscript citation numbers are recognized from type size and baseline. A reference parser handles numbered, author–year, Vancouver, Springer, AIP and economics styles, as well as DOIs broken across lines.
- **Resolution.** Lookups are tiered: identifiers and Crossref come first, and rate-limited indexes are used only when needed. Per-host concurrency, backoff, `Retry-After`, a circuit breaker and IndexedDB caching reduce repeated requests and handle rate limits.
- **Claim model.** We fine-tuned DeBERTa-v3-base (NLI) on Citation-Integrity and SciFact. During training, the number of evidence passages was randomized so that short abstracts do not break the model. We pruned the vocabulary (128k → 45k pieces) and quantized the weights to 4 bits, which kept dev accuracy unchanged. The model runs on ONNX Runtime WebAssembly, multi-threaded through a small cross-origin-isolation service worker.
- **Retrieval.** BM25 and e5-small-v2 embeddings are combined with reciprocal rank fusion. On Citation-Integrity dev this reaches R@5 .36, against .31 for the paper's BM25 + MonoT5. In a pre-registered comparison, sentence windows, neighbor expansion and simply reading more passages all did worse, so the simpler method stays.

## Responsible AI

- **The evidence stays visible.** The model can miss a mismatch. For example, it rated the planted population error as supported. Comparing the patient groups exposed the difference, so the interface directs the author to review it.
- **People decide.** The manuscript view separates the original, suggested and approved wording. Only approved edits enter the revised file. The correction log also records proposals for inspection.
- **Privacy is by design, and it has been audited.** A production audit found zero non-GET requests, and no request contained any of five sampled seven-word body passages. The audit's scope is documented in `VALIDATION.md`.
- **The evaluation is honest.** Rules were committed before each experiment. Frozen audits are never edited, later fixes are labelled as development results, and a model that failed its preset selection rule was withdrawn even though it looked better on dev.

## Evidence (all reproducible from the repository)

| Benchmark | BibWarden | Best comparison |
|---|---|---|
| 104 hand-verified references (Badalova & Mayr 2026) | **F1 .971**, 2 of 71 genuine references flagged | paper-preflight F1 .806 (7 of 71 flagged), run by us; best of the five checkers in the benchmark paper .644 |
| HALLMARK v1.2.3 test, 831 citations, held-out run at the eighth freeze | F1 .937, no LLM (earlier v1.2 run .959) | paper-preflight, run the same day on the same entries: .949, with fewer false alarms (1.9% vs 4.2%) |
| Eighth frozen PDF audit, 14 previously unseen papers | 772/778 bibliography entries recovered, 716/772 verified, 1 real error and 35 false alarms (4.5% of extracted references); 0/42 sampled misses, one more real error found afterwards by paper-preflight | paper-preflight on the same papers: 58–65% verified, 4.9–10.4 false alarms per 100 references read, 1 real error |
| Claim effect direction, 2,020 held-out assertions | Supported precision 76.8%; 331 of 335 Supported entailments kept | 69.5% from the same model and passages before the direction probe |
| Manuscript review with 50 references | Same publisher-confirmed correction, all 50 entries preserved, 8 actions | 52 actions checking record by record |

Eight frozen audits, each on 14 newly selected PDFs, track how the full pipeline behaves on papers nobody had looked at:

| Audit | Entries recovered | Verified | False alarms ÷ extracted |
|---|---:|---:|---:|
| 1 | n/a | 79.7% | 13.7% |
| 2 | n/a | 77.8% | 11.6% |
| 3 (Nov 21) | 964/969 | 81.1% | 10.2% |
| 4 (Dec 1) | 469/589 | 79.5% | 3.8% |
| 5 (Dec 2, stopped after 10 papers) | 503 extracted | 77.1% | 11.7% |
| 6 (Dec 4) | 783/786 | 90.2% | 3.3% |
| 7 (Dec 12) | 717/727 | 87.3% | 5.4% |
| 8 (Dec 13) | 772/778 | 92.7% | 4.5% |

The registered false-alarm target is 2%. No round has met it yet.

## Challenges we ran into

- **PDF layout changes what gets checked.** Each frozen audit exposed layouts that clean reference strings never exercise: titleless single-line entries, separately numbered supplementary lists, paired reference columns, DOIs wrapped across lines and superscript citations. Most remaining false alarms come from reading the reference out of the PDF, not from searching for it.
- **Free APIs fail in unexpected ways.** Crossref's throttle responses carry no CORS headers, so they look like network errors. OpenAlex's anonymous allowance is a daily dollar budget. A service-worker reload on first visit interrupted IndexedDB. Each is now handled, and an unanswered lookup is reported as *unchecked*, never as fabricated.
- **Fitting a 700 MB model into a browser tab.** Dynamic int8 quantization destroyed DeBERTa (macro-F1 .49 → .11), because it quantizes activations inside the disentangled attention. 4-bit weight-only quantization kept accuracy intact.
- **Being honest with ourselves.** A retrained verifier looked clearly better on our dev set (+.10 macro-F1, statistically significant) but failed our preset cross-field selection rule. We briefly shipped it and also scored the test split, where it was worse. We restored the model the original rule required and disclose the extra test exposure in the README.

## What we learned

Precision matters more than recall for a tool like this: one wrong accusation costs more trust than one missed typo. The hard part of citation checking is not search but deciding *when two records are the same work*, and before that, reading the reference correctly out of a PDF. For claim checking, giving the verifier more text did not help: it saw the right sentence more often but judged worse. A small dev set stops predicting held-out results sooner than you expect. Only a frozen test on papers nobody has looked at shows how the tool behaves for a stranger.

## What's next

- Claim repair beyond clinical prose: the departure patterns are tuned on medical and trial abstracts.
- Claim checks against full text for more publishers, through Europe PMC and Unpaywall.
- A reviewer mode that audits a batch of submissions and exports one table.
- A browser extension for Overleaf and Google Docs.

## Limitations (disclosed)

- Claim support is weakest on subtle misrepresentation ("not substantiated"), a class where GPT-4 also fails. That is why the interface never states that verdict.
- The eighth frozen audit recorded 4.5% false alarms (35 of 772 extracted references), above the 2% target, and only 1 of its 36 flags was a real error. Half the false alarms were works no index held or could be reached for (mostly bare arXiv numbers in one physics paper); the rest were PDF reading errors and 2026 papers accepted but not yet indexed as published. Both flags in the *confirmed* tier were false alarms, so that tier is not yet a reliable signal on unseen papers. Fixes made after an audit are measured only on development data until a new frozen audit runs.
- On HALLMARK v1.2.3, run side by side with paper-preflight (an open checker, also without a paid model), BibWarden scored lower: F1 .937 against .949, with 4.2% false positives against 1.9%. Thirty of its misses were entries left *unchecked* while Semantic Scholar and OpenAlex did not answer. On the eighth audit's papers BibWarden read and verified more references with fewer false alarms, and each tool found one real error the other missed. BibWarden's miss was an author list with the first author moved to last place: it flags a wrong first author only when a cited name is missing from the record.
- Separately numbered supplementary bibliographies are not included in the main-bibliography audit.
- Superscript citations are read only when the paper uses no other citation style and the numbers form a citation sequence. On development PDFs this added claim checks for 5 papers without changing others. It has not yet been tested on independent papers.
- Coverage depends on public indexes. Archival, regional and very old literature is often *unverifiable* and is reported that way. Free-tier rate limits slow long bibliographies.
- Training uses SciFact as auxiliary data. SciFact lists CC BY 4.0 for its annotations and ODC-By 1.0 for corpus abstracts. [Upstream license](https://github.com/allenai/scifact/blob/master/LICENSE.md)

## Built with
typescript, react, vite, pdf.js, onnxruntime-web, transformers.js, webassembly, deberta-v3, e5-small-v2, pytorch, hugging-face, crossref, openalex, semantic-scholar, datacite, europe-pmc, github-pages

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

## Evidence

| What we measured | BibWarden | Comparison |
|---|---|---|
| 104 hand-verified references (Badalova & Mayr 2026) | **F1 .971** | best of five published checkers .644; paper-preflight .806 (run by us) |
| 831 held-out citations (HALLMARK v1.2.3) | F1 .937, no LLM | paper-preflight .949 on the same entries |
| 14 unseen PDFs, frozen before opening | 772 of 778 entries read, 93% verified | paper-preflight on the same papers: 58–65% verified |

Every number is reproducible from the repository. Method, all eight frozen audits and per-flag reviews: [EVALUATION.md](https://github.com/cs113062273-bot/SLAY-HACKS/blob/main/docs/EVALUATION.md).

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

## Limitations

- False alarms on unseen PDFs are 4.5% of references, above our 2% target. Most come from reading references out of PDF layouts and from works no free index holds. An unanswered lookup is shown as *unchecked*, never as fabricated.
- Claim repair is conservative on natural citations. It rewrites a claim only when the cited text supports a specific edit, and it is tuned on clinical and trial abstracts.
- Claim checks read the abstract unless open full text is available. You can attach your own PDF of the cited paper.
- Coverage depends on public indexes, and free rate limits slow long bibliographies. Training uses SciFact (CC BY 4.0 / ODC-By 1.0) and Citation-Integrity.

## Built with
typescript, react, vite, pdf.js, onnxruntime-web, transformers.js, webassembly, deberta-v3, e5-small-v2, pytorch, hugging-face, crossref, openalex, semantic-scholar, datacite, europe-pmc, github-pages

# Production acceptance evidence

## Production acceptance (December 19, deployed `ec89c2a`)

Second release of the day (decision-first claim detail, threads behind text, claim-check invitation). Served bundle `index-B5_EOK0v.js` matches the local build. One run, exit 0, cross-origin isolated, no site 4xx or page errors: all three samples, exports, claim upgrade (56 tasks, 217 s), PDF 50 refs (47 verified, 3 flagged), DOCX, BibTeX, pasted text and arXiv 1706.03762 (40 verified). Privacy audit with claim checks passed: only GET requests, 0 of 5 body-text windows observed. `data/production-e2e-dec19b.json`, `data/production-privacy-dec19b.json`.

## Production acceptance (December 19, deployed `f18e59d`)

Actions run 50429968959 built and deployed; the served bundle `index-DO7IkMgR.js` matches the local build. Desktop Chrome, fresh profile, cross-origin isolated, no site 4xx or page errors.

| Check | Result |
|---|---|
| Samples | planted list 12 refs in 23 s (3 fabricated, 1 retracted, 1 wrong ID, 2 metadata); NeurIPS 65 refs in 38 s; Attention 40 refs in 11 s, then claim upgrade done in 236 s (56 claim tasks) |
| Exports | JSON, Markdown and BibTeX downloaded |
| Inputs, no sample seed | PDF 50 refs (47 verified, 3 flagged) in 113 s; DOCX 3; BibTeX 3 (verified, wrong ID, fabricated); pasted text 2; arXiv 1706.03762 40 refs, all verified |
| Claims sample | landing, claim repair with evidence threads, wording check, citation trail, direct citation and manuscript review captured from production |
| Privacy (DOCX, References + claims) | passed: references and 2 claims done, only GET requests, 0 of 5 body-text windows observed in any request |

`data/production-e2e-dec19.json`, `production-e2e-dec19-pdf.json` (the first PDF case failed because the local fixture was missing; restored from arXiv and rerun), `production-privacy-dec19.json`. The privacy script now selects **References + claims** before upload, since quick mode became the default. Timings are observations under concurrent runs, not benchmarks.

## Production acceptance (December 13, deployed `90aa98b`)

The served bundle is `index-DMied_He.js`, built from application source `e45e937`. Later commits change only docs and test scripts. The anonymous OpenAlex allowance was spent for the day, so live lookups ran without OpenAlex.

| Check | Result |
|---|---|
| Every user path (`app/scripts/live-e2e.ts`, fresh Chrome profile; [log](../data/production-live-e2e-90aa98b.txt)) | Exit 0. crossOriginIsolated true, no HTTP 4xx, no page errors. Planted sample: 12 references (5 verified, 1 wrong ID, 2 wrong details, 3 fabricated, 1 retracted) and three non-empty exports. NeurIPS sample 65 references; Attention 40/40 verified or minor. Claim upgrade finished all 56 checks in 212 s: 15 supported, 1 needs review, 21 inconclusive, 14 mentions, 5 without source text. PDF 50 references in 75 s; DOCX 3 in 23 s; BibTeX 3 (verified, wrong ID, fabricated) in 40 s; pasted text 2 in 55 s; arXiv ID 40 in 109 s |
| Word round trip (`app/scripts/docx-e2e.ts`) | 9 live runs, 5 of them with a forced Europe PMC 500. All 9 approved 4 corrections and returned a Word file with tracked changes. 8 of 9 also offered and applied the Lindström 2006 citation; one trail ended unresolved (see [CITATION_TRAIL.md](../docs/CITATION_TRAIL.md)) |
| Claim repair (`app/scripts/repair-e2e.ts`) | Claims sample: 4/4 planted errors repaired, the same as the local build |
| Gallery | `submission/shots/1-8` retaken from the deployed site |

The first `live-e2e` run that day exited 1, but the cause was the test, not the site. The test read crossOriginIsolated at a fixed 3 s after the first visit, before the service worker's one reload. It also clicked a "Check claim support" button, which the December 12 workspace shows only in an empty Claims tab, so the claim upgrade never started; the old exit code did not count that. A separate probe found isolation true after the reload, and the visible "Check 63 citing sentences" button finished all 56 checks in 195 s. The test now waits up to 15 s for isolation, clicks the current button, and fails if the claim upgrade does not finish. Claim counts differ slightly between runs (for example 16 or 14 mentions) because the cited papers' text is fetched live; the reference results come from recorded responses and were identical.

## Attached source PDF, claim scope and identity (December 12, local build)

`app/scripts/claim-scope-e2e.ts` drives the NeurIPS sample in headless Chrome against the local preview, with every request outside the page, arXiv PDFs, blob: and data: answered locally.

| Check | Result |
|---|---|
| Claim scope | "… [1], while … [2]": citation [1] is checked only on the clause it covers (Supported, basis whole sentence part) |
| Wrong source PDF (BERT for arXiv 2406.02543) | Blocked with an identity warning; nothing attached until the user overrides |
| Right source PDF | Identity confirmed (title, first author, year); claims rechecked on it, labelled "your PDF" |
| Privacy of the attached PDF | 0 outgoing requests after the two uploads (7,639 words read locally); 0 non-GET requests; 0 matches for five 7-word windows of its text |
| Page errors | none |

This is a bounded observation of one session, not a proof. The attached PDF is read by pdf.js in the page, shown through a blob: URL and never cached in IndexedDB. Exports drop blob: URLs.

## December 12 candidate acceptance

The production build of `054ec1d` passed locally. Fresh headless Chrome used public citations and manuscripts through the ordinary file, paste and arXiv entry points. The app made no requests for recorded index responses in these checks.

| Check | Observed result |
|---|---|
| BibTeX | One real DOI verified and all three export formats opened. The unchanged BibTeX export preserved its original text. |
| Pasted bibliography | One reference verified and one actual wrong DOI flagged. The cited identifier led to a different publication. |
| arXiv and PDF upload | The same 23 references and 17 citing sentences from both inputs on 2612.02343v1. All 23 references verified with or without minor differences in this run. |
| DOCX and local model | One reference verified. Full scope completed one claim against five passages from the cited work's OpenAlex abstract (`kind: abstract` in the production record). |
| Scoped privacy | Zero non-GET requests or detected manuscript-body text across nine contiguous seven-word windows in the DOCX check. No page or same-origin asset errors in the run. |

The parser development corpus retained 1,833 of 1,839 capped entries across 37 unique PDFs. Accuracy and coverage on independent papers are reported with their own protocols. [Evaluation](../docs/EVALUATION.md)

GitHub Pages deployed `5d5a96d`, whose application source is the frozen `054ec1d` candidate. A fresh headless Chrome run on the public URL passed the same five inputs, all three exports and the automatic browser model check. The DOCX's one claim received Supported against five passages from the cited work's OpenAlex abstract; no full text was used in this run. Nine body-text windows were checked, with zero observed leaks, non-GET requests, browser page errors or failed same-origin assets. [Pages workflow](https://github.com/cs113062273-bot/SLAY-HACKS/actions/runs/48917048501) · [Production observations](../data/production-dec12.json)

## Desktop acceptance of the latest claim evidence workspace

On December 2, 2026, fresh Chrome sessions at 1440 × 1000 opened the deployed `c5a6c87` application. The homepage opened the recorded identifier mismatch in the review workspace, which showed the manuscript reference and the resolved publication side by side. The cited arXiv link opened its public record. [Homepage](shots/desktop-homepage.png), [Review workspace](shots/desktop-review-workspace.png), [Open arXiv record](https://arxiv.org/abs/2107.13586)

For the claim screen, the pasted sentence came from Evidence Inference 2.0 validation prompt 3289. The article's bibliographic record and full JATS file were replayed locally while the deployed application performed browser retrieval and inference. On the same five passages, the displayed support scores were 88% as written and 97% for the opposite direction, with an Inconclusive verdict. The evidence rendered with decoded XML characters, and the Open full text link resolved to the readable PubMed Central article. The screenshots record a selected workflow example. [Effect-direction review](shots/desktop-effect-direction.png), [Article in PubMed Central](https://pmc.ncbi.nlm.nih.gov/articles/PMC3427491/), [Pages deployment](https://github.com/cs113062273-bot/SLAY-HACKS/actions/runs/46881743445)

The review screenshots were refreshed on the build with the final display refinements. **References verified** uses the full bibliography as its denominator. The claim header identifies the probability bar as **Original model scores**. The single-claim example hides **Check remaining claims** because the batch planner has zero remaining eligible tasks. Its scores, verdict and five passages matched the previous capture.

## Evidence-first review workspace (December 2, local build)

The 1440 px desktop check opened the recorded arXiv mismatch directly from the homepage and confirmed both publication titles and the identifier link. Marking the issue reviewed advanced the queue. The review export retained all 12 entries in the example. A separate browser fixture confirmed that an uploaded-format BibTeX entry kept its key and notes, with only the explicitly approved year replaced. JSON includes replay status, unfinished references and claim scheduling state.

The local claim workflow still opened the manuscript page and all five source passages and preserved them in JSON. Focused regressions cover the 400-task cap, retraction handling, and comparison of percentages and study counts in retrieved passages. The reported-value view displays aligned statements and their evidence links. Claim-model verdicts and thresholds use the existing verifier.

## Claim evidence provenance (December 1, local production build)

The browser test replays the bundled Attention index snapshot and serves local copies of both public PDFs. Other external requests receive a local 404. The selected claim starts on manuscript page 2. ONNX inference reads five passages, starting on cited-work pages 8, 1, 7, 1 and 1. The p.7 passage continues on p.8. The report links to all five starting pages, and the JSON export preserves the exact passages and page numbers. An uploaded manuscript opens from a browser-local URL, which is released on reset. The test also checks that an unverified manuscript arXiv ID cannot supply evidence for a different matched record.

Reproduce with `npx tsx scripts/claim-provenance-e2e.ts <1706.03762.pdf> <1503.08895.pdf>` from `app/` against the production preview. This is a workflow check for one real claim. [Manuscript, page 2](https://arxiv.org/pdf/1706.03762#page=2), [cited work, page 8](https://arxiv.org/pdf/1503.08895#page=8)

November 20, 2026. Site: https://cs113062273-bot.github.io/SLAY-HACKS/

Source/protocol freeze: `497cb22`. [Pages workflow](https://github.com/cs113062273-bot/SLAY-HACKS/actions/runs/44759629091): application TypeScript check, production build and deployment succeeded. HTTP 200 verified. At 1500×1000, the production landing page has no horizontal overflow and crossOriginIsolated is true; screenshot `shots/1-landing.png`.

Product correction `07f4f4a` isolates recorded sample responses from subsequent live audits and clears optional state on reset. [Its build and deployment](https://github.com/cs113062273-bot/SLAY-HACKS/actions/runs/44762286020) succeeded. The focused sample→same-reference live-input regression passed locally and on production: 40 sample references, followed by one live reference verified through three new Crossref/DataCite requests, with no replay label. Its first local attempt caught the stale replay label and failed; that reset bug was fixed. Production exited successfully with no stderr (`data/sample-isolation-production.json`). The reference core is unchanged from `497cb22`, which remains the selection freeze; the pre-run amendment below records the separate audit freeze. The first comprehensive production run began before this cache correction, so the five inputs have also passed on the final version without loading a sample snapshot.

| Check | Evidence / status |
|---|---|
| Zenodo reference benchmark | Amended core F1 .971; `data/reg_zenodo_preblind.txt` |
| HALLMARK dev, 310 references | Amended core F1 .986, FPR 0; `data/reg_hallmark_preblind.txt` |
| Parser development corpus | 37 unique papers, 1833/1839 (99.7%) count completeness, zero total extraction failures; `data/parser_dev/preblind-eval.txt` |
| Spent blind parser regression | Set1 693/706, set2 477/479; capped counts, several approximate denominators; `data/*/parser-regression.json` |
| Current verification regression on spent sets | Completed: set1 729 refs / 27 flags, 74/87 old false alarms removed, 4/4 old real retained; set2 583 refs / 34 flags, 42/54 old false removed, 7/7 old real retained. Nine and thirteen new flags remain unjudged. `data/*/recheck-preblind.txt`; development regression, not current precision |
| Production samples, five input types, exports, claim upgrade | Passed (exit 0): samples 12/65/40 refs, inputs PDF 50 / DOCX 3 / BibTeX 3 / text 2 / arXiv 40; all 56 claim tasks finished; three nonempty exports, no site asset or page errors; `data/production-e2e.json` |
| Final five inputs without sample snapshots | Passed on `07f4f4a`, exit 0: PDF 50 / DOCX 3 / BibTeX 3 / text 2 / arXiv 40 refs; COI true, no site asset/page errors; `data/production-inputs-final.json` |
| Sample cache isolation in the same tab | Passed on production: 3 live index requests after a 40-ref sample; `data/sample-isolation-production.json` |
| Production privacy audit | Final `07f4f4a` passed: DOCX 3 refs, 2 claim tasks (1 supported, 1 no source), 5 contiguous seven-word windows; zero non-GET requests or observed leaks, exit 0; `data/production-privacy-final.json` |
| Independent round 3 | Ran once at freeze `3e47ac9` (empty cache, browser settings, 50 min). 14/14 PDFs extracted; 964/969 entries (99.5%), no excess entries; 81.1% verified; flags 101 = 1 real, 2 uncertain, 98 false (10.2% of references; median paper 3.7%); 0/42 sampled misses; field accuracy on 70 sampled references: segmentation 98.6%, title 86.2%, authors 88.6%, year 100%, venue 91.0%, identifiers 67.9%; median 208 s per paper. Every flag reviewed with a source URL. `data/blind3/summary.json`, `reviews.json`, `docs/EVALUATION.md`. ≤2% false-alarm target **not met**. |

The dev corpus originally had 38 files, including one arXiv paper twice under different categories. Deduplicated counts above replace the earlier 1890/1896 headline. Missing-field/debris rates are health heuristics, not manually judged accuracy.

The earlier privacy script checked non-overlapping windows after dropping short words. The production audit now checks contiguous seven-word windows with one-word stride, reports how many it checked and fails on a detected leak or incomplete/empty audit. This is a bounded network-observation test, not a universal proof of privacy. The first DOCX run verified two references and left one unchecked while indexes were limited; references finished in 38 seconds, both claims in 364 seconds. On final `07f4f4a`, references took 41 seconds and claim tasks 193 seconds, with one source unavailable. These ran alongside other acceptance work and are not standalone speed benchmarks.

Historical independent evidence remains frozen sets 1 and 2: false alarms 13.7% and 11.6% of all extracted references, with 79.7% and 77.8% verified coverage. Set 1 was originally reported as 5 real / 86 false; visual re-review of the original PDF corrected one extraction-induced author flag to false (4 real / 87 false). The original run is unchanged; the evidence and overlay are in `data/blind/REVIEW_CORRECTIONS.md`. These sets informed fixes and cannot validate the current parser independently. The third run must retain failed extractions, report abstentions and include manual field/miss/flag review before judging the ≤2% target.

A 95/100 readiness claim is not supported while the independent audit and its manual reviews are unfinished. Production acceptance passed within the scopes above. No video has been recorded and no Devpost submission has been made.

The readiness assessment follows the [official rules' rubric](https://slayy-hacks.devpost.com/rules): innovation is supported by field-level checks plus local claim triage; implementation by shared benchmarked code and deployed browser inference; practical value by working inputs, corrections and exports; responsible AI by evidence, abstention and network observation; UX by the inspected desktop layout and completed workflows. The remaining decisive gaps are independent current false-alarm/coverage/field accuracy, API-limited coverage and cold full-audit latency. These prevent a defensible championship-readiness score of 95 rather than being silently assigned full points.

Production timings from that run: planted sample 4s, NeurIPS sample 37s, Attention sample 72s, Attention claim upgrade 687s. Live inputs took PDF 180s, DOCX 41s, BibTeX 40s, pasted text 40s, arXiv 192s. They include real network delays and ran alongside development/acceptance jobs; they are observations, not an isolated speed benchmark. The 3.4s local Attention measurement is a different, recorded-response condition and must not be used as live-paper latency. Limited indexes left some real-input references unchecked (6/50 PDF, 7/40 arXiv); a completed workflow does not imply full verification coverage.

## November 21 pre-run amendment

One bounded pass on spent/dev data fixes AAS author-year segmentation, comma-separated journal tails, date-only venues, and title-tail venue recovery with explicit raw-reference evidence. An exact-span fast path preserves fuzzy-search output in 24 regression cases; eight date/year assertions and three positive/negative venue assertions pass without network requests. Models, thresholds and abstention policy are unchanged. Zenodo, HALLMARK dev, the 37-paper corpus and both spent verification regressions passed; historical held-out benchmark tests were not rerun. Selection at 497cb22 is preserved; the manifest records separate audit commit `3e47ac9dedfaa3d90e981f16437e29928b99c8d7` before the third run. The final application typecheck/build passed (`data/build-preblind.txt`). A clean detached snapshot waits for the free allowance (Nov21 00:46 Taipei: HTTP429, remaining USD0, reset26027 seconds, about08:00); no third outcome exists yet.

## Amended production acceptance (November 21)

[Build and deployment](https://github.com/cs113062273-bot/SLAY-HACKS/actions/runs/44776807750) succeeded for main 9b345e7, whose application source is the audit freeze 3e47ac9. The served HTML referenced expected bundle index-BwFacMSf.js before the fresh-profile run. `data/production-inputs-amended.json` passed (exit0, empty stderr): crossOriginIsolated true, no site HTTP errors or page errors, all five live inputs finished without loading recorded samples.

| Input | Extracted refs | Verified + minor | Flags | Unchecked | Seconds |
|---|---:|---:|---:|---:|---:|
| PDF (ResNet development control) | 50 | 46 | 3 | 1 | 157 |
| DOCX fixture | 3 | 2 | 0 | 1 | 39 |
| BibTeX fixture with planted errors | 3 | 1 | 2 | 0 | 40 |
| Pasted text fixture | 2 | 1 | 0 | 1 | 41 |
| arXiv (Attention development control) | 40 | 38 | 0 | 2 | 121 |

These are observed live timings and functional completion, not a quality benchmark. The three PDF flags have not been adjudicated in this smoke test; prior runs' flags/coverage differ with index responses. This test does not establish their precision. The model and sample-cache routing were unchanged by the bounded amendment; full claim/export/isolation/privacy acceptance remains explicitly attributed to 07f4f4a above rather than relabelled as a new test.

## Post-blind-3 fixes and production acceptance (November 22)

Source `ed205f7` (two bounded passes after the third blind set: `7356413` and `ed205f7`). `npm run build` passed; [build and deployment](https://github.com/cs113062273-bot/SLAY-HACKS/actions/runs/44931030568) succeeded and the served bundle `index-CtHDlSAf.js` matched the local build.

**Regression method.** Live regressions of `7356413` ran while OpenAlex's free allowance was spent and Semantic Scholar returned HTTP 429: Zenodo fell to F1 .780, and all ten misses were *unchecked* (`data/reg_zenodo_postblind3.txt`). The benchmarks and spent sets were therefore re-run with `VERACITE_REPLAY`, which answers every lookup from responses recorded in earlier runs, makes no network request, and counts an unrecorded lookup as a failed source for that reference. A judged false alarm counts as fixed only when the reference now matches a record (*verified* or *minor*).

| Check | `7356413` | `ed205f7` | Output |
|---|---|---|---|
| Zenodo, 104 references | F1 .971 (unchanged) | F1 .971 | `data/reg_zenodo_replay*.txt` |
| HALLMARK dev, 310 | DR .971, FPR 0, F1 .986 (unchanged) | same | `data/reg_hallmark_replay*.txt` |
| Spent set 1 (729 refs) | 69/87 judged false alarms matched, 4/4 real kept, 32 flags | same | `data/blind/recheck-replay*.txt` |
| Spent set 2 (583 refs) | 36/54 matched, 7/7 real kept, 39 flags | same | `data/blind2/recheck-replay*.txt` |
| Spent set 3 (964 refs) | 47/98 matched, 1/1 real kept, 57 flags | 55/98 matched, 1/1 real kept, **43 flags** (frozen run 101) | `data/blind3/recheck-replay*.txt` |

The six `ed205f7` rules were also checked for collateral effects on all 6,096 references in the 119 local PDFs: the new report and software types matched exactly six references, all correct (five CERN/LHCb reports, one archived GitHub release). These are development results on data used to design the rules, not independent precision.

**Production E2E on `ed205f7`** (`data/production-live-e2e-ed205f7.txt`, exit 0, empty stderr): crossOriginIsolated true, no HTTP 4xx or page errors. Samples: planted 12 refs (5 verified, 1 wrong ID, 2 wrong details, 3 fabricated, 1 retracted), NeurIPS 65, Attention 40/40 verified or minor; three non-empty exports; claim upgrade finished all 56 tasks (15 supported, 1 needs review, 20 inconclusive, 16 mentions, 4 without source text). Live inputs: PDF 50 refs (44 verified/minor, 2 flags, 1 not indexed, 3 unchecked) 170 s; DOCX 3 refs 33 s; BibTeX 3 (verified / wrong ID / fabricated) 40 s; pasted text 2 21 s; arXiv 40 (32 verified/minor, 8 unchecked) 104 s. The run overlapped a live regression from the same machine while OpenAlex's allowance was spent, which explains the unchecked references; they are functional results, not coverage or speed benchmarks.

**Final source `ad06636`** adds `3e6fa6e` (a Semantic Scholar + OpenAlex outage gives *unchecked* even for a reference with a DOI; GitHub and Hugging Face no longer count as answering for a paper) and numbered institutional reports. [Deployment](https://github.com/cs113062273-bot/SLAY-HACKS/actions/runs/44933344609) succeeded, served bundle `index-ot5B0DPq.js` = local build. Replay: Zenodo F1 .971, HALLMARK dev F1 .986 / FPR 0 (unchanged). Spent sets: set 1 68/87 judged false alarms matched, 4/4 real kept, 29 flags; set 2 36/54, 7/7, 34 flags. Set 3, final code replayed over responses including one live pass for previously unrecorded lookups: 62/98 matched, 1/1 real and 2/2 uncertain kept, 45 flags (frozen 101), about 4.4% false alarms; development only (`data/blind3/recheck-filled-ad06636.txt`). Production E2E (`data/production-live-e2e-ad06636.txt`, exit 0, empty stderr, COI true, no HTTP 4xx or page errors): samples 12 / 65 / 40 refs with the same verdicts as before; three exports; all 56 claim tasks; PDF 50 refs (46 verified/minor, 3 flags, 1 unchecked) 184 s; DOCX 3 (2 verified, 1 unchecked) 41 s; BibTeX 3 (verified / wrong ID / fabricated) 40 s; pasted text 2 (1 verified, 1 unchecked, previously shown as *not found* while indexes were throttled) 41 s; arXiv 40/40 verified or minor 140 s.

# BibWarden evaluation on real papers

The public benchmarks in the README supply clean reference strings and were used, at least in part, during development. This page records what happens on real PDFs that nobody had looked at. Each round selects 14 new papers by a rule committed before any paper is opened, runs once at a frozen commit, and has every flag judged by hand against the citing PDF and the primary record. Frozen outputs are never edited. Later fixes are measured separately and labelled as development results.

| Frozen audit | Commit | Main-bibliography entries recovered | Verified coverage | Real errors / uncertain / false alarms | False alarms ÷ extracted references | Sampled misses |
|---|---|---:|---:|---|---:|---:|
| **8** (Dec 13) | `6b9e7b2` | **772/778 (99.2%)** | 92.7% | 1 / 0 / 35 | 4.53% | 0/42 |
| 7 (Dec 12) | `054ec1d` | 717/727 (98.6%) | 87.3% | 5 / 1 / 39 | 5.44% | 0/42 |
| 6 (Dec 4) | `0fd0b96` | 783/786 (99.6%) | 90.2% | 5 / 1 / 26 | 3.32% | 1/42 |
| 5 (Dec 2, stopped after 10 papers) | see protocol | 503 extracted | 77.1% | 3 / 3 / 59 | 11.7% | n/a |
| 4 (Dec 1) | `5155430` | 469/589 (79.6%) | 79.5% | 7 / 0 / 18 | 3.84% | 0/39 |
| 3 (Nov 21) | `3e47ac9` | 964/969 (99.5%) | 81.1% | 1 / 2 / 98 | 10.2% | 0/42 |
| 2 | `61f1844` | n/a | 77.8% | 7 / 2 / 54 | 11.6% | 0/41 |
| 1 | `15daf9d` | n/a | 79.7% | 4 / 1 / 87 | 13.7% | 0/42 |

Finding the bibliography entries is no longer the bottleneck: the last three rounds recovered 98.6% to 99.6% of main-bibliography entries, and the eighth round passed both its recall and its 90% coverage target. Field splitting improved in the eighth round's 70-reference sample (segmentation and year 100%, authors 95.7%, identifiers 94.6%, venue 91.2%, title 89.3%, against 58.8% venue and 79.7% title in the seventh). The false-alarm share has stayed between 3.3% and 5.4% in the four latest completed rounds, and the registered 2% target has **not** been met in any round. The remaining false alarms come from reading a reference out of a PDF and from works the indexes do not hold yet, not from finding the cited work.

## Evidence tiers on the reviewed flags (development, December 12)

Each flag is graded **confirmed error**, **possible issue** or **not located** (definitions in the README and `data/blind8/PROTOCOL.md`). `app/scripts/tier-eval.ts` re-verified the 268 manually judged flags from audits 3–7 offline, using recorded responses. Rows give the original human judgement; columns give the current outcome.

| Judgement | Confirmed | Possible | Not located | No longer flagged | Unchecked in replay |
|---|---:|---:|---:|---:|---:|
| Real error (21) | 15 | 5 | 0 | 1 | 0 |
| False alarm (240) | 0 | 25 | 1 | 200 | 14 |
| Uncertain (7) | 0 | 3 | 1 | 3 | 0 |

**Two views, reported separately:**

| | All alerts (any tier) | Confirmed tier only |
|---|---|---|
| Real errors still alerted | 20/21 (95.2%) | 15/21 (71.4%) |
| Known false alarms still alerted | 26/240 (10.8%), with 14 not rechecked | 0/240 |
| Precision among these flags | 20/50 (40.0%) | 15/15 |

- These are rates within a set made only of earlier flags, so they are not field rates per 100 references. They show what the current rules do to the errors and false alarms seen so far.
- The independent targets in `data/blind8/PROTOCOL.md` are scored separately on unseen papers:
  - all-alert false alarms ≤2% of verified references and precision ≥80%;
  - confirmed-tier false alarms ≤1% and precision ≥80%.
  Reclassifying a flag does not change the all-alert figures.

**Replay gaps closed.** The first replay left 31 rows unchecked and 2 real errors no longer flagged. The audits ran in a browser, so their index responses were never recorded. The 31 rows and the 5 affected real errors were looked up again live (OpenAlex quota exhausted, other sources live):

- Four of the five real errors came back with their original flags. Three are now confirmed and one is possible.
- One real error is a known miss of the current rules. math.DS 2611.26566 #14 cites a 2016 journal article with its 2014 arXiv year. Semantic Scholar now dates that article's DOI record 2014, and the rules accept a year that matches any version of the same work. Tightening that would flag the many correct citations of a preprint year, so it is left as a miss.
- Twelve false alarms remained unchecked (fourteen after the second round below), mostly astronomy and physics references that need OpenAlex. They will be rechecked after the eighth audit.

**Rule corrections after the first replay:**
- A dissertation's second listed name is usually its supervisor, so an author omission on a thesis is no longer confirmed. This moved one uncertain case (PLOS ONE 0360927 #56) from confirmed to possible.
- Four false alarms were confirmed before the earlier corrections: a labelled dataset, a companion DOI, two interleaved references and an online-first year.

**Second correction round (December 12, evening).** Four generic rules were added after the table above was first computed:
- If Semantic Scholar or OpenAlex fails to answer, the reference stays retryable (*unchecked*) instead of *not found*.
- A cited surname that cannot be a person's name (parser debris such as "dL", "JJ" or "Centre") is no longer counted as an author error, and a Russian initial such as "Yu." is not read as a surname.
- An arXiv record that carries the cited title makes a title difference from the published version minor.
- Another record of the same DOI that carries the cited year (online-first) makes the year minor.

Four false alarms dropped out and all 21 real errors kept their tiers. Two more false alarms (both *not located* before) are now *unchecked* because the replay has no recorded OpenAlex response for them; they are not counted as fixed. On the Zenodo and HALLMARK development replays, the last three rules change nothing (F1 .971 and .983, no flags on 100 valid HALLMARK entries). The outage rule moves every reference whose OpenAlex lookup was never recorded to *unchecked*, so replay scores with it are lower (Zenodo .906, four such references; HALLMARK dev .926). That reflects missing recordings, not live behaviour.

The tier rules were written and corrected on these flags, so 15/15 confirmed precision is a development figure, not an estimate. **On unseen papers it did not hold:** in the eighth audit both confirmed flags were false alarms and the one real error was graded possible (below).

## Eighth independent PDF audit (December 13, 2026 Taiwan time)

The one-shot run at `6b9e7b2eef3fbb6c39efd81bf7111fc416baf22b` processed all 14 newly selected PDFs in 24 minutes 51 seconds from an empty cache, with no API keys. The anonymous OpenAlex gate saw 0.0999 USD of free allowance and zero prepaid balance. Every flag was judged against the citing PDF and a primary record **with its evidence tier hidden**; tiers were revealed only after all 36 judgements were recorded. All 70 field samples, 42 sampled verified references and each paper's bibliography scope were reviewed as before. [Protocol](../data/blind8/PROTOCOL.md) · [Selection](../data/blind8/manifest.json) · [Allowance log](../data/blind8/allowance.jsonl) · [Raw run](../data/blind8/results.json) · [Summary](../data/blind8/summary.json) · [Adjudications](../data/blind8/reviews.json) · [Scope review](../data/blind8/scope_review.json)

| Registered measure | Result | Target | |
|---|---|---|---|
| Papers processed | 14/14 | 14 | passed |
| Main-bibliography identity recall | 772/778 (99.23%) | ≥98% | passed |
| Verified coverage among extracted references | 716/772 (92.75%) | ≥90% | passed |
| All flags: false alarms among extracted references | 35/772 (4.53%) | ≤2% | failed |
| All flags: precision | 1/36 (2.78%) | ≥80% | failed |
| Confirmed tier: precision | 0/2 | ≥80% | failed |
| Confirmed tier: false alarms among extracted references | 2/772 (0.26%) | ≤1% | passed |
| Confirmed tier: share of real errors | 0/1 | reported | |

| Tier (revealed after judging) | Real error | False alarm |
|---|---:|---:|
| Confirmed | 0 | 2 |
| Possible | 1 | 15 |
| Not located | 0 | 18 |

The audit failed overall. This round's papers contained only one real citation error among 772 references, so precision is dominated by false alarms. The real error (physics.chem-ph 2612.17340 #7) prints the title of Van Noorden's 2014 Nature feature, *The top 100 papers*, with the volume, page and year of his 2025 article, *These are the most-cited research papers of all time*; the alert compared it with the 2014 record and described it as an author and year problem.

Where the 35 false alarms came from:
- **Not located (18).** Twelve are in one physics paper whose titleless entries give only a bare arXiv number (for example `(2025), 2510.13783`), which the parser does not read as an identifier, while Semantic Scholar was throttled; every one of those arXiv records names the cited authors. Four are works no scholarly index holds (a blog post, an online book, a 1995 newsletter, a JEDEC standard), one is an Oberwolfach report abstract and one is a ditto block of three papers read as a single entry.
- **Possible (15).** Author boundaries and name order (a given name read as an author, Chinese name order, a DataCite record with given names in the family field, a Crossref record that lists the session discussant, ditto authors), a venue read from an author's given name (Chi Chen → CHI), a publisher read into a book title, a private communication, two titleless entries whose correct DOI or arXiv record was judged a different work, and two 2026 papers whose ICML and NeurIPS acceptance the indexes did not yet hold.
- **Confirmed (2).** A row in which four numbered entries were merged, so entry 9's year was compared with entry 6, and Spglib cited as its 2018 arXiv version 1, which had two authors; the current version lists three.

The field audit measured 70/70 segmentation, 50/56 title, 67/70 authors, 70/70 year, 62/68 venue and 35/37 identifiers among applicable samples. The six missing entries are two papers in an astronomy ditto block, three numbered entries merged into a neighbour in a computational-geometry paper, and one entry absent from a numbered physics list. Median processing time was 113 seconds per PDF (range 10–229). Crossref, Semantic Scholar and OpenAlex returned 1,007, 262 and 67 HTTP 429 responses, including retries.

### Comparator run on the same papers (December 14)

As registered, paper-preflight 1.0.0 then checked the 14 papers, from each arXiv paper's LaTeX source and from all 14 PDFs, with an empty cache and no email or keys. Its 108 flagged references were judged with the same rubric; advice that the rubric does not count as an error (published preprints, identifiers written so that links break) and LaTeX citation-command findings are counted apart. Judgements: `data/blind8/preflight/adjudication.json`; counts: `data/blind8/preflight/summary.json`.

| | BibWarden (PDF) | paper-preflight (arXiv source) | paper-preflight (PDF) |
|---|---:|---:|---:|
| References read | 772 | 667 (12 papers) | 703 |
| Verified | 716 (92.7%) | 389 (58.3%) | 457 (65.0%) |
| Real errors flagged | 1 | 1 | 1 |
| False alarms | 35 (4.53%) | 33 (4.95%) | 73 (10.38%) |

The comparator found a real error this audit had missed: cs.LG 2612.17260 cites HOGWILD! as "Benjamin Recht, Christopher Re, Stephen Wright, and Feng Niu"; the paper's first author is Feng Niu ([arXiv:1106.5730](https://arxiv.org/abs/1106.5730)). BibWarden verified the entry: it treats a different first author as an error only when a cited name is missing from the record, and here all four names are on it. The entry was not among the 42 sampled verified references. paper-preflight abstained on the Van Noorden entry that BibWarden flagged. The round therefore has two known real errors, one found by each tool. The registered results above are unchanged; the miss is reported here.

### HALLMARK v1.2.3 one-shot at the same freeze (December 14)

The same commit ran once on HALLMARK v1.2.3 `test_public` (831 entries): detection .904, false-positive rate .042, F1 .937. paper-preflight 1.0.0 ran on the same entries within the hour: .913, .019, .949. Thirty hallucinated entries were *unchecked* because Semantic Scholar and OpenAlex did not answer; both scorers count them as misses. Details and per-type counts are in the [README](../README.md#held-out-result-hallmark-v123-test_public-side-by-side-with-paper-preflight-december-14).

## Seventh independent PDF audit (December 12, 2026 Taiwan time)

The one-shot run at `054ec1df163cb01a425aa8f7a4ba6d9da17874df` processed all 14 newly selected PDFs in 33 minutes 21 seconds with an empty starting cache. The launch gate saw 797 anonymous OpenAlex credits and zero prepaid balance, under the [threshold amendment](../data/blind7/START_GATE_AMENDMENT.md) recorded before the run. All 45 alerts, 70 parsed references and 42 sampled verified references were reviewed against the citing PDFs and primary records. [Protocol](../data/blind7/PROTOCOL.md) · [Selection](../data/blind7/manifest.json) · [Allowance log](../data/blind7/allowance.jsonl) · [Raw run](../data/blind7/results.json) · [Summary](../data/blind7/summary.json) · [Adjudications](../data/blind7/reviews.json)

| Metric | Result | Review target |
|---|---:|---:|
| PDFs processed | 14/14 | 14/14 |
| Main-bibliography identity recall | 717/727 (98.62%) | ≥98% |
| Verified coverage among extracted references | 626/717 (87.31%) | ≥90% |
| Confirmed false alarms among extracted references | 39/717 (5.44%) | ≤2% |
| Alert precision, retaining the unresolved case in the denominator | 5/45 (11.11%) | ≥80% |
| Unverifiable / unchecked | 38 / 8 | |
| Misses among sampled verified references | 0/42 | |

The frozen candidate passed identity recall and failed coverage, false alarms and precision. Coverage against the source bibliography denominator was 626/727 (86.11%). The ten extraction misses are three undated stub entries in a mathematics bibliography, four REVTeX notes that cite no work, one merged two-column row, one entry absent from a numbered list and one final entry before an appendix. Every extracted row belongs to the main bibliography. [Page-level scope review](../data/blind7/scope_review.json)

The five confirmed alerts are two DOIs that resolve to other works (Gaitsgory 2017, Lwanga and Lemeshow 1991), two physics citations that pair arXiv titles with journal coordinates whose published titles differ, and a six-author citation of a nine-author review without et al. One alert concerns a dataset DOI that was not registered on the review date. False alarms came mainly from layout and identifier extraction in PDFs (wrapped DOIs, SICI DOIs, a TeX escape, column merges), author boundaries (Vancouver initials, particles, mononyms, a Crossref record that lists the journal editor), arXiv revision dates, software catalog and release citations, and publisher text in titles. The field audit measured 68/70 for segmentation, 47/59 for title, 61/70 for authors, 70/70 for year, 40/68 for venue and 35/44 for identifier fidelity among applicable samples. [Adjudications and primary records](../data/blind7/reviews.json)

Median processing time was 137 seconds per PDF (range 89–309 seconds). Crossref, Semantic Scholar and OpenAlex returned 506, 318 and 248 HTTP 429 responses, respectively, including retries. [Provider and timing counters](../data/blind7/summary.json)

### December 12 development recheck

After the review, the December candidate reparsed the same 14 PDFs and checked 719 entries live, reusing recorded responses. This set is now spent, so these are development results.

| Seventh-round manual judgment | Count | December candidate |
|---|---:|---|
| Confirmed false alarm | 39 | 34 no longer flagged (3 of them unchecked), 5 still flagged |
| Confirmed real error | 5 | All 5 still flagged |
| Unresolved flag | 1 | Still flagged |

One new flag appeared: a 2026 NeurIPS paper cited correctly while only its arXiv record is indexed (false alarm; [NeurIPS poster page](https://neurips.cc/virtual/2026/poster/152392)). The candidate therefore raises 12 flags, 6 of them false (0.83% of entries), and verifies 655 of 719 entries. The fixes cover sentence-style "et al." author lists, full-name authors, access dates, biblatex month suffixes, DOI hyphenation at line breaks, journal names beginning with a digit, same-titled works by other authors (now resolved through a DataCite title-and-author search), and arXiv titles cited with the coordinates of a differently titled published version. Offline replays on recorded responses keep the Zenodo benchmark at .971 F1 and the 310-row HALLMARK development sample at .983 F1 with no flags on its 100 valid entries, equal to the frozen seventh candidate. The 37-PDF extraction corpus yields 1837/1839 entries. A new frozen audit is needed for an independent estimate. [Recheck summary](../data/blind7/dec12-development-recheck.json) · [Per-reference output](../data/blind7/recheck-final.txt)

## Sixth independent PDF audit (December 4, 2026 Taiwan time)

The one-shot run at `0fd0b96311239884720a8535326b715526a6ed91` completed all 14 selected PDFs in 22 minutes 52 seconds with an empty starting cache. The original waiter stopped before acquiring the run lock. The same frozen runner subsequently started with 999 anonymous OpenAlex credits and zero prepaid balance. All 32 alerts, 70 parsed references and 42 sampled verified references were reviewed. [Protocol](../data/blind6/PROTOCOL.md) · [Selection](../data/blind6/manifest.json) · [Allowance log](../data/blind6/allowance.jsonl) · [Raw run](../data/blind6/results.json) · [Summary](../data/blind6/summary.json) · [Adjudications](../data/blind6/reviews.json)

| Metric | Result | Review target |
|---|---:|---:|
| PDFs processed | 14/14 | 14/14 |
| Main-bibliography identity recall | 783/786 (99.62%) | ≥98% |
| Verified coverage among extracted references | 706/783 (90.17%) | ≥90% |
| Confirmed false alarms among extracted references | 26/783 (3.32%) | ≤2% |
| Alert precision, retaining the unresolved case in the denominator | 5/32 (15.63%) | ≥80% |
| Unverifiable / unchecked | 40 / 5 | |
| Misses among sampled verified references | 1/42 | |

The frozen candidate failed the registered false-alarm limit. It passed the registered scope-adjusted count completeness (99.62% against 95%) and coverage (90.17% against 782/964) thresholds. Coverage against the source bibliography denominator was 706/786 (89.82%). The three extraction misses were one merged entry and two omitted entries. Every extracted row belongs to the main bibliography. [Page-level scope review](../data/blind6/scope_review.json) · [Source identity map](../data/blind6/source_identity_map.json)

The five confirmed alerts cover a mismatched DOI, a published author-name discrepancy and three printed editorial placeholders. One alert remains unresolved because the original thesis contributor roles could not be established. The sampled verified miss was a master's thesis described as doctoral. Other false alerts arose from truncated coordinates, author parsing, title and venue boundaries, a translated title, publication versions and index misses. The field audit measured 69/70 for segmentation, 48/60 for title, 64/70 for authors, 68/70 for year, 48/70 for venue and 39/47 for DOI, arXiv and URL fidelity among applicable samples. [Adjudications and primary records](../data/blind6/reviews.json)

Median processing time was 80.8 seconds per PDF (range 27.7–281.5 seconds). Crossref, Semantic Scholar and OpenAlex returned 647, 348 and 189 HTTP 429 responses, respectively. These counters include retries and measure responses, with five unchecked references at the end of the run. The Node harness uses the browser verification core and registered settings. The sample requires a source bibliography or JATS reference list and contains only PDFs with text layers. [Provider and timing counters](../data/blind6/summary.json)

### December 12 development replay

The December candidate `054ec1d` reparsed the same 14 PDFs and checked 783 entries. The replay reconstructs index responses from the saved candidate records. It compares the sixth frozen verifier and the candidate under the same records, and cannot reconstruct every live lookup or its timing.

| Sixth-round manual judgment | Count | December candidate |
|---|---:|---|
| Confirmed false alarm | 26 | 11 still flagged, 8 verified, 7 unconfirmed |
| Confirmed real error | 5 | All 5 still flagged |
| Unresolved flag | 1 | Still flagged |

No additional entry was flagged against the replayed control. Two flags absent from the original live result appeared under both replayed verifiers. The main changes restore wrapped journal coordinates, handle publication metadata outside titles, preserve compound surnames and require stronger identifier evidence for title variants or index failures. These outcomes characterize a development set. From `app/`, run `npx tsx scripts/replay-blind6.ts <sixth-frozen-worktree> <new-output.json>` with the original PDFs under `data/pdfs/blind6/`. [Per-case summary](../data/blind6/dec12-development-recheck.json) · [Next independent protocol](../data/blind7/PROTOCOL.md)

On the development lookup cache, the 104-reference Zenodo benchmark remains at .971 F1. The 310-row HALLMARK development sample measured .983 F1 for the December candidate and .986 for the sixth frozen control, each with zero alerts on the 100 valid entries. The candidate flagged one fewer fabricated DOI when the DOI registry response was absent from the cache. A focused live check flagged that same DOI as an identifier error. Both complete offline runs had fully recorded responses for 105 of the 310 entries. The historical HALLMARK held-out test was left sealed after its original run.

## Fifth PDF audit (December 2, 2026)

The frozen run ended after 10 of its 14 papers. The completed prefix produced 503 extracted entries against 499 main-bibliography entries, with 388 verified (77.1%). Manual adjudication covered all 65 flags, 50 sampled parsed entries and 30 sampled verified entries. There were 59 confirmed false alarms (11.7% of extracted entries), three real errors and three uncertain flags. [Protocol](../data/blind5/PROTOCOL.md), [Partial results and review](../data/blind5/interrupted-review.json)

The working version fixes titleless AAS entries, centered two-column bibliography boundaries, full-name and truncated author lists, and venue comparisons using publisher evidence. Offline replay of the recorded fifth-audit candidates verified 49 of the 59 known false alarms. Four body fragments were removed and six entries remained unverifiable. All three known real errors stayed flagged. The same replay produced no new flags relative to the frozen code with those recorded candidates. The replay uses seen PDFs and the saved candidate lists. It does not estimate independent performance.

HALLMARK development remained at 0.986 F1, with zero flags on the 100 valid entries. The extraction development corpus remained at 1833/1839 capped entries across 37 PDFs. The sixth audit uses a new frozen candidate and a new 14-paper selection. [Sixth protocol](../data/blind6/PROTOCOL.md)

## Fourth frozen PDF audit (December 1, 2026)

The one-shot run on `5155430` completed all 14 selected PDFs. Manual review covered all 25 flags, 65 sampled parsed entries and 39 sampled verified entries. The manifest records the pre-run replacement of q-bio.CB with q-bio.MN. [Protocol](../data/blind4/PROTOCOL.md), [Summary](../data/blind4/summary.json), [Review evidence](../data/blind4/reviews.json)

| Metric | Frozen round 4 | Target |
|---|---:|---:|
| Capped count completeness | 469/589 (79.6%) | ≥95% |
| Verified coverage among extracted entries | 373/469 (79.5%) | ≥81.1% |
| False alarms among extracted entries | 18/469 (3.84%) | ≤2% |
| Flag precision | 7/25 (28.0%) | |
| Unverifiable / unchecked | 60 / 11 | |
| Missed citation errors in sampled verified entries | 0/39 | |
| Median elapsed time per PDF | 76 s, range 1–329 s | |

The capped count credits 14 supplementary entries extracted from `2611.18953v1`, whose 43-entry main bibliography is on physical pages 11–13. Removing those wrong-scope entries lowers the capped count to 455/589 (77.2%). `2611.22571v1` has 87 visible entries on page 12 and yielded zero. Its MNRAS-style list places authors and journal coordinates on a single line for most entries. The older splitter grouped the list into two overlong fragments and discarded them. [Main bibliography at page 11](https://arxiv.org/pdf/2611.18953v1#page=11), [MNRAS bibliography at page 12](https://arxiv.org/pdf/2611.22571v1#page=12)

The seven correct flags include two duplicate entries with the same incorrect venue. Frequent false alarms include titleless references with valid identifiers, legitimate publication versions and sources indexed under a related work. Coverage and latency reflect live throttling. Crossref, OpenAlex and Semantic Scholar returned 239, 314 and 546 HTTP 429 responses, respectively. The sampled fields of the entries returned were 65/65 for segmentation, 38/51 for title, 56/65 for authors, 64/65 for year, 36/62 for venue and 22/27 for identifiers. The apparent segmentation accuracy includes correctly segmented supplementary entries and excludes unextracted entries.

### Parser repair after the audit

The parser now recognizes the first substantive bibliography in papers with multiple reference headings and detects surname–initial entries in single-line hanging-indent layouts. It retains journal coordinates in titleless entries. A journal record can resolve such an entry through the cited authors, journal, year, volume and article locator. A separate identifier check preserves explicit titles in mixed DOI and arXiv entries.

Reparsing the fourth-round PDFs recovers all 87 MNRAS entries and the 43-entry main bibliography. Capped completeness rises from 469/589 to **585/589 (99.3%)**. The 37-paper development corpus remains at 1833/1839 (99.7%). These are extraction measurements. The post-repair false-alarm rate and verified coverage still need a new live run.

Three additional MNRAS PDFs were selected before the repair and parsed afterwards with the frozen and repaired versions. The source archive counts are distinct citation-key estimates, which can differ slightly from the visible bibliography.

| PDF | Source keys | Frozen entries | Repaired entries |
|---|---:|---:|---:|
| [2606.16277v1](https://arxiv.org/abs/2606.16277v1) | 126 | 128 | 128 |
| [2607.05505v1](https://arxiv.org/abs/2607.05505v1) | 101 | 78 | 101 |
| [2610.39987v1](https://arxiv.org/abs/2610.39987v1) | 90 | 78 | 90 |

The updated app passed its TypeScript build and the browser claim evidence workflow. Recorded-response development replays retained F1 .971 on Zenodo and .986 on HALLMARK dev (310 entries). Recorded responses covered all requested lookups for 93/104 and 105/310 entries, respectively. Other entries encountered at least one unrecorded request. These diagnostics do not establish live coverage.

## Blind test 3 (frozen, November 21, 2026)

Protocol: `data/blind3/PROTOCOL.md`, pre-run amendment `data/blind3/AMENDMENT.md`. Selection was fixed at `497cb22` (`app/scripts/pick-blind3.py`: the newest paper in each of 12 arXiv categories never used before that has a downloadable PDF and a ≥10-entry `.bbl`, plus the two newest PLOS ONE research articles counted from JATS; 67 rejected candidates recorded). The audit ran once at `3e47ac9` from the PDFs with an empty cache, the browser's settings (six reference workers, 40 s budget per reference), papers one after another, no API keys. It ran 50 minutes, under heavy throttling: Crossref answered HTTP 429 1,992 times, Semantic Scholar 561 and OpenAlex 349 (its free daily allowance ran out mid-run).

Review: every flag was checked against the PDF (poppler text, independent of the pdf.js extractor) and the publisher or identifier record, with a source URL and explanation for each (`data/blind3/reviews.json`, merged into `results.json`). Five references per paper, sampled independently of the verdict, were checked field by field against the PDF; three verified references per paper were checked for missed errors. Pending items were confirmed online after the run (Crossref, doi.org handles, arXiv, CVF open access).

| Paper | Refs found / in source | Verified | Flags | False alarms | Seconds |
|---|---|---|---|---|---|
| cs.DC 2611.26526 | 40 / 40 | 85% | 2 | 1 (+1 uncertain) | 77 |
| cs.SI 2611.23175 | 48 / 48 | 98% | 1 | 1 | 105 |
| math.NA 2611.25245 | 85 / 85 | 93% | 3 | 3 | 308 |
| math.ST 2611.25163 | 52 / 52 | 96% | 2 | 2 | 127 |
| physics.plasm-ph 2611.24523 | 58 / 58 | 64% | 2 | 2 | 280 |
| physics.ins-det 2611.24776 | 72 / 72 | 89% | 4 | 4 | 211 |
| cond-mat.mes-hall 2611.26616 | 75 / 78 | 93% | 3 | 3 | 212 |
| astro-ph.HE 2611.26547 | 164 / 164 | 87% | 18 | 18 | 510 |
| hep-ex 2611.26449 | 150 / 151 | 45% | 53 | 52 (+1 uncertain) | 541 |
| q-bio.BM 2611.19885 | 62 / 63 | 92% | 2 | 2 | 208 |
| cs.NE 2611.24848 | 22 / 22 | 95% | 0 | 0 | 65 |
| nlin.CD 2611.23434 | 66 / 66 | 92% | 2 | 2 | 208 |
| PLOS ONE 0363220 | 45 / 45 | 76% | 4 | 3 (+1 real) | 118 |
| PLOS ONE 0360499 | 25 / 25 | 76% | 5 | 5 | 64 |
| **Total** | **964 / 969** | **81.1%** | **101** | **98** | median 208 |

In this round the 2% false-alarm target was **not** met. Extraction was no longer the problem (no failed PDF, 99.5% of entries found, segmentation 69/70 correct in the field sample). The false alarms concentrated in two physics papers whose citation conventions the verifier did not yet know: a particle-physics paper (52 false alarms in 150 references: "JHEP" not recognised as the Journal of High Energy Physics, arXiv titles written in LaTeX, collaboration names before the author list) and an astrophysics paper (18 in 164: ApJ Letters filed under ApJ, INSPIRE-style title variants). The other twelve papers together had 28 false alarms in 650 references (4.3%).

The real error is an incomplete author list (6 of 8 authors, no "et al.", and no volume) in a PLOS ONE paper. The two uncertain flags are a DOI that is not registered anywhere (Balsam, PyHPC 2019; the paper exists on arXiv) and a 1991 title cited in its INSPIRE wording rather than the published one. Flag precision is therefore 1/101; with only one real error among 964 references this set says little about recall beyond the miss sample.

Field accuracy on the 70 independently sampled references (PDF as truth, N/A when the PDF prints no such field):

| Field | Correct | Wrong | N/A | Accuracy |
|---|---|---|---|---|
| Segmentation | 69 | 1 | 0 | 98.6% |
| Title | 56 | 9 | 5 | 86.2% |
| Authors | 62 | 8 | 0 | 88.6% |
| Year | 70 | 0 | 0 | 100% |
| Venue | 61 | 6 | 3 | 91.0% |
| Identifiers | 19 | 9 | 42 | 67.9% |

Identifier errors were mostly DOIs that the PDF text layer prints with spaces ("10 . 1145 / 2807591 . 280 7623") and pre-2007 arXiv identifiers ("gr-qc/9806024") that the parser did not know.

False-alarm causes (98):

| Cause | False alarms |
|---|---|
| Venue abbreviation or article number not recognised (JHEP, JOSA A, ApJ Letters, "Science Advances 4, eaat0346", NLM abbreviation, a PMID read as the venue) | 25 |
| Index title notation differs from the citation (LaTeX math in arXiv titles, HTML entities, INSPIRE/arXiv title variants, an OCR error in a record) | 22 |
| PDF text-layer artefacts (scattered subscripts, spaced DOIs and URLs, interleaved columns, a glued label) | 13 |
| A different record with a similar title was chosen | 12 |
| The work exists but its cited version is not indexed or was not reached (CVPR, PMLR, OpenReview, Russian originals, datasets, software, rate limits) | 12 |
| Author list parsing (collaboration names, title words read as authors) | 11 |
| Edition or deposit year | 2 |
| Incomplete index record | 1 |

Artifacts: `data/blind3/results.json` (every reference, verdict, matched record and judgement), `field_sample.json`, `miss_sample.txt`, `summary.json`, `reviews.json`, `run-final2.log`. Review helpers: `app/scripts/review-blind3.py`, `merge-blind3-reviews.py`, `summarize-blind3.py`.

### After blind test 3 (development, not independent)

General rules were added for the dominant causes above: JHEP and ApJ as known journals, venue tokens without volume numbers, full-word initials, LaTeX commands and sub/superscripts in titles, Springer's LaTeX preamble in Crossref titles, collaboration names before author lists, Western and Vancouver names glued into one author, pre-2007 arXiv identifiers, DOIs and URLs spaced by the text layer, explicit editions and page-footer date stamps (`7356413`). A second bounded pass (`ed205f7`) added six more: laboratory report numbers ("CERN-LHCC-2012-007") and archived GitHub releases ("owner/repo: 0.1") are typed as reports and software instead of being called fabricated; "Submitted to …" is not compared as a published venue; math symbols scattered by the text layer no longer count as title changes; a venue is also read from the last comma segment when title math runs into it; and NLM place qualifiers ("Infect Dis Lond Engl") are ignored. Blind set 3 was used to find all of these, so re-checking it measures development progress, not independent quality.

**Measuring without the rate limits.** The first live regressions of `7356413` were unusable: OpenAlex's free daily allowance was spent and Semantic Scholar answered HTTP 429, so the Zenodo run fell to F1 .780, with all ten misses reported as *unchecked*. The regressions were therefore re-run offline (`VERACITE_REPLAY`): every lookup is answered from responses recorded in earlier runs, and a lookup that nobody recorded counts as a failed source for that reference and is tracked. A flag that disappears only because a lookup went unanswered is not counted as fixed.

| | Before the fixes | `7356413`, replay | Final `ad06636` |
|---|---|---|---|
| Zenodo, 104 references | F1 .971 | F1 .971 (same two false positives) | F1 .971 |
| HALLMARK dev, 310 entries | F1 .986, FPR 0 | F1 .986, FPR 0 | F1 .986, FPR 0 |
| Set 1: judged false alarms now confirmed by a matched record | n/a | 69 / 87 | 68 / 87 |
| Set 2: same | n/a | 36 / 54 | 36 / 54 |
| Set 3: same | n/a | 47 / 98 | **62 / 98** |
| Judged real errors still flagged (sets 1 / 2 / 3) | | 4/4 · 7/7 · 1/1 | 4/4 · 7/7 · 1/1 |
| Set 3 flags (frozen run: 101) | | 57 | **45** |

Replay alone flatters the new code: when it asks a question that no earlier run recorded (for example about a pre-2007 arXiv identifier), the reference becomes *unchecked* and drops out of both the fixes and the flags. On set 3 that happened to 26 judged false alarms. Those lookups were therefore made live once (`recheck-livefill-rules.txt`, with OpenAlex's allowance spent) and the final code was replayed over the recorded answers (`recheck-filled-ad06636.txt`); the final-column set-3 numbers come from that run, and only 5 judged false alarms remain undetermined. Of the 45 flags, 1 is the real error, 2 are the uncertain ones, 31 are judged false alarms and 11 are new. On inspection all 11 new flags are false alarms too (mostly JHEP papers whose journal version the indexes did not return, plus a 2026 particle-data review matched to an earlier edition and a 1957 Physical Review paper not found). False alarms are therefore about 42 / 964 = **4.4%** of references, against 10.2% in the frozen run. This is the set the rules were written from, so it is an optimistic development number; the independent estimate remains the frozen 10.2%. Replays are also not perfectly repeatable: with four references verified in parallel, the per-reference time budget and source order can change which record wins (set 1 flag #3 is *verified* in isolation three times out of three but was flagged in one full run).

The final code adds one more fix found by the production test rather than by a blind set: when Semantic Scholar and OpenAlex both fail, a reference with a DOI is now *unchecked* instead of *not found* (`3e6fa6e`), and GitHub or Hugging Face answering no longer counts as an index having answered for a paper. Numbered institutional reports ("GMD Report 148") are typed as reports (`ad06636`).

### Systemic pass and controlled error injection (November 22, development)

The remaining false alarms on the spent sets were grouped by cause rather than fixed one format at a time. Most came from five systemic gaps, now handled by general rules:

- **Evidence is anchored on the reference text, not on the parse.** A title difference is now measured against the stretch of the raw reference that the record's title aligns to. When every word of the record's title is in the reference and the leftover cited words belong to its authors or venue, the parser misplaced a boundary; a substituted word is never excused, because the record's word is then missing from the text. Venue strings that cannot name a journal (URL fragments, pages and months, math, the tail of the record's own title) are no longer compared.
- **Notation and naming variants.** Acronyms spelled out on the other side ("QPOs of SGRs"), German transliteration, Roman vs Arabic part numbers, function-word-only differences, and symbol tokens in math titles (Greek letters spelled out, "B → K" written as "Bpmto K", tags such as "[C2]") are cosmetic. Index records with LaTeX are converted to symbols instead of glued words.
- **Version-aware years and venues.** A journal cited a few years after its only indexed preprint (including Semantic Scholar dating JMLR papers by their arXiv year), another edition of a book with different co-authors, Russian journals indexed through their English translations, and an index author list with a trailing editor are minor, not errors. One omitted author placed between cited authors is still an error.
- **Record choice.** The record reached through the cited DOI or arXiv ID is preferred; a record listing only a collaboration cannot beat one that names the cited people; issue furniture ("2009 Index …", "Information for authors") is never a match; family and given names swapped by the index match.
- **A new source for physics.** INSPIRE-HEP (free, CORS-enabled) is queried for physics and astronomy references: by arXiv ID it supplies the journal version of a preprint, and by title it finds papers the general indexes miss. Grey literature with an institutional author or publisher (ministries, statistics bureaus, "SciPy developers") is typed as a report and reported as not indexed rather than not found.

The pass also tightened detection where the stress test below showed gaps: a cited name in a long author list that shares nothing with the record's author in that position is a substitution (it was treated as a typo); citing 1 to 3 of more than ten authors without "et al." is an incomplete list; Crossref's `created` date (when a DOI was deposited, often years after publication) no longer counts as a publication year; and a quoted title that has nothing in common with the record it otherwise matches is reported.

**Controlled error injection.** Natural papers contain very few real errors (12 across the three blind sets), which says little about recall. `app/scripts/stress-build.ts` therefore builds a stress set from real PDF reference strings: 264 references from 41 spent-set papers that the system verified cleanly by offline replay, each turned into an unmodified control, two benign rewrites that must still verify (identifiers removed, authors after the first replaced by "et al.", title lower-cased) and three injected errors chosen in rotation: DOI or arXiv ID digits changed, another work's DOI, first or a later author replaced, all authors after the first removed, year shifted by 2–4, one title word replaced, venue replaced, or the title replaced by an invented one with identifiers removed. An injected string is kept only if re-parsing it shows the intended change. 1,499 items: 707 correct, 792 errors. Both code versions were scored by offline replay over the same recorded responses (`data/stress/results-base-replay.*`, `results-systemic-final.*`; `app/scripts/stress-compare.py` lists every changed outcome).

| | Before (`ad06636`) | After this pass |
|---|---|---|
| Precision | .991 | **.994** |
| Recall | .881 | **.910** |
| F1 | .933 | **.951** |
| False alarms on correct references | 6 / 707 | 4 / 707 (0 of 264 unmodified controls) |
| Flags that name the injected field | 99.6% | 99.7% |

| Injected error (n) | Before | After |
|---|---|---|
| DOI / arXiv digits (95), another DOI (64) | 100% · 100% | 100% · 100% |
| First author replaced (95) | 98.9% | 98.9% |
| Later author replaced (95) | 74.7% | **91.6%** |
| Authors dropped, no "et al." (60) | 95.0% | **100%** |
| Year shifted (96) | 87.5% | 88.5% |
| Title word replaced (96) | 95.8% | 95.8% |
| Venue replaced (96) | 87.5% | 89.6% |
| Invented title (95) | 60.0% | 61.1% |

Two items moved the wrong way: a shifted year now lies within one year of the INSPIRE preprint date, and a substituted first author of a collaboration paper is not caught. The remaining misses are design limits rather than bugs: years within the preprint tolerance (±2 when the reference cites arXiv), a renamed arXiv entry by the same authors, and venues that the record does not carry. **Invented titles depend on index availability**: in these bulk runs OpenAlex's free allowance was spent and Semantic Scholar throttled. Of the 59 invented titles for which Semantic Scholar or OpenAlex answered, 57 were flagged; all 36 for which neither answered were reported as *unchecked*, never as verified. In the browser a second, slower pass now re-checks references left unchecked by rate limits before the report is final.

This is development evidence on spent papers, with errors injected by our own generator: it measures sensitivity to known error types, not the false-alarm rate on new papers.

**Spent blind sets, re-checked (development regression, not a new test).** The 2,276 references of the three spent blind sets were re-checked with the code before (`806cbbe`) and after this pass, by offline replay over the same recorded responses (`data/blind*/recheck-cov-{base,new}.txt`; a live pass first recorded the lookups the new code makes, `recheck-livefill2.txt`). Removing a false alarm by turning it into *unchecked* or *unverifiable* does not count as a fix, so the full verdict distribution is reported:

| | Before | After |
|---|---|---|
| Flags | 116 | 49 |
| Verified or verified with minor differences | 1,999 | **2,056** |
| Unverifiable (not indexed) | 133 | 143 |
| Unchecked (an index did not answer) | 28 | 28 |
| Judged real errors still flagged | 12 / 12 | 12 / 12 |
| Original judged false alarms no longer flagged (set 1 / 2 / 3) | 68 / 36 / 62 | 79 / 43 / 82 of 87 / 54 / 98 |
| Development false-alarm rate (set 1 / 2 / 3) | — | ≈1.0% / 1.5% / 1.45% |

Of the 67 fewer flags, 57 references now verify and 10 became unverifiable; all 10 had been judged false alarms (a company blog, a regulation, a census report, a committee web page, and physics references whose lookups were not recorded in replay). The new flags include two real errors that the earlier code missed: two arXiv IDs in a hep-ph paper that point to other papers (hep-ph/0306007 and hep-ph/0411341, confirmed in INSPIRE and DataCite). These rates were measured on papers the rules were developed against, so they are an upper bound on what the rules can do, not an independent estimate; the independent figure remains the frozen blind set 3 (10.2%) until a new frozen set is run.

## Earlier rounds

### Blind test: 14 new papers from 14 fields, code frozen

The benchmarks above were used, at least in part, while the code was being developed. To measure what a stranger would see, 14 papers were chosen by a rule fixed in code before any of them was opened (`app/scripts/pick-blind.ts`: the newest paper in each of 12 arXiv categories never used during development, plus the two newest PLOS ONE research articles). They were audited once, from the PDF, with the code frozen (commit `15daf9d`; reference-checking code identical to `79fa273`). Every flag, and a random sample of confirmed references, was then checked by hand against the publisher's record.

| | Blind test 1 |
|---|---|
| Fields | cs.CL, cs.CV, cs.SE, cs.HC, astro-ph.GA, cond-mat.mtrl-sci, quant-ph, math.PR, q-bio.NC, eess.SP, econ.EM, stat.ME, PLOS ONE ×2 (psychology, public health) |
| PDFs tried / reference list extracted | 18 / 14. Four physics PDFs (REVTeX/AIP) gave no references and were replaced by the next paper, as the rule specifies |
| References | 635 |
| Confirmed (coverage) | 506 (79.7%) |
| Flagged as a problem | 92 (14.5%) |
| of which real citation errors | 4, plus 1 uncertain (corrected adjudication) |
| of which false alarms | **87 (13.7% of all references)** |
| *Unverifiable* (not indexed: web pages, datasets, legal texts) | 24 (3.8%) |
| *Unchecked* (an index did not answer) | 13 (2.0%) |
| Misses: errors among 42 randomly sampled confirmed references | 0 (95% upper bound about 7%) |
| Time per paper, live, no cache | median 101 s (24 s to 16 min); six papers ran at once against rate-limited free APIs |

These frozen PDF results are weaker than the clean-string benchmarks. Four references remain labelled as real errors: a wrong year, two omitted authors without et al., a title that is not the official one, and a title that differs from its arXiv record (the last two were labelled too severely). The original manual count was 5 real / 86 false. Re-review of the original PDF page 18 showed that all four authors of the Pillow et al. reference were present; the extractor had dropped them. Corrected counts are 4 real / 87 false / 1 uncertain, precision 4.3%. The frozen outputs are unchanged; evidence and the correction overlay are in `data/blind/REVIEW_CORRECTIONS.md` and `review-corrections.json`. False-alarm causes:

| Cause | False alarms |
|---|---|
| Author line lost during extraction (manual label corrected after PDF review) | 1 |
| Words of the title or venue, or "arXiv", read as author names | 29 |
| PDF text artefacts: lost symbols (τ, CO₂, R̂), accents, hyphenation, a title cut at "?" | 12 |
| A year glued onto the title | 9 |
| The work exists but was not found (six while Semantic Scholar and OpenAlex were rate-limiting; three not indexed) | 9 |
| The index record differs harmlessly (an arXiv version title, a 3rd edition matched to the 1st, translators listed as authors, a misspelt 1944 record, an arXiv year for a journal paper) | 6 |
| Venue mis-parsed (5) or abbreviated (3) | 8 |
| AAS astronomy style, two-column text mixed into one reference | 6 |
| Other (a year in the title read as the publication year, a DOI split across lines, two wrong matches, a truncated entry) | 7 |

Two real papers (Lewis et al. 2020 on retrieval-augmented generation, and the GDPR) were labelled *fabricated* while an index was down. Crossref answered HTTP 429 963 times and Semantic Scholar 412 times during the run, because six papers ran at once; a single user checking one paper causes far fewer. Every flag, with the record it was compared with and our judgement, is in `data/blind/results.json`; the miss sample is `data/blind/miss_sample.txt`. Preserve that frozen output. Current spent-set regression uses `cd app && npx tsx scripts/recheck-blind.ts`; it is development evidence, not a new independent test.

**After blind test 1.** Each failure class was fixed with a general rule (commits `3f1aad6` and `532c978`): parsing debris is no longer counted as an author; years glued onto titles, text that runs past the title, symbols lost in extraction and a title cut at "?" no longer count as title changes; a DOI that the matched record's DOI extends is treated as cut off; a "wrong identifier" is not reported when the record's full title is written in the reference; journal abbreviations of words such as "Association" are recognised; *fabricated* now requires both broad indexes (Semantic Scholar and OpenAlex) to have answered, otherwise the reference is *not found* or *unchecked*; and reference lists without a heading (REVTeX, AIP) are now found. None of this changed any benchmark result (Zenodo F1 .971, HALLMARK dev F1 .986, identical flags on the 11 development papers). The heading-less lists were fixed using only the four failed PDFs of blind test 1. As an independent check, the seven PDFs that blind set 2 had to skip for the same reason (never opened before) were parsed once after the fix: all seven now yield their reference lists (15 to 58 references each). Blind test 1 itself cannot measure the fixes, because it was used to find the problems. A second blind set (14 papers from 12 further fields, selected before anything was run on it: `data/blind2/manifest.json`) completed at commit `61f1844`. Its unchanged frozen results are below.

### Blind test 2 and current parser regression

| Metric | Frozen set 2 |
|---|---|
| Candidate PDFs / extracted papers | 21 / 14; seven zero-reference PDFs were replaced under the original selection rule |
| Extracted references | 465 |
| Verified coverage | 362/465 (77.8%) |
| Flags | 63: 7 real errors, 54 false alarms, 2 uncertain |
| Flag precision | 7/63 (11.1%); uncertain flags remain in the denominator |
| False alarms / all extracted references | 54/465 (11.6%); this is not a conditional false-positive rate |
| Unverifiable / unchecked | 23 (4.9%) / 17 (3.7%) |
| Sampled misses | 0/41 verified references; not evidence of zero misses overall |
| Live verification time | median 74 seconds per paper, range 54–157 seconds |

Artifacts: `data/blind2/results.json`, `miss_sample.txt`, `manifest.json`. The frozen set measured the earlier code; subsequent development regressions are not blind results.

The parser development manifest contains 38 PDF files representing **37 distinct papers** (one cross-listed arXiv paper appeared twice). Before deduplication, count completeness was 1890/1896 (99.7%). Deduplicated count completeness is **1833/1839 (99.7%)**, with no zero-reference PDFs. Field-health rates are no author 0.9%, no year 1.1%, debris author 3.3%; the latest amended-core output is in `data/parser_dev/preblind-eval.txt`; these are development measurements and missing-field/debris heuristics, not independently judged field accuracy. Some APS references omit titles in the source, so “no title” alone is not an error.

On the 25 papers in spent sets 1 and 2 with available source/JATS counts, current count completeness is 693/706 (98.2%) and 477/479 (99.6%), compared with the original 599/706 (84.8%) and 359/479 (74.9%). Counts are capped per paper and several source counts are only citation-key approximations. In particular, `cond-mat.mtrl-sci_2611.24759v1.pdf` has main labels [1]–[90] plus a separate supplement; its 103-key estimate mixes scopes. `gr-qc_2611.25786v1.pdf` has 32 labels, including explanatory note [19]; the parser returns 31 bibliographic entries. We retain these denominator discrepancies rather than treating them as proven parser errors or changing them to obtain a better score. The product currently audits the main bibliography, not separately numbered supplementary bibliographies.

### Development papers from six fields

To check behaviour on papers the code had never seen, six arXiv preprints posted after development started were audited end to end from the PDF (cs.CY, econ.GN, physics.soc-ph, q-bio.PE, q-fin.GN, stat.AP; numeric and author-year styles, 17 to 85 pages, 351 references in total). Every flag was judged by hand against the publisher's record.

| | First run | Final run |
|---|---|---|
| References flagged as a problem | 95 | 7 |
| Of which confirmed real citation errors | 5 | 6 |
| Marked *unverifiable* or *unchecked* (not flagged) | 90 | 65 |

The six real errors are a wrong arXiv ID, a wrong DOI (`…087` cited for `…099`), a DOI that is not registered anywhere, two one-word title changes and a reference that drops two of its authors. The sixth error (the dropped authors) was missed in the first run because an index did not answer. The seventh flag is a conference talk cited under a different title from the one in the index, which is arguable. Most first-run false alarms came from reference styles the parser did not yet handle (economics "Author, Year, Title", Springer "Author: Title", family-name-first initials, line-broken DOIs) and from books matched to their reviews. These were fixed with general rules and checked against the two benchmarks above after each change (Zenodo F1 still .971, HALLMARK dev F1 .986). Of the 65 references that were not confirmed, 52 are in the physics paper, which cites 19th-century laws and archival periodicals that no scholarly index covers. They are reported as *unverifiable* rather than fabricated. Because these six papers were then used to fix bugs, they no longer count as unseen. Output: `data/unseen_audit1.txt` (first run) and `data/unseen_audit10.txt` (final run); reproduce with `cd app && npx tsx scripts/audit-pdfs.ts ../data/pdfs/unseen/*.pdf`.

Five well-known papers were also used as clean controls during development. They cover single- and two-column layouts and numeric, author-year and Vancouver styles:

| Paper | Layout, style | References | Verified | Flagged |
|---|---|---|---|---|
| Attention Is All You Need (2017) | 1-column, numeric | 40 | 40 | 0 |
| BERT (NAACL 2019) | ACL 2-column, author-year | 56 | 53 | 1 |
| ResNet (CVPR 2016) | CVPR 2-column, numeric | 50 | 48 | 2 |
| Semantic Uncertainty (ICLR 2023) | 1-column, author-year | 46 | 45 | 0 |
| Bioinformatics survey (PLOS) | Vancouver | 32 | 32 | 0 |

The three flags are a workshop paper indexed under its host conference (BERT), a ResNet reference with an extra word in the published title, and a false alarm on the VLFeat software citation. VLFeat's authors explicitly recommend the same 2008 citation used by ResNet. Before the two-column fix, BERT's reference list was read across both columns and showed 13 flags. ResNet showed 12 flags before fixes for hyphenated initials ("T.-Y. Lin"), journal acronyms (TPAMI, IJCV) and conference papers whose only indexed record is the later journal version. These papers are development data. [Desktop review pilot](REVIEW_WORKFLOW.md), [VLFeat citation](https://www.vlfeat.org/)

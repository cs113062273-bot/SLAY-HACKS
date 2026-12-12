# Human efficiency study: protocol (draft, December 12, 2026; not yet run)

No human result is claimed anywhere until this study has been run as written.

## Question

With BibWarden, does a researcher reach the first actionable reference error faster, and find more of the known errors in a fixed time, than with their usual manual route (Google Scholar, Crossref search, publisher pages)? Does BibWarden lead them to "correct" references that were right?

## Design

- **Within-subject, two papers, two conditions.** Each participant checks one paper with BibWarden and the other manually. Paper order and condition order are counterbalanced over four sequences (A-tool/B-manual, A-manual/B-tool, B-tool/A-manual, B-manual/A-tool), assigned in rotation.
- **Participants:** 6–12 people who write or review papers (graduate students or researchers), recruited by the team. There is no payment and no personal data beyond a participant code. Participants give verbal consent after reading this page.
- **Materials:** two papers from spent audits whose reference errors were adjudicated against publisher records before the study. Neither paper is used for development any more.
  - A: PLOS ONE 10.1371/journal.pone.0359139. Four real reference errors (venue and duplicate entries); one earlier tool flag was a false alarm.
  - B: arXiv 2612.00459 (cs.CE). Three real errors; five earlier tool flags were false alarms.
  - The answer key is the adjudication in `data/reviewed-flags.jsonl`. It is shown to no participant.
- **Task:** "Find reference errors that the author should fix, and write the correction." Fifteen minutes per paper. The BibWarden condition starts on the landing page with the PDF on the desktop. The manual condition uses any website except BibWarden.

## Measures

The facilitator logs each event in `data/human_study/sessions.csv` (template in this folder).

- **Time to first actionable error:** seconds from task start to the first correction that matches an answer-key error. This is the primary measure.
- **Errors found:** answer-key errors correctly identified with a correct fix, within 15 minutes.
- **False corrections:** a change proposed to a reference that was correct.
- **Ease:** one item, 1–7, after each paper: "How confident are you in the corrections you made?"

## Analysis (fixed before the first session)

- The primary measure is analysed as a paired difference (manual minus tool) per participant. A participant who finds nothing within 15 minutes counts as 900 s.
- Reported: median and range per condition, an exact two-sided sign test, and every participant's pair. Errors found and false corrections are reported the same way.
- Nothing is pooled with other studies. No participant is excluded after the fact, except for a recorded technical failure, which is reported.
- Script: `python -I app/scripts/analyze-human-study.py data/human_study/sessions.csv`

## Limits

- This is a small convenience sample from the team's network, so it cannot generalize to all researchers.
- The two papers have several errors each, while typical papers have fewer.
- The facilitator knows the condition, so the answer key is scored mechanically from the logged corrections.

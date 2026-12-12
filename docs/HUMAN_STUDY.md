# Preliminary usability study: protocol (draft, December 12, 2026; not yet run)

No human result is claimed anywhere until this study has been run as written. With 8–12 participants this is a preliminary usability study, not a definitive efficiency trial.

## Question

With BibWarden, does a researcher:
- reach the first actionable reference error faster;
- find more real errors in a fixed time;
- avoid "correcting" references that were right?

BibWarden is compared with the researcher's usual manual route (Google Scholar, Crossref search, publisher pages) and with a general-purpose LLM chat.

## Design

- **Within-subject, three papers, three conditions:** BibWarden, manual, and a general LLM. In the LLM condition the participant uses any free chat assistant they already use, pasting the reference list or uploading the PDF. Nothing is bought for the study.
- **Assignment:** each participant does one paper per condition. Paper and condition orders follow a 3 × 3 Latin square, six sequences assigned in rotation, so every paper appears equally often under every condition.
- **Participants:** 8–12 people who write or review papers (graduate students or researchers), recruited by the team. There is no payment and no personal data beyond a participant code. Participants give verbal consent after reading this page. No participant can be simulated.
- **Materials:** three papers from spent audits whose reference errors were checked against publisher records before the study. None of them is used for development any more.
  - A: PLOS ONE 10.1371/journal.pone.0359139. Four real reference errors (venue and duplicate entries); one earlier tool flag was a false alarm.
  - B: arXiv 2612.00459 (cs.CE). Three real errors; five earlier tool flags were false alarms.
  - C: arXiv 2612.16970 (cond-mat.mtrl-sci). Two real errors.
  - The starting answer key is the adjudication in `data/reviewed-flags.jsonl`. No participant sees it.
- **Task:** "Find reference errors that the author should fix, and write the correction." Fifteen minutes per paper.
  - In the BibWarden condition the participant starts on the landing page, with the PDF on the desktop.
  - The manual condition allows any website except BibWarden and LLM chats.

## The answer key is not assumed complete

The earlier audits only adjudicated what the tools flagged, so participants may find real errors that are not in the key.

After all sessions, every proposed correction that is not in the key is adjudicated against publisher or index records under the rules used for the audits. The adjudicator sees the reference and the proposed fix but not the condition. A confirmed new error is added to the key and is scored for every participant who found it, in any condition. A rejected correction is a false correction. Both counts are reported.

## Measures

The facilitator logs one row per participant and paper in `data/human_study/sessions.csv` (template in this folder).

- **Time to first actionable error:** seconds from task start to the first correction that matches a key error. This is the primary measure. When no error is found within 15 minutes, the time is recorded as 900 s and the row counts as a timeout. Timeout rates are reported per condition.
- **Errors found:** key errors (after adjudication) correctly identified with a correct fix, within 15 minutes.
- **New errors confirmed:** corrections outside the starting key that adjudication confirmed.
- **False corrections:** changes proposed to references that were correct.
- **Ease, after each paper:** a single 1–7 item, "Overall, this task was … (very difficult – very easy)".
- **Confidence, after each paper:** a single 1–7 item, "How confident are you that your corrections are right?" Ease and confidence are separate measures.

## Analysis (fixed before the first session)

- BibWarden is compared with manual, and BibWarden with LLM, each as a paired difference per participant. Each comparison reports:
  - median and range per condition;
  - an exact two-sided sign test;
  - every participant's pair.
- Timeout rates, errors found, new errors confirmed, false corrections, ease and confidence are reported the same way.
- The paper effect is reported as medians by paper and condition. Because the papers differ in how many errors they contain and how hard those errors are to find, condition effects are read together with this table.
- Nothing is pooled with other studies. No participant is excluded after the fact, except for a recorded technical failure, which is reported.
- Script: `python -I app/scripts/analyze-human-study.py data/human_study/sessions.csv`

## Limits

- This is a small convenience sample from the team's network, so it cannot generalize to all researchers.
- The papers contain several errors each, while typical papers have fewer.
- The facilitator knows the condition. Answers are therefore scored mechanically from the logged corrections, and new errors are adjudicated without knowing the condition.
- The LLM condition depends on whichever free assistant the participant uses, and those assistants change often.

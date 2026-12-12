# Eighth independent PDF audit

Registered December 12, 2026, before selecting any paper. Rounds 1–7 are spent development evidence. The verifier, the alert tiers, this protocol and the selector are committed together before selection. Outcomes of this round never change the frozen run.

## What is new in this round

Every flag carries an evidence tier, computed by the frozen verifier:

- **Confirmed:** fields other than the disputed one tie the record to the citation (title, year, volume and page, or identifier), and the disputed value is printed as such in the reference. Retractions and unfinished template text count as confirmed.
- **Possible:** a difference that parsing, another version of the work or the index record could explain.
- **Not located:** no index holds the work.

The tier rules were written on the reviewed flags of rounds 3–7 only (`data/reviewed-flags.jsonl`, `app/scripts/tier-eval.ts`). This round is their first independent test.

## Selection, execution and review

- **Selection** follows the [sixth protocol](../blind6/PROTOCOL.md): the same ordered arXiv categories and PLOS ONE criteria. The selector excludes every earlier candidate ID and every PDF already downloaded. The manifest records each exclusion and the version of each selected paper. No verifier output is used for selection.
- **Execution** runs the frozen verifier once from an empty cache, with six workers per paper, the 40-second per-reference budget and the sequential retry of 1–30 unchecked entries. The anonymous OpenAlex start gate requires at least 0.09 USD of free daily allowance and a zero prepaid balance. No API keys and no paid quota.
- **Review** uses the printed main bibliography as scope. Every flag is adjudicated against the citing PDF and a primary record, with the tier hidden from the reviewer until the judgement is recorded. Three preselected verified references and five field samples per paper are reviewed as before. Unresolved cases are reported separately.

## Comparator: paper-preflight 1.0.0

If the owner approves running it, paper-preflight 1.0.0 (PyPI, no API keys, no `PAPER_PREFLIGHT_EMAIL`) checks the same 14 papers after the Veracite run, once in its preferred input (`arxiv:<id>` for the arXiv papers, the PDF for PLOS) and once on the same PDFs Veracite read. Its errors and warnings are adjudicated with the same rubric. Findings that are not citation errors under this protocol, such as a preprint that has since been published or a valid DOI written in a form that breaks links, are counted separately and not as false alarms. Results are reported per tool and per input form, with denominators.

## Targets

| Measure | Target |
|---|---|
| Papers processed | 14 |
| Main-bibliography identity recall | at least 98% |
| Verified coverage among extracted references | at least 90% |
| All flags: false alarms among extracted references | at most 2% |
| All flags: precision | at least 80% |
| Confirmed tier: precision | at least 80% |
| Confirmed tier: false alarms among extracted references | at most 1% |
| Confirmed tier: share of real errors | reported (recall of the tier among adjudicated real errors) |

The all-flag targets are the same as in rounds 6 and 7, so the tiers cannot meet them by relabelling. Every flag stays visible in the product, whatever its tier.

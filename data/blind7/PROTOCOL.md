# Seventh independent PDF audit

Registered December 12, 2026. Round 6 is development evidence for the current candidate. The verifier and this protocol are committed before the seventh selection. Newly encountered outcomes never change this frozen run.

- **Selection** follows the [sixth protocol](../blind6/PROTOCOL.md) with the same ordered arXiv categories and PLOS ONE criteria. The selector excludes all previous candidate IDs and all PDFs already downloaded locally. The manifest records every exclusion and the version of each selected paper. No verifier output is used for selection.
- **Execution** uses the browser's six-worker, 40-second-per-reference rule and sequential retry for 1–30 unchecked entries, from an empty cache. The anonymous OpenAlex start gate requires at least 800 free credits and a zero prepaid balance. The lower initial threshold uses the same free-only lookup behavior and the run reports observed throttling and coverage.
- **Review** uses the printed main bibliography as scope. Adjudicate all flags against the citing PDF and primary evidence, along with the preselected three verified references and five field samples per paper. Retain the original results and report unresolved cases separately.
- **Targets** are 14 processed papers, at least 98% main-bibliography identity recall, at least 90% verified coverage among extracted references, at most 2% confirmed false alarms among extracted references and at least 80% alert precision. Preserve the sources and denominators for each measure.

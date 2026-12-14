# BibWarden demo video script (target 2:50, limit 4:00)

**Recording needs the owner's approval first** (SKILL.md rule). This is the script only. It follows the interface deployed on December 13, 2026 (screens as in `submission/shots/1–9`).

Setup before recording:
- Chrome, 1440×900 window, zoom 100%. Hide bookmarks and extensions.
- Live site: https://cs113062273-bot.github.io/SLAY-HACKS/.
- Warm-up, the day of recording: open the site once with **References + claims** selected so both models are cached. Then upload `data/inputs/claims-sample.docx` once and let it finish. Index responses are cached in the browser, so the take on camera runs fast and gives the same results. Live uploads depend on public indexes answering at that moment (8 of 9 live runs on December 13 gave the citation trail). If the trail does not appear on the day, record minutes 0:20–1:35 on **Open the sample manuscript** instead, which replays recorded responses, and show the Word step from the warm-up file.
- Have Microsoft Word (or LibreOffice) ready to open the downloaded file with Track Changes shown.
- Record the screen at 30 fps; record the voice-over separately and lay it over the cut.

| Time | Screen | Voice-over |
|---|---|---|
| 0:00–0:15 | Landing page. Hold on the hero card: "Drinking coffee reduces mortality by 30% in all adults" above the corrected sentence. | "A citation can point to a real paper and still say something the paper never found. This sentence says coffee cuts mortality by thirty percent in all adults. The cited study found an association, in adults aged fifty to seventy-one, and no thirty percent." |
| 0:15–0:25 | **References + claims** is selected. Drag `claims-sample.docx` onto the drop zone. References and claims fill in. | "BibWarden checks every reference and every citing sentence against the cited paper, inside your browser. No account and no API key, and the manuscript stays on your computer." |
| 0:25–1:00 | Issues tab → **Contradicted by source** [3], aspirin. Manuscript on the left, source evidence on the right with "did not result in" highlighted. The correction below: "did not significantly reduce", support 2% → 99%. Click **Approve fix**. | "This sentence says low-dose aspirin significantly reduced cardiovascular risk. The trial it cites says it did not. BibWarden shows the passage, names what differs, which is the direction of the effect, and proposes a correction made only from the source's own words. Then it checks the corrected sentence again: two percent support as written, ninety-nine corrected. Nothing changes until you approve it." |
| 1:00–1:10 | Click **Overstated effect** [1], coffee, then **Approve fix**. | "The same for the coffee claim: the invented thirty percent goes, and the population comes from the study." |
| 1:10–1:35 | Under "Optional", click **Secondary citation** [8]. Citation trail: "Your source repeats this finding from Lindström 2006". Show both passages, then click **Cite Lindström 2006**. | "Sometimes the cited paper is only repeating another study's result. This review credits the Finnish Diabetes Prevention Study. BibWarden follows the citation back, reads the original, checks that it reports the same forty-three percent reduction, and offers to cite it directly." |
| 1:35–1:55 | Export → **Revised manuscript (Word)**. Open the downloaded file in Word: the deleted and inserted words, `[8]` → `[9]`, and `[9] Lindström` added to the reference list, all as tracked changes by BibWarden. | "When you're done, you get your own Word file back with every approved change tracked, ready to send to your co-authors." |
| 1:55–2:25 | Open `…/SLAY-HACKS/#sample-neurips`. Click a **Likely fabricated** row, then **Wrong arXiv ID** [25]: the identifier resolves to a gamma-ray astrophysics paper. | "It also checks the references themselves. This NeurIPS preprint cites papers that no index holds, and an arXiv number that belongs to an astrophysics paper. Title, authors, year, venue and identifier are compared field by field with Crossref, OpenAlex, Semantic Scholar, DataCite and Europe PMC." |
| 2:25–2:42 | Back to the landing page, scroll to **Measured results**. | "On the public benchmark of 104 references, BibWarden scores an F1 of 0.97, against 0.64 for the best of five published checkers. Unseen papers are harder: in our latest frozen audit, four and a half percent of references raised a false alarm. That's why every flag shows its evidence." |
| 2:42–2:50 | Footer with the source code link, then the URL. | "BibWarden is free, and the source is on GitHub. Check your citations before a reviewer does." |

Cut list (if over time): drop 1:00–1:10 first, then shorten 1:55–2:25 to the wrong arXiv ID only.

On-screen text overlays (small, bottom left):
- 0:15 "Models run in the browser: DeBERTa-v3 verifier and e5 retriever, 136 MB, downloaded once."
- 0:25 "The claims sample contains planted errors. Corrections on real misstatements are rarer: see docs/CLAIM_REPAIR.md."
- 1:55 "Samples replay recorded index responses. Uploads use live lookups."
- 2:25 "Sources: Badalova & Mayr 2026 (104 references); eighth frozen audit, 14 PDFs, December 13, 2026."

Do not say "the best" or "the strongest" about HALLMARK: run side by side on the same 831 entries on December 14, paper-preflight scored F1 .949 and BibWarden .937, with fewer false alarms (1.9% vs 4.2%).

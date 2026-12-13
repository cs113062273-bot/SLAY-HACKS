# Market scan, December 13: where BibWarden can be first

Question: what does no citation tool do yet? Answered by checking products, research systems and 2025–2026 papers. "Not found" means we found no public description; it does not prove absence.

## What the market already does

| Capability | Who does it |
|---|---|
| Reference exists, metadata matches | GPTZero, Paperpal Reference Checker, Copyleaks Citation Checker, Grounded AI Veracity (publishers; eWorkflow, SciFlow), paper-preflight, RefChecker, CheckIfExist, Hallucinator, CiteSleuth, CiteVerifier/GhostCite, Pitt HSLS Citation Integrity Audit AI |
| Retraction and editorial notices | scite Reference Check, Veracity, Problematic Paper Screener (Feet of Clay: papers citing retracted work, at corpus scale, not an author tool) |
| Claim supported by the cited paper | Google Antigravity Citation Checker (Gemini, Dec 2026), Manusights, CiteSight, Cite & Slayy, SemanticCite, RefLens (AAAI 2026), CiteAudit, Jenni "Claim Confidence" (lightweight), HallucinationNerd |
| Find a citation for a claim (search) | scite Assistant, CiteTrue, Jenni, SciSpace, Paperpal, Sourcely, CiteLLM (WWW 2026, LaTeX plug-in) |
| Rewrite one claim with an LLM | Manusights |
| Corpus-scale research on miscitation | LAGMiD (WWW 2026, multi-hop chain-of-thought over a citation graph, offline detector), "The Noisy Path from Source to Citation" (ACL 2025, 13M citation pairs, telephone effect), Schneider et al. (ASIS&T 2025, automating Greenberg's distortion types), JMIR Med Inform 2026 (intermediary citations by text similarity and coupling) |

## What we found nobody offering to authors

1. **Following a claim past the cited paper to the work it came from.** When the passage a claim rests on is itself a citation, the cited paper is only repeating someone else. Experts label this "indirect citation" (Citation-Integrity's INDIRECT and INDIRECT_NOT_REVIEW classes), integrity offices call it misattribution, and the telephone-effect study shows fidelity falls with each relay. Existing tools stop at the cited paper. Search-based finders suggest papers that look related, not the work the source credits. Information-literacy guides teach "trace a claim to its original source" as a manual skill.
2. **Checking the relay itself.** If the cited paper supports the claim but the original it credits does not, the claim changed in transit. Greenberg (BMJ 2009) found this by hand for one claim network. We found no author-facing tool that tests it per sentence.
3. **Recovering a source without searching.** When the cited paper does not support the claim, the work it credits for its closest passage often does. That candidate comes from the paper's own bibliography, so it is grounded rather than guessed.

## What BibWarden adds (December 13)

The **citation trail** covers items 1 and 3. For a claim citing one work, if the passages it rests on carry citations (JATS `xref` in Europe PMC full text; parsed citations in arXiv PDFs), BibWarden reads up to three credited works and verifies the claim against each with the same on-device verifier. It reports a secondary citation (the cited paper supports the claim, and so does the original it credits: approve "cite the original"), a recovered source (the cited paper does not support the claim, but a work it credits does), the source's own finding (the credited works were read and none states it), or unresolved. A credited work counts only if it states the same finding: every number and named entity of the claim, and at least half its content words, appear in the passages it was judged on.

Item 2 was built and withdrawn. On the development split, all five relays the first version flagged as broken were citations experts had marked accurate: the cited sentence's citation backed only one clause. Saying a claim "changed in transit" needs more than one verifier score, so BibWarden does not claim it.

Combined with field-level reference verification and evidence-grounded claim repair, this makes BibWarden the only tool we know of that checks a citation at three depths: the reference, the cited text, and the work the cited text credits.

## Sources

- Google Antigravity Citation Checker: https://deepmind.google/blog/scientific-data-curation-citation-verification-with-google-antigravity
- Grounded AI Veracity: https://sciflow.net/press-release-grounded-ai, https://www.alpsp.org/news-publications/industry-news/eworkflow-partners-with-grounded-ai-to-integrate-veracity-2/
- scite Reference Check: https://help.scite.ai/zh/article/how-do-i-use-the-scite-reference-check-u52q0w
- Problematic Paper Screener (Feet of Clay): https://www.ccsd.cnrs.fr/en/2026/07/episciences-adopts-problematic-paper-screener-as-a-tool-for-verifying-bibliographic-references/
- Jenni / Paperpal comparison: https://manusights.com/blog/paperpal-vs-jenni-ai
- CiteLLM: https://arxiv.org/pdf/2602.23075
- SemanticCite: https://arxiv.org/abs/2511.16198v1
- Pitt HSLS tools: https://info.hsls.pitt.edu/updatereport/?p=18185
- RefLens: https://ojs.aaai.org/index.php/AAAI/article/view/42361
- LAGMiD: https://arxiv.org/abs/2603.12290
- Telephone effect: https://arxiv.org/abs/2502.20581
- Citation distortions, automated: https://jodischneider.com/pubs/asist2025.pdf
- Greenberg 2009: https://stafforini.com/works/greenberg-2009-how-citation-distortions/
- Intermediary citations (JMIR 2026): https://medinform.jmir.org/2026/1/e96265
- Misattribution guidance (ORI): https://ori.hhs.gov/node/1527/printable/print
- Review-citing cascades (design notes): https://seandavi.github.io/scriptorium/concepts/knowledge/citations/citation-overreach-research/
- Trace a claim (information literacy): https://openclassrooms.com/en/courses/9118016-locate-credible-relevant-information/9121311-trace-a-claim-to-its-original-source

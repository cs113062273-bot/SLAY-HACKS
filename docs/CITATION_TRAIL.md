# Citation trail: following a claim back to the work its source credits

A citing sentence often names a paper that is only repeating someone else's result: a review, or an introduction that summarises an earlier trial. Experts call this an *indirect citation*. Citation-Integrity (Sarol et al., *Bioinformatics* 2024) gives it its own labels, and research-integrity offices treat it as misattribution. Every citation checker we found stops at the cited paper ([market scan](../research/MARKET_SCAN_DEC13.md)). BibWarden follows one step further.

## What it does

For a claim citing a single work whose source is open full text (Europe PMC JATS, or an arXiv PDF):

1. **Where the claim rests.** The claim check retrieves and verifies passages as usual. Full-text sources keep, per sentence, the works that sentence cites: JATS `xref` → `ref-list` entry with its DOI, PMID or PMCID; arXiv PDFs through the parsed in-text citations. Sentence text is identical to the previous pipeline (checked on 38 of 38 JATS articles).
2. **The citing passage.** Among the claim's top passages that cite something, the one the verifier rates highest on its own is taken. If the claim is supported, that passage must support it alone (≥ 0.5), so a claim backed by the source's own result is not sent elsewhere.
3. **The credited works.** Up to three works cited by that passage are resolved by DOI, arXiv ID or PMID (Europe PMC), or else by verifying the printed reference like any manuscript reference. Each is read like a cited source (open full text, else abstract) and the claim is verified against it.
4. **Same finding, not just the same topic.** A credited work counts only if its two best passages repeat every *anchor* of the claim (numbers, acronyms, mixed-case and inner capitalised names; p-values excluded) and at least half of its content words. Without this gate, the first development run found related but different results judged "supported".
5. **Skipped:** claims that name the cited work's first author ("Smith et al. found …"), whose attribution is deliberate; claims citing several works.

| Outcome | Meaning | What the user can do |
|---|---|---|
| Secondary citation | The cited paper supports the claim, and the work it credits states the same finding | Approve "Cite <original>"; recorded in the correction log and JSON |
| Original source found | The cited paper does not support the claim, but a work it credits does | Same; the claim-repair pane is hidden because the claim was right, only the citation was wrong |
| The source's own finding | Every credited work was read and none states the finding | Nothing to change; shown as context |
| Unresolved | A credited work could not be read, or support was partial | Shown with what was read |

Up to 25 trails run automatically per audit (unsupported claims first); the rest wait for "Follow the citation back". The candidate always comes from the cited paper's own bibliography: nothing is searched, so nothing is guessed.

### What we built and withdrew

The first version also reported **lost in relay**: the cited paper supports the claim but the original it credits does not. On the development split all five such reports were citations experts had marked accurate. The citing sentence's citation backed only one clause, and the rest was the source's own work. One verifier score cannot tell "changed in transit" from "added by the citing paper", so the outcome was removed.

## Demonstration

The sample manuscript (landing page → **Open the sample manuscript**) cites a review for a trial result:

> Intensive lifestyle counselling reduced the incidence of type 2 diabetes by 43% over a median follow-up of 7 years [8].
> [8] Hu FB. Globalization of diabetes: the role of diet, lifestyle, and genes. *Diabetes Care* 2011.

Hu 2011 supports the sentence (0.99), and its passage reads "A follow-up of the Finnish Diabetes Prevention Study showed a 43% reduction in diabetes risk over a median of 7 years after discontinuation of active counseling", crediting Lindström et al., *Lancet* 2006. The Lindström abstract reports "indicating 43% reduction in relative risk" and passes the same-finding gate. BibWarden reports a secondary citation and offers **Cite Lindström 2006**. In a separate run of the same code on two more claims citing this review, the 21% whole-grain result is traced to de Munter 2007, and a TV-viewing claim whose credited work does not repeat the number stays unresolved.

Browser test: `npx tsx app/scripts/trail-e2e.ts <screenshot-dir>` (OpenAlex blocked, recorded responses). It asserts the outcome, approves the change and checks that the exported correction log records it. Screenshot: [`submission/shots/9-citation-trail.png`](../submission/shots/9-citation-trail.png).

## Evaluation on Citation-Integrity

`app/scripts/eval-trail.ts` runs the product code on Citation-Integrity claims that cite one of its 100 open-access PMC articles. The cited article's JATS from Europe PMC is the source, and the credited works are fetched by DOI or PMID. Claims whose article has no open full text are skipped. Splits are the corpus's own. Dev and train were used to set the gates; test was run once, afterwards, with no changes.

### Development split (184 single-citation claims)

| | Count |
|---|---|
| No open full text (skipped) | 17 |
| Traceable (single work, citing passages present, author not named) | 66 |
| Citing passage strong enough to follow | 47 |
| Secondary citation | 0 |
| Original source found | 1 (a ferret-model claim; plausible on reading) |
| Source's own finding | 4 (all four expert-labelled accurate) |
| Unresolved | 42 |

The three dev claims labelled INDIRECT cite articles without open full text, so dev measures restraint, not recall. Five decisive outcomes, none contradicting the expert label.

### Training split

1,003 single-citation claims. 261 skipped for lack of open full text, 406 traceable, 311 with a passage strong enough to follow.

| Expert label | Traceable | Followed | Secondary citation | Original source found | Source's own | Unresolved |
|---|---|---|---|---|---|---|
| Accurate | 284 | 205 | 13 | 1 | 44 | 147 |
| Indirect | 16 | 13 | 2 | 0 | 6 | 5 |
| Not accurate (other) | 72 | 61 | 0 | 0 | 3 | 58 |
| No evidence | 34 | 32 | 0 | 1 | 0 | 31 |

What this shows:

- **It never vouched for a bad citation.** No claim that experts marked inaccurate or unsupported was told "Secondary citation".
- **Both "Original source found" cases point to the right paper.** A claim that lncRNAs are classed as sense, antisense, divergent and intergenic was labelled *no evidence* in the cited paper. The trail followed the cited paper's passage to GENCODE v7 (Derrien 2012), whose full text gives that classification. The other case, a bare "hACE2 transgenic mice" that the verifier could not judge, led to McCray 2007, the paper that introduced K18-hACE2 mice.
- **"Secondary citation" agrees with the experts' INDIRECT label 2 times in 15.** That is three times the base rate (13 of 311 followed claims are INDIRECT), but it is still a minority. In the other 13, the cited paper does support the claim and also credits an earlier work. Experts did not call these citations wrong. Three are methods citations ("as previously described"), two come from one paper citing its companion review, and the rest are background statements. Some are weak matches on reading: "RNA-seq has demonstrated itself as a superior approach" was matched to a review that only introduces RNA-seq. For this reason the product shows "Secondary citation" as a muted row with an optional citation change, never as an error.
- **Recall of INDIRECT is low:** 2 of 19. Six INDIRECT claims were judged to be the source's own statement, five stayed unresolved, and three had no followable passage.

No gate was changed after the train run. The two failure kinds (methods citations, weak lexical matches) are visible, but neither suggests a gate that would not also be fitted to these 15 cases.

### Test split (held out, one run)

266 single-citation claims, same code as train. 82 skipped, 102 traceable, 76 followed.

| Expert label | Traceable | Followed | Secondary citation | Original source found | Source's own | Unresolved |
|---|---|---|---|---|---|---|
| Accurate | 72 | 50 | 2 | 2 | 14 | 32 |
| Indirect | 2 | 2 | 0 | 0 | 0 | 2 |
| Not accurate (other) | 16 | 12 | 0 | 0 | 2 | 10 |
| No evidence | 12 | 12 | 0 | 0 | 0 | 12 |

- Again, no inaccurate or unsupported claim was told "Secondary citation".
- The test split has only two INDIRECT claims, and both stayed unresolved, so it says nothing about recall.
- The two "Secondary citation" notes are both on accurate background claims: an EHR case–control design credited to the authors' earlier studies, and the CD44+/CD24− signature credited to Hennessy 2009 and Creighton 2009. Each is a reasonable optional change, not an error the experts would flag.
- **Both "Original source found" results are unneeded.** In each, experts judged the cited paper accurate, but the main verifier did not find the support. The trail then offered a related paper: Chandrashekar 2020 for a macaque re-challenge claim, and Mercado 2020 for "the protection level established in nonhuman primates". Both papers are on topic, but the original citation was already right. On train, both results of this kind were correct. On test, neither was needed.

Taken together, the trail is quiet and rarely wrong about *bad* citations. Its suggestions are optional, and they fire mostly on citations that were already acceptable. It is a tool for reading the citation chain, not a detector of indirect citation.

## Limits

- Only open full text carries per-sentence citations. On abstracts, the trail does not run.
- One step only: the credited work is not itself followed.
- The same-finding gate is lexical. A credited work that states the finding in other words is not counted, which keeps false suggestions down and makes the trail quiet.
- A credited work identified only from its printed reference text depends on reference verification and is skipped when that fails.

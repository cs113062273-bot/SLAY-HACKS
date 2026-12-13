# Citation trail: following a claim back to the work its source credits

A citing sentence often names a paper that is only repeating someone else's result: a review, or an introduction that summarises an earlier trial. Experts call this an *indirect citation*. Citation-Integrity (Sarol et al., *Bioinformatics* 2024) gives it its own labels, and research-integrity offices treat it as misattribution. Every citation checker we found stops at the cited paper ([market scan](../research/MARKET_SCAN_DEC13.md)). BibWarden follows one step further.

## What it does

For a claim citing a single work whose source is open full text (Europe PMC JATS, or an arXiv PDF):

1. **Where the claim rests.** The claim check retrieves and verifies passages as usual. Full-text sources keep, per sentence, the works that sentence cites: JATS `xref` → `ref-list` entry with its DOI, PMID or PMCID; arXiv PDFs through the parsed in-text citations. Sentence text is identical to the previous pipeline (checked on 38 of 38 JATS articles).
2. **The citing passage.** Among the claim's top passages that cite something, the one the verifier rates highest on its own is taken. If the claim is supported, that passage must support it alone (≥ 0.5), so a claim backed by the source's own result is not sent elsewhere.
3. **The credited works.** Up to three works cited by that passage are resolved by DOI, arXiv ID or PMID (Europe PMC), or else by verifying the printed reference like any manuscript reference. Each is read like a cited source (open full text, else abstract) and the claim is verified against it.
4. **Same finding, not just the same topic.** A credited work counts only if it passes two tests (`sameFinding` in `core/trail.ts`):
   - *Wording:* its two best passages repeat every *anchor* of the claim (numbers, acronyms, mixed-case and inner capitalised names; p-values excluded) and at least half of its content words. Without this gate, the first development run found related but different results judged "supported".
   - *Study result:* the claim is aligned with the work by the same code that claim repair uses (`alignClaim` in `core/claimRepair.ts`), on direction, certainty (randomised or observational), population, scope, outcome, effect size and significance. Any departure that would make repair rewrite the claim also stops the trail: an opposite or null effect, another outcome or population, a causal claim resting on an association, a broader scope, or a number the work does not print. The pane shows the comparison under the credited work's quotes ("Compared on Direction ✓ Certainty ✓ Outcome ✓ Effect size ✓"). A claim with no study result to compare says so ("matched on its wording").
5. **Skipped:** claims that name the cited work's first author ("Smith et al. found …"), whose attribution is deliberate; claims citing several works.

| Outcome | Meaning | What the user can do |
|---|---|---|
| Secondary citation | The cited paper supports the claim, and the work it credits states the same finding | Optional. Approve "Cite <original>": the revised manuscript cites it in this sentence and adds it to the reference list. Listed under "Optional", not counted as an issue |
| Original source found | The cited paper does not support the claim, but a work it credits does | Approve the change, as above. Counted as an issue. The claim-repair pane is hidden because the claim was right, only the citation was wrong |
| The source's own finding | Every credited work was read and none states the finding | Nothing to change; shown as context |
| Unresolved | A credited work could not be read, or support was partial | Shown with what was read |

Up to 25 trails run automatically per audit (unsupported claims first); the rest wait for "Follow the citation back". The candidate always comes from the cited paper's own bibliography: nothing is searched, so nothing is guessed.

### What an approved change does

Numeric citation styles only. The approved work gets the next free number (one number per work, however many sentences take it). Only the approved sentence's marker changes: `[8]` → `[9]`, and `[3, 8]` → `[3, 9]`, with ranges expanded and re-joined. Other sentences citing the old work keep it, and so does the reference list. The new entry is added after the last one, printed like it (`[9] Lindström J, …, et al. Sustained reduction … Lancet. 2006;368:1673–1679. doi:…`).

- Pasted, TXT and Markdown input: "Revised manuscript" carries both changes.
- Word input: the marker change is a tracked deletion and insertion, and the new reference is a tracked inserted paragraph with the reference list's style. Rejecting it in Word removes the whole entry.
- Author-year manuscripts keep the change in the correction log only.

### What we built and withdrew

The first version also reported **lost in relay**: the cited paper supports the claim but the original it credits does not. On the development split all five such reports were citations experts had marked accurate. The citing sentence's citation backed only one clause, and the rest was the source's own work. One verifier score cannot tell "changed in transit" from "added by the citing paper", so the outcome was removed.

## Demonstration

The sample manuscript (landing page → **Open the sample manuscript**) cites a review for a trial result:

> Intensive lifestyle counselling reduced the incidence of type 2 diabetes by 43% over a median follow-up of 7 years [8].
> [8] Hu FB. Globalization of diabetes: the role of diet, lifestyle, and genes. *Diabetes Care* 2011.

Hu 2011 supports the sentence (0.99), and its passage reads "A follow-up of the Finnish Diabetes Prevention Study showed a 43% reduction in diabetes risk over a median of 7 years after discontinuation of active counseling", crediting Lindström et al., *Lancet* 2006. The Lindström abstract reports "indicating 43% reduction in relative risk" and passes the same-finding gate. BibWarden reports a secondary citation and offers **Cite Lindström 2006**. In a separate run of the same code on two more claims citing this review, the 21% whole-grain result is traced to de Munter 2007, and a TV-viewing claim whose credited work does not repeat the number stays unresolved.

Browser test: `npx tsx app/scripts/trail-e2e.ts <screenshot-dir>` (OpenAlex blocked, recorded responses). It asserts the outcome and approves the change. It then checks three outputs: the correction log records the change; the revised manuscript ends the sentence with `[9].` and lists `[9] Lindström …` right after `[8] Hu …`; and a Word copy of the sample (`data/inputs/claims-sample.docx`) comes back with `[8]` → `[9]` tracked and the new reference as a tracked paragraph. mammoth reads the accepted text with the new entry, and [8] keeps its italic journal name. Screenshot: [`submission/shots/9-citation-trail.png`](../submission/shots/9-citation-trail.png).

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

## Does the study-result test separate the same finding from the same topic?

`app/scripts/eval-same-finding.ts`. Citation-Integrity claims that experts marked ACCURATE against one cited abstract, with the evidence sentences they chose, are pairs where the cited text states the finding (2,881 pairs, all splits). Each claim was then changed by a fixed rule so that the topic and almost every word stay but the finding differs: the first effect verb reversed, the first population swapped, "associated with" → "caused", the first percentage doubled. A variant is counted only where the wording test accepted the original.

| Still called "the same finding" | n | Wording test alone | Wording + study result |
|---|---|---|---|
| Original claims (should stay) | 2,881 | 302 (10%) | 294 (10%) |
| Direction reversed | 54 | 47 (87%) | 35 (65%) |
| Population swapped | 17 | 12 (71%) | 11 (65%) |
| Association → "caused" | 7 | 7 (100%) | 4 (57%) |
| Percentage doubled | 7 | 0 | 0 |

The structured test rejects 12 of 47 reversed directions, 1 of 12 swapped populations and 3 of 7 claims upgraded to causal, all of which the wording test let through. It costs 8 of 302 accurate pairs. The wording test alone already catches changed numbers.

The direction row first read 40 of 47. The shared alignment then flagged a reversed direction only when the source reported *no* effect: a source reporting the opposite change counted as a match. That case was added for both the trail and claim repair ("Opposite effect"). The source's change word must sit within five words of the claim's outcome, and no same-direction word may. A looser first version flagged 15 of 2,881 accurate claims against their own evidence; this one flags 4. Most of the 35 reversals still accepted (24) have no main verb the claim parser knows ("inhibits", "promotes", or "higher" and "lower" used as adjectives), so there is nothing structured to compare.

Re-scoring the dev, train and test trail runs with the combined test (`app/scripts/rescore-trail.ts`, on the stored passages) changes no outcome. Only 84 of the 434 followed claims carry any study-result field, and none of the 22 that ended as a secondary citation or an original source found does. They are background statements. So the structured test guards quantitative claims such as the Lindström example. It does not explain the 13 accurate train claims marked secondary.

## Limits

- Only open full text carries per-sentence citations. On abstracts, the trail does not run.
- One step only: the credited work is not itself followed.
- The wording test misses a credited work that states the finding in other words. This keeps false suggestions down and makes the trail quiet.
- The study-result test only sees what the claim parser recognises. Verbs such as "inhibits" and "promotes", and "higher" or "lower" used as adjectives, give it nothing to compare (see the controlled test above).
- A credited work identified only from its printed reference text depends on reference verification and is skipped when that fails.

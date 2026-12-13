# Evidence-grounded claim repair

When a citing sentence departs from its source, BibWarden names the dimension it departs on and proposes the smallest rewrite that the cited text itself supports. Each rewrite is checked again by the same verifier before it is shown. If nothing built from the source passes that check, no rewrite is offered.

## How it works

1. **Align.** `alignClaim` (`app/src/core/claimRepair.ts`) compares the claim with the passages the verifier read. It checks seven dimensions and gives each a status of *match*, *conflict*, *overstated* or *not in source*:

   | Dimension | What departs | Example |
   |---|---|---|
   | Direction | The claim invents an effect the source reports as absent, or reverses one. A reversal counts only when the source's change word sits within five words of the claim's outcome and no same-direction word does. The predicate is a clinical or laboratory effect verb (reduce, inhibit, promote, up-/down-regulate…) or a copular comparative ("was higher"). | "significantly reduces" vs "did not reduce"; "increases" vs "decreased" |
   | Certainty | Causal wording for an observational design. The design comes from the source: randomized methods vs cohort or association wording. | "reduces" vs "inverse association" |
   | Population | A different or contradicted group | "with type 2 diabetes" vs "without diabetes" |
   | Scope | A generalization past the studied group | "all adults" vs "aged 50 to 71 years" |
   | Outcome | A different endpoint for the main predicate | "mortality" vs "progression" |
   | Effect size | A change amount that the source does not print | "by 30%" |
   | Significance | Merged into Direction when the source reports no effect | |

2. **Edit, under a copy constraint.** `repairEdits` proposes edits of three kinds only:
   - deleting words;
   - copying a phrase verbatim from a source sentence;
   - a fixed vocabulary for negation and association ("did not significantly reduce", "is associated with lower");
   - for a reversed effect, the source's own change verb in the claim's tense ("increased" → "decreased"), or the opposite comparative ("higher" → "lower").

   No language model writes text. A word the source does not contain cannot appear in a correction.
3. **Re-verify.** `searchRepair` (`app/src/engine/repair.ts`) combines the edits for every blocking dimension, at most 24 combinations and 30 verifier calls per claim. Each candidate is rechecked with retrieval and the verifier. A candidate is accepted only when the verifier labels it Supported and a fresh alignment finds no blocking departure. Among accepted candidates, the one with the fewest edits wins.
4. **Review.** The correction shows a word-level diff and, for each edit, the source sentence it came from, with verifier support before and after. Nothing changes until the reader approves. Approved sentences are substituted into the user's own text ("Revised manuscript" export). Every proposal, approval and refusal is listed in a correction log (Markdown) and in the JSON export.

The citation trail uses the same alignment to decide whether a credited work states the claim's finding ([CITATION_TRAIL.md](CITATION_TRAIL.md)). One rule, `isBlocking`, decides both what repair must fix and what stops the trail.

The search runs in the background after the claim batch. It starts with contradictions, then the other blocking departures.

## Results

**Planted errors** (`app/public/samples/claims.txt`, real NEJM and Lancet papers, browser end-to-end `scripts/repair-e2e.ts`):

| Claim | Departure found | Correction | Support before → after |
|---|---|---|---|
| Coffee [1] | Certainty, Scope, Effect size | "Drinking coffee is associated with lower mortality in adults aged 50 to 71 years" | 3% → 82% |
| Vitamin D [2] | Direction | "…does not significantly reduce the incidence of invasive cancer" | 9% → 99% |
| Aspirin [3] | Direction | "…did not significantly reduce the risk…" | repaired |
| Semaglutide [4] | Population | "…with preexisting cardiovascular disease and overweight or obesity but without diabetes" | 95% → 99% |
| Dapagliflozin [5] | none (correct claim) | untouched | Supported |

In claim [4], the verifier alone rated the wrong population at 95% support. Only the alignment caught it.

**Natural citations** (Zhang & Abernethy workbook, expert labels; 238 of 250 pairs had an abstract; `scripts/eval-repair.ts`): the search ran on all 201 claims not labelled Supported and offered **no rewrite**. Departures were reported on 8 claims, mostly an effect size absent from the abstract. No expert-supported claim was rewritten.

Rerun on December 13 with the opposite-effect check and the wider verb and comparative parser (`.runs/natural-repair-after.json`): still **no rewrite** on any of the 238 claims. So there were no new corrections to check against the sources, and no expert-supported claim was rewritten. Only one claim's alignment changed: a supported "…was significantly higher than on day 2" is now read as a comparative, and "significant" is marked as not printed in the abstract, which does not trigger repair. Why repair stays silent on these natural errors: of the 118 claims experts judged partial or unsupported, the search found no source wording that could support the claim in 107. These are citations to a paper that does not discuss the point, which no rewording can fix. In 5 more, a departure was found but no edit copied from the source resolved it. For these citations the useful outputs are the flag itself ("Not supported", "Source looks unrelated") and, where the cited paper credits a work that does support the claim, the citation trail. Claim repair is for misstatements of a source that does discuss the finding, as in the sample manuscript.

**Natural misstatements** (Citation-Integrity, December 13, `.runs/ci-misstate-*.json`). The Zhang & Abernethy errors are mostly wrong-paper citations, so repair was also run on claims that misstate a paper that does discuss the point. These are single-citation claims that experts labelled CONTRADICT, OVERSIMPLIFY or MISQUOTE against one cited abstract: 98 claims, 93 with an abstract. 150 ACCURATE claims, every k-th, were a control. Each correction was read against the abstract and the experts' evidence sentences.

- **First run (code as of f1f197e):** 2 corrections on misstatements and 3 on accurate controls. None held up against the source.
  - train-608, MISQUOTE. "34% of new HIV infections occurred in individuals aged 15–29" became "aged 13 to 29 years". In the source, 34% is the *increase* among young MSM, not a share of infections, so the main error stayed. The verifier gave it 0.88.
  - dev-78 and dev-92, ACCURATE. The noun "increase" in "a significant increase" and "significant increases in" was read as the verb. The certainty edit then produced "a significant are associated with higher among American adults".
  - dev-30, ACCURATE. "Child–Pugh A 19%" read the class label "A" as an article, so 19% had to appear as an amount of change and was deleted.
  - train-605, MISQUOTE. Deleting "47%" left "a increase".
- **Fixes**, all general and all in the shared alignment:
  - a change noun is not the verb ("a significant increase", "increases in", "48% increase");
  - "a/an" before a number counts as an amount of change only when a change word follows the number;
  - a share ("34% of") must be printed as a share, not as an amount of change;
  - a bracketed interval may sit between a number and its change word;
  - "a/an" agrees with the word that follows after a deletion.

  A first version of the noun rule created a new false correction ("48% do not increase", train-589). The percent rule fixed it.
- **Final run:** 1 correction on the 93 misstatements, 0 on the 124 accurate controls that had an abstract, and still 0 on Zhang & Abernethy. The correction is partly valid. train-605 now reads "experienced an increase in the estimated annual number of new infections". The wrong figure goes (the source says 48%), but the second half of the sentence (comparison with white and Hispanic MSM) is not in the abstract at all, and support stays at 0.51. The better edit would put 48% in, and the method does not yet do that here.
- **Why so few:** of the 58 misstatements where repair ran, 42 ended with "the cited text offers no wording that would support the claim", and 14 found a departure that no copied edit resolved.
- **What this says about detection:** the verifier calls 40 of the 93 misstatements "supported". These errors are often one number, one qualifier or one subgroup, and the verifier misses them. The alignment names a departure on 16.
- These sets were used to find the defects above, so the final run is development evidence, not a held-out test.

The planted errors are the kinds this method targets. The natural errors are mostly a wrong or unrelated source, which no rewrite from that source can fix. When nothing qualifies, the report says so ("No correction offered… cite a work that reports this finding, or remove the claim"). It does not produce plausible text the source does not back.

## Related work

- Evidence-based factual error correction: Thorne & Vlachos 2021.
- VENCE (verifier-guided iterative editing): Chen et al. 2023.
- ZeroFEC: Huang et al. 2023.
- SciFix: scientific claim correction with LLMs.

These systems target encyclopedia or scientific claims and rewrite them with generative models. BibWarden's method differs in three ways:
- It runs inside a manuscript review, on every citing sentence together.
- Edits are restricted to the cited text's own words, which makes each edit traceable to one sentence.
- Certainty is judged from the study design.

Causal wording in observational research is a documented problem (Haber et al. 2022). Manusights offers a single-claim rewrite through a hosted LLM. BibWarden's correction runs on the device.

## Limits

- Alignment uses lexical patterns tuned on medical and clinical-trial prose. Other fields will see fewer departures named.
- A correction is only as good as the passages retrieved. With only an abstract, effect sizes in the full text are reported as absent from the cited text.
- The planted sample was written by us. On natural citations the method is conservative: 0 corrections on 238 Zhang & Abernethy claims, 1 partly valid correction on 93 Citation-Integrity misstatements and none on 124 accurate controls. It does not yet show that it helps authors with natural errors.
- The verifier misses many fine-grained natural misstatements (40 of 93 scored supported), and repair only runs where a departure or a non-supported label is found.

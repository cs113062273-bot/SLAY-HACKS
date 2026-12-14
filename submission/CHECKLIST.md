# SLAY HACKS 2026 submission checklist

The [current Devpost schedule](https://slayy-hacks.devpost.com/details/dates) closes submissions on **December 25, 2026 at 17:00 EST** (December 26 at 06:00 Taiwan time). It lists judging on December 26–30 and results on December 31, EST. The [rules body](https://slayy-hacks.devpost.com/rules) retains December 7 and refers to the deadline shown on the submission page. Rechecked December 12, 2026.

## Required by the rules

| Item | Status | Owner |
|---|---|---|
| Eligibility: every team member is a student above the age of majority | confirm | you |
| Project name and overview | drafted in `submission/DEVPOST.md` | done |
| Problem and solution | drafted | done |
| AI implementation (models, frameworks) | drafted, with model sizes and training data | done |
| **Working demo link** with access instructions | live at https://cs113062273-bot.github.io/SLAY-HACKS/; production E2E passed; five live inputs passed again on amended source 3e47ac9 (VALIDATION.md) | agent |
| Screenshots | `submission/shots/` at 1500×1000 (3:2): landing, fabricated reference, wrong identifier, wrong details, retracted work, supported claim, needs-review claim, claim repair (1–8 retaken from the deployed site on December 13); `9-citation-trail.png` (secondary citation in the sample, from `npx tsx scripts/trail-e2e.ts`). Regenerate 1–8 with `VERACITE_URL=<site> npx tsx scripts/shots.ts` | done; pick 4–6 |
| **Source repository** with docs and setup steps | README.md; repo `cs113062273-bot/SLAY-HACKS` | public repository confirmed |
| Disclose significant limitations and external dependencies | README "Responsible use" and DEVPOST "Limitations" | done |
| Description matches what the product actually does (misrepresentation = disqualification) | every claim is tied to a reproducible script | done |
| Third-party licences respected | models: MIT (DeBERTa-v3 NLI base), MIT (e5-small-v2); datasets cited | done |

## Recommended

| Item | Status |
|---|---|
| 2–4 minute demo video | script in `submission/DEMO_SCRIPT.md`; **recording needs your approval** (SKILL.md rule) |
| Built-with tags | listed in DEVPOST.md |
| Thumbnail / cover image | [Claim repair in the review workspace](shots/8-claim-repair.png) (current interface; the December 2 `desktop-*.png` shots predate the December 12 workspace) |

## Before pressing Submit

1. Run `VERACITE_URL=https://cs113062273-bot.github.io/SLAY-HACKS/ npx tsx scripts/live-e2e.ts` (cross-origin isolation, site asset errors, all five inputs, exports and claim support). A private-window check on a second physical machine is still the owner's final check.
2. Run `VERACITE_URL=https://cs113062273-bot.github.io/SLAY-HACKS/ npx tsx scripts/privacy-audit.ts ../data/inputs/test.docx` against the live site: no non-GET requests and no body-text windows observed in requests. Reference metadata is expected to leave the device. These environment-variable examples use Bash; PowerShell uses `$env:VERACITE_URL='https://cs113062273-bot.github.io/SLAY-HACKS/'` first.
3. Check that the Devpost text, README and landing page show the same numbers.
4. Make the repository public (or confirm judges can access it).
5. Submit on Devpost **at least a day early**. Devpost lets you edit until the deadline.

## How each judging criterion is met

| Criterion (weight) | Where the evidence is |
|---|---|
| Innovation & Creativity (30) / Innovation & Originality (25) | Field-level cross-verification + claim support with evidence in one free in-browser tool; comparison in `COMPARISON.md` |
| Technical Execution & Complexity (30) / Technical Implementation (25) | Layout-aware PDF parsing, scholarly index integrations with failure handling, a fine-tuned 4-bit DeBERTa running in WebAssembly, public benchmarks and eight frozen PDF audits |
| Design & UX (20) / UX & Presentation (15) | Landing shows a real confirmed error with its correction; flags graded Confirmed / Possible / Not located with the evidence sentence; two audit scopes, streamed results, three-panel review workspace with manuscript and published record side by side, approved bibliography changes, keyboard navigation |
| Presentation & Impact (20) / Real-World Impact (20) | Fabricated-citation statistics from *The Lancet* and NeurIPS 2025; deployable static site, no account |
| AI Integration & Responsible Use (15) | Calibrated labels (no verdict where the model is unreliable), evidence shown for every claim, compound claims scored part by part, your own PDF of the cited paper checked locally, private by design, limitations disclosed |

## Owner decisions still open (December 12)

- [x] Run paper-preflight 1.0.0 on the same data (HALLMARK v1.2.3, Zenodo 104, the eighth-audit papers) for a same-scorer comparison, at zero cost with no email or keys set. Approved December 12; run December 14 after the eighth audit and the HALLMARK v1.2.3 one-shot. Results in COMPARISON.md: HALLMARK F1 .949 vs BibWarden .937; Zenodo .806 vs .971; eighth-audit papers 58–65% vs 93% verified, 4.9–10.4 vs 4.5 false alarms per 100 references, one real error each.
- [x] Name: renamed from Veracite to BibWarden (owner approved December 12; Veracite collided with veracite.ch and the VeraCite CLI). Internal identifiers (model folder, cache keys) keep the old working name.
- [ ] Preliminary usability study (BibWarden vs manual vs a free general LLM; time to first actionable error, new errors re-adjudicated blind to condition): protocol in docs/HUMAN_STUDY.md; needs 8-12 participants recruited by the owner.
- [ ] Demo video recording: owner says not yet (December 12); the core still has open work.

## Current acceptance gates (November 22)

- [x] Public push and free Pages deployment authorized; owner reports Pages enabled.
- [x] `npm run build` passes the actual application TypeScript project and production build. CI now uses that command.
- [x] Zenodo F1 .971; HALLMARK dev 310 rows F1 .986, FPR 0, on the current core (`ad06636`, offline replay of recorded responses so rate limits cannot distort the result; `data/reg_*_replay2.txt`).
- [x] Frozen set-2 results and sampled misses disclosed; historical test results distinguished from current regressions.
- [x] Production URL responds; amended source 3e47ac9 build/deployment succeeded in workflow 44776807750.
- [x] Fresh-profile five-input E2E passes again on amended source 3e47ac9, without sample snapshots (production-inputs-amended.json).
- [x] Final-version production privacy audit passes on DOCX (3 refs, 2 claim tasks, 5 body windows); scope and unavailable source in VALIDATION.md.
- [x] Independent set 3 selection complete (14 PDFs, 67 rejected records); selection identity 497cb22 and separate pre-run audit freeze 3e47ac9 preserved.
- [x] Independent set 3 ran once at `3e47ac9` and every flag, the 70-reference field sample and the 42-reference miss sample were reviewed (`data/blind3/`, `docs/EVALUATION.md`).
- [x] Extraction completeness ≥95%: 964/969 (99.5%), 14/14 PDFs, no excess entries. Coverage 81.1% verified.
- [ ] False alarms ≤2%: **not met** on independent data (98/964, 10.2%; median paper 3.7%). After the post-set-3 fixes, the same (now spent) set shows 45 flags instead of 101, about 4.4% false alarms; after the systemic pass the three spent sets show about 1.0% / 1.5% / 1.45% (development evidence only, EVALUATION.md). A frozen blind set 4 is needed for an independent figure.
- [ ] A 95/100 readiness claim is not justified while the false-alarm gate fails on independent data.

Live target: https://cs113062273-bot.github.io/SLAY-HACKS/. No video will be recorded and no Devpost submission will be made without the owner's later instruction.

## December 1 acceptance update

Fourth frozen PDF audit complete. The candidate at `5155430` scored 469/589 (79.6%) capped count completeness, 18/469 (3.84%) false alarms and 373/469 (79.5%) verified coverage. Full review and scope corrections are in `docs/EVALUATION.md` and `data/blind4/`. All three pre-registered quality targets remain open for a new independent end-to-end evaluation of the repaired candidate.

## December 12 acceptance update

Eighth frozen PDF audit complete at `6b9e7b2`: 772/778 (99.23%) main-bibliography recall, 716/772 (92.75%) verified coverage, 35/772 (4.53%) false alarms and 1/36 alert precision; confirmed tier 0/2 precision and 2/772 (0.26%) false alarms. Recall, coverage and the confirmed-tier false-alarm ceiling passed; all-flag false alarms, precision and confirmed-tier precision failed. Flags were judged with tiers hidden; 70 parsed references, 42 verified references and each paper's scope were reviewed (`data/blind8/`, `docs/EVALUATION.md`). The landing page, README, COMPARISON and DEVPOST show the eighth-audit numbers.

Seventh frozen PDF audit complete at `054ec1d`: 717/727 (98.62%) main-bibliography recall, 626/717 (87.31%) verified coverage, 39/717 (5.44%) confirmed false alarms and 5/45 alert precision. Recall passed; coverage, false alarms and precision failed. Every flag, 70 parsed references, 42 verified references and each paper's scope were reviewed (`data/blind7/`, `docs/EVALUATION.md`). Fixes since the audit are development evidence on spent data. The landing page, README, COMPARISON and DEVPOST now show the same seventh-audit numbers.

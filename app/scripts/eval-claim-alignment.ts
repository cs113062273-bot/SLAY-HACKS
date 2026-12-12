import { readFileSync } from 'node:fs';
import { bm25 } from '../src/core/bm25';
import { compareClaimEffects } from '../src/core/claimAlignment';
import { ambiguousEffect, mainClauseOppositeEffect, oppositeEffect } from '../src/core/claimProbe';
import { splitSentences } from '../src/core/doc';
import { assessClaim, CLAIM_CONFIG, combineParts } from '../src/engine/claimConfig';
import { claimParts } from '../src/core/claimParts';

type Example = {
  claim: string;
  passages: string[];
  probs?: number[];
  label?: 'supported' | 'review' | 'unclear' | 'mention';
  parts?: { probs: number[] }[];
  original?: number | null;
  alternate?: number | null;
  prose?: string;
};
const mode = process.argv[2];
const examples: Example[] = JSON.parse(readFileSync(0, 'utf8'));
const results = examples.map(({ claim, passages, probs, original, alternate, prose, label, parts }) => {
  if (mode === 'parts') return claimParts(claim);
  // 'combine': downgrade only (the pre-registered rule); 'combine-up': downgrade and upgrade (Amendment 1)
  if (mode === 'combine' || mode === 'combine-up') return combineParts(label!, parts ?? [], 1, false, mode === 'combine-up');
  if (mode === 'probe') return oppositeEffect(claim) ?? null;
  if (mode === 'main-probe') return mainClauseOppositeEffect(claim) ?? null;
  if (mode === 'probe-replay') {
    const legacy = oppositeEffect(claim);
    const guarded = mainClauseOppositeEffect(claim);
    if (guarded && guarded !== legacy) throw new Error('Guard changed the archived hypothesis');
    const downgrade = prose === 'supported' && typeof original === 'number' && typeof alternate === 'number'
      && ambiguousEffect(original, alternate);
    return {
      legacyEligible: !!legacy,
      guardedEligible: !!guarded,
      legacy: legacy && downgrade ? 'unclear' : prose,
      guarded: guarded && downgrade ? 'unclear' : prose,
    };
  }
  if (mode === 'sentences') return passages.flatMap(splitSentences);
  if (mode === 'rank') return bm25(claim, passages).map((score, position) => ({ score, position }))
    .sort((a, b) => b.score - a.score).slice(0, CLAIM_CONFIG.topK).map(({ position }) => position);
  const evidence = passages.map((text) => ({ text }));
  const aligned = compareClaimEffects(claim, evidence);
  const prediction = probs ? assessClaim(probs, 1, claim, evidence) : { modelLabel: 'unclear', label: 'unclear' };
  return { ...prediction, extracted: aligned.length > 0, comparable: aligned.some(({ observations }) => observations.length > 0) };
});
process.stdout.write(JSON.stringify(results));

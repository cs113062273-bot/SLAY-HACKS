import { readFileSync } from 'node:fs';
import { bm25 } from '../src/core/bm25';
import { compareClaimEffects } from '../src/core/claimAlignment';
import { mainClauseOppositeEffect, oppositeEffect } from '../src/core/claimProbe';
import { splitSentences } from '../src/core/doc';
import { assessClaim, CLAIM_CONFIG } from '../src/engine/claimConfig';

type Example = { claim: string; passages: string[]; probs?: number[] };
const mode = process.argv[2];
const examples: Example[] = JSON.parse(readFileSync(0, 'utf8'));
const results = examples.map(({ claim, passages, probs }) => {
  if (mode === 'probe') return oppositeEffect(claim) ?? null;
  if (mode === 'main-probe') return mainClauseOppositeEffect(claim) ?? null;
  if (mode === 'sentences') return passages.flatMap(splitSentences);
  if (mode === 'rank') return bm25(claim, passages).map((score, position) => ({ score, position }))
    .sort((a, b) => b.score - a.score).slice(0, CLAIM_CONFIG.topK).map(({ position }) => position);
  const evidence = passages.map((text) => ({ text }));
  const aligned = compareClaimEffects(claim, evidence);
  const prediction = probs ? assessClaim(probs, 1, claim, evidence) : { modelLabel: 'unclear', label: 'unclear' };
  return { ...prediction, extracted: aligned.length > 0, comparable: aligned.some(({ observations }) => observations.length > 0) };
});
process.stdout.write(JSON.stringify(results));

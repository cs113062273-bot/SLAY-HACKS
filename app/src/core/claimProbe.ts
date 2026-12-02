// Single-edit alternatives keep study scope fixed and ask the verifier about the opposite result.
export const EFFECT_PROBE_MARGIN = 0.05;

const opposite: Record<string, string> = {
  increase: 'decrease', increases: 'decreases', increased: 'decreased',
  decrease: 'increase', decreases: 'increases', decreased: 'increased',
  higher: 'lower', lower: 'higher',
  longer: 'shorter', shorter: 'longer',
  greater: 'smaller', smaller: 'greater',
  reduce: 'increase', reduces: 'increases', reduced: 'increased',
};
const effect = /\b(increas(?:e|es|ed)|decreas(?:e|es|ed)|reduc(?:e|es|ed)|higher|lower|longer|shorter|greater|smaller)\b/gi;

export function oppositeEffect(claim: string): string | undefined {
  const directional = Array.from(claim.matchAll(effect));
  const scoped = directional.filter((hit) => /\bsignificantly\s+$/i.test(claim.slice(0, hit.index)));
  const hits = scoped.length ? scoped : directional;
  // Leave compound findings and changes embedded in a subordinate phrase to whole-sentence NLI.
  if (hits.length !== 1) return undefined;
  const [word] = hits[0];
  const start = hits[0].index;
  const prefix = claim.slice(0, start);
  if (!/\b(?:compared (?:with|to)|relative to|versus|than|significantly)\b|\bby\s+\d|%/i.test(claim)
    || /\b(?:not|never|unable to|failed to|might|may|could|to|associated with)\s+(?:significantly\s+)?$/i.test(prefix)) return undefined;
  const swap = opposite[word.toLowerCase()];
  return prefix + (/^[A-Z]/.test(word) ? swap[0].toUpperCase() + swap.slice(1) : swap) + claim.slice(start + word.length);
}

/** The same passages must favor the conflicting hypothesis before support is downgraded. */
export function ambiguousEffect(original: number, alternative: number, margin = EFFECT_PROBE_MARGIN): boolean {
  return alternative >= 0.5 && alternative - original >= margin;
}

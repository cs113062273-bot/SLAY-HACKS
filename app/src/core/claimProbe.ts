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
const comparative = /^(higher|lower|longer|shorter|greater|smaller)$/i;
const adjunct = /^(?:compared (?:with|to)|relative to|in|among|for|after|during|under)\b/i;
const embedded = /\b(?:who|whom|whose|which|that|where|whether|although|because|while|if|when|whereas|unless|since|before|after|found|reported|observed|showed|suggested|noted|indicated|caused|led to|resulted in|associated with)\b/i;
const copula = /\b(?:is|are|was|were|been|became|becomes?|remained|remains?)\s*$/i;

function selectWord(claim: string) {
  const directional = Array.from(claim.matchAll(effect));
  const scoped = directional.filter((hit) => /\bsignificantly\s+$/i.test(claim.slice(0, hit.index)));
  const hits = scoped.length ? scoped : directional;
  // Leave compound findings and changes embedded in a subordinate phrase to whole-sentence NLI.
  if (hits.length !== 1) return undefined;
  const start = hits[0].index;
  const prefix = claim.slice(0, start);
  if (!/\b(?:compared (?:with|to)|relative to|versus|than|significantly)\b|\bby\s+\d|%/i.test(claim)
    || /\b(?:not|never|unable to|failed to|might|may|could|to|associated with)\s+(?:significantly\s+)?$/i.test(prefix)) return undefined;
  return hits[0];
}

function substitute(claim: string, hit: RegExpMatchArray) {
  const [word] = hit;
  const swap = opposite[word.toLowerCase()];
  return claim.slice(0, hit.index) + (/^[A-Z]/.test(word) ? swap[0].toUpperCase() + swap.slice(1) : swap) + claim.slice(hit.index! + word.length);
}

/** Preserve the generator used by the original Evidence Inference benchmark. */
export function oppositeEffect(claim: string): string | undefined {
  const hit = selectWord(claim);
  return hit ? substitute(claim, hit) : undefined;
}

/** Probe a finite effect predicate or a comparative complement of the main copula. */
export function mainClauseOppositeEffect(claim: string): string | undefined {
  const hit = selectWord(claim);
  if (!hit) return undefined;
  let prefix = claim.slice(0, hit.index).replace(/\([^()]*\)|\[[^\[\]]*\]/g, ' ').trim();
  if (adjunct.test(prefix) && prefix.includes(',')) prefix = prefix.slice(prefix.indexOf(',') + 1).trim();
  if (/[()[\],;:]/.test(prefix) || embedded.test(prefix)) return undefined;
  const head = prefix.replace(/(?:\b\w+ly\s*)+$/i, '').trimEnd();
  const word = hit[0];
  if (comparative.test(word)) {
    if (!copula.test(head)) return undefined;
  } else {
    const subject = head.replace(/\s+(?:(?:has|have|had)\s+(?:been\s*)?|is|are|was|were)$/i, '');
    // A determiner or preposition at the edit site signals a noun or participle inside a phrase.
    if (!subject || /\b(?:a|an|the)\s*$/.test(subject) || /\b(?:of|with|in|for|by|to|and|or)\s*$/i.test(subject)
      || /\b(?:has|have|had|is|are|was|were|been|did|does|yielded|produced)\b/i.test(subject)) return undefined;
  }
  return substitute(claim, hit);
}

/** The same passages must favor the conflicting hypothesis before support is downgraded. */
export function ambiguousEffect(original: number, alternative: number, margin = EFFECT_PROBE_MARGIN): boolean {
  return alternative >= 0.5 && alternative - original >= margin;
}

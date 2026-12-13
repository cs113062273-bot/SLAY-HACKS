import { boundReview, compareClaimEffects } from '../core/claimAlignment';
import type { RefResult } from '../core/types';
import type { SupportLabel } from './session';

/** Claim-verification settings. Thresholds are tuned on the Citation-Integrity dev split (see ml/). */
export const CLAIM_CONFIG = {
  topK: 5,
  // calibrated with the shipped model (ml/calib.py on Citation-Integrity dev, ml/calib_sc.py on SemanticCite):
  // supported: P(acc) ≥ .5 → precision .75 (biomedical CI) / .93 (SemanticCite, 8 fields)
  // review: P(not accurate or unrelated) ≥ .98 → flags 8% of supported vs 41% of unsupported citations across fields
  thresholds: { supported: 0.5, review: 0.98, unrelatedMulti: 0.98 },
  /** BM25 prefilter before dense re-scoring (keeps full-text retrieval fast in WASM) */
  prefilter: 40,
};

export function hasClaimSource(result?: RefResult | null) {
  return !!result?.match && ['verified', 'verified_minor', 'metadata_error'].includes(result.verdict);
}

export function labelFromProbs(p: number[], nRefs = 1): SupportLabel {
  const [acc, nacc, nei] = p;
  const t = CLAIM_CONFIG.thresholds;
  if (acc >= t.supported && acc >= nacc && acc >= nei) return 'supported';
  if (nRefs >= 3) return nei >= t.unrelatedMulti ? 'review' : 'unclear';
  if (nacc + nei >= t.review) return 'review';
  return 'unclear';
}

export function assessClaim(probs: number[], count: number, claim: string, passages: { text: string; page?: number }[]) {
  const modelLabel = labelFromProbs(probs, count);
  const bound = modelLabel === 'supported' && count === 1 ? boundReview(compareClaimEffects(claim, passages)) : undefined;
  return { modelLabel, bound, label: bound ?? modelLabel };
}

/**
 * Atomic check of a compound sentence: each part is retrieved and verified on its own passages.
 * - Downgrade: a sentence supported as a whole is not supported when one of its parts is not (P(accurate) below the
 *   supported threshold on that part's own passages); it needs review when that part meets the review threshold.
 * - Upgrade: a sentence not supported as a whole is supported when every part is supported on its own passages
 *   (never over a quantitative mismatch found by the effect alignment, `locked`, and never while a part is unchecked).
 * A part may carry its own label (after its quantitative and direction checks); otherwise it is read from its scores.
 * `total` is the number of parts the sentence has; fewer scored parts means some could not be checked.
 * Pre-registered in data/claim_v2/ATOMIC_PROTOCOL.md; the combined rule passed both outcomes on HealthVer dev.
 */
export function combineParts(label: SupportLabel, parts: { probs: number[]; label?: SupportLabel }[], nRefs = 1, locked = false, upgrade = true, total = parts.length): { label: SupportLabel; weakest?: number } {
  if (total < 2 || !parts.length || label === 'mention') return { label };
  const partLabels = parts.map((x) => x.label ?? labelFromProbs(x.probs, nRefs));
  if (label !== 'supported') return upgrade && !locked && parts.length === total && partLabels.every((l) => l === 'supported') ? { label: 'supported' } : { label };
  const weak = parts.map((x, k) => ({ k, acc: x.probs[0], l: partLabels[k] })).filter((x) => x.l !== 'supported').sort((a, b) => a.acc - b.acc);
  if (!weak.length) return { label };
  return { label: weak.some((x) => x.l === 'review') ? 'review' : 'unclear', weakest: weak[0].k };
}

/** Label from the parts alone, when the whole sentence cannot be scored (longer than the verifier's input). */
export function labelFromParts(labels: SupportLabel[], total: number): SupportLabel {
  if (labels.includes('review')) return 'review';
  return labels.length === total && labels.length > 1 && labels.every((l) => l === 'supported') ? 'supported' : 'unclear';
}

/** One part of a multi-work sentence, verified against one cited work alone. */
export interface PartOnSource<E> { ref: number; label: SupportLabel; support: number; evidence?: E }

/**
 * Joint support from part-wise checks: for each part, the work that supports it (preferring a Supported label, then
 * the highest support). The sentence is supported together only when every part is supported by some single work and
 * different works cover different parts; otherwise it stays unclear. Passages are never pooled across works.
 */
export function jointFromParts<E>(parts: { text: string; results: PartOnSource<E>[] }[]) {
  const best = parts.map(({ text, results }) => {
    const top = [...results].sort((a, b) => Number(b.label === 'supported') - Number(a.label === 'supported') || b.support - a.support)[0];
    return { text, support: top?.support ?? 0, ref: top?.label === 'supported' ? top.ref : undefined, evidence: top?.label === 'supported' ? top.evidence : undefined };
  });
  const covering = new Set(best.map((x) => x.ref));
  const label: SupportLabel = best.length >= 2 && best.every((x) => x.ref !== undefined) && covering.size >= 2 ? 'supported' : 'unclear';
  return { label, parts: best };
}

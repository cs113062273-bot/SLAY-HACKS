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
 *   (never over a quantitative mismatch found by the effect alignment, `locked`).
 * Pre-registered in data/claim_v2/ATOMIC_PROTOCOL.md; the combined rule passed both outcomes on HealthVer dev.
 */
export function combineParts(label: SupportLabel, parts: { probs: number[] }[], nRefs = 1, locked = false, upgrade = true): { label: SupportLabel; weakest?: number } {
  if (parts.length < 2 || label === 'mention') return { label };
  const partLabels = parts.map((x) => labelFromProbs(x.probs, nRefs));
  if (label !== 'supported') return upgrade && !locked && partLabels.every((l) => l === 'supported') ? { label: 'supported' } : { label };
  const weak = parts.map((x, k) => ({ k, acc: x.probs[0], l: partLabels[k] })).filter((x) => x.l !== 'supported').sort((a, b) => a.acc - b.acc);
  if (!weak.length) return { label };
  return { label: weak.some((x) => x.l === 'review') ? 'review' : 'unclear', weakest: weak[0].k };
}

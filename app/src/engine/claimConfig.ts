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

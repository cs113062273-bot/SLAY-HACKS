/**
 * Evidence ranking and verifier-input selection, shared by the browser (claims.ts, ml.worker.ts) and the parity
 * harness (scripts/eval-trail.ts, scripts/eval-repair.ts), so that offline checks run the product's own logic.
 */
import { bm25, rrf } from '../core/bm25';
import { CLAIM_CONFIG } from './claimConfig';

export type Embed = (texts: string[], query: boolean) => Promise<number[][]>;

function dot(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/**
 * Hybrid retrieval inside one source: BM25 over every sentence picks `prefilter` candidates; e5 re-scores them and the
 * two rankings are fused by reciprocal rank. Returns the top `topK` as [fused score, sentence index]. Without an
 * embedder (or if it fails) the BM25 order is used. `vecs` caches passage vectors by sentence index.
 */
export async function rankSentences(text: string, sentences: string[], embed?: Embed, vecs?: Map<number, number[]>, prefilter = CLAIM_CONFIG.prefilter, topK = CLAIM_CONFIG.topK) {
  const bmAll = bm25(text, sentences);
  const cand = bmAll.map((s, j) => [s, j] as const).sort((a, b) => b[0] - a[0]).slice(0, prefilter).map(([, j]) => j);
  let fused = cand.map((j) => bmAll[j]);
  if (embed) {
    try {
      const cache = vecs ?? new Map<number, number[]>();
      const missing = cand.filter((j) => !cache.has(j));
      if (missing.length) (await embed(missing.map((j) => sentences[j]), false)).forEach((v, k) => cache.set(missing[k], v));
      const [q] = await embed([text], true);
      fused = rrf([cand.map((j) => bmAll[j]), cand.map((j) => dot(cache.get(j)!, q))]);
    } catch {
      /* BM25 only */
    }
  }
  return cand.map((j, k) => [fused[k], j] as const).sort((a, b) => b[0] - a[0]).slice(0, topK);
}

export type RankedPassage = { text: string; position: number };

/**
 * The verifier reads the highest-ranked whole passages that fit its input, in source order: the longest prefix of the
 * ranking whose (claim, evidence) pair is within `maxLen` tokens, counted without truncation.
 */
export function chooseEvidence(length: (claim: string, evidence: string) => number, claim: string, ranked: RankedPassage[], maxLen: number) {
  for (let count = ranked.length; count > 0; count--) {
    const evidence = ranked.slice(0, count).sort((a, b) => a.position - b.position).map((p) => p.text).join(' ');
    if (length(claim, evidence) <= maxLen) return { evidence, count };
  }
  return undefined;
}

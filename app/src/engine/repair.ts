/**
 * Evidence-grounded claim repair, search half: try the deterministic edits from core/claimRepair.ts and re-check each
 * candidate sentence with the same retrieval and verifier as the original claim. A rewrite is offered only when
 *  - every blocking departure (contradiction, overstatement, a number the source never prints) is addressed by an edit,
 *  - the verifier labels the rewritten sentence Supported (calibrated threshold, effect-direction probe included), and
 *  - re-aligning the rewritten sentence against the passages it was verified on finds no departure left.
 * Among accepted rewrites the one with the fewest edits wins, then the highest support. Otherwise nothing is offered.
 */
import { alignClaim, applyEdits, repairEdits, type Alignment, type Dimension, type Edit, type Facet, type SourceSentence } from '../core/claimRepair';

export interface Checked {
  label?: string;
  support: number;
  used: SourceSentence[];
}

export interface Repair {
  status: 'repaired' | 'none';
  facets: Facet[];
  design?: Alignment['design'];
  /** the rewritten claim text (scope of this citation, markers removed) */
  text?: string;
  edits?: Edit[];
  before: number;
  after?: number;
  /** passages the verifier read for the rewritten text */
  evidence?: SourceSentence[];
  tried: number;
  /** why no rewrite is offered */
  reason?: string;
}

/** Repair is attempted when the claim is not Supported, or when the alignment finds a blocking departure the verifier missed. */
export const needsRepair = (label: string | undefined, a: Alignment) => label !== 'mention' && (label !== 'supported' || a.facets.some(isBlocking));

export const isBlocking = (f: Facet) => f.status === 'conflict' || f.status === 'overstated' || (f.status === 'unsupported' && f.dimension === 'Effect size');
const blockingLeft = (text: string, used: SourceSentence[], context: SourceSentence[]) => alignClaim(text, used, context).facets.filter(isBlocking);

function cartesian<T>(groups: T[][], cap: number): T[][] {
  let out: T[][] = [[]];
  for (const g of groups) {
    out = out.flatMap((xs) => g.map((y) => [...xs, y]));
    if (out.length > cap) out = out.slice(0, cap);
  }
  return out;
}

export async function searchRepair(claim: string, passages: SourceSentence[], context: SourceSentence[], before: number, check: (text: string) => Promise<Checked | undefined>, opts: { maxCalls?: number; cancelled?: () => boolean } = {}): Promise<Repair> {
  const maxCalls = opts.maxCalls ?? 30;
  const a = alignClaim(claim, passages, context);
  const base = { facets: a.facets, design: a.design, before };
  const edits = repairEdits(claim, a, context);
  const blocking = [...new Set(a.facets.filter(isBlocking).map((f) => f.dimension))];
  if (!edits.length) return { ...base, status: 'none', tried: 0, reason: blocking.length ? 'No edit drawn from the cited text resolves this difference.' : 'The cited text offers no wording that would support this claim.' };

  const groups = blocking.map((d) => edits.filter((e) => e.dimension === d));
  const missing = blocking.filter((_, k) => !groups[k].length);
  if (missing.length) return { ...base, status: 'none', tried: 0, reason: `No edit drawn from the cited text fixes the ${missing.map((d) => d.toLowerCase()).join(' and ')}.` };

  const optional = edits.filter((e) => !blocking.includes(e.dimension));
  const stages: Edit[][][] = blocking.length
    ? [cartesian(groups, 24), cartesian(groups, 12).flatMap((c) => optional.map((o) => [...c, o]))]
    : [edits.map((e) => [e]), edits.flatMap((e, k) => edits.slice(k + 1).filter((o) => o.dimension !== e.dimension).map((o) => [e, o]))];

  let tried = 0;
  const seen = new Set<string>();
  for (const stage of stages) {
    let best: { text: string; edits: Edit[]; r: Checked; score: number } | undefined;
    for (const combo of stage) {
      if (opts.cancelled?.() || tried >= maxCalls) break;
      const dims = new Set<Dimension>(combo.map((e) => e.dimension));
      if (dims.size < combo.length) continue;
      const text = applyEdits(claim, combo);
      if (!text || text === claim || seen.has(text)) continue;
      seen.add(text);
      tried++;
      const r = await check(text).catch(() => undefined);
      if (!r || r.label !== 'supported') continue;
      if (blockingLeft(text, r.used, context).length) continue;
      // support decides, except between near-ties, where the edit drawn most directly from the disputed passage wins
      const score = r.support - 0.03 * combo.reduce((n, e) => n + (e.rank ?? 0), 0);
      if (!best || score > best.score) best = { text, edits: combo, r, score };
    }
    if (best) return { ...base, status: 'repaired', text: best.text, edits: best.edits.sort((x, y) => x.start - y.start), after: best.r.support, evidence: best.r.used, tried };
  }
  return { ...base, status: 'none', tried, reason: 'No rewrite built only from the cited text was confirmed by the verifier.' };
}

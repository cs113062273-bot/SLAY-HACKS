import type { Citance } from '../core/doc';
import type { RefResult } from '../core/types';
import { hasClaimSource } from './claimConfig';
import type { ClaimCheck } from './session';

/** One claim, or (without citanceId) every claim citing one reference. */
export type SelectedClaim = { refIndex: number; citanceId?: number };

/** claims checked per run; the report says how many remain and offers the next batch */
export const MAX_TASKS = 400;

/** Prose sentences only: equations, table rows and figure text extracted from PDFs are not claims. */
export function isProse(s: string): boolean {
  const letters = (s.match(/\p{L}/gu) ?? []).length;
  const nonSpace = s.replace(/\s/g, '').length || 1;
  const math = (s.match(/[=|∑∏∫√≤≥≈∈∀∃⊂⊆⊠θλμσπ^_{}]/gu) ?? []).length;
  const words = s.split(/\s+/).filter((w) => /^\p{L}{2,}[.,;:]?$/u.test(w)).length;
  return letters / nonSpace > 0.78 && math <= 2 && words >= 5 && !/\b(?:Figure|Fig\.|Table|Algorithm)\s*\d+\s*[:.]/i.test(s);
}

export function planClaimChecks(citances: Citance[], results: (RefResult | null)[], selected?: SelectedClaim, existing: SelectedClaim[] = []) {
  const ranked: { task: ClaimCheck; priority: number }[] = [];
  for (const c of citances) {
    if (selected?.citanceId !== undefined ? c.id !== selected.citanceId || c.kind !== 'claim' : !isProse(c.claim)) continue;
    const quantitative = /\b\d+(?:\.\d+)?\s*(?:%|times\b|fold\b|points?\b)|\b(?:increas|decreas|reduc|improv|outperform)\w*/i.test(c.claim);
    for (const ri of c.refIndices) {
      if (selected && ri !== selected.refIndex) continue;
      const r = results[ri];
      if (!r || !hasClaimSource(r)) continue;
      ranked.push({
        task: { citanceId: c.id, refIndex: ri, status: 'queued', evidence: [] },
        priority: Number(quantitative) + 2 * Number(r.verdict === 'metadata_error'),
      });
    }
  }
  // claims already checked are skipped before the batch limit, so each further run continues with the next batch
  const open = ranked.sort((a, b) => b.priority - a.priority)
    .map(({ task }) => task)
    .filter((task) => !existing.some((c) => c.citanceId === task.citanceId && c.refIndex === task.refIndex));
  return { eligible: ranked.length, tasks: open.slice(0, MAX_TASKS), remaining: open.length };
}

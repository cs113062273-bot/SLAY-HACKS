/**
 * One review queue for the whole manuscript: reference errors and claim distortions, ranked by severity.
 * A claim is an issue when the cited text contradicts or narrows it (core/claimRepair.ts) or the verifier finds no
 * support; an inconclusive claim with no specific departure stays in the Claims tab.
 */
import type { Doc } from '../core/doc';
import type { RefResult } from '../core/types';
import { repairKey, type ClaimCheck } from '../engine/session';
import { isProblem } from './labels';

export type Tone = 'bad' | 'warn' | 'violet' | 'muted';
export interface Issue {
  kind: 'ref' | 'claim';
  /** reference index or claim index */
  i: number;
  label: string;
  tone: Tone;
  /** what the row shows under the label */
  text: string;
  /** reference number as printed */
  refNo: string;
  resolved: boolean;
  /** a claim with an evidence-grounded correction (or a citation from its trail) ready */
  fix?: boolean;
  /** a suggestion, not an error: the citation is acceptable as it stands (a secondary citation) */
  optional?: boolean;
  order: number;
}

const TONE_ORDER: Record<Tone, number> = { bad: 0, violet: 1, warn: 2, muted: 3 };

export function claimIssue(c: ClaimCheck): { label: string; tone: Tone } | undefined {
  if (c.status !== 'done' || c.label === 'mention') return undefined;
  const f = (d: string, s: string) => c.alignment?.facets.some((x) => x.dimension === d && x.status === s);
  if (f('Direction', 'conflict')) return { label: 'Contradicted by source', tone: 'bad' };
  if (f('Population', 'conflict')) return { label: 'Population mismatch', tone: 'bad' };
  if (f('Outcome', 'conflict')) return { label: 'Outcome mismatch', tone: 'bad' };
  if (f('Certainty', 'overstated')) return { label: 'Overstated effect', tone: 'warn' };
  if (f('Scope', 'overstated')) return { label: 'Overgeneralized', tone: 'warn' };
  if (f('Effect size', 'unsupported')) return { label: 'Number not in source', tone: 'warn' };
  if (c.trail?.outcome === 'recovered') return { label: 'Original source found', tone: 'warn' };
  if (c.label === 'review') return { label: c.unrelated ? 'Source looks unrelated' : 'Not supported', tone: 'warn' };
  if (c.trail?.outcome === 'origin-supports') return { label: 'Secondary citation', tone: 'muted' };
  if (c.repair?.status === 'repaired') return { label: 'Inconclusive', tone: 'muted' };
  return undefined;
}

/** Model support can be overturned by a specific mismatch in the study details. */
export function reviewLabel(c: ClaimCheck) {
  const issue = claimIssue(c);
  if (issue && issue.label !== 'Secondary citation') return 'review';
  return c.label ?? (c.status === 'no_source' ? 'none' : null);
}

export function refIssue(r: RefResult): { label: string; tone: Tone } | undefined {
  if (!isProblem(r.verdict)) return undefined;
  if (r.verdict === 'id_mismatch') {
    const id = r.checks.find((c) => c.field === 'identifier' && c.status === 'mismatch')?.cited ?? '';
    return { label: /^doi:/i.test(id) ? 'Wrong DOI' : /^arxiv:/i.test(id) ? 'Wrong arXiv ID' : 'Wrong identifier', tone: 'bad' };
  }
  if (r.verdict === 'retracted') return { label: 'Retracted', tone: 'violet' };
  if (r.verdict === 'fabricated') return { label: 'Likely fabricated', tone: 'bad' };
  if (r.verdict === 'not_found') return { label: 'Not found', tone: 'muted' };
  return { label: 'Wrong details', tone: 'warn' };
}

const label = (doc: Doc, i: number) => {
  const l = doc.references[i]?.label;
  return l && l.length <= 4 ? l : String(i + 1);
};

export function buildIssues(doc: Doc, results: (RefResult | null)[], claims: ClaimCheck[], reviewed: Record<number, boolean>, approved: Record<string, string>, swaps: Record<string, string> = {}): Issue[] {
  const out: Issue[] = [];
  results.forEach((r, i) => {
    const x = r && refIssue(r);
    if (!x) return;
    const p = doc.references[i];
    out.push({ kind: 'ref', i, ...x, text: p.title ?? p.raw, refNo: label(doc, i), resolved: !!reviewed[i], order: i });
  });
  claims.forEach((c, i) => {
    const x = claimIssue(c);
    if (!x) return;
    const ci = doc.citances[c.citanceId];
    out.push({ kind: 'claim', i, ...x, text: ci.claim, refNo: label(doc, c.refIndex), resolved: !!approved[repairKey(c)] || !!swaps[repairKey(c)], optional: x.label === 'Secondary citation' || undefined, fix: c.repair?.status === 'repaired' || (!!c.trail && ['recovered', 'origin-supports'].includes(c.trail.outcome)), order: ci.sentenceIndex * 1000 + c.refIndex });
  });
  return out.sort((a, b) => Number(a.resolved) - Number(b.resolved) || Number(!!a.optional) - Number(!!b.optional) || TONE_ORDER[a.tone] - TONE_ORDER[b.tone] || a.order - b.order);
}

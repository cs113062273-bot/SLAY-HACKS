import type { AlertTier, RefResult, Verdict } from '../core/types';
import type { SupportLabel } from '../engine/session';

export const VERDICT: Record<Verdict | 'pending', { label: string; short: string; help: string; color: string }> = {
  verified: { label: 'Verified', short: 'Verified', help: 'The work exists and the cited title, authors, year and venue match the published record.', color: 'var(--ok)' },
  verified_minor: { label: 'Minor issues', short: 'Minor', help: 'The work exists. Small discrepancies such as a misspelled name or a one-year offset.', color: 'var(--minor)' },
  metadata_error: { label: 'Wrong details', short: 'Details', help: 'A real work matches the title, but authors, venue, year or other core details are wrong.', color: 'var(--warn)' },
  id_mismatch: { label: 'Wrong identifier', short: 'Wrong ID', help: 'The DOI or arXiv ID resolves to a different work than the one cited.', color: 'var(--bad)' },
  fabricated: { label: 'Likely fabricated', short: 'Fabricated', help: 'No matching work in any scholarly index, or the entry contains template text.', color: 'var(--bad)' },
  not_found: { label: 'Not found', short: 'Not found', help: 'Could not be matched to any indexed record. Check it by hand.', color: 'var(--bad)' },
  unverifiable: { label: 'Unconfirmed', short: 'Unconfirmed', help: 'The available records could not establish the identity of this reference. Review the original source.', color: 'var(--rule-2)' },
  retracted: { label: 'Retracted', short: 'Retracted', help: 'The cited work has a retraction notice.', color: 'var(--violet)' },
  unchecked: { label: 'Not checked', short: 'Not checked', help: 'The scholarly indexes needed to judge this reference did not respond. Nothing is wrong with it as far as we know; retry later.', color: 'var(--rule-2)' },
  pending: { label: 'Checking', short: 'Checking', help: '', color: 'var(--wash)' },
};

export const VERDICT_ORDER: (Verdict | 'pending')[] = ['fabricated', 'id_mismatch', 'not_found', 'retracted', 'metadata_error', 'verified_minor', 'verified', 'unverifiable', 'unchecked', 'pending'];

export const SUPPORT: Record<SupportLabel | 'none', { label: string; help: string }> = {
  supported: { label: 'Supported', help: 'The verifier found support for this claim in the cited passages.' },
  review: { label: 'Needs review', help: 'The cited passages do not clearly back this sentence. Read them before relying on the citation.' },
  unclear: { label: 'Inconclusive', help: 'The retrieved passages give mixed evidence for this claim.' },
  mention: { label: 'Mention', help: 'The sentence names or gives the work as an example; it does not attribute a finding to it.' },
  none: { label: 'No source text', help: 'No abstract or open-access full text was available.' },
};

/** How strongly each flag is supported: the review queue lists confirmed errors first. */
export const ALERT: Record<AlertTier, { label: string; plural: string; short: string; help: string }> = {
  confirmed: { label: 'Confirmed error', plural: 'confirmed errors', short: 'Confirmed', help: 'Other cited fields tie the record to this reference, and the differing detail is printed in it.' },
  possible: { label: 'Possible issue', plural: 'to check', short: 'Check', help: 'The difference may come from how the reference was read, another version of the work or the index record. Compare before changing anything.' },
  not_located: { label: 'Not located', plural: 'not located', short: 'Not located', help: 'No index holds a matching work. Software, reports, theses and very recent work are often missing from indexes.' },
};
export const ALERT_ORDER: AlertTier[] = ['confirmed', 'possible', 'not_located'];

export function alertTier(r: RefResult): AlertTier | undefined {
  if (!isProblem(r.verdict)) return undefined;
  return r.alert?.tier ?? (r.verdict === 'not_found' || r.verdict === 'fabricated' ? 'not_located' : 'possible');
}

export function isProblem(v: Verdict) {
  return v === 'fabricated' || v === 'id_mismatch' || v === 'not_found' || v === 'metadata_error' || v === 'retracted';
}

/** Reference numbers from the document ("12") when short; otherwise the list position. */
export function shortLabel(label: string | undefined, i: number): string {
  return label && label.length <= 4 ? label : String(i + 1);
}

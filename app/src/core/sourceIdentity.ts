import type { RefResult } from './types';
import { fold } from './text';

const WORD = /[\p{L}\d]{4,}/gu;
const STOP = new Set('with from that this using their into than over under based about between towards toward study analysis'.split(' '));

const normId = (x: string) => x.toLowerCase().replace(/\s+/g, '').replace(/v\d+$/, '');

/**
 * Which identifiers and record may confirm a supplied PDF? BibWarden itself flags wrong DOIs, so a printed identifier
 * counts only when the matched record carries it, and the record counts only when it is the cited work: not for a
 * reference judged fabricated or not found, nor for an identifier mismatch whose record does not match the cited title
 * (that record is the work the wrong identifier points to).
 */
export function trustedIdentity(r: RefResult) {
  const checks = r.checks ?? [];
  const titleOk = checks.some((c) => c.field === 'title' && (c.status === 'match' || c.status === 'minor'));
  const recordOk = !!r.match && r.verdict !== 'fabricated' && r.verdict !== 'not_found' && (r.verdict !== 'id_mismatch' || titleOk);
  const record = recordOk ? r.match : undefined;
  const ids = [record?.doi, record?.arxivId].filter((d): d is string => !!d).map(normId);
  const printed = [...r.parsed.dois, ...r.parsed.arxivIds].map(normId);
  // printed identifiers that no record confirms: pointing to another work when the audit says so, otherwise unverified
  const untrusted = printed.filter((d) => !ids.includes(d));
  const wrongId = r.verdict === 'id_mismatch' || checks.some((c) => c.field === 'identifier' && c.status === 'mismatch');
  return { record, ids, flagged: wrongId ? untrusted : [], unverified: wrongId || record ? [] : untrusted };
}

/**
 * Does a PDF the reader supplies look like the cited work? Its first pages are compared with the matched record (or
 * the citation): an identifier the record confirms settles it; otherwise the title words and the first author's surname
 * must appear. A PDF that shows an identifier the audit found pointing to a different work is that other work, so it
 * stays unconfirmed. 'unconfirmed' asks the reader to approve the file explicitly, and claims checked against it say so.
 */
export function sourceIdentity(firstPages: string, r: RefResult): { status: 'confirmed' | 'likely' | 'unconfirmed'; matched: string[]; conflict?: string } {
  const text = firstPages.toLowerCase().replace(/\s+/g, ' ');
  const compact = text.replace(/[\s­]+/g, '');
  const folded = ` ${fold(firstPages)} `;
  const matched: string[] = [];
  const { record, ids, flagged, unverified } = trustedIdentity(r);
  const id = ids.find((d) => compact.includes(d));
  if (id) matched.push(`${/^10\./.test(id) ? 'DOI' : 'arXiv'} ${id}`);
  const wrong = flagged.find((d) => compact.includes(d));
  // an identifier only the citation gives (no record checked it) makes the file likely, not confirmed
  const printedOnly = id ? undefined : unverified.find((d) => compact.includes(d));
  if (printedOnly) matched.push(`printed ${/^10\./.test(printedOnly) ? 'DOI' : 'arXiv'} ${printedOnly} (no index confirmed it)`);
  const title = record?.title ?? r.parsed.title ?? '';
  const words = [...new Set((title.toLowerCase().match(WORD) ?? []).filter((w) => !STOP.has(w)))];
  const titleShare = words.length ? words.filter((w) => text.includes(w)).length / words.length : 0;
  if (words.length && titleShare >= 0.6) matched.push(`title (${Math.round(titleShare * 100)}% of its words)`);
  const family = record?.authors?.[0]?.family ?? r.parsed.authors[0]?.family;
  const surname = family ? fold(family).trim() : '';
  const author = surname.length > 1 && folded.includes(` ${surname} `);
  if (author) matched.push(`first author ${family}`);
  const year = record?.year ?? r.parsed.year;
  if (year && text.includes(String(year))) matched.push(`year ${year}`);
  if (wrong && !id) return { status: 'unconfirmed', matched, conflict: `shows ${/^10\./.test(wrong) ? 'DOI' : 'arXiv'} ${wrong}, which the audit found points to a different work` };
  const status = id || (titleShare >= 0.8 && author) ? 'confirmed'
    : (printedOnly || (titleShare >= 0.8 && words.length >= 3) || (titleShare >= 0.6 && author)) ? 'likely' : 'unconfirmed';
  return { status, matched };
}

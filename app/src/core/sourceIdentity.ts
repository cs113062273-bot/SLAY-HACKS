import type { RefResult } from './types';
import { fold } from './text';

const WORD = /[\p{L}\d]{4,}/gu;
const STOP = new Set('with from that this using their into than over under based about between towards toward study analysis'.split(' '));

/**
 * Does a PDF the reader supplies look like the cited work? Its first pages are compared with the matched record (or
 * the citation): a printed DOI or arXiv ID confirms it; otherwise the title words and the first author's surname must
 * appear. 'unconfirmed' asks the reader to approve the file explicitly, and claims checked against it say so.
 */
export function sourceIdentity(firstPages: string, r: RefResult): { status: 'confirmed' | 'likely' | 'unconfirmed'; matched: string[] } {
  const text = firstPages.toLowerCase().replace(/\s+/g, ' ');
  const compact = text.replace(/[\s­]+/g, '');
  const folded = ` ${fold(firstPages)} `;
  const matched: string[] = [];
  const dois = [r.match?.doi, ...r.parsed.dois].filter((d): d is string => !!d).map((d) => d.toLowerCase());
  const doi = dois.find((d) => compact.includes(d.replace(/\s+/g, '')));
  if (doi) matched.push(`DOI ${doi}`);
  const arx = [r.match?.arxivId, ...r.parsed.arxivIds].filter((a): a is string => !!a).map((a) => a.toLowerCase().replace(/v\d+$/, ''));
  const ax = arx.find((a) => compact.includes(a));
  if (ax) matched.push(`arXiv ${ax}`);
  const title = r.match?.title ?? r.parsed.title ?? '';
  const words = [...new Set((title.toLowerCase().match(WORD) ?? []).filter((w) => !STOP.has(w)))];
  const titleShare = words.length ? words.filter((w) => text.includes(w)).length / words.length : 0;
  if (words.length && titleShare >= 0.6) matched.push(`title (${Math.round(titleShare * 100)}% of its words)`);
  const family = r.match?.authors?.[0]?.family ?? r.parsed.authors[0]?.family;
  const surname = family ? fold(family).trim() : '';
  const author = surname.length > 1 && folded.includes(` ${surname} `);
  if (author) matched.push(`first author ${family}`);
  const year = r.match?.year ?? r.parsed.year;
  if (year && text.includes(String(year))) matched.push(`year ${year}`);
  const status = doi || ax || (titleShare >= 0.8 && author) ? 'confirmed'
    : ((titleShare >= 0.8 && words.length >= 3) || (titleShare >= 0.6 && author)) ? 'likely' : 'unconfirmed';
  return { status, matched };
}

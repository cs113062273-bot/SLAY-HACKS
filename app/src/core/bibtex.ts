/** Structured BibTeX → ParsedRef (more faithful than re-parsing a formatted string). */
import { cleanRefString, decodeEntities, parseAuthors, extractArxiv } from './parse';
import type { ParsedRef, RefKind } from './types';

export type BibFields = Record<string, string | undefined>;
export interface BibEntry {
  type: string;
  key: string;
  fields: BibFields;
  start: number;
  fieldSpans: Record<string, [number, number]>;
}

function unbrace(s?: string): string | undefined {
  if (!s) return s;
  return decodeEntities(s)
    .replace(/\\[`'^"~=.uvHc]\{?\s*(\w)\}?/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function bibAuthors(a?: string) {
  if (!a) return { authors: [], etAl: false };
  const parts = unbrace(decodeEntities(a))!
    .split(/\s+and\s+/i)
    .map((x) => x.trim())
    .filter(Boolean);
  const etAl = parts.some((p) => /^others$/i.test(p));
  const authors = parts
    .filter((p) => !/^others$/i.test(p))
    .map((p) => {
      if (p.includes(',')) {
        const [family, given] = p.split(/\s*,\s*/);
        return { family, given };
      }
      return parseAuthors(p).authors[0] ?? { family: p };
    })
    .filter((x) => x.family);
  return { authors, etAl };
}

export function parsedFromBib(fields: BibFields, type = 'article'): ParsedRef {
  const f: BibFields = {};
  for (const [k, v] of Object.entries(fields)) f[k.toLowerCase()] = unbrace(v);
  const { authors, etAl } = bibAuthors(fields.author ?? fields.editor);
  const venue = f.journal ?? f.booktitle ?? f.howpublished ?? f.school ?? f.institution ?? f.publisher;
  const y = f.year ? parseInt(f.year, 10) : undefined;
  const doi = f.doi?.replace(/^https?:\/\/(dx\.)?doi\.org\//i, '').toLowerCase();
  const arx = [f.eprint && /^\d{4}\.\d{4,5}/.test(f.eprint) ? f.eprint : undefined, ...extractArxiv([f.url, f.doi, f.journal, f.note].filter(Boolean).join(' '))].filter((x): x is string => !!x);
  const urls = f.url && !/doi\.org|arxiv\.org/i.test(f.url) ? [f.url] : [];
  const raw = cleanRefString(
    `${authors.map((a) => (a.given ? `${a.given} ${a.family}` : a.family)).join(', ')}${etAl ? ', et al.' : ''}. ${f.title ?? ''}. ${venue ?? ''}${f.volume ? `, ${f.volume}` : ''}${f.pages ? `, ${f.pages}` : ''}, ${f.year ?? ''}.${doi ? ` doi:${doi}` : ''}${f.url ? ` ${f.url}` : ''}`,
  );
  const kindMap: Record<string, RefKind> = { book: 'book', phdthesis: 'thesis', mastersthesis: 'thesis', techreport: 'report', misc: urls.length ? 'web' : 'article', software: 'software', dataset: 'dataset', online: 'web' };
  const placeholders: string[] = [];
  if (/X{3,}|\?\?\?|TBD|TODO|to be (?:updated|added)/i.test(raw)) placeholders.push('unfilled template text');
  if (/\bfirst\s*name\b|\blast\s*name\b/i.test(raw)) placeholders.push('template author name');
  if (y && y > new Date().getFullYear() + 1) placeholders.push(`publication year ${y} is in the future`);
  return {
    raw,
    clean: raw.replace(/https?:\/\/\S+/g, ''),
    dois: doi && !/^10\.48550\/arxiv/i.test(doi) ? [doi] : [],
    arxivIds: [...new Set(arx)],
    urls,
    year: Number.isFinite(y) ? y : undefined,
    years: Number.isFinite(y) ? [y!] : [],
    authors,
    authorsText: f.author,
    etAl,
    title: f.title,
    venue,
    volume: f.volume,
    issue: f.number,
    pages: f.pages?.replace(/--?/, '-'),
    kind: kindMap[type.toLowerCase()] ?? 'article',
    placeholders,
  };
}

/** Find the end of a braced or quoted value, including escaped characters and inner groups. */
function valueEnd(src: string, start: number): number {
  const opening = src[start];
  let braces = 0;
  for (let i = start + 1; i < src.length; i++) {
    const char = src[i];
    if (char === '\\') i++;
    else if (char === '{') braces++;
    else if (char === '}' && braces > 0) braces--;
    else if (braces === 0 && char === (opening === '{' ? '}' : '"')) return i + 1;
  }
  return src.length;
}

/** Parse the fields used for verification and retain original value locations for exports. */
export function parseBibtex(src: string): BibEntry[] {
  const out: BibEntry[] = [];
  const re = /%[^\r\n]*|@(\w+)\s*([({])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    if (!m[1]) continue;
    const type = m[1].toLowerCase();
    const closing = m[2] === '{' ? '}' : ')';
    const start = re.lastIndex;
    let end = start;
    while (end < src.length && src[end] !== closing) {
      if (src[end] === '{' || src[end] === '"') end = valueEnd(src, end);
      else if (src[end] === '%') {
        const newline = src.indexOf('\n', end);
        end = newline < 0 ? src.length : newline + 1;
      } else end++;
    }
    re.lastIndex = end + 1;
    if (type === 'comment' || type === 'string' || type === 'preamble') continue;
    const body = src.slice(start, end);
    const key = body.match(/^\s*([^,\s]+)\s*,/);
    if (!key) continue;
    const fields: BibFields = {};
    const fieldSpans: BibEntry['fieldSpans'] = {};
    const fr = /,\s*(?:%[^\n]*\n\s*)*(\w[\w-]*)\s*=\s*/g;
    fr.lastIndex = key[0].length - 1;
    let fm: RegExpExecArray | null;
    while ((fm = fr.exec(body))) {
      const from = fr.lastIndex;
      const name = fm[1].toLowerCase();
      const opening = body[from];
      const wrapped = opening === '{' || opening === '"';
      const to = wrapped ? valueEnd(body, from) : from + (body.slice(from).match(/^[^\s,#]+/)?.[0].length ?? 0);
      const repeated = Object.hasOwn(fields, name);
      fields[name] = wrapped ? body.slice(from + 1, to - 1) : body.slice(from, to);
      const concatenated = /^\s*#/.test(body.slice(to));
      // Replace only simple values. Expressions and repeated declarations remain as written.
      if (to > from && !concatenated && !repeated) fieldSpans[name] = [start + from, start + to];
      else delete fieldSpans[name];
      fr.lastIndex = to;
      if (concatenated) {
        let i = to;
        while (i < body.length && body[i] !== ',') i = body[i] === '"' || body[i] === '{' ? valueEnd(body, i) : i + 1;
        fr.lastIndex = i;
      }
    }
    out.push({ type, key: key[1], fields, start: m.index, fieldSpans });
  }
  return out;
}

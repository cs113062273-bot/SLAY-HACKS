import type { ParsedRef, Person, RefKind } from './types';
import { fold } from './text';

// Legacy serial DOIs encode the journal, date, locator and article code as a SICI suffix.
const SICI_DOI = String.raw`10\.\d{4,9}\/\d{4}-\d{3}[\dX]\(\d{4}\)\d+\s*[<⟨]\s*\d+[A-Z]?\s*:\s*[\w-]+\s*[>⟩]\s*\d+(?:\.\d+)*\.[A-Z]+\s*;\s*\d+`;
const DOI_RE = new RegExp(String.raw`\b(${SICI_DOI}|10\.\d{4,9}\/[^\s"<>]+)`, 'gi');
const ASCL_ID = /\bascl\s*:\s*(\d{4}\.\d{3,4})\b/i;
const OLD_ARXIV = String.raw`(?:astro-ph|cond-mat|gr-qc|hep-(?:ex|lat|ph|th)|math-ph|nlin|nucl-(?:ex|th)|physics|quant-ph|math|cs|q-bio|chao-dyn|solv-int|patt-sol|adap-org|cmp-lg|supr-con|mtrl-th|acc-phys|alg-geom|dg-ga|funct-an|q-alg|chem-ph|atom-ph|plasm-ph)(?:\.[A-Z]{2})?\/\d{7}`;

function normalizeDoi(text: string): string {
  return text.replace(/\s+/g, '').replace(/\\_/g, '_').replace(/⟨/g, '<').replace(/⟩/g, '>');
}

/**
 * PDF text layers often space out a DOI or URL ("DOI: 10 . 1109 / Py HPC49452.2019.00006", "https : / / host").
 * Rejoin a DOI when it ends the entry or ends just before another explicit identifier, and every piece looks like a DOI
 * fragment, so ordinary words after a DOI are never glued on.
 */
export function joinSpacedIds(s: string): string {
  s = s.replace(/\bh\s*t\s*t\s*p(?:\s*s)?(?=\s*:\s*\/\s*\/)/gi, (m) => m.replace(/\s+/g, ''));
  s = s.replace(/\bhttps?\s*:\s*\/\s*\/\s*/gi, (m) => m.replace(/\s+/g, ''));
  s = s.replace(new RegExp(SICI_DOI, 'gi'), normalizeDoi);
  s = s.replace(/(https?:\/\/(?:dx\.)?doi)\s*\.\s*org\s*\/\s*/gi, '$1.org/')
    .replace(/(https?:\/\/[^\s<>"]+\/)\s+(?=(?:[\w.-]+\/)*[a-f\d]{24,}[-\w.]*\b)/gi, '$1');
  s = s.replace(/(https?:\/\/[^\s<>"]+#)\s+(?=[A-Za-z][\w.-]*[A-Z][\w.-]*[\s.]|[A-Za-z][\w.-]*[A-Z][\w.-]*$)/g, '$1')
    .replace(/(https?:\/\/[\w.-]+\.)\s+(?=(?:[\w-]+\.)*[a-z]{2,12}\/)/gi, '$1')
    .replace(/(https?:\/\/[^\s<>"]+\.)\s+(?=(?:pdf|html?)(?:[.\s,]|$))/gi, '$1')
    .replace(/(https?:\/\/proceedings\.mlr\.press\/)\s+(?=(?:v\d+\/)\w[\w-]+\.html\b)/i, '$1')
    .replace(/(https?:\/\/arxiv\.org\/)\s+(?=(?:abs|pdf)\/)/ig, '$1')
    .replace(/(https?:\/\/huggingface\.co\/(?:spaces|datasets)\/[\w.-]+\/)\s+(?=[\w-]+(?:\.[\w-]+)*(?:[.]?(?:\s*[,;)]|\s*$)))/i, '$1');
  s = s.replace(/(10\.48550\/arxiv\.[a-z-]+(?:\.[a-z]{2})?\/)\s+(\d{7})(?!\d)/gi, '$1$2');
  // biblatex can space an old arXiv identifier: "arXiv: math / 0611617"
  s = s.replace(new RegExp(String.raw`(\barxiv\s*:\s*)(${OLD_ARXIV.replace(String.raw`\/\d{7}`, '')})\s*\/\s*(\d{7})\b`, 'gi'), '$1$2/$3');
  // Old arXiv categories have a fixed vocabulary. A wrap at their hyphen can drop it.
  s = s.replace(/(\barxiv\s*:\s*|arxiv\.org\/(?:abs|pdf)\/)(astro|cond|gr|hep|math|nucl|quant)(ph|mat|qc|ex|lat|th)\/([0-9]{7})/gi,
    (original, prefix: string, a: string, b: string, number: string) => {
      const id = `${a.toLowerCase()}-${b.toLowerCase()}/${number}`;
      return new RegExp(`^${OLD_ARXIV}$`, 'i').test(id) ? prefix + id : original;
    });
  return s.replace(/(\bdoi\s*:?\s*|https?:\/\/(?:dx\.)?doi\.org\/\s*)(1\s?0\s?\.[\s\S]+?)(\s+(?:arXiv|PMID|PMCID)\s*:[\s\S]*|\s+PMID\s+\d{5,9}|,\s+in\s+[A-Za-z]+\s*\.?)?\s*\.?\s*$/i, (all, marker: string, tail: string, nextId?: string) => {
    // "doi:10.18653/v1/D16-1250. URL https://…" is a DOI followed by a URL, not one DOI split by the text layer
    if (!/\s/.test(tail) || /[,;[\]"“”]|:\/\/|\b(?:arxiv|pmid|pmcid|url|www|available|accessed|retrieved)\b/i.test(tail)) return all;
    const pieces = tail.split(/\s+/);
    if (!pieces.slice(1).every((x) => /[\d./\-_]/.test(x) || x.length <= 3)) return all;
    const joined = pieces.join('');
    if (!/^10\.\d{4,9}\/\S+$/.test(joined)) return all;
    return `${marker}${joined}${nextId ?? ''}`;
  });
}
const ARXIV_RES = [
  /arxiv(?:\s*preprint)?(?:\s*,)?\s*(?:arxiv)?\s*[:\s]\s*(\d{4}\.\d{4,5})(v\d+)?/gi,
  /arxiv\.org\/(?:abs|pdf)\/(\d{4}\.\d{4,5})(v\d+)?/gi,
  /\babs\/(\d{4}\.\d{4,5})(v\d+)?/gi,
  /10\.48550\/arxiv\.(\d{4}\.\d{4,5})/gi,
  /arxiv[^0-9]{0,30}?(\d{4}\.\d{4,5})(v\d+)?/gi,
  // REVTeX/APS style prints the identifier bare as the last item: "Phys. Rev. D 91, 124060 (2015), 1503.06109."
  /(?<=[)\p{L}\d]\s*,\s*)(\d{2}(?:0[1-9]|1[0-2])\.\d{4,5})(v\d+)?(?=\s*(?:\[[\w.-]+\])?\s*\.?\s*$)/gu,
  // pre-2007 identifiers: "arXiv:gr-qc/0703035", "hep-ph/0406184", "math.AG/0101001"
  new RegExp(String.raw`(?<![\w/])(${OLD_ARXIV})(v\d+)?`, 'gi'),
];
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;

/** Abbreviations after which a period does not end a sentence. */
const ABBREV = new Set(
  'al eds ed vol vols no nos pp p proc conf int intl j trans assoc comput natl acad sci res rev lett phys chem biol med eng univ dept tech rep inc ltd co corp st jr sr vs etc fig figs ch sec ser symp workshop annu adv appl math stat mach learn ling ieee acm amer am soc lect notes jpn mol cell sep sept oct nov dec jan feb mar apr jun jul aug dr prof mr mrs ms n.d spp subsp'.split(
    ' ',
  ),
);

const ENTITIES: Record<string, string> = { amp: '&', apos: "'", quot: '"', lt: '<', gt: '>', nbsp: ' ', ndash: '–', mdash: '—' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#\d+|#x[0-9a-f]+|[a-z]+);/gi, (entity, value: string) => {
    if (value[0] !== '#') return ENTITIES[value.toLowerCase()] ?? entity;
    const hex = value[1].toLowerCase() === 'x';
    const code = parseInt(value.slice(hex ? 2 : 1), hex ? 16 : 10);
    return code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff) ? entity : String.fromCodePoint(code);
  });
}

export function cleanRefString(s: string): string {
  return decodeEntities(s)
    .replace(/­/g, '') // soft hyphen
    .replace(/[‐‑‒–—−]/g, (c) => (c === '—' ? ' - ' : '-'))
    .replace(/([a-z])- ([a-z])/g, '$1$2') // de-hyphenate line breaks ("informa- tion")
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTrailingPunct(s: string): string {
  return s.replace(/[.,;:)\]}>'"’”]+$/, '');
}

/** A DOI broken at a line end ("10.1534/genetics.116. 190041") continues with a digit-bearing chunk. */
const DOI_CONT_RE = /^\s([0-9a-z][\w.\-/()]*?\d[\w\-/()]*)(?=[.,;]?(?:\s|$))/i;

export function extractDois(s: string): string[] {
  const out: string[] = [];
  for (const m of s.matchAll(DOI_RE)) {
    let d = normalizeDoi(stripTrailingPunct(m[1]));
    if (m[1].endsWith('.')) {
      const cont = s.slice((m.index ?? 0) + m[0].length).match(DOI_CONT_RE);
      if (cont && !/^(?:1[89]|20)\d\d$/.test(cont[1])) d = `${d}.${stripTrailingPunct(cont[1])}`;
    } else if (m[1].endsWith('-')) {
      // broken after a hyphen: "10.1186/1471- 2105-9-359"
      const cont = s.slice((m.index ?? 0) + m[0].length).match(DOI_CONT_RE);
      if (cont) d = `${d}${stripTrailingPunct(cont[1])}`;
    }
    // unbalanced trailing parenthesis
    if (d.endsWith(')') && !d.includes('(')) d = d.slice(0, -1);
    d = d.replace(/\.(?:pdf|html?)$/i, '');
    if (/^10\.48550\/arxiv/i.test(d)) continue; // arXiv DOI handled as arXiv ID
    out.push(d.toLowerCase());
  }
  const uniq = [...new Set(out)];
  // "10.1371/journal.pgen" (truncated at a line break) next to the full DOI: keep the longer one;
  // "10.1093/genetics/iyae011/7592060" (publisher URL path) next to the DOI: keep the shorter one
  return uniq.filter((d) => !uniq.some((o) => o !== d && ((o.startsWith(d) && /^[.\-_]/.test(o.slice(d.length))) || (d.startsWith(o) && d[o.length] === '/'))));
}

/** Other plausible readings of a DOI that did not resolve (line-break joins, URL path suffixes). */
export function doiAlternatives(doi: string, raw: string): string[] {
  const alts: string[] = [];
  const parts = doi.split('/');
  // publisher URL paths append numeric article ids: ".../genetics/iyae011/7592060"
  for (let k = parts.length - 1; k >= 3 && /^\d{4,}$/.test(parts[k]); k--) alts.push(parts.slice(0, k).join('/'));
  const lower = raw.toLowerCase();
  const at = lower.indexOf(doi);
  if (at >= 0) {
    const cont = raw.slice(at + doi.length).match(/^\.?\s([0-9a-z][\w.\-/()]*?\d[\w\-/()]*)(?=[.,;]?(?:\s|$))/i);
    if (cont) alts.push(`${doi}.${stripTrailingPunct(cont[1])}`.toLowerCase());
  }
  // Ebook chapter DOIs often use an ISBN followed by an underscore and a chapter number.
  // Recover a lost underscore only from a digit group visibly separated in the citation.
  for (const match of raw.matchAll(/\b(10\.\d{4,9}\/)\s*(97[\d\s-]{10,27}?)\s+(\d{1,3})(?=[.,;)]?(?:\s|$))/g)) {
    const isbn = match[2].replace(/\D/g, '');
    if (isbn.length !== 13 || [...isbn].reduce((sum, digit, index) => sum + Number(digit) * (index % 2 ? 3 : 1), 0) % 10) continue;
    if (doi === `${match[1]}${match[2].replace(/\s+/g, '')}${match[3]}`) {
      alts.push(`${match[1]}${match[2].replace(/\s+/g, '')}_${match[3]}`);
    }
  }
  return [...new Set(alts)].filter((a) => a !== doi && /^10\.\d{4,9}\/./.test(a));
}

export function extractArxiv(s: string): string[] {
  const out: string[] = [];
  for (const re of ARXIV_RES) for (const m of s.matchAll(re)) out.push(m[1]);
  return [...new Set(out)];
}

function detectPlaceholders(s: string): string[] {
  const p: string[] = [];
  if (/\d{4}\.(?:X{2,}|x{3,}|\?{2,}|_{2,})/.test(s)) p.push('placeholder arXiv identifier');
  if (/\bfirst\s*name\b|\blast\s*name\b|\bfirstname\b|\blastname\b/i.test(s)) p.push('template author name');
  if (/to be (?:updated|added|filled|confirmed)|\bTBD\b|\bTODO\b|\bxxx+\b|\[citation needed\]|\?\?\?/i.test(s)) p.push('unfilled template text');
  if (/\b(?:author|authors)\s+(?:et al|name)\b/i.test(s)) p.push('generic author placeholder');
  if (/\bJohn Smith\b|\bJane Doe\b|\bJ\. Doe\b|\bA\. N\. Other\b/i.test(s)) p.push('generic placeholder name');
  return p;
}

const YEAR_RE = /(?<![\p{L}\d./-])(1[89]\d\d|20[0-3]\d)[a-z]?(?![\d])/gu;

function extractYears(s: string): { years: number[]; cited?: number } {
  // remove identifiers & urls & page ranges first
  let t = s
    .replace(URL_RE, ' ')
    .replace(DOI_RE, ' ')
    .replace(/\bpp?\.\s*\d+(?:\s*-\s*\d+)?/gi, ' ')
    .replace(/\d{4}\.\d{4,5}/g, ' ');
  // an access date ("accessed 19 October 2026", "Accessed: Jan. 5, 2025") is not the publication year when another year is cited
  const noAccess = t.replace(/\b(?:last\s+)?(?:accessed|retrieved|visited|viewed)(?:\s+on)?\s*:?\s*(?:\d{1,2}\s+)?(?:\p{L}+\.?\s+)?(?:\d{1,2},?\s+)?(?:1[89]|20)\d\d\b/giu, ' ');
  YEAR_RE.lastIndex = 0;
  if (noAccess !== t && YEAR_RE.test(noAccess)) t = noAccess;
  YEAR_RE.lastIndex = 0;
  // an ISO date ("accessed 2024-05-01", a page-footer stamp "2026-11-19") is not the publication year when one is cited
  const noIso = t.replace(/\b(?:1[89]|20)\d\d-[01]\d-[0-3]\d\b/g, ' ');
  if (noIso !== t && YEAR_RE.test(noIso)) t = noIso;
  YEAR_RE.lastIndex = 0;
  t = t
    .replace(/\b\d+\s*[-–]\s*\d+\b/g, (m) => (/^(1[89]|20)\d\d\s*[-–]\s*(1[89]|20)?\d\d$/.test(m) ? m : ' '));
  const years: number[] = [];
  for (const m of t.matchAll(YEAR_RE)) years.push(parseInt(m[1], 10));
  const paren = t.match(/\((1[89]\d\d|20[0-3]\d)[a-z]?(?:,[^)]*)?\)/);
  const now = new Date().getFullYear() + 1;
  const valid = years.filter((y) => y <= now);
  let cited: number | undefined;
  if (paren) cited = parseInt(paren[1], 10);
  else if (valid.length) {
    // ACM/Chicago: "Authors. 2020. Title" — year right after the author block
    const acm = t.match(/\.\s(1[89]\d\d|20[0-3]\d)[a-z]?\.\s/);
    cited = acm ? parseInt(acm[1], 10) : valid[valid.length - 1];
  }
  return { years: valid, cited };
}

/* ---------------------------- authors ---------------------------- */

const INITIALS_RE = /^(?:(?:\p{Lu}[a-z]?\.\s*-?\s*){1,4}\p{Lu}?|\p{Lu}{1,3}|\p{Lu}(?:-\p{Lu}){1,3})$/u;
const NAME_TOKEN_RE = /^[\p{Lu}][\p{L}'’`?-]*\.?$|^(?:van|von|der|den|de|del|della|di|da|du|le|la|dos|das|bin|al|el|ten|ter)$/u;

function isInitials(s: string): boolean {
  const t = s.trim();
  return t.length > 0 && t.length <= 14 && INITIALS_RE.test(t);
}

/** Does this text look like a list of personal/organization author names? Returns [0..1]. */
export function authorLikeness(text: string): number {
  const t = text.replace(/\bet\s*al\.?|\band others\b/gi, '').trim();
  if (!t) return 0;
  if (t.length > 6000) return 0;
  const items = t
    .split(/\s*(?:,|;|\band\b|&)\s*/u)
    .map((x) => x.trim())
    .filter(Boolean);
  if (!items.length) return 0;
  let good = 0;
  for (const it of items) {
    const toks = it.split(/\s+/);
    if (isInitials(it)) {
      good++;
      continue;
    }
    if (toks.length > 5) continue;
    const nameish = toks.filter((x) => NAME_TOKEN_RE.test(x) || isInitials(x) || /^\p{Lu}{1,3}$/u.test(x)).length;
    if (nameish / toks.length >= 0.75) good++;
  }
  // a title-like segment has many lowercase function words
  const lowerWords = (t.match(/\s(?:of|for|the|in|on|with|to|from|a|an|via|using|is|are)\s/g) || []).length;
  const score = good / items.length - Math.min(0.6, lowerWords * 0.2);
  return Math.max(0, score);
}

export function parseAuthors(text: string): { authors: Person[]; etAl: boolean } {
  let t = text.trim();
  const etAl = /\bet\.?\s*al\b|\bal\.?,?\s*et\b|\band (?:others|coauthors)\b|\.\.\.|…/i.test(t);
  t = t
    .replace(/\(eds?\.?\)|\beds?\.\s*$|,?\s*\beditors?\.?\s*$/gi, '')
    .replace(/,?\s*(?:and\s+|&\s*)?(?:\bet\.?\s*al\b\.?|\bal\.?,?\s*et\b\.?),?/gi, ',') // Do not split surnames such as Vialette.
    .replace(/,?\s*\band (?:others|coauthors)\b|…|\.\.\./gi, '') // AMS: "Irbah, A., and Coauthors"
    .replace(/^\s*(?:by)\s+/i, '')
    .trim()
    .replace(/[.,;\s]+$/, '');
  if (!t) return { authors: [], etAl };

  let parts: string[];
  if (t.includes(';')) parts = t.split(/\s*;\s*/);
  else parts = t.split(/\s*,\s*/);
  parts = parts.flatMap((p) => p.split(/\s+(?:and|&)\s+|^(?:and|&)\s+/)).map((p) => p.replace(/^(?:and|&)\s+/, '').trim()).filter(Boolean);

  const people: Person[] = [];
  // Detect inverted "Family, G." pairs: items alternate name / initials
  const initialsCount = parts.filter(isInitials).length;
  const inverted = !t.includes(';') && initialsCount >= Math.max(1, Math.floor(parts.length / 2) - 1) && parts.length >= 2 && isInitials(parts[1] ?? '');
  if (inverted) {
    for (let i = 0; i < parts.length; i++) {
      const fam = parts[i];
      const nxt = parts[i + 1];
      if (nxt && isInitials(nxt) && !isInitials(fam)) {
        people.push({ family: fam, given: nxt });
        i++;
      } else if (!isInitials(fam)) {
        people.push(splitName(fam));
      }
    }
    return { authors: finalizePeople(people), etAl };
  }
  for (const p of parts) {
    if (isInitials(p) && people.length) continue; // dangling initials
    if (p.includes(',')) {
      const [fam, giv] = p.split(/\s*,\s*/);
      people.push({ family: fam, given: giv });
    } else people.push(splitName(p));
  }
  return { authors: finalizePeople(people), etAl };
}

const JUNK_FAMILY = new Set(['al', 'et', 'others', 'and', 'eds', 'ed', 'jr']);
function finalizePeople(people: Person[]): Person[] {
  return people
    .map((p) => ({ family: p.family.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, ''), given: p.given }))
    .filter((x) => x.family.length > 1 && !JUNK_FAMILY.has(x.family.toLowerCase()));
}

function splitName(p: string): Person {
  const toks = p.replace(/\s+(?:Jr|Sr|2nd|3rd|II|III|IV)\.?$/i, '').replace(/\.(?=\p{L})/gu, '. ').split(/\s+/).filter(Boolean);
  if (toks.length === 1) return { family: toks[0] };
  // Vancouver "Smith JA" — trailing all-caps initials
  const last = toks[toks.length - 1];
  // ("Hu Zz" for Zhi-zhong Hu: hyphenated given names keep a lowercase second initial)
  if ((/^\p{Lu}{1,3}$/u.test(last) || /^\p{Lu}(?:-\p{Lu}){1,3}$/u.test(last) || /^(\p{Lu})(\p{Ll})$/u.test(last) && last[1] === last[0].toLowerCase()) && toks.length >= 2 && !/^\p{Lu}{1,3}$/u.test(toks[0])) {
    return { family: toks.slice(0, -1).join(' '), given: last };
  }
  // "Holovatch Yu.", "Krasnytska M.", "Timoshyn D." — family first, dotted initials after
  if (toks.length >= 2 && /^\p{Lu}[\p{Ll}]?\.$/u.test(last) && !/\.$/.test(toks[0]) && toks.slice(1).every((t) => /^\p{Lu}[\p{Ll}]?\.$/u.test(t))) {
    return { family: toks[0], given: toks.slice(1).join(' ') };
  }
  // particles: "Ludwig van Beethoven" → family "van Beethoven"
  let i = toks.length - 1;
  while (i > 1 && /^(?:van|von|der|den|de|del|della|di|da|du|le|la|dos|das|bin|ten|ter)$/i.test(toks[i - 1])) i--;
  return { family: toks.slice(i).join(' ').replace(/\.$/, ''), given: toks.slice(0, i).join(' ') };
}

/* ---------------------------- segmentation ---------------------------- */

/** Split a reference into sentence-like segments, not breaking after initials/abbreviations. */
export function segments(s: string): string[] {
  const out: string[] = [];
  let cur = '';
  const re = /([.?!])(\s+|$)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const piece = s.slice(last, m.index + 1);
    last = m.index + m[0].length;
    cur += piece;
    const words = piece.trim().split(/\s+/);
    const lastWord = (words[words.length - 1] || '').replace(/[.?!]$/, '').replace(/^[(\[“"‘]+/, '');
    const lw = lastWord.toLowerCase();
    // "R." and hyphenated initials of East Asian given names ("T.-Y.", "C.-Y.")
    const isInitial = m[1] === '.' && (/^\p{Lu}$/u.test(lastWord) || /^(?:\p{Lu}\.-?)+\p{Lu}$/u.test(lastWord) || /^\p{Lu}\.?-\p{Lu}$/u.test(lastWord));
    const isAbbrev = m[1] === '.' && (ABBREV.has(lw) || /^(?:\p{Lu}\.){1,3}\p{Lu}?$/u.test(lastWord + '.'));
    const nextChar = s[last] ?? '';
    // "et al. Title": a sentence break when followed by an uppercase/quote start
    const etAlBreak = lw === 'al' && /[\p{Lu}“"‘]/u.test(nextChar);
    if ((isInitial || (isAbbrev && !etAlBreak)) && last < s.length) {
      cur += m[2];
      continue;
    }
    out.push(cur.trim());
    cur = '';
  }
  const rest = (cur + s.slice(last)).trim();
  if (rest) out.push(rest);
  return out.filter(Boolean);
}

/* ---------------------------- main parse ---------------------------- */

// one "A. B. Surname" name (initials first, particles allowed, accents possibly split off by PDF extraction)
const NAME_CHARS = "\\p{L}'’´¨ˇ˚`~^-"; // letters plus accents that PDF extraction splits off ("Schir`o", "Gr¨une")
const APS_NAME = String.raw`(?:\p{Lu}\p{Ll}?\.(?:\s?-?\p{Lu}\p{Ll}?\.)*\s)+(?:(?:[Vv]an|[Vv]on|[Dd]e|[Dd]er|[Dd]en|[Dd]a|[Dd]i|[Dd]u|[Ll]a|[Ll]e|[Dd]el|[Dd]os)\s)*\p{Lu}[` + NAME_CHARS + ']+';
// an initials-first author list followed by a comma (APS, AIP, many physics and maths journals)
const APS_HEAD = new RegExp(String.raw`^(${APS_NAME}(?:,\s(?:and\s)?${APS_NAME})*(?:,?\s(?:and|&)\s${APS_NAME})?(?:,?\s+et\s+al\.?)?),\s+(.+)$`, 'u');
const NAME_WORD = String.raw`\p{Lu}(?:[\p{Ll}\p{M}'’-]+|\.)`;
const FULL_NAME = String.raw`${NAME_WORD}(?:\s+(?:${NAME_WORD}|van|von|de|der|del|du|di)){0,4}\s+\p{Lu}[\p{L}\p{M}'’-]+`;
const ALPHABETIC_AUTHOR_HEAD = new RegExp(String.raw`^(?=\p{Lu}\p{Ll})(${FULL_NAME}(?:(?:,\s+${FULL_NAME})*,?\s+and\s+${FULL_NAME})?),\s+(.+)$`, 'u');
const FAMILY = String.raw`\p{Lu}[\p{L}\p{M}'’-]+`;
const VANCOUVER_NAME = String.raw`(?:(?:de|del|der|la|van|von)\s+){0,3}${FAMILY}(?:\s+(?:(?:de|del|der|la|van|von)|${FAMILY})){0,3}\s+\p{Lu}{1,4}`;
const VANCOUVER_HEAD = new RegExp(String.raw`^(${VANCOUVER_NAME}(?:,\s+${VANCOUVER_NAME})*(?:,\s*et\s+al)?)\.\s+([“"\p{Lu}\d].+)$`, 'u');
// a comma-free journal name, then "volume, page (year)"
// "Phys. Rev. B 59, 1758 (1999)" (APS) or "JHEP 02 (2021) 139" / "Canad. J. Math. (2025) 1-36" (JHEP, many math journals)
const JOURNAL_TAIL = String.raw`([\p{Lu}][\p{L}.&\s:'-]{1,80}?)(?:\s\d{1,4}[A-Z]?,\s*[A-Z]?\d[\d–-]*\s*\((?:1[89]|20)\d\d\)|(?:\s\d{1,4}[A-Z]?)?\s\((?:1[89]|20)\d\d\)\s*(?:,\s*)?(?:no\.\s*\d+\s*)?(?:[A-Z]?\d|Paper\b))`;
const APS_NOTITLE = new RegExp(String.raw`^${JOURNAL_TAIL}`, 'u');
const APS_TITLED = new RegExp(String.raw`^(.{8,300}?),\s+${JOURNAL_TAIL}`, 'u');
const APS_BOOK = /^(.{8,300}?)\s\(([^()]{3,120}?),\s*((?:1[89]|20)\d\d)\)/u;
const journalLike = (j: string) => {
  const words = j.trim().split(/\s+/).filter((w) => /\p{L}/u.test(w));
  return words.length > 0 && words.filter((w) => /^(?:[dl]['’])?\p{Lu}|^\d\p{Lu}/u.test(w) || /^(?:of|and|the|for|in|on|der|des|für|de|du|la|del|di)$/.test(w)).length / words.length >= 0.8;
};

export function parseReference(input: string): ParsedRef {
  const raw = cleanRefString(input);
  let s = raw;
  let label: string | undefined;
  // labels: "[12]", "[ABC+20]", "(12)", "12)", "12.", "12 " and author–year keys "[Bacon et al., 2016]", "[Sutton and Barto 2018a]"
  const lab = s.match(/^\s*(?:\[([\p{L}\d_+]{1,12})\]|\((\d{1,4})\)|(\d{1,4})[.)](?=\s)|(\d{1,4})\s(?=\p{Lu})|\[(\p{Lu}[^\]\d]{1,80}?,?\s(?:1[89]|20)\d\d[a-z]?)\])\s*/u);
  if (lab) {
    label = lab[1] ?? lab[2] ?? lab[3] ?? lab[4] ?? lab[5];
    s = s.slice(lab[0].length);
  }
  s = joinSpacedIds(s);
  const dois = extractDois(s);
  const arxivIds = extractArxiv(s);
  const urls = [...s.matchAll(URL_RE)].map((m) => stripTrailingPunct(m[0]));
  const ascl = s.match(ASCL_ID)?.[1];
  if (ascl && !urls.includes(`https://ascl.net/${ascl}`)) urls.push(`https://ascl.net/${ascl}`);
  const pmidM = s.match(/\bPMID:?\s*(\d{5,9})/i);
  const placeholders = detectPlaceholders(s);
  const { years, cited: year } = extractYears(s);
  const nowYear = new Date().getFullYear();
  const future = [...s.replace(/https?:\/\/\S+|10\.\d{4,9}\/\S+/g, ' ').replace(/\b(?:issn|isbn|eissn)[:\s]*[\dxX-]+/gi, ' ').matchAll(/(?<![\d-])(20[3-9]\d)(?![\d-])/g)].map((m) => +m[1]).filter((y) => y > nowYear + 1)
    // a projection inside the title ("from 2019 to 2050") is not the publication year when a plausible year is cited
    .filter((y) => y === year || !years.some((v) => v <= nowYear + 1));
  if (future.length) placeholders.push(`publication year ${future[0]} is in the future`);

  // text without urls/dois for title/author parsing
  const body = s
    // APA "Smith, J., Doe, K., . . . Lee, M." — only after a comma or an initial, not inside a title ("science: . . .Error")
    .replace(/(?:,\s*|(?<=\b\p{Lu}\.)\s*)(?:(?:\.\s?){3}|…)\s*(?=&|\p{Lu})/gu, ', et al., ')
    .replace(/\.\s?\.\s?\./g, '…') // any other ellipsis is part of a title and must not end a segment
    .replace(new RegExp(String.raw`(?:https?:\/\/(?:dx\.)?doi\.org\/)?${SICI_DOI}`, 'gi'), ' ')
    .replace(/\bdoi\s*:\s*$/i, '')
    .replace(/\bdoi\s*:?\s*(?:10\.\S+|(?=https?:\/\/))/gi, ' ')
    .replace(URL_RE, ' ')
    .replace(/\b(?:url|URL|Available (?:at|from)|Retrieved from|Accessed|\(visited on [^)]*\))\s*:?/g, ' ')
    .replace(/(?:,\s*)?\b(?:in\s+)?(?:arxiv\s+preprint|corr|arxiv)\b[\s,:]*(?:arxiv)?[\s,:]*(?:abs\/)?\d{4}\.[\dXx?_]{3,5}(?:v\d+)?(?:\s*\[[^\]]*\])?/gi, '. arXiv. ')
    .replace(new RegExp(String.raw`(?:,\s*)?\b(?:arxiv\s+preprint|arxiv)\b[\s,:]*${OLD_ARXIV}(?:v\d+)?`, 'gi'), '. arXiv. ')
    // the bare REVTeX identifier at the end (see ARXIV_RES)
    .replace(/(?<=[)\p{L}\d]\s*),\s*\d{2}(?:0[1-9]|1[0-2])\.\d{4,5}(?:v\d+)?(?:\s*\[[\w.-]+\])?\s*\.?\s*$/u, ', arXiv.')
    .replace(/\bPMID:?\s*\d{5,9}|\bPMCID:?\s*PMC\d+/gi, ' ')
    // "LHCb collaboration, R. Aaij et al., Title" / "Heavy Flavor Averaging Group, S. Banerjee et al.": the group
    // name precedes the person list; keep the persons
    .replace(/^(?:[\p{Lu}][\p{L}\d-]*\s+){1,4}(?:and\s+(?:[\p{Lu}][\p{L}\d-]*\s+){1,3})?(?:[Cc]ollaborations?|[Gg]roup|[Cc]onsortium),\s+(?=\p{Lu}\.)/u, '')
    .replace(/(\p{Ll})\.(\p{Lu}\p{Ll}{2,})/gu, '$1. $2')
    .replace(/(\s\p{Lu}[\p{Ll}'’-]+) M d (\p{Lu}{1,2})(?=[,.])/gu, '$1 M$2') // PDF spacing in "Rahman MdR" (Md, an abbreviated Mohammad)
    .replace(/\s+/g, ' ')
    .replace(/(?:\.\s*){2,}/g, '. ')
    .trim();

  let title: string | undefined;
  let titleOmitted: true | undefined;
  let authorsText: string | undefined;
  let after: string | undefined;
  let yearAfterAuthors: number | undefined;
  let publisherParen = false;

  // (a) quoted title
  const q = body.match(/“(.{8,500}?)”\s*\.?\s*(?=In:)/)
    ?? [...body.matchAll(/[“"‘«]([^”"’»]{8,400})[”"’»]/g)].sort((a, b) => b[1].length - a[1].length).at(0);
  // a quote inside a title ("Co-infection with “Candidatus N. mikurensis” and ...") is not the title: the
  // words before it, after the last sentence break, end in a lowercase title word
  const beforeQuote = q ? body.slice(0, q.index).split(/\.\s+/).pop()! : '';
  if (q && (/[“"‘«]/.test(beforeQuote) || !/(?:^|\s)(?!(?:and|et|al|van|von|der|den|de|del|da|la|le|du|di|dos|ter|ten|zu)\s*$)\p{Ll}[\p{L}-]{1,}\s*$/u.test(beforeQuote)) && (q[1].trim().split(/\s+/).length >= 2 ||(q[1].trim().length >= 6 && /^[,.]/.test(body.slice((q.index ?? 0) + q[0].length))))) {
    title = q[1].trim().replace(/[,.]$/, '');
    authorsText = body.slice(0, q.index).replace(/[\s,:.]+$/, '');
    after = body.slice((q.index ?? 0) + q[0].length);
    // remove trailing year in authors (Chicago "Smith, John. 2020. “Title.”")
    authorsText = authorsText.replace(/[\s.(]*(1[89]\d\d|20[0-3]\d)[a-z]?[).]*$/, '').trim();
  }

  // (b) APA / Harvard: Authors (2020). Title. Venue
  if (!title) {
    const apa = body.match(/^(.{2,1500}?)\s*\(\s*(?:1[89]\d\d|20[0-3]\d|n\.\s?d\.)[a-z]?(?:,\s*[^)]{0,40})?\)\s*[.,:]?\s*(.+)$/);
    // not when the "authors" already hold an ACM-style year ("Shazeer. 2020. Title. arXiv:… (2020).") or
    // nothing worded follows the parenthesised year: that year closes the reference, it does not follow the authors
    if (apa && !/\.\s(?:1[89]\d\d|20[0-3]\d)[a-z]?\.\s/.test(apa[1]) && /\p{L}{3}/u.test(apa[2])) {
      authorsText = apa[1];
      const segs = segments(apa[2]);
      title = segs[0];
      after = segs.slice(1).join(' ');
    }
  }

  // (b1) AMS / meteorology: "Bréon, F.-M., and B. Dubrulle, 2004: Title. Journal, 61 (23), 2888-2898."
  if (!title) {
    const ams = body.match(/^(.{2,6000}?),\s(1[89]\d\d|20[0-3]\d)([a-z])?:\s(.+)$/u);
    if (ams && (authorLikeness(ams[1]) >= 0.6 || /^[\p{Lu}&\s]{2,40}$/u.test(ams[1]))) {
      const segs = segments(ams[4]);
      authorsText = ams[1];
      title = segs[0];
      after = segs.slice(1).join(' ');
      yearAfterAuthors = parseInt(ams[2], 10);
    }
  }

  // (b2) econ / finance: "Brennan, T. J., and A. W. Lo, 2012, Title, Journal 7, e50310."
  //      and comma-after-parenthesis APA variants: "Holovatch Yu., Honchar Y. (2018), TITLE, Journal, v. 22"
  if (!title || /^\s*\((?:1[89]\d\d|20[0-3]\d)[a-z]?\)\s*,/.test(body.slice((authorsText ?? '').length).trimStart())) {
    const ec = [body.match(/^(.{2,6000}?)[,.]\s(1[89]\d\d|20[0-3]\d)([a-z])?,\s(.+)$/u), body.match(/^(.{2,6000}?)\s*\((1[89]\d\d|20[0-3]\d)([a-z])?\)\s*,\s*(.+)$/u)].find((m) => m && authorLikeness(m[1]) >= 0.7);
    if (ec && !/^[“"‘«]/.test(ec[4])) {
      const sp = splitTitleComma(ec[4]);
      authorsText = ec[1];
      title = sp.title;
      after = sp.after;
      publisherParen = sp.publisher;
      yearAfterAuthors = parseInt(ec[2], 10);
    }
  }

  // (b3) Springer LNCS: "Celeux, G., Govaert, G.: Gaussian parsimonious clustering models. Pattern Recognition 28(5)"
  const springer = !q && body.match(/^(.{2,6000}?[\s.,-]\p{Lu}\.):\s+(.+)$/u);
  const springerAuthors = springer && authorLikeness(springer[1]) >= 0.8 ? springer[1] : undefined;
  if (springer && springerAuthors) {
    const segs = segments(springer[2]);
    authorsText = springerAuthors;
    title = segs[0];
    after = segs.slice(1).join(' ');
  }

  // (c) ACM style: Authors. 2020. Title. Venue
  if (!title) {
    const acm = body.match(/^(.{2,1500}?)\.\s(?:1[89]\d\d|20[0-3]\d)[a-z]?\.\s(.+)$/);
    // (an organization, "Tencent Hunyuan3D Team. 2025a. Title", is not person-like but sits in the same place)
    if (acm && (authorLikeness(acm[1]) > 0.6 || (/^[\p{L}\d&'’ -]{2,80}$/u.test(acm[1]) && acm[1].trim().split(/\s+/).length <= 8))) {
      authorsText = acm[1];
      const segs = segments(acm[2]);
      title = segs[0];
      after = segs.slice(1).join(' ');
    }
  }

  // (d) Generic: Authors. Title. Venue — choose the first boundary whose prefix is author-like
  if (!title) {
    const segs = segments(body);
    let split = -1;
    let acc = '';
    for (let i = 0; i < Math.min(segs.length - 1, 6); i++) {
      acc = acc ? acc + ' ' + segs[i] : segs[i];
      if (authorLikeness(acc.replace(/\.$/, '')) >= 0.75) {
        split = i;
        // keep extending while next segment is still name-like (Vancouver "Smith J, Doe A.")
        const nxt = segs[i + 1];
        // (it must carry an initial, a comma or "and": "Fast R-CNN." is a title, not more names)
        if (nxt && authorLikeness(nxt.replace(/\.$/, '')) >= 0.95 && nxt.split(/\s+/).length <= 4 && segs.length > i + 2 && /(?:^|\s)\p{Lu}{1,3}(?:\.|(?=,|$))|,|\band\b|&/u.test(nxt.replace(/\.$/, ''))) continue;
        break;
      }
    }
    if (split >= 0) {
      authorsText = segs.slice(0, split + 1).join(' ');
      title = segs[split + 1];
      after = segs.slice(split + 2).join(' ');
    } else if (segs.length >= 2 && segs[0].split(/\s+/).length <= 6) {
      // organization author: "Microsoft Corporation. (2025). Title"
      authorsText = segs[0];
      title = segs[1];
      after = segs.slice(2).join(' ');
    } else {
      title = segs[0];
      after = segs.slice(1).join(' ');
    }
  }

  // (e) Vancouver fallback ("Wren JD, Bateman A. Title. Journal."): split at every period, including
  // after a lone initial, and take the first boundary where the prefix is an author list and the next piece is not
  if (!springerAuthors && (!authorsText || authorLikeness(authorsText.replace(/\.$/, '')) < 0.5)) {
    const pieces = body.split(/(?<=\.)\s+/);
    let acc = '';
    for (let i = 0; i < Math.min(pieces.length - 1, 40); i++) {
      acc = acc ? `${acc} ${pieces[i]}` : pieces[i];
      const nxt = pieces[i + 1] ?? '';
      if (authorLikeness(acc.replace(/\.$/, '')) >= 0.8 && authorLikeness(nxt.replace(/\.$/, '')) < 0.5 && /[a-z]{3}/.test(nxt) && acc.length > 2) {
        const segs = segments(pieces.slice(i + 1).join(' '));
        authorsText = acc.replace(/\.$/, '');
        title = segs[0];
        after = segs.slice(1).join(' ');
        break;
      }
    }
  }

  // The period after a Vancouver initial ends the author list, even when sentence segmentation keeps it.
  // "John R. Anderson. Title" and "Earl K. Miller and Jonathan D. Cohen. Title" are full names, not "John R" in Vancouver form
  const vancouverMatch = body.match(VANCOUVER_HEAD);
  // ("Jenny C. A. Read, Andrew J. Parker, and …": the "title" continues the initials and surname of a full name)
  const vancouver = vancouverMatch && !(!vancouverMatch[1].includes(',') && /^(?:\p{Lu}\.\s?)*\p{Lu}[\p{Ll}'’-]+(?:\.\s|,\s|\s+(?:and|&)\s)/u.test(vancouverMatch[2])) ? vancouverMatch : null;
  if (vancouver) {
    authorsText = vancouver[1];
    const [first, ...rest] = segments(vancouver[2]);
    title = first;
    after = rest.join(' ');
  }

  // APS / AIP style without a title: "C. Cianci, S. Smith, and R. Grima, Physical Review E 95, 052118 (2017)."
  // and with an unquoted title: "G. Kresse and D. Joubert, From ultrasoft …, Phys. Rev. B 59, 1758 (1999)."
  // or a book: "H.-P. Breuer and F. Petruccione, The Theory of Open Quantum Systems (Oxford University Press, 2007)."
  const apsBody = body.replace(/(\bet al\.)\s+\((?:[A-Z][A-Z0-9 -]*|[\p{L}\d -]+ [Cc]ollaboration)\)(?=,)/u, '$1');
  const apsHead = springerAuthors ? null : apsBody.match(APS_HEAD);
  // "A. Vaswani, N. Shazeer, N. Parmar, et al. Attention is all you need." is sentence style: APS writes "et al., Title"
  const head = (q && /^[“"‘«]/.test(apsHead?.[2] ?? '')) || /^et\.?\s*al\.\s/.test(apsHead?.[2] ?? '') ? null : apsHead;
  if (head) {
    const rest = head[2];
    const nt = rest.match(APS_NOTITLE);
    const tt = nt ? null : rest.match(APS_TITLED);
    const bk = nt || tt ? null : rest.match(APS_BOOK);
    const inp = nt || tt || bk ? null : rest.match(/^(.{8,300}?),\s+[Ii]n:?\s+(?=\p{Lu})/u); // "…, Title, in Proc. CVPR (2016)"
    // only an e-print: "A. Lewis, arXiv e-prints , arXiv:2607.14854 (2026)" / "J. Doe, arXiv:2101.00001 (2021)"
    const ep = /^(?:arXiv\s+e-prints\s*,\s*)?arXiv:\s?(?:\d{4}\.\d{4,5}|[a-z-]+(?:\.[A-Z]{2})?\/\d{7})|^arXiv\s+e-prints\b/i.test(rest);
    if (ep) {
      authorsText = head[1];
      title = undefined;
      titleOmitted = true;
      after = rest;
    } else if (nt && journalLike(nt[1])) {
      authorsText = head[1];
      title = undefined;
      titleOmitted = true;
      after = rest;
    } else if (arxivIds.length && /^in\s+\p{Lu}/u.test(rest) && /\bpp?\.\s*\d+/.test(rest)) {
      // A chapter can be cited by author, container and page interval without its own title.
      authorsText = head[1];
      title = undefined;
      titleOmitted = true;
      after = rest;
    } else if (tt && journalLike(tt[2]) && authorLikeness(tt[1]) < 0.5) {
      authorsText = head[1];
      title = tt[1];
      after = rest.slice(tt[1].length).replace(/^[\s,]+/, '');
    } else if (bk && PUBLISHER_RE.test(bk[2])) {
      authorsText = head[1];
      title = bk[1];
      after = rest.slice(bk[1].length).trim().replace(/^\(/, '');
    } else if (inp && authorLikeness(inp[1]) < 0.5) {
      authorsText = head[1];
      title = inp[1];
      after = rest.slice(inp[0].length);
    } else if (!(authorsText ?? '').includes(head[1]) || authorLikeness((authorsText ?? '').slice((authorsText ?? '').indexOf(head[1]) + head[1].length).replace(/^[\s,]+/, '')) < 0.5) {
      // the other rules did not capture this author list: the title runs to the next comma
      const seg = rest.match(/^([^,]{8,300}),\s*(.+)$/);
      const words = seg ? seg[1].trim().split(/\s+/) : [];
      if (seg && (words.length >= 4 || (words.length >= 2 && /(?:^|\s)\p{Ll}{3,}/u.test(seg[1]))) && !new RegExp(`^${APS_NAME}$`, 'u').test(seg[1].trim())) {
        authorsText = head[1];
        title = seg[1];
        after = seg[2];
      } else if (/\bet al\.?$/.test(head[1]) && /\s\((?:1[89]|20)\d\d\)\.\s+arXiv\.?$/i.test(rest)) {
        authorsText = head[1];
        title = rest.replace(/\s\((?:1[89]|20)\d\d\)\.\s+arXiv\.?$/i, '');
        after = 'arXiv';
      }
    }
  }

  const arxivOnly = arxivIds.length && body.match(/^(.+?)[,.]\s+arXiv(?:\s+e-prints)?(?:\s*\((?:1[89]|20)\d\d\))?\.?$/i);
  // REVTeX puts the year after the authors: "T. Haas (2025), 2510.13783."
  const arxivAuthors = arxivOnly && `${arxivOnly[1].replace(/\s*\((?:1[89]|20)\d\d[a-z]?\)$/, '')}, arXiv`.match(APS_HEAD);
  if (arxivAuthors && arxivAuthors[2] === 'arXiv') {
    authorsText = arxivAuthors[1];
    title = undefined;
    titleOmitted = true;
    after = 'arXiv';
  }

  // AAS and MNRAS can cite an article by journal, volume and locator alone. Removing a DOI can leave a final comma.
  const authorYear = q ? null : body.match(/^(.{2,6000}?)(?:,\s*|(?<=\.)\s+)(1[89]\d\d|20[0-3]\d)[a-z]?,\s+(.+)$/u);
  const astronomyTail = authorYear && authorLikeness(authorYear[1]) >= 0.7 ? authorYear[3].replace(/[.,\s]+$/, '') : '';
  const coordinates = astronomyTail.match(/^(\p{L}[^,]{1,79}),\s*(\d{1,4})(?:,\s*([A-Za-z]{0,6}\d{1,7}[A-Za-z]?(?:-\d{1,7})?))?$/u);
  const journalCitation = coordinates && (journalLike(coordinates[1]) || /^[a-z]{3,10}$/.test(coordinates[1]))
    && (coordinates[3] || dois.length || /,\s*$/.test(authorYear?.[3] ?? '')) ? coordinates : null;
  const astronomyPreprint = arxivIds.length > 0 && /^arXiv e-prints[.,]\s*arXiv$/i.test(astronomyTail);
  const astronomyChapter = astronomyTail.match(/^in\s+(.+?),\s*vol\.?\s*(\d{1,6}),\s*(?:.+,\s*)?([A-Z]{0,2}\d{1,7}[A-Z]?(?:-\d{1,7})?)(?:[.,]\s*arXiv)?$/i);
  const astronomyProceedings = dois.length === 1 ? astronomyTail.match(/^in\s+(Proceedings of .+),\s*(\d{1,7}(?:-\d{1,7})?)$/i) : null;
  if (authorYear && (journalCitation || astronomyPreprint || astronomyChapter || astronomyProceedings)) {
    authorsText = authorYear[1];
    yearAfterAuthors = Number(authorYear[2]);
    title = undefined;
    titleOmitted = true;
    after = astronomyPreprint ? 'arXiv' : astronomyProceedings?.slice(1).join(', ');
  }

  // Alphabetic bibliographies can print full names before the first title delimiter.
  const alphabetic = !q && label && /^[A-Za-z][\w+]*\d{2}[a-z]?$/.test(label) && body.match(ALPHABETIC_AUTHOR_HEAD);
  // (not when the sentence split already found a longer author list that begins with these names:
  // "[BCMV14] Aditya Bhaskara, Moses Charikar, …, and Aravindan Vijayaraghavan. Title." ends its list at the period)
  const alphaNames = alphabetic ? alphabetic[1] : '';
  const extraNames = authorsText && alphaNames && fold(authorsText).startsWith(fold(alphaNames)) ? authorsText.slice(alphaNames.length).replace(/\.$/, '') : '';
  const longerList = /^,\s/.test(extraNames) && extraNames.trim().split(/\s+/).every((w) => /^(?:and|&|,|\p{Lu}[\p{L}\p{M}.'’-]*,?)$/u.test(w));
  if (alphabetic && !longerList && authorLikeness(alphabetic[1]) >= 0.8) {
    const split = splitTitleComma(alphabetic[2]);
    if (split.after) {
      authorsText = alphabetic[1];
      title = split.title;
      titleOmitted = undefined;
      after = split.after;
    }
  }
  // A single-author alphabetic key ("[Kap96] M. M. Kapranov. Eisenstein Series and …") names the author segment,
  // even when a Title Case title reads like a list of names.
  const authorKey = label?.match(/^(\p{Lu}\p{Ll}{1,3})\d{2}[a-z]?$/u)?.[1];
  if (!q && authorKey) {
    const [first, second, ...more] = segments(body);
    const surname = first?.trim().split(/\s+/).pop() ?? '';
    if (second && first.length <= 60 && fold(authorsText ?? '') !== fold(first) && authorLikeness(first) >= 0.8 && fold(surname).startsWith(fold(authorKey))) {
      authorsText = first;
      title = second;
      titleOmitted = undefined;
      after = more.join(' ');
    }
  }

  if (title) {
    title = title
      .replace(/^\s*(?:In:|In|in)\s+(?=\p{Lu})/u, '')
      .replace(/[.,;:\s]+$/, '')
      .replace(/\s*\[[^\]]*\]\s*$/, '') // translated title / medium in brackets
      .replace(/,?\s*in these proceedings$|,?\s*\(?this volume\)?$/i, '')
      .replace(/[,.]\s*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(?:1[89]|20)\d\d[a-z]?$/i, '') // "Title, December 2013" (Zotero arXiv exports), "Title. Sept. 2019" (biblatex)
      .replace(/,\s*(?:1[89]|20)\d\d[a-z]?$/, '') // numbered styles: "Title, 2022. URL …"
      .replace(/,\s*volume\s+\d+\s+of\s+.+$/i, '') // "Title, volume 99 of Series"
      .replace(/\s*\((?:no\.|vol\.|volume|[^()]*\beds?\.)[^()]*\)\s*$/i, '') // "(No. 137)", "(Vol. 26, …)", "(J. B. Carroll, Ed.)"
      .replace(/,?\s*\(?(?:\d+(?:st|nd|rd|th)|second|third|fourth|revised)\s+(?:edn|ed|edition)\.?\)?$/i, '') // "2nd edn"
      .replace(/\s+\p{Lu}[\p{L}.]+(?:,\s*(?:\p{Lu}\.){1,3}|,\s*\p{Lu}{2})?\s*:\s*[^:]+$/u, (m) => (PUBLISHER_RE.test(m) ? '' : m)) // "As I remember Princeton, N.J.: Van Nostrand"
      .replace(/[.,;:\s]+$/, '')
      .trim();
    // no title at all: "Cockcroft, J.D. and Walton, E.T. (1932). Proc. Roy. Soc. A, 136, 619."
    const rest = `${title} ${after ?? ''}`.trim();
    if (/^\p{Lu}[\p{L}]{0,7}\.\s*(?:\p{Lu}[\p{L}]{0,7}\.?\s*){0,4}(?:\p{Lu}\b\.?)?,?\s*\d{1,4}\s*[,(:]\s*\d+/u.test(rest)) {
      after = rest;
      title = undefined;
    }
    if (title && title.split(/\s+/).length < 2 && after) {
      // e.g. "Mistral 7B." is fine; but single token like "CoRR" is not a title
      if (title.length < 4) title = undefined;
    }
  }

  const parsedAuthors = authorsText ? parseAuthors(authorsText.replace(/\(\s*(?:1[89]\d\d|20[0-3]\d)[^)]*\)\s*$/, '')) : { authors: [], etAl: false };
  const authors = parsedAuthors.authors;
  // "—, and Otani, S." / "___. 2019." — the first author(s) are repeated from the previous entry
  const etAl = parsedAuthors.etAl || /^\s*(?:[-_]{1,}|—)\s*(?:,|and\b|&|\.|$)/.test(authorsText ?? body);

  // venue & volume/pages from the remainder
  let venue = journalCitation?.[1] ?? astronomyChapter?.[1];
  let volume = journalCitation?.[2] ?? astronomyChapter?.[2];
  let issue: string | undefined;
  let pages = journalCitation?.[3] ?? astronomyChapter?.[3];
  if (after) {
    let v = after.replace(/^[\s.]*(?:In:|In\s|in:)\s*/, '');
    v = v.replace(/^.*?\(eds?\.?\),?\s*/i, '');
    v = v.replace(/\b(?:Ed\.|Eds\.|edited) by [^.]+\.?/i, '');
    // pages: explicit "pp."/"pages", or after a volume colon/comma; never ISSN/ISBN, dates or issue ranges
    const pv = v.replace(/\b(?:ISSN|ISBN|eISSN)[:\s]*[\dXx-]+/gi, ' ').replace(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2}\s*[-–]\s*\d{1,2}\b/gi, ' ').replace(/\(\s*\d{1,4}\s*[-–]\s*\d{1,4}\s*\)/g, ' ');
    const pm = pv.match(/\b(?:pp?\.|pages)\s*(\d{1,6})\s*[-–?]\s*(\d{1,6})\b/i) ?? pv.match(/[:,]\s*(\d{1,6})\s*[-–?]\s*(\d{1,6})\b(?!\s*\))/);
    if (pm && !/^(1[89]|20)\d\d$/.test(pm[1])) pages = `${pm[1]}-${pm[2]}`;
    const vm = v.match(/\b(?:vol(?:ume)?\.?\s*)?(\d{1,4})\s*(?:\((\d{1,4}(?:[-–]\d{1,4})?)\)|\.(\d{1,3})\b)/i);
    if (vm) {
      volume = vm[1];
      issue = vm[2] ?? vm[3];
      if (issue && /^(?:1[89]|20)\d\d$/.test(issue)) issue = undefined; // "61 (2015)": the parenthesis holds the year
    }
    // "Phys. Rev. B 97, 115160 (2018)" and "Selecta Mathematica 22.4 (Oct. 2016)": the volume follows the journal name
    const apsCoordinates = v.trim().match(/^((?:\p{Lu}|\d\p{Lu})[^()]{1,120}?)\s(\d{1,4}[A-Z]?),\s*([A-Z]?\d[\d-]*)(?:\s*\(R\))?\s*\((?:1[89]|20)\d\d\)/u);
    const volumeIssue = v.trim().match(/^(\p{Lu}[\p{L}.&'’\s-]{1,120}?)\s(\d{1,4})\.(\d{1,3})\s*\(/u);
    if (apsCoordinates && journalLike(apsCoordinates[1])) {
      [, venue, volume] = apsCoordinates;
      pages ??= apsCoordinates[3];
    } else if (volumeIssue) {
      [, venue, volume, issue] = volumeIssue;
    } else venue = v
      .split(/,\s*(?:vol|pp?\.|pages|volume|\d)|\s\d{1,4}\s*\(|\(\s*(?:1[89]|20)\d\d|;\s*\d|\s(?:1[89]|20)\d\d\b(?!\s+(?:conference|annual|international|meeting|workshop|joint|ieee|acm|[a-z]+\s+conference))/i)[0]
      .replace(/[.,;:\s]+$/, '')
      .replace(/^[\s.,;:]+/, '')
      .trim();
    if (venue && venue.length < 2) venue = undefined;
    // A publication date left after title/venue segmentation is not a venue, e.g. "(December 2022)".
    if (venue && /^[([]?\s*(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Sept(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s*[)\]]?$/i.test(venue)
      && /^[\s.,;:(]*(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+(?:\d{1,2},?\s+)?(?:1[89]|20)\d\d\b/i.test(after)) venue = undefined;
  }

  // a "title" that carries a DOI is the tail of an untitled entry ("A. Sukys and R. Grima, Bioinformatics 10.1093/…")
  if (title && /\b10\.\d{4,9}\//.test(title)) title = undefined;
  // the placeholder left where a bare identifier was removed is not a title
  if (title && arxivIds.length && /^arxiv\.?$/i.test(title.trim())) {
    title = undefined;
    titleOmitted = true;
  }
  let kind = classifyKind(raw, urls, dois, arxivIds, venue);
  if (kind === 'book' && title) title = title.replace(/,\s*(?:encyclop[ae]dia|lecture notes|series)\s+[^,]+,\s*vol\.?\s*\d+$/i, '');
  // a GitHub "owner/repo" name cited without a URL ("Raspberrypi/rp2350_hacking_challenge_2, Raspberry Pi, 2026")
  if (kind === 'article' && !dois.length && !arxivIds.length && /^(?:\[\d+\]\s*|\d+\.\s*)?[A-Za-z][\w.-]*\/[\w.-]*[_-][\w.-]*[,.\s]/.test(raw)) kind = 'software';
  if (kind === 'article' && !arxivIds.length && (publisherParen || (venue && looksLikePublisher(venue)) || (!dois.length && PUBLISHER_RE.test(raw) && !/journal|proceedings|conference|transactions|\d+\s*\(\d+\)/i.test(raw)))) kind = 'book';
  // "…, Dubna: JINR" / ". Kyiv: Phenix": ends in City: Publisher with no volume or pages after the year
  if (kind === 'article' && !arxivIds.length && !dois.length && !urls.length && year && CITY_PUBLISHER_END_RE.test(raw) && !/\d/.test(raw.slice(raw.indexOf(String(year)) + 4).replace(/\(\s*in [A-Z][a-z]+\s*\)/g, '')) && !/journal|proceedings|conference|transactions/i.test(raw)) kind = 'book';
  // grey literature: an institution as author ("FMoH", "Uganda Bureau of Statistics", "SciPy developers") or as
  // publisher ("Washington (DC): Pew Research Center"), with no DOI, arXiv ID, journal volume or pages
  if (kind === 'article' && !arxivIds.length && !dois.length && !volume && !pages && !/journal|proceedings|conference|transactions/i.test(raw)) {
    const firstAuthor = (authorsText ?? (authors.length ? '' : (title ? raw.slice(0, Math.max(0, raw.indexOf(title))) : ''))).replace(/^\s*(?:\[[^\]]*\]|\d{1,3}\.)\s*/, '').split(/[,;]|\band\b/)[0].replace(/[.\s]+$/, '').trim();
    if (ORG_AUTHOR_RE.test(firstAuthor) || /^(?:[A-Z]{3,8}|[A-Z][a-z]?[A-Z][A-Za-z]{1,5})$/.test(firstAuthor) || (venue && ORG_PUBLISHER_RE.test(venue))) kind = 'report';
  }

  return {
    raw,
    clean: body,
    label,
    dois,
    arxivIds,
    urls,
    pmid: pmidM?.[1],
    year: yearAfterAuthors ?? year,
    years,
    authors,
    authorsText,
    etAl,
    title,
    titleOmitted,
    venue,
    volume,
    issue,
    pages,
    kind,
    placeholders,
  };
}

/** Split "Title, Venue 7, 55-108." / "Title, in Proceedings …" / "Title (Publisher, City)." at the title's end. */
function splitTitleComma(rest: string): { title: string; after: string; publisher: boolean } {
  let r = rest.trim();
  let tail = '';
  let publisher = false;
  const pub = r.match(/\s*\(([^()]{3,120})\)\.?\s*$/);
  if (pub && /,|press|books|publish|norton|wiley|springer|viking|penguin|crc|hall/i.test(pub[1]) && !/^\d|^eds?\.?$|^vol/i.test(pub[1])) {
    tail = pub[1];
    r = r.slice(0, pub.index).trim();
    publisher = true;
  }
  const ax = r.match(/\.\s+arXiv\.?\s*$/i);
  if (ax) {
    tail = 'arXiv' + (tail ? ', ' + tail : '');
    r = r.slice(0, ax.index).trim();
  }
  const pieces = r.split(/,\s+/);
  let cut = pieces.length;
  for (let i = 1; i < pieces.length; i++) {
    const x = pieces[i];
    if (
      /^(?:in\s|in:|arxiv|preprint\b|working paper|nber|mimeo|unpublished|forthcoming|vol\.?\s|v\.\s|pp?\.\s|ed\.|eds\.|no\.\s|\d|ph\.?\s?d|doctoral|master'?s|thesis|dissertation|technical report|tech\.)/i.test(x) ||
      /^(?:\p{Lu}|\p{Ll}+\p{Lu})[\p{L}\d&.'’ -]*\s\d+[a-z]?\b/u.test(x) ||
      // AAS comma-separated journal, volume, page: "Nature, 585, 357" / "Astronomy and Astrophysics, 641, A6".
      (journalLike(x) && /^\d{1,4}(?:\(\d+\))?$/.test(pieces[i + 1] ?? '') && /^[A-Z]?\d+(?:[-–]\d+)?(?:[.,]|$)/.test(pieces[i + 2] ?? '')) ||
      (journalLike(x.split(/\s*\(/, 1)[0]) && /\(\s*(?:1[89]|20)\d\d[a-z]?\)/.test(x)) ||
      /\b(?:journal|review|proceedings|transactions|letters|quarterly|annals|bulletin|magazine|press|university|publishing|publishers?)\b/i.test(x) ||
      /^\p{Lu}[\p{L}. ]+:\s*\p{Lu}/u.test(x)
    ) {
      cut = i;
      break;
    }
  }
  return { title: pieces.slice(0, cut).join(', ').replace(/[.\s]+$/, ''), after: [pieces.slice(cut).join(', '), tail].filter(Boolean).join(', '), publisher };
}

const ORG_AUTHOR_RE = /\b(?:ministry|ministerie|minist[eè]re|minister|bureau|department|agency|office|council|commission|organi[sz]ation|cent(?:er|re)|institute|foundation|fund|programme|authority|administration|government|republic|federal|statistics|developers|secretariat|survey)\b/i;
const ORG_PUBLISHER_RE = /(?:^|[.,]\s*)\p{Lu}[\p{L}-]+(?:\s*\([A-Z]{2}\))?\s*:\s*[\p{L}&.'’\s-]*\b(?:Cent(?:er|re)|Institute|Organi[sz]ation|Ministry|Bureau|Agency|Office|Council|Foundation|Fund|Bank|Programme|Commission)\b/u;
const CITY_PUBLISHER_END_RE = /[.,]\s*\p{Lu}[\p{L}-]+(?:[\s-]\p{Lu}[\p{L}-]+)?\s*:\s*\p{Lu}[\p{L}&.'’\s-]{1,40}?\.?(?:\s*\(\s*in [A-Z][a-z]+\s*\))?\.?\s*$/u;
const PUBLISHER_RE = /\b(?:press|publishers?|publishing|books|verlag|ltd|wiley|springer|elsevier|routledge|sage|norton|penguin|viking|vintage|chapman|crc|blackwell|mcgraw|prentice|addison|pearson|kluwer|birkh[aä]user|dover|freeman|van nostrand|simon (?:and|&) schuster|random house|harper|knopf|allen lane|hamish hamilton|odile jacob|north-holland|basicbooks|siam)\b/i;
/** "London: Allen Lane", "Wiley, Chichester", "New Haven & London: Yale University Press" — a book's imprint, not a venue. */
function looksLikePublisher(v: string): boolean {
  if (/journal|proceedings|transactions|conference|symposium|workshop|letters|review|magazine|bulletin|\d+\s*\(\d/i.test(v)) return false;
  return PUBLISHER_RE.test(v) || /^[\s,]*\p{Lu}[\p{L}.]*(?:[\s&,]+\p{Lu}[\p{L}.()]*)*\s?:\s?\p{Lu}/u.test(v);
}

const SOFTWARE_HOSTS = /github\.com|gitlab\.com|bitbucket\.org|pypi\.org|cran\.r-project\.org|npmjs\.com|huggingface\.co|sourceforge\.net|crates\.io/i;

function classifyKind(raw: string, urls: string[], dois: string[], arxiv: string[], _venue?: string): RefKind {
  const r = raw.toLowerCase();
  if (arxiv.length) return 'article';
  // standards and specifications
  if (/\b(?:ansi|niso|iso(?:\/iec)?|ieee std|rfc|w3c|ietf|astm|nfpa)\s*[/\s]?\s*[a-z]?\d/i.test(raw) && !dois.length) return 'web';
  // "owner/repo: v1.2" is how Zenodo titles archived GitHub releases
  if (ASCL_ID.test(raw) || urls.some((u) => SOFTWARE_HOSTS.test(u) && !/huggingface\.co\/(?:blog|docs|papers|learn|posts)\b/i.test(u)) || /\[computer software\]|\(version [\d.]+\)/.test(r) || /(?:^|[\s“"])[\w.-]+\/[\w.-]+:\s*v?\d+\.\d+/.test(raw)) {
    if (/\bdataset\b/.test(r)) return 'dataset';
    return 'software';
  }
  if (/\bdataset\b|\bdata set\b|\bcorpus\b/.test(r) && (dois.some((d) => /zenodo|figshare|dryad|ordo|5061|6084|21954/.test(d)) || urls.length)) return 'dataset';
  if (/\b(?:ph\.?\s?d\.?|master'?s|doctoral)\s+(?:thesis|dissertation)|\bdissertation\b|\bthesis\b/.test(r)) return 'thesis';
  if (/\btech(?:nical)?\.?\s*rep(?:ort)?\b|white\s*paper|working paper/.test(r)) return 'report';
  // institutional report numbers ("CERN-LHCC-2012-007", "LHCb-CONF-2022-003", "ATL-PHYS-PUB-2020-001") on an
  // entry that carries no DOI and no journal volume/page: a laboratory report, which scholarly indexes rarely hold
  if (!dois.length && (/\b[A-Z][A-Za-z]{1,9}(?:-[A-Z]{2,8}){1,3}-(?:19|20)\d\d-\d{2,4}\b/.test(raw) || /\b[A-Z][A-Za-z]{1,8} Report,? (?:No\.? ?)?\d{1,5}\b/.test(raw)) && !/\b[A-Z]?\d{1,4}\s*\((?:19|20)\d\d\)\s*[A-Z]?\d/.test(raw)) return 'report';
  const scholarlyVenue = /proceedings|journal|conference|transactions|\bin:/.test(r);
  // encyclopedia / dictionary entries are not indexed as scholarly works
  if (/encyclop(?:a)?edia|\bdictionary\b|wikipedia|\bglossary\b/.test(r) && !dois.length) return 'web';
  if (/model card|\bansi\b|\biso\s?\d|\bniso\b|\brfc\s?\d|\bw3c\b|\bblog\b/.test(r) && !dois.length && !scholarlyVenue) return 'web';
  if (!dois.length && urls.length && !scholarlyVenue) return 'web';
  if (/\bpress\b|\bpublishers?\b|\bisbn\b|\(eds?\.\)|\bedition\b|\bed\.\s/.test(r) && !/proceedings|journal|conference/.test(r)) return 'book';
  void fold;
  return 'article';
}

/**
 * Citation trail: which works each sentence of a cited source itself cites. When the passage that a claim rests on
 * carries a citation, the cited source is repeating someone else's finding, and the claim can be followed to the work
 * it came from. Sentences are produced exactly as before (same text, same filtering); the citations ride alongside.
 */
import type { Doc } from './doc';
import { splitSentences } from './doc';
import { decodeEntities, parseReference } from './parse';
import { alignClaim, isBlocking, type Facet } from './claimRepair';

/** A work cited inside a source, as that source's own bibliography gives it. */
export interface CitedWork {
  /** the reference as printed, tags removed */
  text: string;
  doi?: string;
  pmid?: string;
  pmcid?: string;
  arxiv?: string;
  title?: string;
  year?: number;
  /** first author's family name */
  first?: string;
}

export interface CitedSentences {
  sentences: string[];
  /** for each sentence, indices into `bib` of the works it cites */
  cites: number[][];
  bib: CitedWork[];
}

const OPEN = '';
const CLOSE = '';
const strip = (s: string) => decodeEntities(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** A reference as an author would paste it, built from a JATS element-citation; falls back to its text without the label. */
function jatsReference(inner: string, title?: string, year?: string, doi?: string, moreAuthors?: string): string {
  const field = (tag: string) => { const m = inner.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`)); return m ? strip(m[1]) : undefined; };
  const names = [...inner.matchAll(/<name[^>]*>([\s\S]*?)<\/name>/g)].map(([, n]) => {
    const sur = n.match(/<surname>([^<]+)<\/surname>/)?.[1]?.trim();
    const given = n.match(/<given-names[^>]*>([^<]+)<\/given-names>/)?.[1]?.trim().replace(/[.\s]/g, '');
    return sur ? `${sur}${given ? ` ${given}` : ''}` : '';
  }).filter(Boolean);
  const source = field('source');
  if (!names.length || !title || !source) return strip(inner.replace(/<label>[\s\S]*?<\/label>/, '')).replace(/\s+([,.;:])/g, '$1');
  if (moreAuthors) names.push(...moreAuthors.replace(/,? et al$/, '').split(', '));
  const authors = names.length > 6 || /<etal\s*\/?>/.test(inner) || /et al$/.test(moreAuthors ?? '') ? `${names.slice(0, 6).join(', ')}, et al` : names.join(', ');
  const volume = field('volume');
  const issue = field('issue');
  const fpage = field('fpage');
  const lpage = field('lpage');
  const pages = fpage ? `:${fpage}${lpage ? `–${lpage}` : ''}` : '';
  const where = [year, volume ? `${volume}${issue ? `(${issue})` : ''}${pages}` : ''].filter(Boolean).join(';');
  return `${authors}. ${strip(title).replace(/\.$/, '')}. ${source}. ${where}${where ? '.' : ''}${doi ? ` doi:${doi.replace(/[.,;]$/, '')}` : ''}`.replace(/\s+/g, ' ').trim();
}

function jatsBib(xml: string): Map<string, CitedWork> {
  const out = new Map<string, CitedWork>();
  for (const [, id, inner] of xml.matchAll(/<ref\s[^>]*?id="([^"]+)"[^>]*>([\s\S]*?)<\/ref>/g)) {
    const pub = (type: string) => inner.match(new RegExp(`<pub-id[^>]*pub-id-type="${type}"[^>]*>([^<]+)</pub-id>`))?.[1]?.trim();
    const rawTitle = inner.match(/<article-title[^>]*>([\s\S]*?)<\/article-title>/)?.[1];
    // some publishers leave the tail of the author list inside the title: "Eriksson JG, Hemiö K, et al. Sustained …"
    const spill = rawTitle ? strip(rawTitle).match(/^((?:\p{Lu}[\p{L}'’-]+ \p{Lu}{1,3}, )*\p{Lu}[\p{L}'’-]+ \p{Lu}{1,3}(?:,? et al)?)\.\s+(?=\p{Lu})/u) : null;
    const title = spill ? strip(rawTitle!).slice(spill[0].length) : rawTitle;
    const year = inner.match(/<year[^>]*>(\d{4})/)?.[1];
    const doi = pub('doi') ?? inner.match(/\b(10\.\d{4,9}\/[^\s<"]+)/)?.[1];
    out.set(id, {
      text: jatsReference(inner, title, year, doi, spill?.[1]),
      doi: doi?.replace(/[.,;]$/, '').toLowerCase(),
      pmid: pub('pmid'),
      pmcid: pub('pmcid')?.replace(/^(?!PMC)/i, 'PMC'),
      arxiv: pub('arxiv') ?? inner.match(/arxiv[:\s/.]*(\d{4}\.\d{4,5})/i)?.[1],
      title: title ? strip(title) : undefined,
      year: year ? +year : undefined,
      first: inner.match(/<surname>([^<]+)<\/surname>/)?.[1]?.trim(),
    });
  }
  return out;
}

/** Body sentences of a JATS article (Europe PMC / PMC open access) with the works each one cites. */
export function jatsSentences(xml: string): CitedSentences {
  const refs = jatsBib(xml);
  const bib: CitedWork[] = [];
  const slot = new Map<string, number>();
  const at = (rid: string) => {
    if (!refs.has(rid)) return -1;
    if (!slot.has(rid)) slot.set(rid, bib.push(refs.get(rid)!) - 1);
    return slot.get(rid)!;
  };
  const body = xml.match(/<body[\s\S]*?<\/body>/)?.[0] ?? '';
  const sentences: string[] = [];
  const cites: number[][] = [];
  for (const [paragraph] of body.matchAll(/<p[\s>][\s\S]*?<\/p>/g)) {
    // a citation becomes a placeholder holding its targets; the text around it is cleaned exactly as before
    const marked = paragraph.replace(/<xref([^>]*)>[\s\S]*?<\/xref>|<xref([^>]*)\/>/g, (_, a?: string, b?: string) => {
      const attrs = a ?? b ?? '';
      if (!/ref-type="bibr"/.test(attrs)) return '';
      return `${OPEN}${attrs.match(/rid="([^"]+)"/)?.[1] ?? ''}${CLOSE}`;
    });
    const raw = decodeEntities(marked.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
    // the clean text and the offsets at which each placeholder stood
    let text = '';
    const marks: { at: number; rids: string[] }[] = [];
    for (const piece of raw.split(new RegExp(`(${OPEN}[^${CLOSE}]*${CLOSE})`))) {
      if (piece.startsWith(OPEN)) marks.push({ at: text.length, rids: piece.slice(1, -1).split(/\s+/).filter(Boolean) });
      else text += piece;
    }
    text = text.replace(/\s+/g, ' ');
    // offsets shift only where whitespace collapsed; recompute against the collapsed text
    const collapsed: number[] = [];
    {
      let j = 0;
      let prevSpace = false;
      let k = 0;
      const rawText = raw.split(new RegExp(`${OPEN}[^${CLOSE}]*${CLOSE}`)).join('');
      const map: number[] = [];
      for (; k < rawText.length; k++) {
        map.push(j);
        const space = /\s/.test(rawText[k]);
        if (!(space && prevSpace)) j++;
        prevSpace = space;
      }
      map.push(j);
      for (const m of marks) collapsed.push(map[Math.min(m.at, map.length - 1)]);
    }
    const trimmed = text.trim();
    const lead = text.length - text.trimStart().length;
    if (trimmed.length <= 40) continue;
    let cursor = 0;
    const spans = splitSentences(trimmed).map((s) => {
      const start = trimmed.indexOf(s, cursor);
      cursor = start < 0 ? cursor : start + s.length;
      return { s, start: start < 0 ? -1 : start };
    });
    spans.forEach(({ s, start }, n) => {
      if (s.length <= 30 || s.length >= 600) return;
      const end = n + 1 < spans.length && spans[n + 1].start >= 0 ? spans[n + 1].start : trimmed.length + 1;
      const own = start < 0 ? [] : marks.flatMap((m, k) => {
        const pos = collapsed[k] - lead;
        return pos > start && pos <= end ? m.rids.map(at).filter((x) => x >= 0) : [];
      });
      // a stripped citation leaves "()" or "[, ]" behind
      sentences.push(s.replace(/\s*[([][\s,;–-]*[)\]]/g, '').replace(/\s+([.,;:])/g, '$1'));
      cites.push([...new Set(own)]);
    });
  }
  return { sentences, cites, bib };
}

/** For a parsed PDF (arXiv full text), the references each kept sentence cites. */
export function pdfSentenceCites(d: Doc, kept: number[]): { cites: number[][]; bib: CitedWork[] } {
  const bySentence = new Map<number, Set<number>>();
  for (const c of d.citances) for (const r of c.refIndices) (bySentence.get(c.sentenceIndex) ?? bySentence.set(c.sentenceIndex, new Set()).get(c.sentenceIndex)!).add(r);
  const bib: CitedWork[] = d.references.map((p) => ({
    text: p.raw,
    doi: p.dois[0]?.toLowerCase(),
    arxiv: p.arxivIds[0],
    title: p.title,
    year: p.year,
    first: p.authors[0]?.family,
  }));
  return { cites: kept.map((i) => [...(bySentence.get(i) ?? [])]), bib };
}

/** A printed reference string as a CitedWork, for sources whose bibliography is plain text. */
export function citedWorkFromText(text: string): CitedWork {
  const p = parseReference(text);
  return { text, doi: p.dois[0]?.toLowerCase(), arxiv: p.arxivIds[0], title: p.title, year: p.year, first: p.authors[0]?.family };
}

/** The passages a claim rests on that themselves cite other works (the top three the verifier read). */
export function citingPassages<E extends { text: string }>(src: { sentences: string[]; cites?: number[][]; bib?: CitedWork[] }, used: E[]): { e: E; k: number }[] {
  if (!src.cites || !src.bib) return [];
  return used.slice(0, 3).flatMap((e) => {
    const k = src.sentences.indexOf(e.text);
    return k >= 0 && src.cites![k]?.length ? [{ e, k }] : [];
  });
}

/** below this, a citing passage read alone does not carry a supported claim, so the claim is not a relay */
export const RELAY_MIN_SUPPORT = 0.5;
/** works followed from one citing passage */
export const MAX_ORIGINS = 3;

export type TrailOutcome = 'origin-supports' | 'recovered' | 'source-own' | 'unresolved';

const STOP = new Set('about above after again against also among another because been before being between both could does doing during each either from further have having here however into itself many more most much must neither other others over same several should since some such than that their them then there these they this those through thus under until upon very were what when where whether which while with within without would your have has had been shown showed reported report reports found study studies data results result evidence suggest suggests suggested indicate indicates using used use well known recent recently previous previously including include includes may might can also'.split(' '));
const stem = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '').slice(0, 5);

/**
 * Anchors of a claim that the credited work must state too: numbers, and names that are not ordinary words
 * (acronyms and gene or virus names such as COVID-19, IL-17, PHQ-4, and capitalised words inside the sentence).
 */
export function claimAnchors(claim: string): string[] {
  // a p-value is reported differently everywhere; it is not an anchor
  const words = claim.replace(/\bp\s*[<=>≤]\s*0?\.\d+/gi, ' ').replace(/[()[\],;:]/g, ' ').split(/\s+/).filter(Boolean);
  return [...new Set(words.flatMap((w, k) => {
    const t = w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}%]+$/gu, '');
    if (!t || /^(?:al|et)$/i.test(t)) return [];
    if (/\d/.test(t)) return [t.toLowerCase()];
    if (/^\p{Lu}{2,}/u.test(t) || /\p{Ll}\p{Lu}/u.test(t)) return [t.toLowerCase()];
    if (k > 0 && /^\p{Lu}\p{Ll}{3,}/u.test(t) && !/[.:]$/.test(words[k - 1])) return [t.toLowerCase()];
    return [];
  }))];
}

/**
 * Does the credited work state the same finding, not just the same topic? The on-device verifier also scores
 * topical passages as support, so a credited work counts only when its passages repeat every anchor of the claim
 * and at least half of its content words.
 */
export function statesSameFinding(claim: string, passages: string[]): boolean {
  const text = passages.join(' ').toLowerCase();
  const flat = text.replace(/[^\p{L}\p{N}%]/gu, '');
  if (!claimAnchors(claim).every((a) => flat.includes(a.replace(/[^\p{L}\p{N}%]/gu, '')))) return false;
  const content = [...new Set(claim.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}-]/gu, '')).filter((w) => w.length >= 4 && !STOP.has(w.toLowerCase())).map(stem))];
  if (!content.length) return false;
  const have = new Set(text.split(/\s+/).map(stem));
  return content.filter((w) => have.has(w)).length / content.length >= 0.5;
}

/**
 * Does a credited work state the claim's finding? Two tests, both required. Wording: its passages repeat the claim's
 * anchors and half its content words (statesSameFinding). Structure: the same study-result alignment that claim repair
 * uses (core/claimRepair.ts alignClaim) finds no departure: no opposite direction or null result, no other outcome or
 * population, no causal claim resting on an association, no broader scope, no number it does not print. A topic match
 * with a different finding fails the second test. `context` is every sentence of the work (methods state the design).
 */
export function sameFinding(claim: string, passages: string[], context: string[] = passages): { same: boolean; facets: Facet[] } {
  const facets = alignClaim(claim, passages.map((text) => ({ text })), context.map((text) => ({ text }))).facets;
  return { same: statesSameFinding(claim, passages) && !facets.some(isBlocking), facets };
}

/** A claim that names the cited work's authors ("Marjot et al. found") reports that work itself: nothing to follow. */
export function namesCitedWork(claim: string, firstAuthor?: string): boolean {
  if (!firstAuthor || firstAuthor.length < 3) return false;
  return new RegExp(`\\b${firstAuthor.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(claim);
}

/**
 * What the trail shows. A credited work that supports the claim and states the same finding makes the cited source a
 * relay (if it supported the claim) or recovers a source for it (if it did not). A supported claim that none of the
 * credited works supports, all of them read, rests on the cited source's own contribution. Anything else settles nothing.
 */
export function trailOutcome(supported: boolean, origins: { status: string; label?: string; same?: boolean }[]): TrailOutcome {
  if (origins.some((o) => o.label === 'supported' && o.same)) return supported ? 'origin-supports' : 'recovered';
  return supported && origins.length > 0 && origins.every((o) => o.status === 'done' && o.label !== 'supported') ? 'source-own' : 'unresolved';
}

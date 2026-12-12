import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { buildDoc } from '../src/core/doc.ts';
import { pdfToLines } from '../src/core/pdf.ts';
import { verifyReference } from '../src/core/verify.ts';
import type { Http } from '../src/core/http.ts';
import type { RefResult, SourceName, WorkRecord } from '../src/core/types.ts';

// Usage: npx tsx scripts/replay-blind6.ts <frozen worktree directory> <output.json>
const [frozenRoot, outputFile] = process.argv.slice(2);
if (!frozenRoot || !outputFile) throw new Error('Supply the sixth frozen worktree and a new output path');
const { verifyReference: frozenVerify } = await import(pathToFileURL(resolve(frozenRoot, 'app/src/core/verify.ts')).href);
const dataRoot = fileURLToPath(new URL('../../data/', import.meta.url));
const root = dataRoot + 'blind6/';
const data = JSON.parse(readFileSync(root + 'results.json', 'utf8'));
const review = JSON.parse(readFileSync(root + 'reviews.json', 'utf8'));
const dates = (y?: number) => y ? { 'date-parts': [[y]] } : undefined;
const authorName = (a: WorkRecord['authors'][number]) => a.given ? a.family + ', ' + a.given : a.family;

function localHttp(row: RefResult): Http {
  const initial = [...row.candidates, ...(row.match ? [row.match] : [])];
  const records = [...new Map(initial.map(r => [r.source + ':' + r.sourceId, r])).values()];
  const get = async (address: string) => {
    const url = new URL(address);
    const path = decodeURIComponent(url.pathname);
    const from = (s: SourceName) => {
      const found = records.filter(r => r.source === s);
      if (!found.length && row.sourcesFailed.includes(s)) throw Error('original source unavailable');
      return found;
    };
    if (url.hostname === 'api.crossref.org') {
      const toApi = (r: WorkRecord) => ({
        title: [r.title], DOI: r.doi, author: r.authors, type: r.type,
        'container-title': r.venue ? [r.venue] : [], 'short-container-title': r.venueAliases,
        issued: dates(r.years[0]), 'published-print': dates(r.years[1]), 'published-online': dates(r.years[2]),
        volume: r.volume, issue: r.issue, page: r.pages, 'updated-by': r.updatedBy?.map(x => ({ DOI: x.doi, type: x.type })),
      });
      const found = from('crossref');
      if (path === '/works') return { message: { items: found.map(toApi) } };
      const exact = found.find(r => r.doi === path.slice(7).toLowerCase());
      return exact ? { message: toApi(exact) } : {};
    }
    if (url.hostname === 'api.datacite.org') {
      const r = from('datacite').find(r => r.doi === path.slice(6).toLowerCase());
      return r ? { data: { attributes: {
        doi: r.doi, titles: [{ title: r.title }], publisher: r.venue, publicationYear: r.year,
        creators: r.authors.map(a => ({ familyName: a.family, givenName: a.given })),
        types: { resourceTypeGeneral: r.type },
      } } } : {};
    }
    if (url.hostname === 'api.semanticscholar.org') {
      const found = from('semanticscholar').map(r => ({
        paperId: r.sourceId, title: r.title, year: r.year, venue: r.venue, authors: r.authors.map(a => ({ name: authorName(a) })),
        publicationDate: r.years[1] ? String(r.years[1]) : undefined, publicationTypes: r.type ? [r.type] : [],
        publicationVenue: { type: r.venueType, alternate_names: r.venueAliases }, journal: { volume: r.volume, pages: r.pages },
        externalIds: { DOI: r.doi, ArXiv: r.arxivId },
      }));
      if (path.includes('/search')) return { data: found };
      return found.find(r => path.endsWith('DOI:' + r.externalIds.DOI) || path.endsWith('arXiv:' + r.externalIds.ArXiv)) ?? {};
    }
    if (url.hostname === 'api.openalex.org') {
      const found = from('openalex').map(r => ({
        id: r.sourceId, title: r.title, authorships: r.authors.map(a => ({ author: { display_name: authorName(a) } })),
        is_authors_truncated: r.authorsTruncated, is_retracted: r.isRetracted, doi: r.doi, type: r.type,
        publication_year: r.year, primary_location: { source: { display_name: r.venue, type: r.venueType } },
        locations: r.venueAliases.map(v => ({ source: { display_name: v }, landing_page_url: r.arxivId ? 'https://arxiv.org/abs/' + r.arxivId : undefined })),
        biblio: { volume: r.volume, issue: r.issue, first_page: r.pages?.split('-')[0], last_page: r.pages?.split('-')[1] },
      }));
      return path === '/works' ? { results: found } : found.find(r => r.doi === path.slice(11).toLowerCase()) ?? {};
    }
    if (url.hostname === 'inspirehep.net') {
      const ax = url.searchParams.get('q')?.match(/^arxiv:(.*)$/)?.[1];
      const found = from('inspire').filter(r => !ax || r.arxivId?.replace(/v\d+$/, '') === ax);
      return { hits: { hits: found.map(r => ({ metadata: {
        control_number: r.sourceId, titles: [{ title: r.title }], earliest_date: String(r.years[0] ?? ''),
        publication_info: r.venueType === 'journal' ? [{ journal_title: r.venue, journal_volume: r.volume, page_start: r.pages, year: r.year }] : [],
        authors: r.authors.map(a => ({ full_name: authorName(a) })), author_count: r.authors.length + Number(!!r.authorsTruncated),
        document_type: [r.type], dois: [{ value: r.doi }], arxiv_eprints: [{ value: r.arxivId }],
      } })) } };
    }
    if (url.hostname === 'www.ebi.ac.uk') return { resultList: { result: from('europepmc').map(r => ({
      id: r.sourceId, source: 'MED', title: r.title, authorList: { author: r.authors.map(a => ({ lastName: a.family, firstName: a.given })) },
      pubYear: r.year, doi: r.doi, pageInfo: r.pages, pubType: r.type, journalTitle: r.venue,
      journalInfo: { volume: r.volume, issue: r.issue, journal: { title: r.venue, isoabbreviation: r.venueAliases[1] } },
    })) } };
    if (url.hostname === 'doi.org') {
      const registered = row.checks.some(c => c.field === 'identifier' && c.note?.includes('registered DOI'));
      return { responseCode: registered ? 1 : 100 };
    }
    return {};
  };
  return { get } as unknown as Http;
}

const indexFlags = new Set(['metadata_error', 'id_mismatch', 'fabricated', 'not_found', 'retracted']);
const rowKey = (s: string) => s.normalize('NFKD').replace(/[^\p{L}\d]/gu, '').toLowerCase().slice(0, 68);
const output = [];
for (const paper of data.papers) {
  const { lines, pageWidths } = await pdfToLines(pdfjs, new Uint8Array(readFileSync(dataRoot + 'pdfs/blind6/' + paper.file)));
  const doc = buildDoc(lines, pageWidths);
  let n = 0;
  for (const row of paper.references as RefResult[]) {
    n++;
    const key = paper.file + '#' + n;
    const sameDoi = doc.references.filter(ref => ref.dois.some(d => row.parsed.dois.includes(d)));
    const matches = sameDoi.length === 1 ? sameDoi : doc.references.filter(ref => rowKey(ref.raw) === rowKey(row.parsed.raw));
    const parsed = matches.length === 1 ? matches[0] : row.parsed.raw;
    const ctx = { http: localHttp(row), checkRetractions: false };
    const result = await verifyReference(parsed, ctx);
    const control = await frozenVerify(row.parsed.raw, ctx);
    output.push({
      key, label: review.flags[key]?.judgement, frozen: row.verdict, control: control.verdict, after: result.verdict,
      parsedFromPdf: matches.length === 1, raw: row.parsed.raw, issues: result?.issues, winner: result?.match?.title, fields: result.parsed, baselineCandidates: row.candidates.length,
    });
  }
}
writeFileSync(outputFile, JSON.stringify(output, null, 2), { flag: 'wx' });
for (const label of ['false alarm', 'real error', 'uncertain']) {
  const rows = output.filter(r => r.label === label);
  console.log(label, rows.length, Object.fromEntries([...new Set(rows.map(r => r.after))].map(v => [v, rows.filter(r => r.after === v).length])));
  if (label === 'false alarm') for (const row of rows.filter(r => indexFlags.has(r.after))) console.log(row.key, row.after, row.issues);
}
console.log('new flags for offline re-review', output.filter(r => indexFlags.has(r.after) && !indexFlags.has(r.frozen)).length);
console.log('new flags compared with frozen code on the same recorded candidates', output.filter(r => indexFlags.has(r.after) && !indexFlags.has(r.control)).map(r => r.key));
process.exit(0);

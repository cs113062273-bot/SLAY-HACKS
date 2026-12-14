/** Adapters for free scholarly indexes → normalized WorkRecord. All endpoints are CORS-enabled. */
import type { Http } from './http';
import { decodeEntities } from './parse';
import type { Person, WorkRecord } from './types';

const enc = encodeURIComponent;
export const PMLR_ARTICLE = /^https?:\/\/proceedings\.mlr\.press\/(v\d+)\/([\w-]+)\.html$/i;

function splitFullName(name: string): Person {
  const n = name.trim().replace(/\s+/g, ' ');
  if (n.includes(',')) {
    const [family, given] = n.split(/\s*,\s*/);
    return { family, given };
  }
  const toks = n.split(' ');
  if (toks.length === 1) return { family: toks[0] };
  let i = toks.length - 1;
  while (i > 1 && /^(?:van|von|der|den|de|del|della|di|da|du|le|la|dos|das|bin|ten|ter)$/i.test(toks[i - 1])) i--;
  return { family: toks.slice(i).join(' '), given: toks.slice(0, i).join(' ') };
}

function stripTags(s?: string | null): string | undefined {
  // only real tags ("P<0.001" is text), and section headings of structured abstracts ("<h4>Methods</h4>") go entirely
  const text = s?.replace(/<(h[1-6]|b)>\s*(?:background|methods?|results?|conclusions?|objectives?|aims?|purpose|introduction|discussion|findings|interpretation|design|setting|participants|interventions?|main outcome measures?|importance|context|significance)[\s:.]*<\/\1>/gi, ' ').replace(/<\/?[a-zA-Z][^<>]*>/g, ' ');
  return text === undefined ? undefined : decodeEntities(text).replace(/\s+/g, ' ').trim();
}

const TEX_SYMBOL: Record<string, string> = { rightarrow: '→', to: '→', leftarrow: '←', pm: '±', mp: '∓', times: '×', alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', Delta: 'Δ', epsilon: 'ε', eta: 'η', theta: 'θ', kappa: 'κ', lambda: 'λ', Lambda: 'Λ', mu: 'μ', nu: 'ν', xi: 'ξ', Xi: 'Ξ', pi: 'π', rho: 'ρ', sigma: 'σ', Sigma: 'Σ', tau: 'τ', phi: 'φ', Phi: 'Φ', chi: 'χ', psi: 'ψ', omega: 'ω', Omega: 'Ω', ell: 'ℓ', infty: '∞', prime: '′' };

/** Record titles: LaTeX math ("$\sqrt{s_{\text{NN}}}$" → "sNN") and article numbering of old journals ("XL. Cathode Rays"). */
function cleanTitle(t: string): string {
  return t
    // formatting commands vanish; symbols become their characters ("\rightarrow" → "→", "\pi" → "π"); other commands
    // become a space instead of gluing their names into the words around them ("B^{0}\rightarrow D" → "B0 → D")
    .replace(/\$([^$]{1,120})\$/g, (_, x: string) => x.replace(/\\(?:text|mathrm|rm|mathit|it|bf|mathbf|sqrt|left|right|rm)\b/g, '').replace(/\\([a-zA-Z]+)\s*/g, (_m, c: string) => ` ${TEX_SYMBOL[c] ?? ''} `).replace(/[{}_^\\]/g, '').replace(/\s+/g, ' ').trim())
    .replace(/^(?:[IVXLCDM]{1,7}|\d{1,3})\.\s+(?=\p{Lu})/u, '')
    .trim();
}

function yearsFromParts(...parts: any[]): number[] {
  const ys: number[] = [];
  for (const p of parts) {
    const y = p?.['date-parts']?.[0]?.[0];
    if (typeof y === 'number') ys.push(y);
  }
  return [...new Set(ys)];
}

/** Read the publisher's citation metadata for an explicitly cited PMLR article. */
export async function pmlrByUrl(http: Http, citedUrl: string): Promise<WorkRecord | null> {
  const match = citedUrl.match(PMLR_ARTICLE);
  if (!match) return null;
  const [, volume, slug] = match;
  const url = `https://proceedings.mlr.press/${volume}/${slug}.html`;
  const html = await http.get<string>(url, { as: 'text' });
  if (typeof html !== 'string') return null;
  const metadata = new Map<string, string[]>();
  for (const [, key, content] of html.matchAll(/<meta\s+name="citation_(\w+)"\s+content="([^"]*)"/gi)) {
    const value = decodeEntities(content).trim();
    if (value) metadata.set(key, [...(metadata.get(key) ?? []), value]);
  }
  const title = metadata.get('title')?.[0];
  const authors = (metadata.get('author') ?? []).map(splitFullName);
  const year = Number(metadata.get('publication_date')?.[0]?.slice(0, 4));
  const venue = metadata.get('conference_title')?.[0];
  const start = metadata.get('firstpage')?.[0];
  const end = metadata.get('lastpage')?.[0];
  if (!title || !authors.length || !year || !venue) return null;
  return {
    source: 'pmlr', sourceId: `${volume}/${slug}`, url, title, authors, year, years: [year],
    venue, venueAliases: ['Proceedings of Machine Learning Research'], venueType: 'conference',
    type: 'proceedings-article', volume: volume.slice(1), pages: start && end ? `${start}-${end}` : start,
    pdfUrl: metadata.get('pdf_url')?.[0],
  };
}

/* ------------------------------ Crossref ------------------------------ */

export function fromCrossref(it: any): WorkRecord {
  // `created` is when the DOI was deposited (years later for digitized back issues): only a fallback date
  const pubYears = yearsFromParts(it.issued, it['published-print'], it['published-online'], it.published);
  const years = pubYears.length ? pubYears : yearsFromParts(it.created);
  const title = stripTags(it.title?.[0]) ?? '';
  const sub = stripTags(it.subtitle?.[0]);
  return {
    source: 'crossref',
    sourceId: it.DOI,
    url: `https://doi.org/${it.DOI}`,
    title: cleanTitle(sub && !title.toLowerCase().includes(sub.toLowerCase()) ? `${title}: ${sub}` : title),
    authors: (it.author ?? []).map((a: any) => (a.family ? { family: a.family, given: a.given } : splitFullName(a.name ?? ''))).filter((a: Person) => a.family),
    year: years[0],
    years,
    venue: stripTags(it['container-title']?.[0]) ?? it.event?.name,
    venueAliases: [...(it['container-title'] ?? []), ...(it['short-container-title'] ?? []), it.event?.name, it.event?.acronym].filter(Boolean).map((x: string) => stripTags(x)!),
    venueType: it.type,
    type: it.type,
    doi: it.DOI?.toLowerCase(),
    volume: it.volume,
    issue: it.issue,
    pages: it.page ?? it['article-number'],
    abstract: stripTags(it.abstract?.replace(/<jats:title>[^<]*<\/jats:title>/g, '')),
    updates: (it['update-to'] ?? []).map((u: any) => ({ type: u.type, doi: u.DOI, label: u.label })),
    // Crossref embeds the notices that update a work (including Retraction Watch data): no extra query needed
    updatedBy: (it['updated-by'] ?? []).map((u: any) => ({ type: String(u.type ?? ''), doi: u.DOI })),
    isRetracted: (it['updated-by'] ?? []).some((u: any) => /retract|withdraw|removal/i.test(String(u.type ?? ''))) || undefined,
  };
}

export async function crossrefBibliographic(http: Http, q: string, rows = 5): Promise<WorkRecord[]> {
  const j = await http.get(`https://api.crossref.org/works?query.bibliographic=${enc(q.slice(0, 600))}&rows=${rows}`);
  return (j?.message?.items ?? []).map(fromCrossref);
}

export async function crossrefDoi(http: Http, doi: string): Promise<WorkRecord | null> {
  const j = await http.get(`https://api.crossref.org/works/${enc(doi)}`);
  return j?.message ? fromCrossref(j.message) : null;
}

/** Retraction / correction notices that update a DOI. */
export async function crossrefUpdates(http: Http, doi: string): Promise<{ type: string; doi: string; label?: string }[]> {
  const j = await http.get(`https://api.crossref.org/works?filter=updates:${enc(doi)}&rows=5&select=DOI,update-to,type,title`);
  const out: { type: string; doi: string; label?: string }[] = [];
  for (const it of j?.message?.items ?? []) for (const u of it['update-to'] ?? []) if (u.DOI?.toLowerCase() === doi.toLowerCase()) out.push({ type: u.type, doi: it.DOI, label: u.label });
  return out;
}

/* ------------------------------ DataCite (arXiv, Zenodo, datasets) ------------------------------ */

export function fromDatacite(d: any): WorkRecord {
  const a = d.attributes ?? d;
  const arx = (a.identifiers ?? []).find((i: any) => i.identifierType === 'arXiv')?.identifier ?? (a.doi?.match(/arxiv\.(.+)$/i)?.[1] as string | undefined);
  // arXiv deposits the submission date of each named revision. Ignore administrative updates.
  const revisions: number[] = arx ? (a.dates ?? [])
    .filter((d: { dateType?: string; dateInformation?: string }) => d.dateType === 'Submitted' && /^v\d+$/.test(d.dateInformation ?? ''))
    .map((d: { date?: string }) => Number(d.date?.slice(0, 4)))
    .filter((y: number) => y >= 1800) : [];
  const years = [a.publicationYear, ...revisions].filter((y: unknown): y is number => Number.isFinite(y));
  const version = typeof a.version === 'string' ? a.version.trim().replace(/^v(?=\d)/i, '') : undefined;
  const repository = a.types?.resourceTypeGeneral === 'Software' && version && (a.relatedIdentifiers ?? [])
    .filter((relation: { relatedIdentifierType?: string }) => relation.relatedIdentifierType === 'URL')
    .map((relation: { relatedIdentifier: string }) => relation.relatedIdentifier?.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/(?:tree|releases\/tag)\/v?([^/?#]+)\/?$/i))
    .find((link: RegExpMatchArray | null) => link?.[2] === version)?.[1];
  return {
    source: 'datacite',
    sourceId: a.doi,
    url: `https://doi.org/${a.doi}`,
    title: a.titles?.[0]?.title ?? '',
    authors: (a.creators ?? []).map((c: any) => (c.familyName ? { family: c.familyName, given: c.givenName } : splitFullName(c.name ?? ''))),
    year: a.publicationYear,
    years: [...new Set<number>(years)],
    venue: a.publisher?.name ?? a.publisher,
    venueAliases: [a.publisher?.name ?? a.publisher].filter(Boolean),
    venueType: a.types?.resourceTypeGeneral,
    type: a.types?.resourceTypeGeneral,
    doi: a.doi?.toLowerCase(),
    arxivId: arx,
    abstract: a.descriptions?.find((x: any) => x.descriptionType === 'Abstract')?.description,
    pdfUrl: arx ? `https://arxiv.org/pdf/${arx}` : undefined,
    softwareRelease: repository && version ? { repository: repository.toLowerCase(), version } : undefined,
  };
}

export async function dataciteDoi(http: Http, doi: string): Promise<WorkRecord | null> {
  const j = await http.get(`https://api.datacite.org/dois/${enc(doi)}`);
  return j?.data ? fromDatacite(j.data) : null;
}

/** Title and first-author search over DataCite, which registers every arXiv paper. */
export async function dataciteSearch(http: Http, title: string, family: string, n = 5): Promise<WorkRecord[]> {
  const words = title.replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\b(?:AND|OR|NOT|TO)\b/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  const name = family.replace(/[^\p{L}\s'-]/gu, '').trim();
  if (!words || !name) return [];
  const j = await http.get(`https://api.datacite.org/dois?query=${enc(`titles.title:(${words}) AND creators.familyName:"${name}"`)}&page[size]=${n}`);
  return (j?.data ?? []).map(fromDatacite);
}

/** Is the DOI registered at all (any agency: mEDRA, JaLC, CNKI, KISTI…)? doi.org's handle API answers with CORS. */
export async function doiRegistered(http: Http, doi: string): Promise<boolean> {
  const j = await http.get(`https://doi.org/api/handles/${encodeURI(doi)}`);
  return j?.responseCode === 1;
}

export async function arxivRecord(http: Http, id: string): Promise<WorkRecord | null> {
  return dataciteDoi(http, `10.48550/arxiv.${id.replace(/v\d+$/, '')}`);
}

/* ------------------------------ INSPIRE-HEP ------------------------------ */
// High-energy physics, nuclear physics, gravitation and astrophysics: holds the journal version of arXiv preprints
// (JHEP, Phys. Rev. D…) and collaboration papers with hundreds of authors. Free, CORS-enabled, 15 requests / 5 s.

const INSPIRE_FIELDS = 'titles,publication_info,authors.full_name,author_count,collaborations,dois,arxiv_eprints,earliest_date,document_type,control_number';

function fromInspire(h: any): WorkRecord {
  const m = h.metadata ?? {};
  // (errata and addenda carry later years and other pages: not the work's own publication)
  const pubs = (m.publication_info ?? []).filter((x: any) => x.journal_title && !/erratum|addendum|corrigendum/i.test(String(x.material ?? '')));
  const pub = pubs[0] ?? {};
  const early = Number(String(m.earliest_date ?? '').slice(0, 4));
  const years = [...new Set([...pubs.map((x: any) => x.year), early].filter((y: unknown): y is number => typeof y === 'number' && y > 1800))].sort();
  const authors: Person[] = (m.authors ?? []).map((a: any) => splitFullName(a.full_name ?? '')).filter((a: Person) => a.family);
  const collabs: Person[] = (m.collaborations ?? []).map((c: any) => ({ family: `${c.value} Collaboration` }));
  const arxiv = m.arxiv_eprints?.[0]?.value as string | undefined;
  return {
    source: 'inspire',
    sourceId: String(m.control_number ?? h.id),
    url: `https://inspirehep.net/literature/${m.control_number ?? h.id}`,
    title: cleanTitle(m.titles?.[0]?.title ?? ''),
    authors: [...authors, ...collabs],
    authorsTruncated: typeof m.author_count === 'number' && m.author_count > authors.length,
    year: pub.year ?? years[0],
    years,
    venue: pub.journal_title ? pub.journal_title.replace(/\.(?=\S)/g, '. ') : arxiv ? 'arXiv' : undefined,
    venueAliases: pubs.map((x: any) => x.journal_title as string),
    venueType: pub.journal_title ? 'journal' : 'repository',
    type: m.document_type?.[0],
    doi: m.dois?.[0]?.value?.toLowerCase(),
    arxivId: arxiv,
    volume: pub.journal_volume,
    pages: pub.page_start ?? pub.artid,
  };
}

export async function inspireByArxiv(http: Http, id: string): Promise<WorkRecord[]> {
  const j = await http.get(`https://inspirehep.net/api/literature?q=${enc(`arxiv:${id.replace(/v\d+$/, '')}`)}&size=2&fields=${INSPIRE_FIELDS}`);
  return (j?.hits?.hits ?? []).map(fromInspire);
}

export async function inspireSearch(http: Http, title: string, n = 3): Promise<WorkRecord[]> {
  // INSPIRE's title index: all words of the title (punctuation and math symbols dropped)
  const words = title.normalize('NFKD').replace(/[^\p{L}\p{N}\s-]+/gu, ' ').split(/\s+/).filter((w) => w.length > 1).slice(0, 14).join(' ');
  if (!words) return [];
  const j = await http.get(`https://inspirehep.net/api/literature?q=${enc(`t ${words}`)}&size=${n}&fields=${INSPIRE_FIELDS}`);
  return (j?.hits?.hits ?? []).map(fromInspire);
}

/* ------------------------------ OpenAlex ------------------------------ */

const OA_SELECT = 'id,doi,title,publication_year,publication_date,type,authorships,primary_location,locations,ids,is_retracted,biblio,abstract_inverted_index,is_authors_truncated,best_oa_location';

function invertedToText(inv?: Record<string, number[]>): string | undefined {
  if (!inv) return undefined;
  const arr: string[] = [];
  for (const [w, pos] of Object.entries(inv)) for (const p of pos) arr[p] = w;
  return arr.join(' ').replace(/\s+/g, ' ').trim();
}

export function fromOpenAlex(w: any): WorkRecord {
  const venues = (w.locations ?? [w.primary_location]).map((l: any) => l?.source?.display_name).filter(Boolean);
  const arx = (w.locations ?? []).map((l: any) => String(l?.landing_page_url ?? '').match(/arxiv\.org\/abs\/(\d{4}\.\d{4,5})/)?.[1]).find(Boolean) ?? w.doi?.match(/arxiv\.(\d{4}\.\d{4,5})/i)?.[1];
  return {
    source: 'openalex',
    sourceId: w.id,
    url: w.id,
    title: cleanTitle(w.title ?? ''),
    authors: (w.authorships ?? []).map((a: any) => splitFullName(a.author?.display_name ?? a.raw_author_name ?? '')),
    authorsTruncated: !!w.is_authors_truncated,
    year: w.publication_year,
    years: [w.publication_year].filter(Boolean),
    venue: w.primary_location?.source?.display_name,
    venueAliases: venues,
    venueType: w.primary_location?.source?.type,
    type: w.type,
    doi: w.doi?.replace(/^https?:\/\/doi\.org\//, '').toLowerCase(),
    arxivId: arx,
    volume: w.biblio?.volume,
    issue: w.biblio?.issue,
    pages: w.biblio?.first_page ? `${w.biblio.first_page}${w.biblio.last_page ? '-' + w.biblio.last_page : ''}` : undefined,
    abstract: invertedToText(w.abstract_inverted_index),
    pdfUrl: w.best_oa_location?.pdf_url ?? undefined,
    isRetracted: !!w.is_retracted,
  };
}

export async function openalexSearch(http: Http, title: string, n = 5): Promise<WorkRecord[]> {
  const q = title.replace(/[,:;|!?()[\]{}"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
  const j = await http.get(`https://api.openalex.org/works?search=${enc(q)}&per_page=${n}&select=${OA_SELECT}`);
  return (j?.results ?? []).map(fromOpenAlex);
}

export async function openalexDoi(http: Http, doi: string): Promise<WorkRecord | null> {
  const j = await http.get(`https://api.openalex.org/works/doi:${enc(doi)}?select=${OA_SELECT}`);
  return j?.id ? fromOpenAlex(j) : null;
}

/* ------------------------------ Semantic Scholar ------------------------------ */

function dblpVenue(key: string | undefined): string | undefined {
  const m = key?.match(/^(?:conf|journals)\/([a-z0-9]+)\//i);
  return m && m[1].toLowerCase() !== 'corr' ? m[1] : undefined;
}

const S2_FIELDS = 'title,year,authors,venue,publicationVenue,externalIds,publicationDate,abstract,openAccessPdf,journal,publicationTypes';

export function fromS2(p: any): WorkRecord {
  const pv = p.publicationVenue;
  return {
    source: 'semanticscholar',
    sourceId: p.paperId,
    url: `https://www.semanticscholar.org/paper/${p.paperId}`,
    title: cleanTitle(p.title ?? ''),
    authors: (p.authors ?? []).map((a: any) => splitFullName(a.name ?? '')),
    year: p.year ?? undefined,
    years: [p.year, p.publicationDate ? parseInt(p.publicationDate.slice(0, 4), 10) : undefined].filter((x): x is number => !!x),
    venue: p.venue || pv?.name || p.journal?.name,
    // DBLP keys name the original venue ("conf/nips/KrizhevskySH12") even when S2 shows a later reprint's journal
    venueAliases: [p.venue, pv?.name, ...(pv?.alternate_names ?? []), p.journal?.name, dblpVenue(p.externalIds?.DBLP)].filter(Boolean),
    venueType: pv?.type,
    type: p.publicationTypes?.[0],
    doi: p.externalIds?.DOI?.toLowerCase(),
    arxivId: p.externalIds?.ArXiv ?? p.externalIds?.DOI?.match(/^10\.48550\/arxiv\.(.+)$/i)?.[1],
    volume: /^abs\//i.test(p.journal?.volume ?? '') ? undefined : p.journal?.volume, // S2 stores arXiv ids as 'abs/…'
    pages: p.journal?.pages,
    abstract: p.abstract ?? undefined,
    pdfUrl: p.openAccessPdf?.url || (p.externalIds?.ArXiv ? `https://arxiv.org/pdf/${p.externalIds.ArXiv}` : undefined),
  };
}

export async function s2Match(http: Http, title: string): Promise<WorkRecord[]> {
  const q = title.replace(/[-:]/g, ' ').slice(0, 300);
  const j = await http.get(`https://api.semanticscholar.org/graph/v1/paper/search/match?query=${enc(q)}&fields=${S2_FIELDS}`);
  return (j?.data ?? []).map(fromS2);
}

export async function s2Search(http: Http, q: string, n = 5): Promise<WorkRecord[]> {
  const j = await http.get(`https://api.semanticscholar.org/graph/v1/paper/search?query=${enc(q.replace(/[-:]/g, ' ').slice(0, 300))}&limit=${n}&fields=${S2_FIELDS}`);
  return (j?.data ?? []).map(fromS2);
}

export async function s2Paper(http: Http, id: string): Promise<WorkRecord | null> {
  const j = await http.get(`https://api.semanticscholar.org/graph/v1/paper/${enc(id)}?fields=${S2_FIELDS}`);
  return j?.paperId ? fromS2(j) : null;
}

/* ------------------------------ Europe PMC ------------------------------ */

export function fromEuropePmc(r: any): WorkRecord {
  return {
    source: 'europepmc',
    sourceId: r.id,
    url: r.doi ? `https://doi.org/${r.doi}` : `https://europepmc.org/article/${r.source}/${r.id}`,
    title: (r.title ?? '').replace(/\.$/, ''),
    authors: (r.authorList?.author ?? []).map((a: any) => (a.lastName ? { family: a.lastName, given: a.firstName ?? a.initials } : splitFullName(a.fullName ?? a.collectiveName ?? ''))),
    year: r.pubYear ? parseInt(r.pubYear, 10) : undefined,
    years: [r.pubYear ? parseInt(r.pubYear, 10) : undefined].filter((x): x is number => !!x),
    venue: r.journalInfo?.journal?.title ?? r.journalTitle,
    venueAliases: [r.journalInfo?.journal?.title, r.journalInfo?.journal?.isoabbreviation, r.journalInfo?.journal?.medlineAbbreviation, r.journalTitle].filter(Boolean),
    venueType: 'journal',
    type: r.pubType,
    doi: r.doi?.toLowerCase(),
    volume: r.journalInfo?.volume,
    issue: r.journalInfo?.issue,
    pages: r.pageInfo,
    abstract: stripTags(r.abstractText),
    isRetracted: /retract/i.test(JSON.stringify(r.pubTypeList ?? '')),
    pdfUrl: r.pmcid ? `https://europepmc.org/articles/${r.pmcid}` : undefined,
  };
}

export async function europePmcSearch(http: Http, title: string, n = 5): Promise<WorkRecord[]> {
  const q = `TITLE:"${title.replace(/["]/g, '').slice(0, 250)}"`;
  const j = await http.get(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${enc(q)}&format=json&resultType=core&pageSize=${n}`);
  return (j?.resultList?.result ?? []).map(fromEuropePmc);
}

/** A cited PMID can identify a title published in another language under the same DOI. */
export async function europePmcByPmid(http: Http, pmid: string): Promise<WorkRecord | null> {
  const query = enc(`EXT_ID:${pmid} AND SRC:MED`);
  const j = await http.get(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${query}&format=json&resultType=core&pageSize=1`);
  const record = j?.resultList?.result?.find((r: { id?: string; source?: string }) => r.id === pmid && r.source === 'MED');
  return record ? fromEuropePmc(record) : null;
}

/** Europe PMC record by DOI (abstract + PMCID for open-access full text). */
export async function europePmcByDoi(http: Http, doi: string): Promise<{ abstract?: string; pmcid?: string; isOA: boolean; openAccess: boolean } | null> {
  const j = await http.get(`https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${enc(`DOI:"${doi}"`)}&format=json&resultType=core&pageSize=1`);
  const r = j?.resultList?.result?.[0];
  if (!r) return null;
  return { abstract: stripTags(r.abstractText), pmcid: r.pmcid, isOA: r.isOpenAccess === 'Y' || r.inPMC === 'Y', openAccess: r.isOpenAccess === 'Y' };
}

/** Open-access full text from Europe PMC as JATS XML (body, citations and reference list). */
export async function europePmcXml(http: Http, pmcid: string, openAccess = false): Promise<string | null> {
  // an article in PMC without open full text (author manuscripts) answers 500, not 404. For an article the record marks
  // open access a 500 is a passing failure: it is retried and not remembered as "no full text"
  return (await http.get<string>(`https://www.ebi.ac.uk/europepmc/webservices/rest/${enc(pmcid)}/fullTextXML`, { as: 'text', absentOn: openAccess ? [] : [500] })) || null;
}

/** Open-access full text (JATS XML) from Europe PMC → body paragraphs as plain text. */
export async function europePmcFullText(http: Http, pmcid: string): Promise<string[] | null> {
  // an article in PMC without open full text (author manuscripts) answers 500, not 404
  const xml = await http.get<string>(`https://www.ebi.ac.uk/europepmc/webservices/rest/${enc(pmcid)}/fullTextXML`, { as: 'text', absentOn: [500] });
  if (!xml) return null;
  const body = xml.match(/<body[\s\S]*?<\/body>/)?.[0] ?? '';
  const paras = [...body.matchAll(/<p[\s>][\s\S]*?<\/p>/g)].map(([paragraph]) =>
    decodeEntities(paragraph.replace(/<xref[^>]*>[\s\S]*?<\/xref>/g, '').replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim(),
  );
  return paras.filter((p) => p.length > 40);
}

/* ------------------------------ Software hosts ------------------------------ */

export async function checkSoftwareUrl(http: Http, url: string): Promise<WorkRecord | null | undefined> {
  const gh = url.match(/github\.com\/([\w.-]+)\/([\w.-]+)/i);
  if (gh) {
    const repo = gh[2].replace(/\.git$/, '');
    const j = await http.get(`https://api.github.com/repos/${gh[1]}/${repo}`);
    if (!j) return null;
    return {
      source: 'github',
      sourceId: j.full_name,
      url: j.html_url,
      title: `${j.full_name}${j.description ? ': ' + j.description : ''}`,
      authors: [{ family: j.owner?.login ?? gh[1] }],
      year: j.created_at ? parseInt(j.created_at.slice(0, 4), 10) : undefined,
      years: [j.created_at, j.pushed_at].filter(Boolean).map((d: string) => parseInt(d.slice(0, 4), 10)),
      venue: 'GitHub',
      venueAliases: ['GitHub'],
      type: 'software',
    };
  }
  const hf = url.match(/huggingface\.co\/(datasets\/|spaces\/)?([\w.-]+)\/([\w.-]+)/i);
  if (hf && !/^(?:blog|docs|papers|learn|posts|collections|organizations|settings|tasks|join|pricing)$/i.test(hf[2])) {
    const kind = hf[1] === 'datasets/' ? 'datasets' : hf[1] === 'spaces/' ? 'spaces' : 'models';
    const j = await http.get(`https://huggingface.co/api/${kind}/${hf[2]}/${hf[3]}`);
    if (!j) return null;
    return {
      source: 'huggingface',
      sourceId: j.id,
      url: `https://huggingface.co/${kind === 'models' ? '' : kind + '/'}${j.id}`,
      title: j.id,
      authors: [{ family: j.author ?? hf[2] }],
      year: j.createdAt ? parseInt(j.createdAt.slice(0, 4), 10) : undefined,
      years: j.createdAt ? [parseInt(j.createdAt.slice(0, 4), 10)] : [],
      venue: 'Hugging Face',
      venueAliases: ['Hugging Face'],
      type: kind === 'datasets' ? 'dataset' : 'software',
    };
  }
  return undefined; // not a checkable host
}

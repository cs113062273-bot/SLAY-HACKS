/**
 * Citation trail on Citation-Integrity (Sarol et al. 2024): expert-labelled citing sentences, each citing one of 100
 * open-access PMC articles. The cited article's full text (Europe PMC JATS) is the cited source; the product's checks
 * run on it (retrieval, verifier, label), then the trail follows the works that the claim's citing passages credit.
 * The labels include INDIRECT: the cited article does not report the finding itself but cites another work for it.
 *
 * Mirrors engine/claims.ts with three differences, all conservative: a credited work without a DOI, PMID or arXiv ID
 * is not identified from its printed text (counted as unread); origin text comes from Europe PMC (full text, else
 * abstract) or Semantic Scholar, without the OpenAlex abstract fallback; only claims whose marker cites one work.
 *
 * Usage: npx tsx scripts/eval-trail.ts --split dev|test|train --xml <dir of PMCxxxx.xml> --out <file.json>
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AutoModelForSequenceClassification, AutoTokenizer, env, pipeline } from '@huggingface/transformers';
import { Http } from '../src/core/http';
import { europePmcByDoi, europePmcByPmid, europePmcXml, s2Paper } from '../src/core/sources';
import { citingPassages, jatsSentences, MAX_ORIGINS, namesCitedWork, RELAY_MIN_SUPPORT, sameFinding, statesSameFinding, trailOutcome, type CitedSentences, type CitedWork } from '../src/core/trail';
import { splitSentences } from '../src/core/doc';
import { MODELS } from '../src/engine/models';
import { chooseEvidence, rankSentences } from '../src/engine/rank';
import { assessClaim } from '../src/engine/claimConfig';
import { FileCache } from './node-cache';

const arg = (k: string) => process.argv[process.argv.indexOf(k) + 1];
const split = arg('--split');
const xmlDir = arg('--xml');
const outPath = arg('--out');
const CI = resolve('../data/Citation-Integrity/Data/multivers-format');
const http = new Http({ cache: new FileCache(resolve('../.runs/trail-http.json')), maxRetries: 3 });

env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = resolve('public/models') + '/';
const embedder: any = await pipeline('feature-extraction', MODELS.embedder.id, { dtype: 'q8' } as any);
const tok: any = await AutoTokenizer.from_pretrained(MODELS.verifier.id);
const verifier: any = await AutoModelForSequenceClassification.from_pretrained(MODELS.verifier.id, { dtype: 'q4' } as any);
const embed = async (texts: string[], query: boolean) => (await embedder(texts.map((t) => (query ? MODELS.embedder.queryPrefix : MODELS.embedder.passagePrefix) + t), { pooling: MODELS.embedder.pooling, normalize: true })).tolist() as number[][];
const softmax = (row: number[]) => { const mx = Math.max(...row); const ex = row.map((v) => Math.exp(v - mx)); const s = ex.reduce((a, b) => a + b, 0); return ex.map((v) => v / s); };
async function score(claim: string, evidence: string) {
  const { logits } = await verifier(tok([claim], { text_pair: [evidence], padding: true, truncation: true, max_length: MODELS.verifier.maxLen }));
  return softmax((logits.tolist() as number[][])[0]);
}
type Src = CitedSentences & { kind: string; vecs?: Map<number, number[]>; first?: string };
async function check(claim: string, src: Src) {
  const ranked = (await rankSentences(claim, src.sentences, embed, (src.vecs ??= new Map()))).map(([, j]) => ({ text: src.sentences[j], position: j }));
  const chosen = chooseEvidence((c, e) => tok.encode(c, { text_pair: e }).length, claim, ranked, MODELS.verifier.maxLen);
  if (!chosen) return undefined;
  const probs = await score(claim, chosen.evidence);
  const used = ranked.slice(0, chosen.count).map((p) => ({ text: p.text }));
  return { label: assessClaim(probs, 1, claim, used).label as string, support: probs[0], used };
}

// the cited articles: annotations/<Split>/references/NNN_PMCxxxx.txt names them
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
const articles = new Map<string, Src>();
for (const f of readdirSync(xmlDir)) {
  const xml = readFileSync(`${xmlDir}/${f}`, 'utf8');
  // the cited article's first author, from its front matter (the product has it from the parsed reference)
  const first = xml.match(/<contrib[^>]*contrib-type="author"[\s\S]*?<surname>([^<]+)<\/surname>/)?.[1];
  if (xml.length > 1000) articles.set(f.replace(/\.xml$/, ''), { ...jatsSentences(xml), kind: 'full text', first });
}
const where = new Map<string, string>();
for (const [pmc, a] of articles) for (const s of a.sentences) where.set(norm(s).slice(0, 120), pmc);
const corpus = new Map<number, string[]>();
for (const l of readFileSync(`${CI}/corpus.jsonl`, 'utf8').trim().split('\n')) { const j = JSON.parse(l); corpus.set(j.doc_id, j.abstract); }
function articleOf(docIds: number[]) {
  const votes = new Map<string, number>();
  for (const d of docIds.slice(0, 60)) for (const s of corpus.get(d) ?? []) {
    const n = norm(s);
    // exact sentences only: an article that could not be read must not be replaced by a similar one
    const hit = n.length > 40 ? where.get(n.slice(0, 120)) : undefined;
    if (hit) votes.set(hit, (votes.get(hit) ?? 0) + 1);
    if (votes.size && Math.max(...votes.values()) >= 3) break;
  }
  return [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

// origin text, as getSource reads it for a DOI or PMID: Europe PMC full text, else an abstract
const origins = new Map<string, Promise<Src | null>>();
function originSource(w: CitedWork): Promise<Src | null> {
  const key = w.doi ?? (w.pmid && `pmid:${w.pmid}`) ?? '';
  if (!key) return Promise.resolve(null);
  if (!origins.has(key)) origins.set(key, (async () => {
    let doi = w.doi;
    let abs: string | undefined;
    if (!doi && w.pmid) { const rec = await europePmcByPmid(http, w.pmid).catch(() => null); doi = rec?.doi; abs = rec?.abstract; }
    if (doi) {
      const epmc = await europePmcByDoi(http, doi).catch(() => null);
      if (epmc?.pmcid && epmc.isOA) {
        const xml = await europePmcXml(http, epmc.pmcid).catch(() => null);
        const text = xml ? jatsSentences(xml) : null;
        if (text && text.sentences.length > 20) return { ...text, kind: 'full text' };
      }
      abs ??= epmc?.abstract;
      if (!abs) abs = (await s2Paper(http, `DOI:${doi}`).catch(() => null))?.abstract;
    }
    if (!abs) return null;
    const sentences = splitSentences(abs.replace(/^abstract[:.\s]*/i, '').replace(/\s+/g, ' '));
    return sentences.length >= 2 ? { sentences, cites: [], bib: [], kind: 'abstract' } : null;
  })());
  return origins.get(key)!;
}

const rows = readFileSync(`${CI}/claims-${split}.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const out: any[] = [];
let n = 0;
for (const r of rows) {
  if (!/<\|cit\|>/.test(r.claim)) continue;
  const gold = Object.values(r.evidence as Record<string, { label: string }[]>).flat()[0]?.label ?? 'NONE';
  const pmc = articleOf(r.cited_doc_ids);
  const src = pmc ? articles.get(pmc) : undefined;
  const claim = r.claim.replace(/<\|[a-z_]+\|>/g, '').replace(/\s+([.,;])/g, '$1').replace(/\s+/g, ' ').trim();
  if (!src) { out.push({ id: r.id, gold, skipped: 'no open full text' }); continue; }
  const c = await check(claim, src);
  if (!c) { out.push({ id: r.id, gold, pmc, skipped: 'too long' }); continue; }
  const cands = namesCitedWork(claim, src.first) ? [] : citingPassages(src, c.used);
  const row: any = { id: r.id, gold, pmc, claim, label: c.label, support: c.support, traceable: cands.length > 0 };
  if (cands.length) {
    let best = { ...cands[0], support: -1 };
    for (const x of cands) { const s = (await score(claim, x.e.text))[0]; if (s > best.support) best = { ...x, support: s }; }
    row.passage = best.e.text;
    row.passageSupport = best.support;
    row.works = src.cites![best.k].map((j) => src.bib![j]).slice(0, MAX_ORIGINS);
    row.relayCandidate = c.label !== 'supported' || best.support >= RELAY_MIN_SUPPORT;
  }
  out.push(row);
  if (++n % 25 === 0) console.log('checked', n);
}

// fetch every credited work once, a few at a time
const needed = [...new Map(out.filter((x) => x.relayCandidate).flatMap((x) => x.works as CitedWork[]).map((w) => [w.doi ?? w.pmid ?? w.text, w])).values()];
console.log('claims', out.length, 'relay candidates', out.filter((x) => x.relayCandidate).length, 'works to read', needed.length);
let done = 0;
const queue = needed.slice();
await Promise.all(Array.from({ length: 4 }, async () => {
  while (queue.length) { await originSource(queue.shift()!); if (++done % 20 === 0) console.log('read', done, '/', needed.length); }
}));

for (const row of out.filter((x) => x.relayCandidate)) {
  row.origins = [];
  for (const w of row.works as CitedWork[]) {
    const o = await originSource(w);
    if (!o) { row.origins.push({ work: w, status: 'no_source' }); continue; }
    const c = await check(row.claim, o);
    const read = c?.used.slice(0, 2).map((e) => e.text) ?? [];
    const f = c ? sameFinding(row.claim, read, o.sentences) : undefined;
    row.origins.push({ work: w, status: c ? 'done' : 'no_source', label: c?.label, support: c?.support, kind: o.kind, evidence: read, same: f?.same ?? false, wordsOnly: c ? statesSameFinding(row.claim, read) : false, departures: f?.facets.filter((x) => x.status !== 'match').map((x) => `${x.dimension} ${x.status}`) });
  }
  row.outcome = trailOutcome(row.label === 'supported', row.origins);
}
writeFileSync(outPath, JSON.stringify(out, null, 1));

// summary by expert label
const groups: Record<string, string[]> = { ACCURATE: ['ACCURATE'], INDIRECT: ['INDIRECT', 'INDIRECT_NOT_REVIEW'], 'NOT ACCURATE (other)': ['CONTRADICT', 'NOT_SUBSTANTIATE', 'MISQUOTE', 'OVERSIMPLIFY', 'ETIQUETTE'], 'NO EVIDENCE': ['NONE', 'IRRELEVANT'] };
for (const [g, labels] of Object.entries(groups)) {
  const xs = out.filter((x) => labels.includes(x.gold) && !x.skipped);
  const k = (f: (x: any) => boolean) => xs.filter(f).length;
  console.log(`${g.padEnd(22)} n=${String(xs.length).padStart(4)} traceable ${k((x) => x.traceable)} candidates ${k((x) => x.relayCandidate)} | origin-supports ${k((x) => x.outcome === 'origin-supports')} recovered ${k((x) => x.outcome === 'recovered')} source-own ${k((x) => x.outcome === 'source-own')} unresolved ${k((x) => x.outcome === 'unresolved')}`);
}
console.log('skipped', out.filter((x) => x.skipped).length, existsSync(outPath) ? `-> ${outPath}` : '');

/**
 * Claim-support stage: for every citing sentence, find the most relevant sentences in the cited work
 * (abstract, or full text when it is open access) and classify support with the in-browser verifier.
 */
import { bm25, rrf } from '../core/bm25';
import { ambiguousEffect, mainClauseOppositeEffect } from '../core/claimProbe';
import { claimParts, partsForMarker } from '../core/claimParts';
import { splitSentences } from '../core/doc';
import type { Http } from '../core/http';
import { europePmcByDoi, europePmcFullText, openalexDoi, s2Paper } from '../core/sources';
import type { RefResult } from '../core/types';
import { cache, type ClaimCheck, type Getter, type Setter } from './session';
import { assessClaim, CLAIM_CONFIG, combineParts, labelFromProbs } from './claimConfig';
import { planClaimChecks, type SelectedClaim } from './claimPlan';

interface Source {
  kind: 'abstract' | 'full text' | 'your PDF';
  sentences: string[];
  url?: string;
  pages?: number[];
  vecs?: Map<number, number[]>;
}

export function matchedArxivId(r: RefResult): string | undefined {
  const id = r.match?.arxivId ?? r.match?.doi?.match(/^10\.48550\/arxiv\.(.+)$/i)?.[1];
  if (!id) return undefined;
  const base = (value: string) => value.toLowerCase().replace(/v\d+$/, '');
  if (!r.parsed.arxivIds.some((value) => base(value) === base(id))) return id;
  // Bibliographic matching uses the unversioned ID. Recover the cited version from the original entry.
  const literal = base(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return r.parsed.raw.match(new RegExp(`\\b${literal}v\\d+\\b`, 'i'))?.[0] ?? id;
}

async function getSource(r: RefResult, http: Http, own?: { sentences: string[]; pages: number[] }): Promise<Source | null> {
  // 0. the reader's own copy of the cited work, read in this browser and never uploaded
  if (own) return { kind: 'your PDF', sentences: own.sentences, pages: own.pages };
  const m = r.match;
  if (!m) return null;
  const arx = matchedArxivId(r);
  // 1. open-access full text from arXiv (CORS-enabled)
  if (arx) {
    // extracted sentences are cached, so a repeat audit neither re-downloads nor re-parses the PDF
    const url = `https://arxiv.org/pdf/${arx}`;
    const key = `fulltext:arxiv:pages:${arx}`;
    try {
      const hit = (await cache.get(key)) as Source | undefined;
      if (hit) return hit;
      const res = await fetch(url);
      if (res.ok) {
        const { docFromPdf } = await import('./inputs');
        const d = await docFromPdf(await res.arrayBuffer());
        const indices = d.sentences.flatMap((s, i) => s.length > 30 && s.length < 600 ? [i] : []);
        if (indices.length > 20) {
          const source: Source = { kind: 'full text', url, sentences: indices.map((i) => d.sentences[i]), pages: indices.map((i) => d.sentencePages![i]) };
          await cache.set(key, source).catch(() => undefined);
          return source;
        }
      }
    } catch (e) {
      console.warn(`Full text unavailable for arXiv:${arx}:`, e);
    }
  }
  // 2. open-access full text from Europe PMC (biomedical and life sciences)
  let abs = m.abstract;
  let abstractUrl = m.url;
  if (m.doi) {
    const epmc = await europePmcByDoi(http, m.doi).catch(() => null);
    if (epmc?.pmcid && epmc.isOA) {
      const paras = await europePmcFullText(http, epmc.pmcid).catch(() => null);
      const sents = (paras ?? []).flatMap((p) => splitSentences(p)).filter((s) => s.length > 30 && s.length < 600);
      if (sents.length > 20) return { kind: 'full text', url: `https://pmc.ncbi.nlm.nih.gov/articles/${epmc.pmcid}/`, sentences: sents };
    }
    if (!abs && epmc?.abstract) {
      abs = epmc.abstract;
      abstractUrl = epmc.pmcid ? `https://pmc.ncbi.nlm.nih.gov/articles/${epmc.pmcid}/` : undefined;
    }
  }
  // 3. abstract from the matched record or from another index
  if (!abs && m.doi) {
    const record = await openalexDoi(http, m.doi).catch(() => null);
    abs = record?.abstract;
    abstractUrl = record?.url;
  }
  if (!abs) {
    const id = arx ? `arXiv:${arx}` : m.doi ? `DOI:${m.doi}` : null;
    if (id) {
      const record = await s2Paper(http, id).catch(() => null);
      abs = record?.abstract;
      abstractUrl = record?.url;
    }
  }
  if (!abs) return null;
  const sents = splitSentences(abs.replace(/^abstract[:.\s]*/i, '').replace(/\s+/g, ' '));
  // the title alone is not evidence; require real abstract sentences
  return sents.length >= 2 ? { kind: 'abstract', url: abstractUrl ?? (m.doi ? `https://doi.org/${m.doi}` : undefined), sentences: sents } : null;
}

function cosine(a: number[], b: number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

export async function runClaimChecks(my: number, current: () => number, get: Getter, set: Setter, http: Http, selected?: SelectedClaim) {
  const st = get();
  const doc = st.doc!;
  const results = st.results;
  const existing = st.claims.slice();
  const { eligible, tasks } = planClaimChecks(doc.citances, results, selected, existing);
  if (!tasks.length) {
    set({ claimPhase: 'done', eligibleClaims: selected ? st.eligibleClaims : eligible });
    return;
  }
  set({ claims: [...existing, ...tasks], eligibleClaims: selected ? st.eligibleClaims : eligible, claimPhase: 'loading-model' });
  const update = (i: number, patch: Partial<ClaimCheck>) =>
    my === current() &&
    set((s) => {
      const claims = s.claims.slice();
      const j = i + existing.length;
      claims[j] = { ...claims[j], ...patch };
      return { claims };
    });

  // the model client is a separate chunk: if it cannot be fetched (connection lost) claims fall back to retrieval only
  const mlMod = await import('./mlClient').catch(() => null);
  let modelOk = true;
  const modelLoad = (mlMod ? mlMod.loadModels((l, t) => my === current() && set({ modelProgress: t ? l / t : 0 })) : Promise.reject(new Error('model client unavailable')))
    .then(() => my === current() && set({ claimPhase: 'running' }))
    .catch((e) => {
      console.error('Verifier model failed to load:', e);
      modelOk = false;
      if (my === current()) set({ claimPhase: 'unavailable' });
    });
  const ml = mlMod!; // only used while modelOk

  // fetch sources (deduplicated by reference), 3 at a time, while the model downloads
  const refs = [...new Set(tasks.map((t) => t.refIndex))];
  const sources = new Map<number, Promise<Source | null>>();
  let active = 0;
  const queue: (() => void)[] = [];
  const limited = <T,>(fn: () => Promise<T>) =>
    new Promise<T>((res, rej) => {
      const run = () => {
        active++;
        fn()
          .then(res, rej)
          .finally(() => {
            active--;
            queue.shift()?.();
          });
      };
      if (active < 3) run();
      else queue.push(run);
    });
  for (const ri of refs) sources.set(ri, limited(() => my === current() ? getSource(results[ri]!, http, st.userSources[ri]) : Promise.resolve(null)));

  await modelLoad;
  // process each reference's claims as soon as its source text arrives (a slow download never blocks the rest)
  const pending = new Map(refs.map((ri) => [ri, sources.get(ri)!.then((s) => ({ ri, s }), () => ({ ri, s: null as Source | null }))]));
  const order: { i: number; src: Source | null }[] = [];
  while (pending.size && my === current()) {
    const { ri, s } = await Promise.race(pending.values());
    pending.delete(ri);
    tasks.forEach((t, i) => t.refIndex === ri && order.push({ i, src: s }));
    await processBatch(order.splice(0));
  }
  if (my === current()) set({ claimPhase: modelOk ? 'done' : 'unavailable' });

  async function processBatch(batch: { i: number; src: Source | null }[]) {
    for (const { i, src } of batch) {
      if (my !== current()) return;
      await processOne(i, src);
    }
  }

  /** hybrid retrieval: BM25 prefilter, then dense re-scoring of the candidates, fused by reciprocal rank */
  async function retrieve(text: string, src: Source) {
    const bmAll = bm25(text, src.sentences);
    const cand = bmAll.map((s, j) => [s, j] as const).sort((a, b) => b[0] - a[0]).slice(0, CLAIM_CONFIG.prefilter).map(([, j]) => j);
    let fused = cand.map((j) => bmAll[j]);
    if (modelOk) {
      try {
        src.vecs ??= new Map();
        const missing = cand.filter((j) => !src.vecs!.has(j));
        if (missing.length) (await ml.embed(missing.map((j) => src.sentences[j]))).forEach((v, k) => src.vecs!.set(missing[k], v));
        const [q] = await ml.embed([text], true);
        fused = rrf([cand.map((j) => bmAll[j]), cand.map((j) => cosine(src.vecs!.get(j)!, q))]);
      } catch {
        /* BM25 only */
      }
    }
    return cand.map((j, k) => [fused[k], j] as const).sort((a, b) => b[0] - a[0]).slice(0, CLAIM_CONFIG.topK);
  }

  async function processOne(i: number, src: Source | null) {
    const t = tasks[i];
    const claim = doc.citances[t.citanceId].claim;
    if (!src) {
      update(i, { status: 'no_source', note: 'No abstract or open-access full text available' });
      return;
    }
    if (doc.citances[t.citanceId].kind === 'mention') {
      update(i, { status: 'done', label: 'mention', sourceKind: src.kind, evidence: [], note: 'Names or exemplifies the cited work; there is no claim to check' });
      return;
    }
    update(i, { status: 'running', sourceKind: src.kind, sourceUrl: src.url });
    const order = await retrieve(claim, src);
    const evidence = order.map(([s, j]) => ({ text: src.sentences[j], score: s, page: src.pages?.[j] }));
    if (!modelOk) {
      update(i, { status: 'done', evidence, note: 'Verifier model unavailable; showing retrieved evidence only' });
      return;
    }
    try {
      const ranked = order.map(([, j]) => ({ text: src.sentences[j], position: j }));
      const { probs: p, count } = await ml.verifyPassages(claim, ranked);
      if (!p) {
        update(i, { status: 'done', label: 'unclear', evidence, note: 'The claim and its closest passage exceed the verifier’s input limit.' });
        return;
      }
      const used = evidence.slice(0, count);
      const citedWorks = doc.citances[t.citanceId].refIndices.length;
      const { modelLabel, bound, label } = assessClaim(p, citedWorks, claim, used);
      const opposite = citedWorks === 1 && label === 'supported' ? mainClauseOppositeEffect(claim) : undefined;
      let effectProbe: ClaimCheck['effectProbe'];
      if (opposite && my === current()) {
        const check = await ml.verifyPassages(opposite, ranked.slice(0, count)).catch(() => undefined);
        if (check?.probs && check.count === count && ambiguousEffect(p[0], check.probs[0])) {
          effectProbe = { opposite, support: check.probs[0] };
        }
      }
      // atomic check: each assertion of a compound sentence is retrieved and verified on its own passages; a part that
      // is not supported lowers a supported sentence, and parts that are all supported raise it (see combineParts)
      let parts: ClaimCheck['parts'];
      let atomic: ReturnType<typeof combineParts> | undefined;
      // in a sentence with several citations, only the parts this citation covers are checked against its source
      const cit = doc.citances[t.citanceId];
      const others = doc.citances.filter((c) => c.sentenceIndex === cit.sentenceIndex && c.marker !== cit.marker).map((c) => c.marker);
      const split = partsForMarker(claimParts(claim), cit.sentence, cit.marker, others);
      if (split.length > 1 && my === current()) {
        const scored = await Promise.all(split.map(async (text) => {
          const own = await retrieve(text, src);
          const r = await ml.verifyPassages(text, own.map(([, j]) => ({ text: src.sentences[j], position: j }))).catch(() => undefined);
          return r?.probs ? { text, probs: r.probs, evidence: own.slice(0, r.count).map(([s, j]) => ({ text: src.sentences[j], score: s, page: src.pages?.[j] })) } : undefined;
        }));
        if (scored.every(Boolean)) {
          const ok = scored as { text: string; probs: number[]; evidence: ClaimCheck['evidence'] }[];
          parts = ok.map((x) => ({ text: x.text, support: x.probs[0], label: labelFromProbs(x.probs, citedWorks), evidence: x.evidence.slice(0, 2) }));
          atomic = combineParts(label, ok, citedWorks, !!bound);
        }
      }
      const changed = !effectProbe && atomic && atomic.label !== label ? atomic : undefined;
      const final = effectProbe ? 'unclear' : changed ? changed.label : label;
      update(i, {
        status: 'done', evidence: used, probs: { ACCURATE: p[0], NOT_ACCURATE: p[1], NEI: p[2] }, modelLabel,
        label: final, effectProbe, parts,
        wholeLabel: changed ? label : undefined,
        note: effectProbe ? 'The verifier scored the opposite effect higher on these same passages.'
          : changed?.weakest !== undefined ? `The sentence as a whole scores as supported, but one of its parts is not supported by the cited text: “${parts![changed.weakest].text}”`
          : changed ? 'Each part of this sentence is supported by its own passages in the cited text, although the sentence as a whole did not score as supported.'
          : bound ? 'The retrieved passages need review at the study or measurement level.' : undefined,
        unrelated: !bound && final === 'review' && p[2] > p[1],
      });
    } catch (e) {
      console.error('Claim verification failed:', e);
      update(i, { status: 'done', evidence, note: `Verifier error: ${(e as Error).message}` });
    }
  }
}

/**
 * Claim-support stage: for every citing sentence, find the most relevant sentences in the cited work
 * (abstract, or full text when it is open access) and classify support with the in-browser verifier.
 */
import { ambiguousEffect, mainClauseOppositeEffect } from '../core/claimProbe';
import { claimParts, partsForMarker } from '../core/claimParts';
import { splitSentences } from '../core/doc';
import type { Http } from '../core/http';
import { europePmcByDoi, europePmcByPmid, europePmcXml, openalexDoi, s2Paper } from '../core/sources';
import { citingPassages, jatsSentences, MAX_ORIGINS, namesCitedWork, pdfSentenceCites, RELAY_MIN_SUPPORT, sameFinding, trailOutcome, type CitedWork } from '../core/trail';
import { parseReference } from '../core/parse';
import { verifyReference } from '../core/verify';
import type { RefResult } from '../core/types';
import { cache, type ClaimCheck, type ClaimPart, type Evidence, type Getter, type Setter, type Trail, type TrailOrigin } from './session';
import { assessClaim, combineParts, jointFromParts, labelFromParts, type PartOnSource } from './claimConfig';
import { planClaimChecks, type SelectedClaim } from './claimPlan';
import { rankSentences } from './rank';
import { alignClaim } from '../core/claimRepair';
import { isBlocking, needsRepair, searchRepair } from './repair';

/** claims repaired automatically after a run, most serious first; the rest on request */
const AUTO_REPAIRS = 30;
/** the latest run's repair runner, so a claim can be repaired on request after the run ends */
let repairRunner: ((global: number) => Promise<void>) | null = null;
export async function repairClaim(global: number) {
  await repairRunner?.(global);
}
/** claims whose citation trail is followed automatically after a run; the rest on request */
const AUTO_TRAILS = 25;
let trailRunner: ((global: number) => Promise<void>) | null = null;
export async function traceClaim(global: number) {
  await trailRunner?.(global);
}

/** A work credited by the cited source, as a reference the source fetcher can read: by its identifiers, else identified from its printed text. */
export async function resolveWork(w: CitedWork, http: Http): Promise<RefResult | null> {
  const parsed = parseReference(w.text);
  if (w.arxiv || w.doi) return { parsed: { ...parsed, arxivIds: w.arxiv ? [w.arxiv] : parsed.arxivIds }, match: { doi: w.doi, arxivId: w.arxiv, url: w.doi ? `https://doi.org/${w.doi}` : undefined } } as RefResult;
  if (w.pmid) {
    const rec = await europePmcByPmid(http, w.pmid).catch(() => null);
    return rec ? ({ parsed, match: rec } as RefResult) : null;
  }
  if (!w.title) return null;
  const r = await verifyReference(w.text, { http }, 0).catch(() => null);
  return r?.match && /^verified/.test(r.verdict) ? r : null;
}

interface Source {
  kind: 'abstract' | 'full text' | 'your PDF';
  identity?: 'confirmed' | 'likely' | 'unconfirmed';
  sentences: string[];
  url?: string;
  pages?: number[];
  vecs?: Map<number, number[]>;
  /** for each sentence, indices into `bib` of the works it cites (full text only) */
  cites?: number[][];
  bib?: CitedWork[];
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

async function getSource(r: RefResult, http: Http, own?: { sentences: string[]; pages: number[]; url?: string; identity?: { status: Source['identity'] } }): Promise<Source | null> {
  // 0. the reader's own copy of the cited work, read in this browser and never uploaded
  if (own) return { kind: 'your PDF', sentences: own.sentences, pages: own.pages, url: own.url, identity: own.identity?.status };
  const m = r.match;
  if (!m) return null;
  const arx = matchedArxivId(r);
  // 1. open-access full text from arXiv (CORS-enabled)
  if (arx) {
    // extracted sentences are cached, so a repeat audit neither re-downloads nor re-parses the PDF
    const url = `https://arxiv.org/pdf/${arx}`;
    const key = `fulltext:arxiv:cites:${arx}`;
    try {
      const hit = (await cache.get(key)) as Source | undefined;
      if (hit) return hit;
      const res = await fetch(url);
      if (res.ok) {
        const { docFromPdf } = await import('./inputs');
        const d = await docFromPdf(await res.arrayBuffer());
        const indices = d.sentences.flatMap((s, i) => s.length > 30 && s.length < 600 ? [i] : []);
        if (indices.length > 20) {
          const source: Source = { kind: 'full text', url, sentences: indices.map((i) => d.sentences[i]), pages: indices.map((i) => d.sentencePages![i]), ...pdfSentenceCites(d, indices) };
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
      const xml = await europePmcXml(http, epmc.pmcid, epmc.openAccess).catch(() => null);
      const text = xml ? jatsSentences(xml) : null;
      if (text && text.sentences.length > 20) return { kind: 'full text', url: `https://pmc.ncbi.nlm.nih.gov/articles/${epmc.pmcid}/`, ...text };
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
  /** what a repair needs for each claim of this run, by task index */
  const repairInputs = new Map<number, { claim: string; src: Source; nRefs: number; passages: Evidence[] }>();
  /** what following a claim's citation trail needs, by task index */
  const trailInputs = new Map<number, { claim: string; src: Source; label: ClaimCheck['label']; used: Evidence[] }>();
  const context = (src: Source) => src.sentences.map((text, k) => ({ text, page: src.pages?.[k] }));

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
  const resolved = new Map<number, Source | null>();
  while (pending.size && my === current()) {
    const { ri, s } = await Promise.race(pending.values());
    pending.delete(ri);
    resolved.set(ri, s);
    tasks.forEach((t, i) => t.refIndex === ri && order.push({ i, src: s }));
    await processBatch(order.splice(0));
  }
  if (modelOk && my === current()) await jointChecks();
  if (my === current()) set({ claimPhase: modelOk ? 'done' : 'unavailable' });
  if (modelOk && my === current()) await runRepairs();
  if (modelOk && my === current()) await runTrails();

  async function processBatch(batch: { i: number; src: Source | null }[]) {
    for (const { i, src } of batch) {
      if (my !== current()) return;
      await processOne(i, src);
    }
  }

  /** hybrid retrieval: BM25 prefilter, then dense re-scoring of the candidates, fused by reciprocal rank (rank.ts) */
  async function retrieve(text: string, src: Source) {
    return rankSentences(text, src.sentences, modelOk ? (texts, query) => ml.embed(texts, query) : undefined, (src.vecs ??= new Map()));
  }

  function toEvidence(src: Source, order: (readonly [number, number])[]): Evidence[] {
    return order.map(([sc, j]) => ({ text: src.sentences[j], score: sc, page: src.pages?.[j] }));
  }

  /** Retrieve passages for one text, verify it on them, then run the quantitative and effect-direction checks. */
  async function verifyText(text: string, src: Source, nRefs: number) {
    const order = await retrieve(text, src);
    const evidence = toEvidence(src, order);
    const ranked = order.map(([, j]) => ({ text: src.sentences[j], position: j }));
    const { probs, count } = await ml.verifyPassages(text, ranked);
    if (!probs) return { evidence };
    const used = evidence.slice(0, count);
    const { modelLabel, bound, label } = assessClaim(probs, nRefs, text, used);
    const opposite = nRefs === 1 && label === 'supported' ? mainClauseOppositeEffect(text) : undefined;
    let effectProbe: ClaimCheck['effectProbe'];
    if (opposite && my === current()) {
      const check = await ml.verifyPassages(opposite, ranked.slice(0, count)).catch(() => undefined);
      if (check?.probs && check.count === count && ambiguousEffect(probs[0], check.probs[0])) effectProbe = { opposite, support: check.probs[0] };
    }
    return { evidence, used, probs, modelLabel, bound, label: (effectProbe ? 'unclear' : label) as ClaimCheck['label'] & string, effectProbe };
  }

  /** Attribution comes first: in a sentence citing several works, find the part(s) this citation covers. */
  function attribute(t: ClaimCheck) {
    const cit = doc.citances[t.citanceId];
    const all = claimParts(cit.claim);
    const mark = (c: typeof cit) => ({ at: c.offset ?? c.sentence.indexOf(c.marker), len: c.marker.length });
    const inSentence = doc.citances.filter((c) => c.sentenceIndex === cit.sentenceIndex);
    const own = inSentence.filter((c) => c.refIndices.includes(t.refIndex)).map(mark);
    const others = inSentence.filter((c) => !c.refIndices.includes(t.refIndex)).map(mark);
    const scoped = partsForMarker(all, cit.sentence, own, others);
    if (all.length < 2 || scoped.length === all.length || !scoped.length) return { text: cit.claim, parts: scoped.length > 1 ? scoped : [] };
    const scope: ClaimCheck['scope'] = scoped.length === 1
      ? { text: scoped[0].text, attribution: scoped[0].shared ? 'shared' : 'part' }
      : { text: scoped.map((x) => x.text).join(' '), attribution: 'parts' };
    return { text: scope.text, scope, parts: scoped.length > 1 ? scoped : [] };
  }


  async function repairOne(i: number) {
    const input = repairInputs.get(i);
    const c = get().claims[i + existing.length];
    if (!input || !c || c.repairState === 'running' || c.repair || my !== current()) return;
    update(i, { repairState: 'running' });
    try {
      const repair = await searchRepair(input.claim, input.passages, context(input.src), c.probs?.ACCURATE ?? 0, async (text) => {
        const r = await verifyText(text, input.src, input.nRefs);
        return r.probs ? { label: r.label, support: r.probs[0], used: r.used! } : undefined;
      }, { cancelled: () => my !== current() });
      update(i, { repairState: 'done', repair });
    } catch (e) {
      console.warn('Claim repair failed:', e);
      update(i, { repairState: undefined });
    }
  }

  /** Repairs after the checks: contradictions and overstatements first, then claims the verifier did not support. */
  async function runRepairs() {
    const rank = (c: ClaimCheck) => (c.alignment?.facets.some((f) => f.status === 'conflict') ? 0 : c.alignment?.facets.some(isBlocking) ? 1 : c.label === 'review' ? 2 : 3);
    const queued = [...repairInputs.keys()].filter((i) => get().claims[i + existing.length]?.repairState === 'queued')
      .sort((a, b) => rank(get().claims[a + existing.length]) - rank(get().claims[b + existing.length]) || a - b);
    for (const i of queued.slice(0, AUTO_REPAIRS)) {
      if (my !== current()) return;
      await repairOne(i);
    }
  }
  repairRunner = async (global: number) => {
    if (my !== current() || get().claimPhase !== 'done') return;
    await repairOne(global - existing.length);
  };

  /**
   * Citation trail. The passage a claim rests on cites other works, so the cited source may only be repeating them.
   * Each credited work (up to three) is fetched and the claim is verified against it, exactly as against the cited
   * source. Nothing is searched for: the candidates are the works the cited source itself credits.
   */
  async function traceOne(i: number) {
    const input = trailInputs.get(i);
    const c = get().claims[i + existing.length];
    if (!input || !c || c.trailState === 'running' || c.trail || my !== current()) return;
    update(i, { trailState: 'running' });
    try {
      const { claim, src } = input;
      const candidates = citingPassages(src, input.used);
      // the citing passage that, read alone, best supports the claim
      let best = { e: candidates[0].e, k: candidates[0].k, support: -1 };
      for (const x of candidates) {
        const r = await ml.verifyPassages(claim, [{ text: x.e.text, position: x.k }]);
        const support = r.probs?.[0] ?? 0;
        if (support > best.support) best = { ...x, support };
      }
      const supported = input.label === 'supported';
      // a supported claim is relayed only if the citing passage itself carries the support
      if (supported && best.support < RELAY_MIN_SUPPORT) {
        update(i, { trailState: 'done', trail: { passage: best.e, passageSupport: best.support, origins: [], outcome: 'unresolved' } });
        return;
      }
      const works = src.cites![best.k].map((j) => src.bib![j]).slice(0, MAX_ORIGINS);
      const origins: TrailOrigin[] = [];
      for (const work of works) {
        if (my !== current()) return;
        const ref = await resolveWork(work, http).catch(() => null);
        const origin = ref ? await getSource(ref, http).catch(() => null) : null;
        if (!origin || origin.kind === 'your PDF') {
          origins.push({ work, status: 'no_source' });
          continue;
        }
        const r = await verifyText(claim, origin, 1);
        const read = (r.used ?? r.evidence).slice(0, 2);
        const { same, facets } = sameFinding(claim, read.map((e) => e.text), origin.sentences);
        origins.push({
          work, status: 'done', label: r.label, support: r.probs?.[0], sourceKind: origin.kind, url: origin.url, evidence: read,
          relays: citingPassages(origin, read.slice(0, 1)).length > 0, same, facets,
        });
      }
      const outcome: Trail['outcome'] = trailOutcome(supported, origins);
      update(i, { trailState: 'done', trail: { passage: best.e, passageSupport: best.support, origins, outcome } });
    } catch (e) {
      console.warn('Citation trail failed:', e);
      update(i, { trailState: undefined });
    }
  }

  /** Trails after the repairs: claims the cited source does not support first, then supported claims. */
  async function runTrails() {
    const rank = (c: ClaimCheck) => (c.label === 'supported' ? 1 : 0);
    const queued = [...trailInputs.keys()].filter((i) => get().claims[i + existing.length]?.trailState === 'queued')
      .sort((a, b) => rank(get().claims[a + existing.length]) - rank(get().claims[b + existing.length]) || a - b);
    for (const i of queued.slice(0, AUTO_TRAILS)) {
      if (my !== current()) return;
      await traceOne(i);
    }
  }
  trailRunner = async (global: number) => {
    if (my !== current() || get().claimPhase !== 'done') return;
    await traceOne(global - existing.length);
  };

  async function processOne(i: number, src: Source | null) {
    const t = tasks[i];
    const cit = doc.citances[t.citanceId];
    if (!src) {
      update(i, { status: 'no_source', note: 'No abstract or open-access full text available' });
      return;
    }
    if (cit.kind === 'mention') {
      update(i, { status: 'done', label: 'mention', sourceKind: src.kind, evidence: [], note: 'Names or exemplifies the cited work; there is no claim to check' });
      return;
    }
    const identity = src.kind === 'your PDF' ? { sourceIdentity: src.identity } : {};
    update(i, { status: 'running', sourceKind: src.kind, sourceUrl: src.url, ...identity });
    const { text: claim, scope, parts: split } = attribute(t);
    const nRefs = cit.refIndices.length;
    if (!modelOk) {
      update(i, { status: 'done', evidence: toEvidence(src, await retrieve(claim, src)), scope, note: 'Verifier model unavailable; showing retrieved evidence only' });
      return;
    }
    try {
      const whole = await verifyText(claim, src, nRefs);
      // atomic check: each assertion is retrieved and verified on its own passages, with its own quantitative and
      // direction checks. A part that is not supported lowers a supported sentence; parts that are all supported raise
      // it (see combineParts). A part that fails is reported as unchecked and never counts as support.
      let parts: ClaimPart[] | undefined;
      if (split.length > 1 && my === current()) {
        parts = await Promise.all(split.map(async ({ text, shared }): Promise<ClaimPart> => {
          try {
            const r = await verifyText(text, src, nRefs);
            if (!r.probs) return { text, shared, support: 0, status: 'too long', evidence: r.evidence.slice(0, 2) };
            return { text, shared, support: r.probs[0], probs: r.probs, label: r.label, status: 'done', evidence: r.used!.slice(0, 2), bound: !!r.bound, opposite: r.effectProbe?.support };
          } catch (e) {
            console.warn('Claim part failed:', e);
            return { text, shared, support: 0, status: 'failed' };
          }
        }));
      }
      const scored = (parts ?? []).map((x, k) => ({ x, k })).filter(({ x }) => x.status === 'done');
      let label: ClaimCheck['label'];
      let basis: ClaimCheck['basis'] = 'whole';
      let weakest: number | undefined;
      if (!whole.probs) {
        if (!scored.length) {
          update(i, { status: 'done', label: 'unclear', evidence: whole.evidence, scope, parts, note: 'The claim and its closest passage exceed the verifier’s input limit.' });
          return;
        }
        label = labelFromParts(scored.map(({ x }) => x.label!), split.length);
        basis = 'parts';
      } else if (whole.effectProbe) {
        label = 'unclear';
        basis = 'effect';
      } else {
        const atomic = combineParts(whole.label, scored.map(({ x }) => ({ probs: x.probs!, label: x.label })), nRefs, !!whole.bound, true, split.length);
        label = atomic.label;
        if (atomic.label !== whole.label) {
          basis = 'parts';
          weakest = atomic.weakest === undefined ? undefined : scored[atomic.weakest].k;
        }
      }
      const open = (parts ?? []).filter((x) => x.status !== 'done').length;
      // where the claim departs from the cited text; a repair is queued when it is not supported or departs
      const passages = whole.used ?? whole.evidence;
      const aligned = alignClaim(claim, passages, context(src));
      const repairable = !!whole.probs && (!scope || scope.attribution === 'part') && needsRepair(label, aligned);
      if (repairable) repairInputs.set(i, { claim, src, nRefs, passages });
      // a single-work claim whose passages cite other works can be followed back to them
      // (not when the sentence names the cited work's authors: it then reports that work itself)
      const traceable = !!whole.probs && nRefs === 1 && !scope && label !== 'mention' && !namesCitedWork(claim, results[t.refIndex]?.parsed.authors[0]?.family)
        && citingPassages(src, passages).length > 0;
      if (traceable) trailInputs.set(i, { claim, src, label, used: passages });
      const note = basis === 'effect' ? 'The verifier scored the opposite effect higher on these same passages.'
        : !whole.probs ? `The whole sentence exceeds the verifier’s input limit, so the label follows its parts${open ? `; ${open} part${open > 1 ? 's' : ''} could not be checked` : ''}.`
        : weakest !== undefined ? `The ${scope ? 'cited part' : 'sentence'} as a whole scores as supported, but one of its parts is not supported by the cited text: “${parts![weakest].text}”`
        : basis === 'parts' ? `Each part of this ${scope ? 'cited text' : 'sentence'} is supported by its own passages in the cited text, although it did not score as supported as a whole.`
        : whole.bound ? 'The retrieved passages need review at the study or measurement level.'
        : scope?.attribution === 'part' ? 'This sentence cites several works; only the part this citation covers was checked against this source.'
        : scope?.attribution === 'shared' ? 'This sentence cites several works and this part could belong to more than one of them; it was checked against this source.'
        : open ? `${open} part${open > 1 ? 's' : ''} of this sentence could not be checked.` : undefined;
      update(i, {
        status: 'done', evidence: whole.used ?? whole.evidence, modelLabel: whole.modelLabel, effectProbe: whole.effectProbe, parts, scope, basis,
        probs: whole.probs ? { ACCURATE: whole.probs[0], NOT_ACCURATE: whole.probs[1], NEI: whole.probs[2] } : undefined,
        label, wholeLabel: basis === 'parts' && whole.probs ? whole.label : undefined, note,
        unrelated: !!whole.probs && !whole.bound && label === 'review' && whole.probs[2] > whole.probs[1],
        alignment: { facets: aligned.facets, design: aligned.design }, repairState: repairable ? 'queued' : undefined, trailState: traceable ? 'queued' : undefined,
      });
    } catch (e) {
      console.error('Claim verification failed:', e);
      let evidence: Evidence[] = [];
      try {
        evidence = toEvidence(src, await retrieve(claim, src));
      } catch {
        /* the error note is what matters */
      }
      update(i, { status: 'done', evidence, scope, note: `Verifier error: ${(e as Error).message}` });
    }
  }

  /**
   * Joint evidence: a sentence that cites several works with one marker ("[3, 4]") may be supported by them together
   * even when no single source supports it, as when each work backs one of its assertions. Passages of different
   * studies are never combined into one verifier input: that can stitch together support that no study gives (one
   * finding in mice, another in patients). Instead the sentence is split into its assertions and each one is verified
   * against each cited work alone. It counts as supported together only when every part is supported by some single
   * work, and different works cover different parts. A sentence with one assertion gets no joint result.
   */
  async function jointChecks() {
    const byCitance = new Map<number, number[]>();
    tasks.forEach((t, i) => doc.citances[t.citanceId].refIndices.length > 1 && byCitance.set(t.citanceId, [...(byCitance.get(t.citanceId) ?? []), i]));
    for (const [cid, idx] of byCitance) {
      if (my !== current()) return;
      const cit = doc.citances[cid];
      const done = idx.filter((i) => get().claims[i + existing.length]?.status === 'done' && resolved.get(tasks[i].refIndex));
      const labels = done.map((i) => get().claims[i + existing.length].label);
      if (done.length < 2 || labels.includes('supported') || labels.includes('mention')) continue;
      const split = claimParts(cit.claim);
      if (split.length < 2) continue;
      try {
        const perPart = [];
        for (const text of split) {
          const results: PartOnSource<Evidence & { ref: number }>[] = [];
          for (const i of done) {
            const ref = tasks[i].refIndex;
            const r = await verifyText(text, resolved.get(ref)!, 1);
            if (r.probs && r.label) results.push({ ref, label: r.label, support: r.probs[0], evidence: r.used?.[0] && { ...r.used[0], ref } });
          }
          perPart.push({ text, results });
        }
        const joint = { refs: done.map((i) => tasks[i].refIndex), ...jointFromParts(perPart) };
        for (const i of done) update(i, { joint });
      } catch (e) {
        console.warn('Joint check failed:', e);
      }
    }
  }
}

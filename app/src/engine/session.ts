import { useSyncExternalStore } from 'react';
import type { Doc } from '../core/doc';
import { Http, MemoryCache, type Cache, type HttpEvent } from '../core/http';
import type { RefResult, SourceName } from '../core/types';
import { sourceIdentity } from '../core/sourceIdentity';
import { verifyReference } from '../core/verify';
import { IdbCache } from './idbCache';
import type { Facet } from '../core/claimRepair';
import type { Repair } from './repair';
import type { CitedWork } from '../core/trail';
import { docFromBibtex, docFromDocx, docFromPdf, docFromText, fetchArxivPdf, parseArxivInput } from './inputs';

/** Calibrated triage (precision on Citation-Integrity dev: supported .83, review .76); see ml/calib.py */
export type SupportLabel = 'supported' | 'review' | 'unclear' | 'mention';

export interface Evidence {
  text: string;
  score: number;
  page?: number;
}

export interface ClaimPart {
  text: string;
  support: number;
  label?: SupportLabel;
  probs?: number[];
  evidence?: Evidence[];
  /** 'failed': the verifier errored on this part; 'too long': the part and its passages exceed the input limit */
  status?: 'done' | 'failed' | 'too long';
  /** the quantities in the part disagree with its passages (effect alignment) */
  bound?: boolean;
  /** support for the opposite effect on the same passages, when it is ambiguous */
  opposite?: number;
  /** this part ties between this citation and another marker in the sentence */
  shared?: boolean;
}

export interface SourceIdentity {
  status: 'confirmed' | 'likely' | 'unconfirmed';
  /** what matched on the PDF's first pages */
  matched: string[];
  /** why the file is taken for another work (it shows an identifier the audit found pointing elsewhere) */
  conflict?: string;
}

export interface ClaimCheck {
  citanceId: number;
  refIndex: number;
  status: 'queued' | 'running' | 'done' | 'no_source' | 'skipped';
  label?: SupportLabel;
  modelLabel?: SupportLabel;
  effectProbe?: { opposite: string; support: number };
  /** the separate assertions of a compound sentence, each retrieved and verified on its own passages */
  parts?: ClaimPart[];
  /** the label of the whole sentence (or scope) before the parts were checked, when the parts changed it */
  wholeLabel?: SupportLabel;
  /** what was checked against this source, when narrower than the sentence: in a sentence citing several works, the
   * part(s) this citation covers ('part', 'parts'), or a part that ties between markers ('shared') */
  scope?: { text: string; attribution: 'part' | 'parts' | 'shared' };
  /** what the final label rests on: the sentence (or scope) as a whole, its parts, or the opposite-effect probe */
  basis?: 'whole' | 'parts' | 'effect';
  /** a sentence citing several works with one marker: each of its parts verified against each work alone; `ref` is
   * the work that supports the part, if any */
  joint?: { label: SupportLabel; refs: number[]; parts: { text: string; support: number; ref?: number; evidence?: Evidence & { ref: number } }[] };
  /** for 'your PDF': does the file look like the cited work (DOI, title, first author, year on its first pages)? */
  sourceIdentity?: SourceIdentity['status'];
  probs?: Record<string, number>;
  evidence: Evidence[];
  sourceKind?: 'abstract' | 'full text' | 'your PDF';
  sourceUrl?: string;
  note?: string;
  /** within 'review': the cited text looks unrelated to the claim (NEI dominates) */
  unrelated?: boolean;
  /** where the claim agrees with or departs from the cited text, dimension by dimension (core/claimRepair.ts) */
  alignment?: { facets: Facet[]; design?: 'randomized trial' | 'observational study' };
  /** evidence-grounded correction: queued, being searched, or its result */
  repairState?: 'queued' | 'running' | 'done';
  repair?: Repair;
  /** citation trail: the cited passage itself cites other works; the claim followed back to them (claims.ts) */
  trailState?: 'queued' | 'running' | 'done';
  trail?: Trail;
}

/** A work that the cited source credits for the passage, read and checked against the claim. */
export interface TrailOrigin {
  work: CitedWork;
  status: 'done' | 'no_source';
  label?: SupportLabel;
  support?: number;
  sourceKind?: 'abstract' | 'full text';
  url?: string;
  evidence?: Evidence[];
  /** the origin's own closest passage cites further works: it may be a relay too */
  relays?: boolean;
  /** it states the claim's finding: same wording anchors and no structural departure (core/trail.ts sameFinding) */
  same?: boolean;
  /** the claim read against this work on each study-result dimension (core/claimRepair.ts alignClaim) */
  facets?: Facet[];
}

export interface Trail {
  /** the passage of the cited source that carries the citation, and its support for the claim on its own */
  passage: Evidence;
  passageSupport: number;
  origins: TrailOrigin[];
  /**
   * origin-supports: the cited source repeats a finding that a work it credits reports (cite the original)
   * recovered: the cited source does not support the claim, but a work it credits for the closest passage does
   * source-own: the cited source supports the claim and none of the works it credits does: the finding is its own
   * unresolved: the credited works could not be read, or the result settles nothing
   */
  outcome: 'origin-supports' | 'recovered' | 'source-own' | 'unresolved';
}

/** quick = references only (no model download); full = references, then claim support */
export type Mode = 'quick' | 'full';
export function savedMode(): Mode {
  try {
    return localStorage.getItem('veracite-mode') === 'full' ? 'full' : 'quick';
  } catch {
    return 'quick';
  }
}
export function saveMode(m: Mode) {
  try {
    localStorage.setItem('veracite-mode', m);
  } catch {
    /* per-viewer convenience only */
  }
}

/** The reader's own PDF of a cited work: text extracted in this browser, never uploaded or cached. */
export interface UserSource {
  name: string;
  sentences: string[];
  pages: number[];
  /** blob URL of the local file, for page links (revoked when the source is removed or the audit ends) */
  url?: string;
  identity: SourceIdentity;
}

export interface State {
  mode: Mode;
  phase: 'idle' | 'reading' | 'checking' | 'done' | 'error';
  inputName?: string;
  focusReference?: number;
  manuscriptUrl?: string;
  readProgress: number;
  doc: Doc | null;
  results: (RefResult | null)[];
  claims: ClaimCheck[];
  eligibleClaims?: number;
  claimSelection?: 'single' | 'batch';
  reviewed: Record<number, boolean>;
  approvedFields: Record<number, Record<string, string>>;
  /** approved claim corrections: repairKey(claim) → corrected manuscript sentence */
  approvedRepairs: Record<string, string>;
  /** approved citation swaps: repairKey(claim) → the original work's reference, as its relaying source prints it */
  approvedSwaps: Record<string, string>;
  /** the manuscript's own text, for inputs that have one (pasted text, TXT, Markdown, DOCX): revised on export */
  sourceText?: string;
  /** a Word input's own file, kept in memory so approved corrections can be written into it as tracked changes */
  sourceDocx?: ArrayBuffer;
  /** the reader's own PDF of a cited work, by reference index: text extracted locally, never uploaded or cached */
  userSources: Record<number, UserSource>;
  claimPhase: 'idle' | 'loading-model' | 'running' | 'done' | 'unavailable';
  modelProgress: number;
  error?: string;
  sourceStatus: Partial<Record<SourceName, { ok: number; limited: number; failed: number }>>;
  startedAt?: number;
  finishedAt?: number;
  /** set for bundled samples: index responses replayed from a snapshot (checks and inference still run live) */
  replayed?: string;
}

const initial: State = {
  mode: 'quick', phase: 'idle', readProgress: 0, doc: null, results: [], claims: [], reviewed: {}, approvedFields: {}, approvedRepairs: {}, approvedSwaps: {}, sourceText: undefined, sourceDocx: undefined, userSources: {}, eligibleClaims: undefined, claimSelection: undefined,
  claimPhase: 'idle', modelProgress: 0, sourceStatus: {},
  inputName: undefined, focusReference: undefined, manuscriptUrl: undefined, error: undefined, startedAt: undefined, finishedAt: undefined, replayed: undefined,
};

let state: State = initial;
const listeners = new Set<() => void>();
function set(patch: Partial<State> | ((s: State) => Partial<State>)) {
  state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
  listeners.forEach((l) => l());
}
export function useSession<T>(sel: (s: State) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
  );
}
export const getState = () => state;
export function markReferenceReviewed(index: number, reviewed: boolean) {
  set((s) => ({ reviewed: { ...s.reviewed, [index]: reviewed } }));
}
export function approveBibliographyField(index: number, field: string, value?: string) {
  set((s) => {
    const fields = { ...s.approvedFields[index] };
    if (value === undefined) delete fields[field];
    else fields[field] = value;
    return { approvedFields: { ...s.approvedFields, [index]: fields } };
  });
}
export const repairKey = (c: { citanceId: number; refIndex: number }) => `${c.citanceId}:${c.refIndex}`;
export function approveRepair(key: string, sentence?: string) {
  set((s) => {
    const approvedRepairs = { ...s.approvedRepairs };
    if (sentence === undefined) delete approvedRepairs[key];
    else approvedRepairs[key] = sentence;
    return { approvedRepairs };
  });
}
export function approveSwap(key: string, reference?: string) {
  set((s) => {
    const approvedSwaps = { ...s.approvedSwaps };
    if (reference === undefined) delete approvedSwaps[key];
    else approvedSwaps[key] = reference;
    return { approvedSwaps };
  });
}
/** Follow one claim's citation trail now (claims not reached by the automatic pass). */
export async function traceClaimNow(claimIndex: number) {
  const mod = await import('./claims').catch(() => null);
  await mod?.traceClaim(claimIndex);
}
/** Search for an evidence-grounded correction of one claim now (claims not reached by the automatic pass). */
export async function repairClaimNow(claimIndex: number) {
  const mod = await import('./claims').catch(() => null);
  await mod?.repairClaim(claimIndex);
}
// read-only handle for diagnostics (scripts/e2e.ts)
(globalThis as Record<string, unknown>).__veracite = getState;

const HOST_SOURCE: Record<string, SourceName> = {
  'api.crossref.org': 'crossref',
  'api.openalex.org': 'openalex',
  'api.semanticscholar.org': 'semanticscholar',
  'api.datacite.org': 'datacite',
  'www.ebi.ac.uk': 'europepmc',
  'inspirehep.net': 'inspire',
  'proceedings.mlr.press': 'pmlr',
  'api.github.com': 'github',
  'huggingface.co': 'huggingface',
};

export const cache = new IdbCache();
// Recorded sample responses belong to that audit only. Live inputs use the persistent live-response cache.
let activeCache: Cache = cache;
/** Version dates of the bundled index snapshots (build-seeds.ts and seed-add.ts). */
const snapshotDates: Record<string, string> = {
  'claims.seed.json': '2026-12-13',
  'attention.seed.json': '2026-11-22',
  'neurips.seed.json': '2026-11-22',
  'planted.seed.json': '2026-11-22',
};
let pendingEvents: HttpEvent[] = [];
let flushTimer: number | undefined;
function onHttp(e: HttpEvent) {
  pendingEvents.push(e);
  if (flushTimer) return;
  flushTimer = window.setTimeout(() => {
    flushTimer = undefined;
    const evs = pendingEvents;
    pendingEvents = [];
    set((s) => {
      const st = { ...s.sourceStatus };
      for (const ev of evs) {
        const src = HOST_SOURCE[ev.host];
        if (!src) continue;
        const cur = { ...(st[src] ?? { ok: 0, limited: 0, failed: 0 }) };
        if (ev.status === 'cache' || (typeof ev.status === 'number' && ev.status < 300) || ev.status === 404) cur.ok++;
        else if (ev.status === 429 || ev.status === 503) cur.limited++;
        else cur.failed++;
        st[src] = cur;
      }
      return { sourceStatus: st };
    });
  }, 250);
}

function readKeys(): Record<string, Record<string, string>> {
  try {
    const k = JSON.parse(localStorage.getItem('veracite-keys') ?? '{}');
    const hp: Record<string, Record<string, string>> = {};
    if (k.openalex) hp['api.openalex.org'] = { api_key: k.openalex };
    return hp;
  } catch {
    return {};
  }
}
function readHeaders(): Record<string, Record<string, string>> {
  try {
    const k = JSON.parse(localStorage.getItem('veracite-keys') ?? '{}');
    return k.s2 ? { 'api.semanticscholar.org': { 'x-api-key': k.s2 } } : {};
  } catch {
    return {};
  }
}

let runId = 0;

function releaseManuscriptUrl() {
  if (state.manuscriptUrl?.startsWith('blob:')) URL.revokeObjectURL(state.manuscriptUrl);
}

export type Input = { kind: 'file'; file: File } | { kind: 'text'; text: string; name?: string } | { kind: 'arxiv'; id: string } | { kind: 'sample'; url: string; name: string; seed?: string; focusReference?: number };

/** what a quick check needs to start claim support later without re-reading the document */
let claimCtx: { my: number; http: Http; mod: Promise<typeof import('./claims') | null> } | null = null;

export async function analyze(input: Input, mode: Mode = savedMode()) {
  const my = ++runId;
  claimCtx = null;
  releaseManuscriptUrl();
  releaseUserSources(state.userSources);
  set({ ...initial, mode, phase: 'reading', inputName: input.kind === 'file' ? input.file.name : input.kind === 'arxiv' ? `arXiv:${input.id}` : input.kind === 'sample' ? input.name : (input.name ?? 'Pasted text'), startedAt: Date.now() });
  if (input.kind === 'sample') set({ focusReference: input.focusReference });
  try {
    let doc: Doc;
    let manuscript: string | File | undefined;
    const runCache = input.kind === 'sample' ? new MemoryCache() : cache;
    activeCache = runCache;
    const onProgress = (p: number) => my === runId && set({ readProgress: p });
    if (input.kind === 'file') {
      const name = input.file.name.toLowerCase();
      const buf = await input.file.arrayBuffer();
      if (name.endsWith('.pdf') || input.file.type === 'application/pdf') {
        doc = await docFromPdf(buf, onProgress);
        manuscript = input.file;
      }
      else if (name.endsWith('.docx')) {
        doc = await docFromDocx(buf);
        set({ sourceText: doc.sentences.join(' '), sourceDocx: buf });
      }
      else if (name.endsWith('.bib')) doc = docFromBibtex(new TextDecoder().decode(buf));
      else {
        const text = new TextDecoder().decode(buf);
        doc = docFromText(text);
        set({ sourceText: text });
      }
    } else if (input.kind === 'arxiv') {
      doc = await docFromPdf(await fetchArxivPdf(input.id), onProgress);
      manuscript = `https://arxiv.org/pdf/${input.id}`;
    } else if (input.kind === 'sample') {
      if (input.seed) {
        try {
          const r = await fetch(input.seed);
          if (r.ok) {
            const entries = await r.json();
            await Promise.all(Object.entries(entries).map(([key, value]) => runCache.set(key, value)));
            if (my === runId) set({ replayed: snapshotDates[input.seed.split('/').pop()!] ?? 'bundled' });
          }
        } catch {
          /* seed is an optimization only */
        }
      }
      const r = await fetch(input.url);
      if (!r.ok) throw new Error(`Could not download the sample (${r.status}).`);
      if (/\.pdf$|\/pdf\//.test(input.url)) {
        doc = await docFromPdf(await r.arrayBuffer(), onProgress);
        manuscript = input.url;
      } else {
        const text = await r.text();
        doc = docFromText(text);
        set({ sourceText: text });
      }
    } else {
      const ax = parseArxivInput(input.text);
      if (ax) {
        doc = await docFromPdf(await fetchArxivPdf(ax), onProgress);
        manuscript = `https://arxiv.org/pdf/${ax}`;
      } else {
        doc = docFromText(input.text);
        set({ sourceText: input.text });
      }
    }
    if (my !== runId) return;
    if (!doc.references.length) {
      set({ phase: 'error', error: 'No reference list found. Upload a paper with a References section, a .bib file, or paste the reference list.' });
      return;
    }
    const manuscriptUrl = manuscript instanceof File ? URL.createObjectURL(manuscript) : manuscript;
    set({ doc, manuscriptUrl, phase: 'checking', results: doc.references.map(() => null) });
    // fetch the claim-check code now, so a connection lost during reference checks cannot break the report later
    const claimsMod = import('./claims').catch(() => null);
    // full audit: download the models in the background while references are checked (off the critical path)
    if (mode === 'full' && doc.citances.length) {
      import('./mlClient').then((ml) => ml.loadModels((l, t) => my === runId && set({ modelProgress: t ? l / t : 0 })).catch(() => undefined));
    }
    const http = new Http({ cache: runCache, onEvent: onHttp, maxRetries: 5, hostParams: readKeys(), hostHeaders: readHeaders() });
    claimCtx = { my, http, mod: claimsMod };
    let next = 0;
    const worker = async () => {
      while (next < doc.references.length && my === runId) {
        const i = next++;
        let r: RefResult;
        try {
          r = await verifyReference(doc.references[i], { http, budgetMs: 40000 }, i);
        } catch (e) {
          r = { index: i, parsed: doc.references[i], verdict: 'unchecked', confidence: 0.5, checks: [], issues: [`Check failed: ${(e as Error).message}`], candidates: [], sourcesQueried: [], sourcesFailed: [] };
        }
        if (my !== runId) return;
        set((s) => {
          const results = s.results.slice();
          results[i] = r;
          return { results };
        });
      }
    };
    await Promise.all(Array.from({ length: 6 }, worker));
    if (my !== runId) return;
    // A second, sequential pass for references whose indexes were rate-limited during the parallel pass: by now the
    // limits have usually cooled down. Only a definite answer replaces "unchecked".
    const pending = getState().results.map((r, i) => (r?.verdict === 'unchecked' ? i : -1)).filter((i) => i >= 0);
    if (pending.length && pending.length <= 30) {
      await new Promise((res) => setTimeout(res, 3000));
      for (const i of pending) {
        if (my !== runId) return;
        const r = await verifyReference(doc.references[i], { http, budgetMs: 30000 }, i).catch(() => null);
        if (r && r.verdict !== 'unchecked' && my === runId)
          set((s) => {
            const results = s.results.slice();
            results[i] = r;
            return { results };
          });
      }
    }
    if (my !== runId) return;
    set({ phase: 'done', finishedAt: Date.now() });
    if (mode === 'full') await runClaimAudit();
  } catch (e) {
    if (my === runId) set({ phase: 'error', error: (e as Error).message });
  }
}

/** Claim-support stage: runs after a full audit, or on request after a quick check. */
export async function runClaimAudit(selected?: { refIndex: number; citanceId?: number }) {
  const ctx = claimCtx;
  const s = getState();
  if (!ctx || ctx.my !== runId || !s.doc || s.phase !== 'done' || s.claimPhase === 'running' || s.claimPhase === 'loading-model') return;
  if (selected?.citanceId !== undefined && s.claims.some((c) => c.citanceId === selected.citanceId && c.refIndex === selected.refIndex)) return;
  set({ mode: selected ? s.mode : 'full', claimSelection: selected ? s.claimSelection ?? 'single' : 'batch', claimPhase: 'loading-model' });
  const mod = await ctx.mod;
  if (ctx.my !== runId) return;
  if (!mod) {
    set({ claimPhase: 'unavailable' });
    return;
  }
  await mod.runClaimChecks(ctx.my, () => runId, getState, set, ctx.http, selected);
}

/** After the verifier failed to load: drop the claims checked without it and run them again with a fresh model worker. */
export async function retryClaimModel() {
  const s = getState();
  if (s.claimPhase !== 'unavailable') return;
  const failed = s.claims.filter((c) => c.note?.startsWith('Verifier model unavailable'));
  set({ claims: s.claims.filter((c) => !failed.includes(c)), claimPhase: 'done' });
  if (s.claimSelection === 'batch') return runClaimAudit();
  const seen = new Set<string>();
  for (const c of failed) {
    const key = `${c.refIndex}:${c.citanceId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    await runClaimAudit({ refIndex: c.refIndex, citanceId: c.citanceId });
    if (getState().claimPhase === 'unavailable') return;
  }
}

/** Thrown when a source PDF does not look like the cited work; the reader may approve it explicitly. */
export class SourceIdentityError extends Error {
  identity: SourceIdentity;
  constructor(identity: SourceIdentity) {
    super('This PDF does not look like the cited work.');
    this.identity = identity;
  }
}

function releaseUserSources(sources: Record<number, UserSource>) {
  const list = Object.values(sources);
  for (const u of list) if (u.url?.startsWith('blob:')) URL.revokeObjectURL(u.url);
  // results computed on a reader's PDF go with it (the memo holds digests and numbers, but nothing should outlive the file)
  if (list.length) void import('./mlClient').then((ml) => ml.clearInferenceMemo()).catch(() => undefined);
}

/**
 * Check one reference's claims against the reader's own copy of the cited work. The PDF is read in this browser;
 * its text is neither uploaded nor stored. Its first pages must show the cited work (DOI or arXiv ID, or its title and
 * first author); otherwise a SourceIdentityError is thrown unless `approved`, and its claims are marked unconfirmed.
 * Returns the number of passages read.
 */
export async function attachSourcePdf(refIndex: number, file: File, approved = false): Promise<{ passages: number; identity: SourceIdentity }> {
  const s = getState();
  const my = runId;
  if (!s.doc || s.phase !== 'done' || s.claimPhase === 'running' || s.claimPhase === 'loading-model') throw new Error('Wait until the current checks finish.');
  const d = await docFromPdf(await file.arrayBuffer());
  // the reader may have started another audit while this file was read
  if (my !== runId || getState().doc !== s.doc) throw new Error('A new audit started; the PDF was not attached.');
  const keep = d.sentences.flatMap((x, i) => (x.length > 30 && x.length < 600 ? [i] : []));
  if (keep.length < 5) throw new Error('No readable text was found in this PDF.');
  const r = getState().results[refIndex];
  const firstPages = d.frontText ?? d.sentences.filter((_, i) => (d.sentencePages?.[i] ?? 1) <= 2).join(' ');
  const identity = r ? sourceIdentity(firstPages, r) : { status: 'unconfirmed' as const, matched: [] };
  if (identity.status === 'unconfirmed' && !approved) throw new SourceIdentityError(identity);
  const url = URL.createObjectURL(file);
  set((st) => {
    const old = st.userSources[refIndex];
    if (old) releaseUserSources({ 0: old });
    return {
      userSources: { ...st.userSources, [refIndex]: { name: file.name, sentences: keep.map((i) => d.sentences[i]), pages: keep.map((i) => d.sentencePages?.[i] ?? 0), url, identity } },
      claims: st.claims.filter((c) => c.refIndex !== refIndex),
    };
  });
  await runClaimAudit({ refIndex });
  return { passages: keep.length, identity };
}

/** Stop using the reader's PDF for a reference; its claims return to the abstract or open full text. */
export async function removeSourcePdf(refIndex: number) {
  const s = getState();
  if (!s.userSources[refIndex] || s.claimPhase === 'running' || s.claimPhase === 'loading-model') return;
  releaseUserSources({ 0: s.userSources[refIndex] });
  set((st) => {
    const userSources = { ...st.userSources };
    delete userSources[refIndex];
    return { userSources, claims: st.claims.filter((c) => c.refIndex !== refIndex) };
  });
  await runClaimAudit({ refIndex });
}

/** Re-run references that could not be checked (index outage or rate limit). */
export async function retryUnchecked() {
  const s = getState();
  if (!s.doc || s.phase !== 'done') return;
  const idx = s.results.map((r, i) => (r?.verdict === 'unchecked' ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return;
  const my = runId;
  set({ phase: 'checking' });
  const http = new Http({ cache: activeCache, onEvent: onHttp, maxRetries: 5, hostParams: readKeys(), hostHeaders: readHeaders() });
  for (const i of idx) {
    if (my !== runId) return;
    const r = await verifyReference(s.doc.references[i], { http, budgetMs: 40000 }, i).catch(() => null);
    if (r && my === runId)
      set((st) => {
        const results = st.results.slice();
        results[i] = r;
        return { results, reviewed: { ...st.reviewed, [i]: false }, approvedFields: { ...st.approvedFields, [i]: {} } };
      });
  }
  if (my === runId) set({ phase: 'done' });
}

export function reset() {
  runId++;
  claimCtx = null;
  activeCache = cache;
  releaseManuscriptUrl();
  releaseUserSources(state.userSources);
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  set(initial);
}

export type Setter = typeof set;
export type Getter = typeof getState;

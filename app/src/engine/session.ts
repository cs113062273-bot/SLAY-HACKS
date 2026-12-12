import { useSyncExternalStore } from 'react';
import type { Doc } from '../core/doc';
import { Http, MemoryCache, type Cache, type HttpEvent } from '../core/http';
import type { RefResult, SourceName } from '../core/types';
import { verifyReference } from '../core/verify';
import { IdbCache } from './idbCache';
import { docFromBibtex, docFromDocx, docFromPdf, docFromText, fetchArxivPdf, parseArxivInput } from './inputs';

/** Calibrated triage (precision on Citation-Integrity dev: supported .83, review .76); see ml/calib.py */
export type SupportLabel = 'supported' | 'review' | 'unclear' | 'mention';

export interface Evidence {
  text: string;
  score: number;
  page?: number;
}

export interface ClaimCheck {
  citanceId: number;
  refIndex: number;
  status: 'queued' | 'running' | 'done' | 'no_source' | 'skipped';
  label?: SupportLabel;
  modelLabel?: SupportLabel;
  effectProbe?: { opposite: string; support: number };
  /** the separate assertions of a compound sentence, each retrieved and verified on its own passages */
  parts?: { text: string; support: number; label?: SupportLabel; evidence?: Evidence[] }[];
  /** the label before the parts were checked, when a part lowered it */
  wholeLabel?: SupportLabel;
  probs?: Record<string, number>;
  evidence: Evidence[];
  sourceKind?: 'abstract' | 'full text' | 'your PDF';
  sourceUrl?: string;
  note?: string;
  /** within 'review': the cited text looks unrelated to the claim (NEI dominates) */
  unrelated?: boolean;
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
  /** the reader's own PDF of a cited work, by reference index: text extracted locally, never uploaded or cached */
  userSources: Record<number, { name: string; sentences: string[]; pages: number[] }>;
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
  mode: 'quick', phase: 'idle', readProgress: 0, doc: null, results: [], claims: [], reviewed: {}, approvedFields: {}, userSources: {}, eligibleClaims: undefined, claimSelection: undefined,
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
/** date the bundled sample snapshots were recorded (scripts/build-seeds.ts) */
export const SNAPSHOT_DATE = '2026-11-22';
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
      else if (name.endsWith('.docx')) doc = await docFromDocx(buf);
      else if (name.endsWith('.bib')) doc = docFromBibtex(new TextDecoder().decode(buf));
      else doc = docFromText(new TextDecoder().decode(buf));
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
            if (my === runId) set({ replayed: SNAPSHOT_DATE });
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
      } else doc = docFromText(await r.text());
    } else {
      const ax = parseArxivInput(input.text);
      if (ax) {
        doc = await docFromPdf(await fetchArxivPdf(ax), onProgress);
        manuscript = `https://arxiv.org/pdf/${ax}`;
      } else doc = docFromText(input.text);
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
  if (!selected && s.claimSelection === 'batch') return;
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

/**
 * Check one reference's claims against the reader's own copy of the cited work. The PDF is read in this browser;
 * its text is neither uploaded nor stored. Returns the number of passages read.
 */
export async function attachSourcePdf(refIndex: number, file: File): Promise<number> {
  const s = getState();
  if (!s.doc || s.phase !== 'done' || s.claimPhase === 'running' || s.claimPhase === 'loading-model') throw new Error('Wait until the current checks finish.');
  const d = await docFromPdf(await file.arrayBuffer());
  const keep = d.sentences.flatMap((x, i) => (x.length > 30 && x.length < 600 ? [i] : []));
  if (keep.length < 5) throw new Error('No readable text was found in this PDF.');
  set((st) => ({
    userSources: { ...st.userSources, [refIndex]: { name: file.name, sentences: keep.map((i) => d.sentences[i]), pages: keep.map((i) => d.sentencePages?.[i] ?? 0) } },
    claims: st.claims.filter((c) => c.refIndex !== refIndex),
  }));
  await runClaimAudit({ refIndex });
  return keep.length;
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
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  set(initial);
}

export type Setter = typeof set;
export type Getter = typeof getState;

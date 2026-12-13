/** Promise wrapper around the ML worker. */
type Pending = { resolve: (v: any) => void; reject: (e: Error) => void };

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, Pending>();
let ready: Promise<string> | null = null;
let onProgress: ((loaded: number, total: number) => void) | null = null;
const files = new Map<string, { loaded: number; total: number }>();

function ensure(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./ml.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (ev) => {
    const m = ev.data;
    if (m.type === 'progress') {
      files.set(`${m.kind}:${m.file}`, { loaded: m.loaded, total: m.total });
      let l = 0;
      let t = 0;
      for (const f of files.values()) {
        l += f.loaded;
        t += f.total;
      }
      onProgress?.(l, t);
      return;
    }
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.type === 'error') p.reject(new Error(m.error));
    else p.resolve(m.type === 'ready' ? m.device : m.data);
  };
  // a worker that dies (out of memory, a failed module load) fails its pending calls and is replaced on the next one
  worker.onerror = (ev) => {
    ev.preventDefault();
    discard(new Error(`Model worker stopped: ${ev.message || 'unknown error'}`));
  };
  return worker;
}

/** Drop the worker and its loaded models: pending calls fail, and the next call starts a fresh worker. */
function discard(error: Error) {
  worker?.terminate();
  worker = null;
  ready = null;
  files.clear();
  for (const p of pending.values()) p.reject(error);
  pending.clear();
}

function call<T>(msg: Record<string, unknown>): Promise<T> {
  const w = ensure();
  const id = ++seq;
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    w.postMessage({ ...msg, id });
  });
}

export function loadModels(progress?: (loaded: number, total: number) => void, device?: 'wasm' | 'webgpu'): Promise<string> {
  onProgress = progress ?? null;
  if (!ready) {
    const attempt = call<string>({ type: 'load', base: new URL(import.meta.env.BASE_URL, location.href).href, device });
    ready = attempt;
    // a failed load is not kept: the next attempt (Retry) gets a fresh worker instead of the same rejection
    attempt.catch((e) => ready === attempt && discard(e instanceof Error ? e : new Error(String(e))));
  }
  return ready;
}

/**
 * Inference results for identical inputs are reused within this tab: a retry, a re-audit of the same paper, or the
 * same part checked twice costs no model time. Keys are SHA-256 digests of the request, so the memo holds no text
 * (inputs can come from the reader's own PDF); values are probabilities and vectors. Memory only, never storage, at
 * most MEMO_MAX entries (least recently used dropped first), cleared by clearInferenceMemo(). Failed calls are
 * forgotten so that they can be retried.
 */
const memo = new Map<string, Promise<unknown>>();
const MEMO_MAX = 4000;
let memoEpoch = 0;

async function digest(text: string): Promise<string | undefined> {
  try {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return undefined; // no WebCrypto (insecure context): no memo
  }
}

async function cached<T>(msg: Record<string, unknown>): Promise<T> {
  const epoch = memoEpoch;
  const key = await digest(JSON.stringify(msg));
  if (!key) return call<T>(msg);
  const hit = memo.get(key);
  if (hit) {
    memo.delete(key);
    memo.set(key, hit);
    return hit as Promise<T>;
  }
  const p = call<T>(msg);
  // a result that arrives after the memo was cleared is not stored
  if (epoch === memoEpoch) {
    memo.set(key, p);
    p.catch(() => memo.get(key) === p && memo.delete(key));
    if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value!);
  }
  return p;
}

/** Forget every reused result (a new audit, or a reader's PDF removed or replaced). */
export function clearInferenceMemo() {
  memoEpoch++;
  memo.clear();
}

export const memoSize = () => memo.size;

export const embed = (texts: string[], query = false) => cached<number[][]>({ type: 'embed', texts, query });
export const verifyPairs = (pairs: { claim: string; evidence: string }[]) => cached<number[][]>({ type: 'verify', pairs });

import type { RankedPassage } from './rank';
export type { RankedPassage };
export const verifyPassages = (claim: string, passages: RankedPassage[]) =>
  cached<{ probs?: number[]; count: number }>({ type: 'verifyPassages', claim, passages });

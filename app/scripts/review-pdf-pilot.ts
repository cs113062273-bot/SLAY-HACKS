/** Scripted review of the original ResNet manuscript with previously recorded scholarly lookups. */
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import puppeteer, { type Page } from 'puppeteer-core';
import { parseBibtex } from '../src/core/bibtex';
import { buildDoc } from '../src/core/doc';
import { Http } from '../src/core/http';
import { pdfToLines } from '../src/core/pdf';
import { FLAGGED_VERDICTS, type RefResult } from '../src/core/types';
import { verifyReference } from '../src/core/verify';

const [manuscript, cachePath, output] = process.argv.slice(2);
const base = process.env.VERACITE_URL ?? 'http://127.0.0.1:4189/';
const cache = JSON.parse(readFileSync(cachePath, 'utf8')) as Record<string, unknown>;
const expectedTitle = 'Visualizing and Understanding Convolutional Networks';
const quota = { 'x-ratelimit-remaining-usd': '0', 'x-ratelimit-prepaid-remaining-usd': '0' };
const seed: Record<string, unknown> = {};
const { lines, pageWidths } = await pdfToLines(pdfjs as any, new Uint8Array(readFileSync(manuscript)));
const references = buildDoc(lines, pageWidths).references;
const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async () => new Response(null, { status: 429, headers: quota });
  for (const [i, reference] of references.entries()) {
    const http = new Http({ cache: {
      async get(key) {
        if (Object.hasOwn(cache, key)) seed[key] = cache[key];
        return cache[key];
      },
      async set() {},
    } });
    await verifyReference(reference, { http, budgetMs: 40000 }, i);
  }
} finally {
  globalThis.fetch = originalFetch;
}
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

async function desktop() {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  return page;
}

async function bibliography(page: Page) {
  await page.click('.menu .btn');
  await page.click('button::-p-text(Review bibliography)');
  return await page.evaluate(() => (window as any).__download) as string;
}

function edits(before: ReturnType<typeof parseBibtex>, after: ReturnType<typeof parseBibtex>) {
  assert.deepEqual(after.map((e) => e.key), before.map((e) => e.key));
  return before.flatMap((entry, i) => Object.keys({ ...entry.fields, ...after[i].fields })
    .filter((field) => entry.fields[field] !== after[i].fields[field])
    .map((field) => ({ ref: i + 1, field, value: after[i].fields[field] })));
}

try {
  const assisted = await desktop();
  await assisted.setRequestInterception(true);
  const misses = new Set<string>();
  assisted.on('request', (request) => {
    const url = request.url();
    if (url.startsWith(base)) return request.continue();
    const known = Object.hasOwn(cache, url);
    const value = cache[url];
    if (!known) misses.add(url);
    return request.respond({
      status: !known ? 429 : value === null ? 404 : 200,
      contentType: typeof value === 'string' ? 'text/plain' : 'application/json',
      body: typeof value === 'string' ? value : JSON.stringify(value ?? {}),
      headers: {
        'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin',
        'Access-Control-Expose-Headers': Object.keys(quota).join(', '), ...quota,
      },
    });
  });
  await assisted.goto(base);
  await assisted.waitForFunction(() => window.crossOriginIsolated);
  await assisted.evaluate((entries) => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('veracite-cache', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('kv');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction('kv', 'readwrite');
      for (const [key, value] of Object.entries(entries)) tx.objectStore('kv').put(value, key);
      tx.oncomplete = () => { request.result.close(); resolve(); };
      tx.onerror = () => reject(tx.error);
    };
  }), seed);
  const start = performance.now();
  await (await assisted.waitForSelector<HTMLInputElement>('#file-input'))!.uploadFile(manuscript);
  await assisted.waitForFunction(() => (window as any).__veracite().phase === 'done', { timeout: 120_000 });
  const auditMs = Math.round(performance.now() - start);
  const results = await assisted.evaluate(() => (window as any).__veracite().results) as RefResult[];
  assert.equal(results.length, 50);
  const candidates = results.filter(({ verdict }) => FLAGGED_VERDICTS.includes(verdict));
  await assisted.evaluate(() => {
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      (window as any).__download = (blob as Blob).text();
      return create.call(URL, blob);
    };
  });
  const original = await bibliography(assisted);
  const before = parseBibtex(original);
  assert.equal(before[47].fields.year, '2008');
  assert.match(before[49].fields.title, /convolutional neural networks/i);
  const review = performance.now();
  const opened: number[] = [];
  let assistedActions = 3; // file picker plus the two export clicks
  if (candidates.length) {
    await assisted.click('button[title="Show only these references"]');
    await assisted.click('.list .row');
    assistedActions += 2;
    for (let i = 0; i < candidates.length; i++) {
      const position = await assisted.$eval('.row.sel .idx', (el) => Number(el.textContent));
      assert.ok(!opened.includes(position), 'Review queue repeated an issue');
      opened.push(position);
      const approved = await assisted.$('.approve-field input');
      if (position === 50 && approved) {
        await approved.click();
        assistedActions++;
      }
      await assisted.click('button::-p-text(Mark reviewed and continue)');
      assistedActions++;
    }
  }
  const after = parseBibtex(await bibliography(assisted));
  const assistedMs = auditMs + Math.round(performance.now() - review);

  const manual = await desktop();
  await manual.setContent(`<main>${results.map((_, i) => `<button id="record-${i + 1}">Publication for reference ${i + 1}</button>`).join('')}</main><output></output><textarea id="editor" aria-label="BibTeX editor" rows="8" cols="90"></textarea><button id="save">Save review</button>`);
  const sources = results.map((r) => ({ title: r.match?.title, years: r.match?.years }));
  await manual.evaluate((records, initial) => {
    document.querySelectorAll('main button').forEach((node, index) => {
      node.addEventListener('click', () => document.querySelector('output')!.textContent = JSON.stringify(records[index]));
    });
    const editor = document.querySelector('textarea')!;
    editor.value = initial;
    document.querySelector('#save')!.addEventListener('click', () => {
      (window as any).__download = new Blob([editor.value]).text();
    });
  }, sources, original);
  const manualStart = performance.now();
  let correction: string | undefined;
  for (let i = 0; i < results.length; i++) {
    await manual.click(`#record-${i + 1}`);
    const record = await manual.$eval('output', (el) => JSON.parse(el.textContent!)) as (typeof sources)[number];
    if (i === 49 && record.title === expectedTitle) correction = record.title;
  }
  assert.ok(correction);
  await manual.focus('#editor');
  await manual.$eval('#editor', (el, span) => (el as HTMLTextAreaElement).setSelectionRange(span[0], span[1]), before[49].fieldSpans.title);
  await manual.keyboard.sendCharacter('{' + correction + '}');
  await manual.click('#save');
  const manualMs = Math.round(performance.now() - manualStart);
  const manuallyEdited = parseBibtex(await manual.evaluate(() => (window as any).__download));
  const wanted = [{ ref: 50, field: 'title', value: expectedTitle }];
  const observations = {
    auditMs, replayMisses: misses.size, flags: candidates.map((r) => ({ ref: r.index + 1, verdict: r.verdict, issues: r.issues })), entries: before.length,
    unassisted: { ms: manualMs, actions: results.length + 2, edits: edits(before, manuallyEdited) },
    veracite: { ms: assistedMs, actions: assistedActions, reviewed: opened, edits: edits(before, after) },
  };
  console.log(JSON.stringify(observations, null, 2));
  if (output) writeFileSync(output, JSON.stringify(observations, null, 2) + '\n');
  assert.deepEqual(observations.unassisted.edits, wanted);
  assert.deepEqual(observations.veracite.edits, wanted);
} finally {
  await browser.close();
}

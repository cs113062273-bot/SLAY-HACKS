/** Run a focused claim audit with the existing Attention index snapshot and two real PDFs.
 * Usage: npx tsx scripts/claim-provenance-e2e.ts <manuscript.pdf> <1503.08895.pdf> [screenshot-directory]
 */
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer from 'puppeteer-core';
import { parseBibtex } from '../src/core/bibtex';
import { parseReference } from '../src/core/parse';
import { matchedArxivId } from '../src/engine/claims';
import type { RefResult } from '../src/core/types';

const [manuscript, source, shots] = process.argv.slice(2);
const base = process.env.VERACITE_URL ?? 'http://127.0.0.1:4180/';
const pinned = 'https://arxiv.org/pdf/1503.08895';
const urls = new Map([
  ['https://arxiv.org/pdf/1706.03762', readFileSync(manuscript)],
  [pinned, readFileSync(source)],
]);
const ref = { parsed: parseReference('Sukhbaatar et al. (2015). End-To-End Memory Networks. arXiv:1503.08895v2.'), match: { arxivId: '1503.08895' } } as RefResult;
assert.equal(matchedArxivId(ref), '1503.08895v2');
assert.equal(matchedArxivId({ ...ref, match: { ...ref.match!, arxivId: undefined } }), undefined);

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1500, height: 1000 });
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    if (req.url().startsWith(base)) return req.continue();
    const body = urls.get(req.url());
    return req.respond({
      status: body ? 200 : 404,
      headers: { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' },
      contentType: body ? 'application/pdf' : 'application/json',
      body: body ?? '{}',
    });
  });
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await page.goto(base);
    await page.waitForSelector('.sample');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(shots, 'landing.png') });
  }
  await page.goto(`${base}#sample-attention`);
  if (shots) await page.reload();
  await page.waitForFunction(() => (window as any).__veracite?.().phase === 'done', { timeout: 60_000 });
  await page.type('#list-search', 'end-to-end memory networks');
  await (await page.waitForSelector('.list .row'))!.click();
  const card = await page.waitForSelector('.claim ::-p-text(End-to-end memory networks are based)');
  const run = await card!.evaluateHandle((el) => el.closest('.claim')!.querySelector('button') as HTMLButtonElement);
  await run.asElement()!.click();
  const state = await page.waitForFunction((url) => {
    const s = (window as any).__veracite?.();
    const claim = s?.claims.find((c: any) => c.sourceUrl === url && c.probs && /end-to-end memory networks/i.test(s.doc.citances[c.citanceId].claim));
    if (!claim) return;
    const citance = s.doc.citances[claim.citanceId];
    return { ...claim, sentence: citance.claim, manuscriptPage: s.doc.sentencePages[citance.sentenceIndex] };
  }, { timeout: 180_000 }, pinned);
  const result = await state.jsonValue();
  assert.equal(await page.evaluate(() => (window as any).__veracite().claims.length), 1);
  assert.equal(result.label, 'supported');
  assert.ok(result.manuscriptPage > 0 && result.evidence.length > 0);
  assert.ok(result.evidence.every((e: { page: number }) => e.page >= 1 && e.page <= 11));
  await page.click('.tabs [role=tab]:nth-child(2)');
  await page.waitForSelector('.claim-manuscript');
  await page.type('#list-search', 'end-to-end memory networks are based');
  const row = await page.waitForSelector('.list .row');
  await row!.click();
  await page.waitForSelector('.passage-heading');
  assert.equal(await page.$eval('.claim-manuscript a', (e) => (e as HTMLAnchorElement).href), `https://arxiv.org/pdf/1706.03762#page=${result.manuscriptPage}`);
  const hrefs = await page.$$eval('.ev a', (links) => links.map((el) => (el as HTMLAnchorElement).href));
  assert.deepEqual(hrefs, result.evidence.map((e: { page: number }) => `${pinned}#page=${e.page}`));
  await page.waitForFunction(() => (window as any).__veracite().claimPhase === 'done', { timeout: 120_000 });
  if (shots) await page.screenshot({ path: join(shots, 'claim-provenance.png') });
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      (window as any).__auditDownload = (blob as Blob).text();
      return create.call(URL, blob);
    };
  });
  await page.click('.menu .btn');
  await page.click('.menu-pop button:last-child');
  const exported = await page.evaluate(async (claim) => {
    const report = JSON.parse(await (window as any).__auditDownload);
    return report.claims.find((c: { claim: string }) => c.claim === claim);
  }, result.sentence);
  assert.equal(exported.manuscriptPage, result.manuscriptPage);
  assert.equal(exported.sourceUrl, pinned);
  assert.deepEqual(exported.evidencePages, result.evidence.map((e: { page: number }) => e.page));
  assert.deepEqual(exported.evidence, result.evidence.map((e: { text: string }) => e.text));
  assert.equal(exported.modelLabel, result.label);
  await page.click('.menu .btn');
  await page.click('button::-p-text(Review bibliography)');
  const bibliography = parseBibtex(await page.evaluate(() => (window as any).__auditDownload));
  assert.equal(bibliography.length, 40);
  const cited = bibliography.find((entry) => /end-to-end memory networks/i.test(entry.fields.title ?? ''));
  assert.ok(cited?.fields.author && cited.fields.year === '2015' && cited.fields.note);
  await page.click('button::-p-text(New audit)');
  await page.click('.mode button::-p-text(Quick check)');
  await (await page.waitForSelector<HTMLInputElement>('#file-input'))!.uploadFile(manuscript);
  const local = await page.waitForFunction(() => {
    const url = (window as any).__veracite()?.manuscriptUrl;
    return url?.startsWith('blob:') ? url : false;
  });
  const localUrl = await local.jsonValue() as string;
  const header = await page.evaluate(async (url) => (await (await fetch(`${url}#page=2`)).text()).slice(0, 5), localUrl);
  assert.equal(header, '%PDF-');
  await page.click('button::-p-text(New audit)');
  assert.equal(await page.evaluate((url) => fetch(url).then(() => false, () => true), localUrl), true);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ...result, hrefs, exportVerified: true, localPdfVerified: true }, null, 2));
} finally {
  await browser.close();
}

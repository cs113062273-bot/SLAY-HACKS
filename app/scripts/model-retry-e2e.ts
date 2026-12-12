/** A verifier that fails to load can be loaded again: verifier downloads fail until the panel reports the model
 * unavailable, then "Try again" starts a fresh worker and the claim is checked.
 * Usage: npx tsx scripts/model-retry-e2e.ts <1706.03762.pdf> <1503.08895.pdf>
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const [manuscript, source] = process.argv.slice(2);
const base = process.env.VERACITE_URL ?? 'http://127.0.0.1:4180/';
const urls = new Map([
  ['https://arxiv.org/pdf/1706.03762', readFileSync(manuscript)],
  ['https://arxiv.org/pdf/1503.08895', readFileSync(source)],
]);

const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
try {
  const page = await browser.newPage();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  let failed = 0;
  let blocking = true;
  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    // verifier weights fail to download, as on a dropped connection
    if (url.startsWith(base) && url.includes('veracite-verifier/') && blocking) {
      failed++;
      return req.respond({ status: 503, contentType: 'text/plain', body: 'unavailable' });
    }
    if (url.startsWith(base)) return req.continue();
    const body = urls.get(url);
    return req.respond({
      status: body ? 200 : 404,
      headers: { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' },
      contentType: body ? 'application/pdf' : 'application/json',
      body: body ?? '{}',
    });
  });
  await page.goto(`${base}#sample-attention`);
  await page.waitForFunction(() => (window as any).__veracite?.().phase === 'done', { timeout: 60_000 });
  await page.type('#list-search', 'end-to-end memory networks');
  await (await page.waitForSelector('.list .row'))!.click();
  const card = await page.waitForSelector('.claim ::-p-text(End-to-end memory networks are based)');
  const button = await card!.evaluateHandle((el) => el.closest('.claim')!.querySelector('button') as HTMLButtonElement);
  await button.asElement()!.click();
  await page.waitForFunction(() => (window as any).__veracite().claimPhase === 'unavailable', { timeout: 180_000 });
  assert.ok(failed > 0);
  blocking = false;
  const retry = await page.waitForSelector('button::-p-text(Try again)');
  await retry!.click();
  const done = await page.waitForFunction(() => {
    const s = (window as any).__veracite();
    return s.claimPhase === 'done' && s.claims.length === 1 && s.claims[0].probs && { label: s.claims[0].label, note: s.claims[0].note ?? null };
  }, { timeout: 240_000 });
  const result = await done.jsonValue();
  assert.equal(result.label, 'supported');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ failedDownloads: failed, afterRetry: result }));
} finally {
  await browser.close();
}

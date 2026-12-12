/** The same claim check run twice in one tab reuses the model results: the second run posts no inference to the worker.
 * Usage: npx tsx scripts/inference-memo-e2e.ts <1706.03762.pdf> <1503.08895.pdf>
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
  // count what the page sends to its workers, by message type
  await page.evaluateOnNewDocument(() => {
    const counts: Record<string, number> = {};
    (window as any).__workerCalls = counts;
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, msg: any, ...rest: any[]) {
      if (msg && typeof msg.type === 'string') counts[msg.type] = (counts[msg.type] ?? 0) + 1;
      return (post as any).call(this, msg, ...rest);
    };
  });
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
  const runOnce = async () => {
    await page.waitForFunction(() => (window as any).__veracite?.().phase === 'done', { timeout: 60_000 });
    await page.type('#list-search', 'end-to-end memory networks');
    await (await page.waitForSelector('.list .row'))!.click();
    const card = await page.waitForSelector('.claim ::-p-text(End-to-end memory networks are based)');
    const button = await card!.evaluateHandle((el) => el.closest('.claim')!.querySelector('button') as HTMLButtonElement);
    const before = await page.evaluate(() => ({ ...(window as any).__workerCalls }));
    const t = Date.now();
    await button.asElement()!.click();
    const done = await page.waitForFunction(() => {
      const s = (window as any).__veracite?.();
      return s?.claimPhase === 'done' && s.claims.length === 1 && s.claims[0].status === 'done' && { label: s.claims[0].label, probs: s.claims[0].probs };
    }, { timeout: 180_000 });
    const after = await page.evaluate(() => ({ ...(window as any).__workerCalls }));
    const delta = Object.fromEntries(Object.keys(after).map((k) => [k, after[k] - (before[k] ?? 0)]).filter(([, v]) => v));
    return { ...(await done.jsonValue()), seconds: (Date.now() - t) / 1000, calls: delta };
  };
  await page.goto(`${base}#sample-attention`);
  const first = await runOnce();
  await page.click('button::-p-text(New audit)');
  await page.evaluate(() => (location.hash = ''));
  await page.evaluate(() => (location.hash = '#sample-attention'));
  const second = await runOnce();
  assert.ok((first.calls.verifyPassages ?? 0) > 0, 'first run used the verifier');
  assert.equal(second.calls.verifyPassages ?? 0, 0);
  assert.equal(second.calls.embed ?? 0, 0);
  assert.equal(second.label, first.label);
  assert.deepEqual(second.probs, first.probs);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ first, second }, null, 2));
} finally {
  await browser.close();
}

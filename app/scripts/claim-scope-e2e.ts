/** Claim attribution and source-PDF identity in the browser (preview on 127.0.0.1:4180, NeurIPS sample, arXiv live).
 * Usage: npx tsx scripts/claim-scope-e2e.ts <2406.02543.pdf> <a different paper.pdf> [screenshot-directory]
 */
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const [rightPdf, wrongPdf, shots] = process.argv.slice(2);
const base = 'http://127.0.0.1:4180/';
const shot = (name: string) => (shots ? page.screenshot({ path: `${shots}/${name}.png` }) : undefined);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 1000 });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
await page.setRequestInterception(true);
page.on('request', (req) => {
  const u = req.url();
  if (u.startsWith(base) || u.startsWith('https://arxiv.org/pdf/') || u.startsWith('blob:') || u.startsWith('data:')) return req.continue();
  return req.respond({ status: 404, headers: { 'Access-Control-Allow-Origin': '*' }, contentType: 'application/json', body: '{}' });
});
const state = () => page.evaluate(() => { const s = (window as any).__veracite(); return { claimPhase: s.claimPhase, claims: s.claims.map((c: any) => ({ ref: c.refIndex, label: c.label, basis: c.basis, scope: c.scope, whole: c.wholeLabel, id: c.sourceIdentity, kind: c.sourceKind, note: c.note, probs: c.probs?.ACCURATE?.toFixed(2), parts: c.parts?.map((p: any) => [p.status, p.label, p.support.toFixed(2)]), joint: c.joint && [c.joint.label, c.joint.support.toFixed(2)] })) }; });
const waitDone = () => page.waitForFunction(() => { const s = (window as any).__veracite(); return s.claimPhase === 'done' && s.claims.every((c: any) => c.status !== 'queued' && c.status !== 'running'); }, { timeout: 300_000 });
await page.goto(`${base}#sample-neurips`);
await page.waitForFunction(() => (window as any).__veracite?.().phase === 'done', { timeout: 120_000 });
await page.type('#list-search', 'believe');
await (await page.waitForSelector('.list .row'))!.click();
const card = await page.waitForSelector('.claim ::-p-text(semantic entropy has been proposed)');
await (await card!.evaluateHandle((el) => el.closest('.claim')!.querySelector('button') as HTMLButtonElement)).asElement()!.click();
await waitDone();
console.log('1 claim', JSON.stringify(await state()));
await shot('scope-1-ref');
const first = (await state()).claims[0];
assert.equal(first.scope?.attribution, 'part');
assert.match(first.scope.text, /^For example, mutual information/);
// wrong PDF
const fileInput = await page.$('.own-source input[type=file]');
await (fileInput as any).uploadFile(wrongPdf);
await page.waitForSelector('.own-source .callout.warn', { timeout: 60_000 });
await page.evaluate(() => document.querySelector('.own-source')!.scrollIntoView({ block: 'center' }));
await shot('scope-2-wrong-pdf');
assert.equal(await page.evaluate(() => Object.keys((window as any).__veracite().userSources).length), 0);
console.log('2 wrong pdf callout shown');
await page.click('.own-source .callout .btn.ghost');
// right PDF
await (await page.$('.own-source input[type=file]') as any).uploadFile(rightPdf);
await page.waitForFunction(() => Object.keys((window as any).__veracite().userSources).length > 0, { timeout: 60_000 });
await waitDone();
console.log('3 own pdf', JSON.stringify(await state()));
await page.evaluate(() => document.querySelector('.own-source')!.scrollIntoView({ block: 'center' }));
await shot('scope-3-own-pdf');
assert.ok((await state()).claims.every((c: any) => c.kind === 'your PDF' && c.id === 'confirmed'));
// claim detail
await page.click('.tabs [role=tab]:nth-child(2)');
await page.waitForSelector('.claim-manuscript').catch(() => undefined);
await (await page.waitForSelector('.list .row'))!.click();
await page.waitForSelector('.claim-manuscript');
await page.waitForSelector('.claim-scope');
await shot('scope-4-claim');
await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
await shot('scope-5-claim-dark');
assert.deepEqual(errors, []);
console.log(JSON.stringify({ passed: true }));
await browser.close();

/** Citation trail in the browser: the claims sample cites Hu 2011 (Diabetes Care, open full text) for a result that
 * Hu reports from Lindström 2006 (Lancet). The trail must find the relay, read Lindström and offer to cite it. Approves
 * the change, exports the correction log and captures the panel. OpenAlex is blocked so no allowance is spent.
 * Usage: npx tsx scripts/trail-e2e.ts <screenshot-directory> [base-url]
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const [dir, base = 'http://127.0.0.1:4180/'] = process.argv.slice(2);
for (const f of readdirSync(dir).filter((f) => f.endsWith('-corrections.md'))) rmSync(resolve(dir, f));
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 600_000 });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1500, height: 1000 });
  page.on('pageerror', (e) => console.log('pageerror', String(e)));
  await page.setRequestInterception(true);
  page.on('request', (req) => (req.url().includes('api.openalex.org') ? req.respond({ status: 429, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' }) : req.continue()));
  await page.goto(`${base}#sample-claims`);
  const t0 = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 5000));
    const st = await page.evaluate(() => {
      const s = (window as any).__veracite?.();
      return s && { claimPhase: s.claimPhase, n: s.claims.length, busy: s.claims.filter((c: any) => ['queued', 'running'].includes(c.status) || ['queued', 'running'].includes(c.repairState ?? '') || ['queued', 'running'].includes(c.trailState ?? '')).length };
    });
    if (st?.claimPhase === 'done' && st.n && !st.busy) break;
    if (Date.now() - t0 > 900_000) throw new Error(`timed out: ${JSON.stringify(st)}`);
  }
  console.log('done in', Math.round((Date.now() - t0) / 1000), 's');
  const claims = await page.evaluate(() => (window as any).__veracite().claims.map((c: any) => ({ ref: c.refIndex + 1, label: c.label, trail: c.trail && { outcome: c.trail.outcome, origins: c.trail.origins.map((o: any) => `${o.work.first} ${o.work.year} ${o.label} same=${o.same}`) } })));
  for (const c of claims) console.log(JSON.stringify(c));
  const hu = claims.find((c: any) => c.ref === 8);
  assert.equal(hu?.trail?.outcome, 'origin-supports', 'the relay to Lindström 2006 was not found');

  await page.click('#review-tab-issues');
  const row = await page.waitForSelector('.issue-row ::-p-text(Secondary citation)');
  await row!.click();
  const pane = await page.waitForSelector('.trail-pane');
  await pane!.scrollIntoView();
  await new Promise((r) => setTimeout(r, 400));
  await page.screenshot({ path: resolve(dir, 'trail-pane.png') });
  await pane!.screenshot({ path: resolve(dir, 'trail-pane-only.png') });
  await page.click('.trail-pane .btn.approve');
  await new Promise((r) => setTimeout(r, 300));
  const swaps = await page.evaluate(() => (window as any).__veracite().approvedSwaps);
  console.log('approved swaps', JSON.stringify(swaps));
  assert.equal(Object.keys(swaps).length, 1);

  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: resolve(dir) });
  await page.click('.menu > .btn');
  await (await page.waitForSelector('.menu-pop ::-p-text(Correction log)'))!.click();
  await new Promise((r) => setTimeout(r, 1500));
  const log = readdirSync(dir).find((f) => f.endsWith('-corrections.md'));
  assert.ok(log, 'no correction log was downloaded');
  const text = readFileSync(resolve(dir, log!), 'utf8');
  assert.ok(/## Citation trails/.test(text) && /Approved: cite .*Lindstr/.test(text), 'the correction log lacks the approved citation change');
  console.log(text.slice(text.indexOf('## Citation trails'), text.indexOf('## Citation trails') + 900));
} finally {
  await browser.close();
}

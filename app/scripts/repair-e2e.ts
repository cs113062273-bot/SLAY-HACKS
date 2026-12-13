/** Claim repair in the browser: open the claims sample (full audit), wait for checks and repairs, print and capture.
 * Usage: npx tsx scripts/repair-e2e.ts [base-url] [screenshot-directory]
 */
import puppeteer from 'puppeteer-core';
const base = process.argv[2] ?? 'http://127.0.0.1:4180/';
const shots = process.argv[3];
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
page.on('pageerror', (e) => console.log('pageerror', String(e)));
page.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && console.log('console', m.text()));
// the anonymous OpenAlex allowance belongs to the frozen audits: never spend it from a test
await page.setRequestInterception(true);
page.on('request', (req) => (req.url().includes('api.openalex.org') ? req.respond({ status: 429, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' }) : req.continue()));
const t0 = Date.now();
await page.goto(`${base}#sample-claims`);
await page.waitForFunction(() => {
  const s = (window as any).__veracite?.();
  return s && s.claimPhase === 'done' && s.claims.length && s.claims.every((c: any) => c.status !== 'queued' && c.status !== 'running' && c.repairState !== 'queued' && c.repairState !== 'running');
}, { timeout: 600_000, polling: 1000 });
console.log('done in', Math.round((Date.now() - t0) / 1000), 's');
const st = await page.evaluate(() => (window as any).__veracite().claims.map((c: any) => ({
  ref: c.refIndex + 1, label: c.label, p: c.probs?.ACCURATE?.toFixed(2), kind: c.sourceKind,
  facets: c.alignment?.facets.map((f: any) => `${f.dimension}:${f.status}`).join(' '),
  repair: c.repair && `${c.repair.status} ${c.repair.text ?? c.repair.reason} (${c.repair.before.toFixed(2)}→${c.repair.after?.toFixed(2)}, ${c.repair.tried})`,
})));
for (const c of st) console.log(JSON.stringify(c));
if (shots) {
  await new Promise((r) => setTimeout(r, 600));
  await page.screenshot({ path: `${shots}/repair-1.png` });
  const rows = await page.$$('.issue-row');
  for (const [k, row] of rows.slice(0, 7).entries()) {
    await row.click();
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: `${shots}/repair-row${k}.png` });
  }
  // approve every ready correction, then export the revised manuscript and the correction log
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: (await import('node:path')).resolve(shots) });
  await page.click('#review-tab-issues');
  for (let k = 0; k < 12; k++) {
    const clicked = await page.evaluate(async (k) => {
      const row = document.querySelectorAll<HTMLButtonElement>('.issue-row')[k];
      if (!row) return false;
      row.click();
      await new Promise((r) => setTimeout(r, 250));
      document.querySelector<HTMLButtonElement>('.btn.approve')?.click();
      await new Promise((r) => setTimeout(r, 150));
      return true;
    }, k);
    if (!clicked) break;
  }
  await new Promise((r) => setTimeout(r, 300));
  await page.screenshot({ path: `${shots}/repair-approved.png` });
  console.log('approved', await page.evaluate(() => Object.keys((window as any).__veracite().approvedRepairs).length));
  for (const label of ['Revised manuscript', 'Correction log']) {
    await page.click('.menu > .btn');
    const item = await page.waitForSelector(`.menu-pop ::-p-text(${label})`);
    await item!.click();
    await new Promise((r) => setTimeout(r, 800));
  }
}
await browser.close();

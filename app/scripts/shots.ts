/** Showcase screenshots for the Devpost gallery (3:2, 1500×1000).
 * Usage: [VERACITE_URL=<site>] [SHOTS_OUT=<dir>] npx tsx scripts/shots.ts (default: preview on 127.0.0.1:4180, ../submission/shots)
 * Set CLAIMS_ONLY=1 to regenerate the local examples (1 and 8–12) without downloading arXiv PDFs.
 * Rows are found by their reference number or claim text, since the lists sort by what needs action. OpenAlex is blocked. */
import { mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
const base = process.env.VERACITE_URL ?? 'http://127.0.0.1:4180/';
const out = process.env.SHOTS_OUT ?? '../submission/shots';
mkdirSync(out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const page = await browser.newPage();
await page.setViewport({ width: 1500, height: 1000 });
await page.setRequestInterception(true);
page.on('request', (req) => (req.url().includes('api.openalex.org') ? req.respond({ status: 429, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' }) : req.continue()));
const st = () => page.evaluate(() => (globalThis as any).__veracite?.());
const wait = async (ok: (s: any) => boolean, min = 10) => {
  const t0 = Date.now();
  while (Date.now() - t0 < min * 60000) {
    const s = await st();
    if (s?.phase === 'error') throw new Error(s.error);
    if (s && ok(s)) return s;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('timeout');
};
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** the issue row of reference number n (1-based); with `fix`, the one whose correction is ready */
const clickIssue = async (n: number, fix = false) => {
  await page.click('#review-tab-issues');
  await pause(300);
  const ok = await page.evaluate((n, fix) => {
    const row = [...document.querySelectorAll<HTMLElement>('.issue-row')].find((r) => r.querySelector('.mono')?.textContent === `[${n}]` && (!fix || !!r.querySelector('.row-state.fix')));
    row?.click();
    return !!row;
  }, n, fix);
  if (!ok) throw new Error(`no issue row for [${n}]`);
};
/** the claim row whose sentence is `claim` */
const clickClaim = async (claim: string) => {
  await page.click('#review-tab-claims');
  await pause(300);
  const ok = await page.evaluate((claim) => {
    const row = [...document.querySelectorAll<HTMLElement>('.list .row')].find((r) => r.querySelector('.cite')?.textContent === claim);
    row?.click();
    return !!row;
  }, claim);
  if (!ok) throw new Error(`no claim row for: ${claim.slice(0, 60)}`);
};
const open = async (hash: string, mode: 'full' | 'quick') => {
  await page.goto(base);
  await page.waitForSelector('.mode input[type="radio"]');
  await page.click(`.mode input[value="${mode}"]`);
  await page.goto(`${base}#${hash}`);
  await page.reload();
};

// 1. landing
await page.goto(base);
await page.waitForSelector('.mode input[type="radio"]');
await pause(800);
await page.screenshot({ path: `${out}/1-landing.png` });
await page.click('.proof-modes button:nth-child(2)');
await page.click('.proof-toggle');
await pause(600);
await page.screenshot({ path: `${out}/11-direct-citation.png` });

if (!process.env.CLAIMS_ONLY) {
  // 2–3. NeurIPS preprint: a fabricated reference, then a hijacked identifier
  await open('sample-neurips', 'quick');
  let s = await wait((x) => x.phase === 'done');
  const fab = s.results.findIndex((r: any) => r?.verdict === 'fabricated');
  const idm = s.results.findIndex((r: any) => r?.verdict === 'id_mismatch');
  await clickIssue(fab + 1);
  await pause(600);
  await page.screenshot({ path: `${out}/2-fabricated.png` });
  await clickIssue(idm + 1);
  await pause(600);
  await page.screenshot({ path: `${out}/3-wrong-identifier.png` });

  // 4. corrected details for a metadata error
  const md = s.results.findIndex((r: any) => r?.verdict === 'metadata_error');
  await clickIssue(md + 1);
  await pause(600);
  await page.screenshot({ path: `${out}/4-wrong-details.png` });

  // 5. planted list: a retracted paper cited as if it were sound
  await open('sample-planted', 'quick');
  s = await wait((x) => x.phase === 'done');
  const ret = s.results.findIndex((r: any) => r?.verdict === 'retracted');
  if (ret >= 0) {
    await clickIssue(ret + 1);
    await pause(600);
    await page.screenshot({ path: `${out}/5-retracted.png` });
  }

  // 6–7. claim support on Attention (full audit)
  await open('sample-attention', 'full');
  s = await wait((x) => x.claimPhase === 'done', 15);
  const supported = s.claims.filter((c: any) => c.label === 'supported' && s.doc.citances[c.citanceId].refIndices.length === 1);
  supported.sort((a: any, b: any) => b.probs.ACCURATE - a.probs.ACCURATE);
  const claimOf = (c: any) => s.doc.citances[c.citanceId].claim as string;
  if (process.env.VERBOSE) for (const c of supported) console.log(`SUPPORTED p=${c.probs.ACCURATE.toFixed(2)} | ${claimOf(c).slice(0, 140)}`);
  await clickClaim(claimOf(supported.find((c: any) => /memory network/i.test(claimOf(c))) ?? supported[0]));
  await pause(600);
  await page.screenshot({ path: `${out}/6-claim-supported.png` });
  const rev = s.claims.find((c: any) => c.label === 'review');
  if (rev) {
    await clickClaim(claimOf(rev));
    await pause(600);
    await page.screenshot({ path: `${out}/7-claim-review.png` });
  }
}

// 8. claim repair on the claims sample: a misstated claim and a correction grounded in the cited source
await open('sample-claims', 'full');
const s = await wait((x) => x.claimPhase === 'done' && x.claims.length && x.claims.every((c: any) => !['queued', 'running'].includes(c.trailState ?? '') && !['queued', 'running'].includes(c.status) && !['queued', 'running'].includes(c.repairState ?? '')), 15);
const fixed = s.claims.filter((c: any) => c.repair?.status === 'repaired').sort((a: any, b: any) => b.repair.edits.length - a.repair.edits.length);
if (fixed.length) {
  await clickIssue(fixed[0].refIndex + 1, true);
  await pause(800);
  await page.screenshot({ path: `${out}/8-claim-repair.png` });
  await page.click('.try-wording');
  await page.click('.wording textarea', { clickCount: 3 });
  await page.keyboard.down('Control');
  await page.keyboard.press('a');
  await page.keyboard.up('Control');
  await page.keyboard.type('Drinking coffee reduces mortality by 80% in all adults.');
  await page.click('.wording .primary');
  await page.waitForSelector('.wording-review');
  await page.screenshot({ path: `${out}/12-wording.png` });
  await page.click('.try-wording');
}
// 9. Follow the credited work from the report itself.
const trail = await page.$('.trail-jump');
if (trail) {
  await trail.click();
  await page.waitForSelector('.trail-claim');
  await pause(600);
  await page.screenshot({ path: `${out}/9-citation-trail.png` });
}
// 10. Review all suggestions in context, with no approvals needed for the preview.
if (fixed.length) {
  await page.click('.reader-switch');
  await page.waitForSelector('.page-text .annotated');
  await page.click('.page-text .annotated');
  await pause(600);
  await page.screenshot({ path: `${out}/10-manuscript.png` });
}
await browser.close();
console.log('ok');
process.exit(0);

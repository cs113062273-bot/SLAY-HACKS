/** Word round trip in the browser: upload a DOCX (full audit), approve every ready correction and citation change, export the Word file
 * and read it back. The exported file must carry tracked changes, and its accepted text (mammoth reads insertions and
 * skips deletions) must contain each approved sentence exactly. OpenAlex is blocked so no allowance is spent.
 * Usage: [FAIL_ONCE=<url part>] npx tsx scripts/docx-e2e.ts <file.docx> <download-dir> [base-url]
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import JSZip from 'jszip';
import mammoth from 'mammoth';
import puppeteer from 'puppeteer-core';

const [file, dir, base = 'http://127.0.0.1:4180/'] = process.argv.slice(2);
const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, protocolTimeout: 600_000 });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('pageerror', (e) => console.log('pageerror', String(e)));
  await page.setRequestInterception(true);
  // FAIL_ONCE=<text>: the first request whose URL contains it answers 500, as a passing outage would
  let failOnce = process.env.FAIL_ONCE;
  page.on('request', (req) => {
    if (req.url().includes('api.openalex.org')) return req.respond({ status: 429, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' });
    if (failOnce && req.url().includes(failOnce)) { failOnce = undefined; console.log('answered 500 once:', req.url()); return req.respond({ status: 500, headers: { 'Access-Control-Allow-Origin': '*' }, body: '' }); }
    return req.continue();
  });
  await page.evaluateOnNewDocument(() => localStorage.setItem('veracite-mode', 'full'));
  await page.goto(base);
  const input = (await page.waitForSelector('#file-input'))!;
  await (input as any).uploadFile(resolve(file));
  const t0 = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 5000));
    const st = await page.evaluate(() => {
      const s = (window as any).__veracite?.();
      if (!s) return null;
      const busy = s.claims.filter((c: any) => ['queued', 'running'].includes(c.status) || ['queued', 'running'].includes(c.repairState ?? '') || c.trailState === 'running').length;
      return { phase: s.phase, claimPhase: s.claimPhase, claims: s.claims.length, busy, error: s.error };
    });
    if (Math.round((Date.now() - t0) / 1000) % 30 < 5) console.log(Math.round((Date.now() - t0) / 1000), 's', JSON.stringify(st));
    if (st?.error) throw new Error(st.error);
    if (st && st.claimPhase === 'done' && st.claims && !st.busy) break;
    if (Date.now() - t0 > 900_000) throw new Error('timed out');
  }
  console.log('bundle', await page.evaluate(() => document.querySelector<HTMLScriptElement>('script[type=module][src]')?.src ?? ''));
  const trails = await page.evaluate(() => (window as any).__veracite().claims.filter((c: any) => c.trail || c.trailState).map((c: any) => `[${c.refIndex + 1}] ${c.sourceKind ?? ''} passage=${c.trail?.passageSupport?.toFixed(2) ?? ''} ${c.trailState} ${c.trail?.outcome ?? ''} ${(c.trail?.origins ?? []).map((o: any) => `${o.work?.first ?? '?'} ${o.work?.year ?? ''} ${o.status ?? ''} ${o.label ?? ''} same=${o.same}`).join('; ')}`));
  console.log('trails', JSON.stringify(trails));
  const cdp = await page.createCDPSession();
  await cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: resolve(dir) });
  await page.click('#review-tab-issues');
  // open each issue and approve its ready correction or "Cite original" offer, as a reviewer would. Rows re-sort after an
  // approval, so each is found again by its text; the closing "Verified" row is not an issue
  await page.evaluate(async () => {
    const labels = [...document.querySelectorAll('.issue-row')].map((r) => r.textContent ?? '').filter((t) => !t.startsWith('Verified'));
    for (const label of labels) {
      [...document.querySelectorAll<HTMLButtonElement>('.issue-row')].find((r) => r.textContent === label)?.click();
      await new Promise((r) => setTimeout(r, 400));
      for (const b of document.querySelectorAll<HTMLButtonElement>('.correction-pane .btn.approve, .trail-pane .btn.approve')) b.click();
      await new Promise((r) => setTimeout(r, 200));
    }
  });
  const approved: Record<string, string> = await page.evaluate(() => (window as any).__veracite().approvedRepairs);
  const swaps: Record<string, string> = await page.evaluate(() => (window as any).__veracite().approvedSwaps);
  console.log('approved', Object.keys(approved).length, 'citation changes', Object.keys(swaps).length);
  assert.ok(Object.keys(approved).length > 0, 'no correction was ready to approve');
  await page.click('.menu > .btn');
  await (await page.waitForSelector('.menu-pop ::-p-text(Revised manuscript (Word))'))!.click();
  const toast = await page.waitForSelector('.toast', { timeout: 20_000 }).then((t) => t!.evaluate((x) => x.textContent)).catch(() => null);
  console.log('export:', toast);
  await new Promise((r) => setTimeout(r, 2500));
  const out = readdirSync(dir).find((f) => f.endsWith('-revised.docx'));
  assert.ok(out, 'no Word file was downloaded');
  const bytes = readFileSync(resolve(dir, out!));
  const xml = await (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string');
  const dels = (xml.match(/<w:del /g) ?? []).length;
  const inss = (xml.match(/<w:ins /g) ?? []).length;
  console.log('tracked deletions', dels, 'insertions', inss, 'author', /w:author="BibWarden"/.test(xml));
  assert.ok(dels + inss > 0, 'the Word file has no tracked changes');
  const accepted = (await mammoth.extractRawText({ buffer: bytes })).value.replace(/\s+/g, ' ');
  for (const sentence of Object.values(approved)) {
    assert.ok(accepted.includes(sentence.replace(/\s+/g, ' ')), `approved sentence missing after accepting changes: ${sentence}`);
    console.log('ok:', sentence);
  }
  // each approved citation change: the cited work is added to the reference list as a tracked paragraph
  const inserted = [...xml.matchAll(/<w:ins\b[^>]*>([\s\S]*?)<\/w:ins>/g)].map((m) => m[1].replace(/<[^>]+>/g, ''));
  for (const work of Object.values(swaps)) {
    const head = work.slice(0, 30);
    const entry = inserted.find((t) => t.includes(head));
    assert.ok(entry, `the approved citation is not a tracked reference: ${work}`);
    console.log('ok reference:', entry);
    // and the sentence cites it: after accepting, its number appears in the text as well as in the list
    const label = entry!.match(/^\s*([[(]?\d+[\].):]?)/)?.[1];
    if (label) {
      const cites = accepted.split(label).length - 1;
      assert.ok(cites >= 2, `no sentence cites ${label}`);
      console.log('ok sentence:', accepted.slice(Math.max(0, accepted.indexOf(label) - 90), accepted.indexOf(label) + label.length));
    }
  }
  // formatting kept: the italic and bold runs of the original survive outside the changed words
  console.log('italic runs', (xml.match(/<w:i\/>/g) ?? []).length, 'bold runs', (xml.match(/<w:b\/>/g) ?? []).length);
} finally {
  await browser.close();
}

/** Compare two scripted desktop routes against the same three records and exported bibliography. */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import puppeteer, { type Page } from 'puppeteer-core';
import { parseBibtex } from '../src/core/bibtex';

const base = process.env.VERACITE_URL ?? 'http://127.0.0.1:4189/';
const shots = process.argv[2];
const records = [2014, 2016, 2018].map((year, i) => ({
  DOI: `10.1000/review-${i + 1}`,
  title: ['An experiment on scheduling', 'A journal paper on review controls', 'A survey of audit systems'].slice(i, i + 1),
  author: [{ family: 'Doe', given: 'Jane' }],
  'container-title': ['Journal of Review Controls'],
  type: 'journal-article',
  issued: { 'date-parts': [[year]] },
}));
const bibliography = records.map((r, i) => `@article{keep${i + 1}, title={${r.title[0]}}, author={Doe, Jane}, year={${i === 1 ? 2022 : r.issued['date-parts'][0][0]}}, doi={${r.DOI}}, note={Retain me}}`).join('\n');
const target = bibliography.replace('year={2022}', 'year={2016}');
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  headless: true,
});

async function desktop() {
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 1000 });
  return page;
}

async function clickText(page: Page, label: string) {
  await page.click(`button::-p-text(${label})`);
}

async function assisted() {
  const page = await desktop();
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  await page.setRequestInterception(true);
  page.on('request', (request) => {
    if (request.url().startsWith(base)) return request.continue();
    const url = new URL(request.url());
    const r = url.hostname === 'api.crossref.org' && records.find(({ DOI }) => decodeURIComponent(url.pathname).endsWith(DOI));
    return request.respond({
      status: r ? 200 : 404, contentType: 'application/json', body: r ? JSON.stringify({ message: r }) : '{}',
      headers: { 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin' },
    });
  });
  await page.goto(base);
  await page.waitForSelector('#paste-input');
  await page.evaluate(() => document.fonts.ready);
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: join(shots, 'landing.png') });
  }
  const start = performance.now();
  await page.focus('#paste-input');
  await page.keyboard.sendCharacter(bibliography);
  await clickText(page, 'Audit pasted text');
  await page.waitForFunction(() => (window as any).__veracite().phase === 'done', { timeout: 60_000 });
  const findings = await page.evaluate(() => (window as any).__veracite().results.flatMap((r: any, i: number) => r.verdict === 'metadata_error' ? [i + 1] : []));
  assert.deepEqual(findings, [2]);
  let actions = 2;
  if (!await page.$('.approve-field input')) {
    await page.locator('#list-search').fill('review controls');
    await page.click('.list .row');
    actions += 2;
  }
  await page.click('.approve-field input');
  await page.evaluate(() => {
    const create = URL.createObjectURL;
    URL.createObjectURL = (blob) => {
      (window as any).__reviewExport = (blob as Blob).text();
      return create.call(URL, blob);
    };
  });
  await page.click('.menu .btn');
  await clickText(page, 'Review bibliography');
  const exported = await page.evaluate(() => (window as any).__reviewExport) as string;
  assert.equal(exported, target);
  assert.deepEqual(errors, []);
  const result = { ms: Math.round(performance.now() - start), actions: actions + 3, findings, corrections: 1, unintendedEdits: 0, entries: parseBibtex(exported).length };
  if (shots) {
    await clickText(page, 'New audit');
    await clickText(page, 'Investigate this citation');
    await page.waitForSelector('.identifier-conflict-title');
    assert.match(await page.$eval('.citation-comparison section:first-child', (el) => el.textContent!), /few-shot learning with EFL/i);
    assert.match(await page.$eval('.citation-comparison section:last-child', (el) => el.textContent!), /Pre-train, Prompt, and Predict/i);
    await page.screenshot({ path: join(shots, 'review.png') });
  }
  await page.close();
  return result;
}

async function unassisted() {
  const page = await desktop();
  await page.setContent(`<textarea aria-label="Bibliography" rows="12" cols="110"></textarea>
    <div>${records.map(({ DOI }, i) => `<button id="record-${i + 1}" onclick="document.querySelector('output').textContent = this.dataset.year" data-year="${records[i].issued['date-parts'][0][0]}">${DOI}</button>`).join('')}</div>
    <output aria-label="Published year"></output>
    <button id="save" onclick="window.exported = document.querySelector('textarea').value">Save</button>`);
  const start = performance.now();
  await page.locator('textarea').fill(bibliography);
  const findings: number[] = [];
  const cited = parseBibtex(bibliography);
  let edited = bibliography;
  for (const [i, entry] of cited.entries()) {
    await page.click(`#record-${i + 1}`);
    const year = await page.$eval('output', (el) => el.textContent);
    if (entry.fields.year !== year) {
      findings.push(i + 1);
      edited = edited.replace(`year={${entry.fields.year}}`, `year={${year}}`);
    }
  }
  await page.locator('textarea').fill(edited);
  await page.click('#save');
  const exported = await page.evaluate(() => (window as any).exported) as string;
  assert.deepEqual(findings, [2]);
  assert.equal(exported, target);
  const result = { ms: Math.round(performance.now() - start), actions: cited.length + 3, findings, corrections: 1, unintendedEdits: 0, entries: parseBibtex(exported).length };
  await page.close();
  return result;
}

try {
  const manual = await unassisted();
  const veracite = await assisted();
  console.log(JSON.stringify({ unassistedScript: manual, veraciteScript: veracite }, null, 2));
} finally {
  await browser.close();
}

import assert from 'node:assert/strict';
import { findCitations, orderLines, splitEntries, type Citance, type Line } from '../src/core/doc';
import type { RefResult, Verdict, WorkRecord } from '../src/core/types';
import { parseBibtex } from '../src/core/bibtex';
import { compareClaimEffects } from '../src/core/claimAlignment';
import { mainClauseOppositeEffect, oppositeEffect } from '../src/core/claimProbe';
import type { Http } from '../src/core/http';
import { extractDois, parseReference } from '../src/core/parse';
import { europePmcFullText, fromCrossref, fromDatacite, pmlrByUrl } from '../src/core/sources';
import { align, verifyReference } from '../src/core/verify';
import { assessClaim } from '../src/engine/claimConfig';
import { planClaimChecks } from '../src/engine/claimPlan';
import { docFromBibtex, docFromText } from '../src/engine/inputs';
import { getState } from '../src/engine/session';
import { correctedBibtex, jsonReport } from '../src/ui/exporters';

const original = '@string{conf = "An annual meeting"}\r\n' +
  '@article{keepKey, title = {A {Nested} Title}, year = "2002", journal = conf # " Supplement", file = {C:\\papers\\draft.pdf}}\r\n' +
  '@misc(pendingKey, title={Keep this entry}, note={Manual check})\r\n' +
  '@article{withdrawnKey, title = {Original title}, year=2020}\r\n';
const doc = docFromBibtex(original);
assert.deepEqual(doc.references.map((p) => p.label), ['keepKey', 'pendingKey', 'withdrawnKey']);
const match: WorkRecord = { source: 'crossref', sourceId: 'record', title: 'A Nested Title', authors: [], years: [1991], venueAliases: [] };
const result = (index: number, verdict: Verdict): RefResult => ({
  index, verdict, parsed: doc.references[index], match, confidence: 0.4, issues: [],
  checks: [{ field: 'year', status: 'mismatch', cited: '2002', found: '1991' }],
  candidates: [match], sourcesQueried: ['crossref'], sourcesFailed: [],
});
const state = { ...getState(), doc, results: [result(0, 'metadata_error'), null, result(2, 'retracted')], phase: 'checking' as const };
const unchanged = correctedBibtex({ ...state, results: [] });
assert.equal(unchanged, original);
const exported = correctedBibtex({ ...state, approvedFields: { 0: { year: '1991' }, 2: { year: '1991' } } });
assert.equal(exported, original.replace('year = "2002"', 'year = {1991}').replace('@article{withdrawnKey', '% BibWarden: RETRACTED. Retained for manual replacement.\n@article{withdrawnKey'));
assert.deepEqual(parseBibtex(exported).map((e) => e.key), ['keepKey', 'pendingKey', 'withdrawnKey']);
const report = JSON.parse(jsonReport({ ...state, replayed: 'sample' }));
assert.equal(report.audit.indexResponses, 'replay');
assert.equal(report.audit.referencePhase, 'checking');
assert.equal(report.references[1].verdict, 'pending');
assert.equal(report.references[1].key, 'pendingKey');

const plain = docFromText('[1] J. Doe. A historical report. Journal of Studies (2003).\n\n[2] K. Doe. A second report. Press (2004).');
const plainExport = parseBibtex(correctedBibtex({ ...state, doc: plain, results: [] }));
assert.equal(plainExport.length, plain.references.length);
assert.ok(plainExport.every((r) => r.fields.note && r.fields.author && r.fields.title && r.fields.year));

const ambiguous = [
  { ...plain.references[0], label: undefined, year: 2003, raw: 'Doe, J. 2003a. First paper.' },
  { ...plain.references[0], label: undefined, year: 2003, raw: 'Doe, J. 2003b. Second paper.' },
];
const linked = findCitations(['Doe (2003b) reported the result.', 'Doe (2003) described a different finding.', 'Doe (2003c) discusses another question.'], ambiguous);
assert.deepEqual(linked.citances.map((c) => [c.sentenceIndex, c.refIndices]), [[0, [1]]]);
const duplicateLabels = ambiguous.map((r) => ({ ...r, label: '1' }));
assert.equal(findCitations(['The result from [1] differs.'], duplicateLabels).citances.length, 0);

const citance: Citance = {
  id: 0, sentenceIndex: 0, refIndices: [0], kind: 'claim', marker: '[1]',
  claim: 'This observation influenced the interpretation of the results.',
  sentence: 'This observation influenced the interpretation of the results [1].',
};
const many = Array.from({ length: 425 }, (_, id) => ({ ...citance, id }));
many[424] = { ...citance, id: 424, claim: 'The drug reduced mortality by 15% in the patients studied.' };
const plan = planClaimChecks(many, [result(0, 'verified')]);
assert.equal(plan.eligible, 425);
assert.equal(plan.tasks.length, 400);
assert.equal(plan.tasks[0].citanceId, 424);
assert.equal(planClaimChecks(many, [result(0, 'retracted')]).tasks.length, 0);
assert.deepEqual(planClaimChecks(many, [result(0, 'verified')], { refIndex: 0, citanceId: 421 }).tasks.map((t) => t.citanceId), [421]);
const checked = [{ refIndex: 0, citanceId: citance.id }];
assert.equal(planClaimChecks([citance], [result(0, 'verified')], undefined, checked).tasks.length, 0);
assert.deepEqual(planClaimChecks(many.slice(0, 2), [result(0, 'verified')], undefined, checked).tasks.map((t) => t.citanceId), [1]);
const claim = 'Model A improved accuracy by 15% across five datasets.';
const comparison = compareClaimEffects(claim, [
  { text: 'Model A improved accuracy by 12 percent across five datasets.', page: 7 },
  { text: 'Model B improved accuracy by 15% across five datasets.', page: 9 },
  { text: 'Model A improved recall by 15% across five datasets.', page: 10 },
]);
assert.deepEqual(comparison[0].observations.map((v) => [v.status, v.differences, v.page]), [
  ['conflict', ['Different value'], 7],
  ['related', ['Different subject'], 9],
  ['related', ['Different endpoint'], 10],
]);
assert.equal(assessClaim([0.9, 0.08, 0.02], 1, claim, [{ text: 'Model B improved accuracy by 15% across five datasets.' }]).label, 'unclear');
assert.equal(assessClaim([0.9, 0.08, 0.02], 1, claim, [{ text: 'Model A improved accuracy by 12% across five datasets.' }]).label, 'review');
assert.equal(assessClaim([0.9, 0.08, 0.02], 1, claim, [{ text: claim }]).label, 'supported');
const ratio = 'Treatment A reduced mortality (HR 0.75; 95% CI 0.60–0.92) compared with placebo.';
const sources = [
  { text: 'Treatment A reduced mortality (hazard ratio 0.75, 95% CI 0.60–0.92) compared with placebo.' },
  { text: 'Treatment A reduced mortality (OR 0.75, 95% CI 0.60–0.92) compared with placebo.' },
];
const [hazard] = compareClaimEffects(ratio, sources);
assert.deepEqual(hazard.claim.measure, { value: 0.75, unit: 'HR', interval: { confidence: 95, low: 0.6, high: 0.92 } });
assert.deepEqual(hazard.observations.map((v) => v.status), ['aligned', 'related']);
const baselineRisk = 'Patients with lower baseline risk had a 20% mortality rate.';
assert.match(oppositeEffect(baselineRisk) ?? '', /higher baseline risk/);
for (const modifier of [baselineRisk,
  'The patients who significantly increased exercise had a 20% mortality rate.',
  'The effect was significant because treatment increased enrollment by 20%.',
  'The authors found significantly increased mortality in the control group.',
  'The intervention resulted in increased survival by 20%.',
  'There was an increase of 20% in mortality.',
]) assert.equal(mainClauseOppositeEffect(modifier), undefined, modifier);
assert.equal(mainClauseOppositeEffect('Treatment A significantly increased survival.'), 'Treatment A significantly decreased survival.');
assert.equal(mainClauseOppositeEffect('Mortality was lower with treatment A than with placebo.'), 'Mortality was higher with treatment A than with placebo.');
assert.equal(mainClauseOppositeEffect('Compared with placebo, survival was significantly reduced.'), 'Compared with placebo, survival was significantly increased.');
assert.equal(mainClauseOppositeEffect('Compared with Lower Dose (LD), Drug A significantly increased survival.'), 'Compared with Lower Dose (LD), Drug A significantly decreased survival.');
const articleXml = '<article><body><p>During follow-up, response was 36.3&#x000a0;% and the range was 5&#8211;8 weeks <xref>1</xref>.</p></body></article>';
const sourceHttp = { get: async () => articleXml } as unknown as Http;
assert.deepEqual(await europePmcFullText(sourceHttp, 'PMC123'), ['During follow-up, response was 36.3 % and the range was 5–8 weeks .']);
const optionalMetadata = fromCrossref({ DOI: '10.1234/record', title: ['Citations &amp; evidence'], abstract: null, 'container-title': [null] });
assert.equal(optionalMetadata.title, 'Citations & evidence');
assert.equal(optionalMetadata.venue, undefined);
assert.equal(optionalMetadata.abstract, undefined);

const serialDoi = '10.1175/1520-0477(1998)079<0061:apgtwa>2.0.co;2';
const historical = parseReference('Torrence, C., & Compo, G. P. 1998, Bulletin of the American Meteorological Society, 79, 61, doi: 10.1175/1520-0477(1998)079<0061: APGTWA>2.0.CO;2');
assert.deepEqual(historical.dois, [serialDoi]);
assert.equal(historical.titleOmitted, true);
assert.equal(historical.pages, '61');
assert.deepEqual(extractDois(`https://doi.org/${serialDoi}`), [serialDoi]);
assert.deepEqual(extractDois('doi: 10.1175/1520-0469(1978)035⟨2123: RPIEWC⟩2.0.CO;2'), ['10.1175/1520-0469(1978)035<2123:rpiewc>2.0.co;2']);
assert.deepEqual(extractDois(String.raw`doi:10.1007/978-3-642-04128-0\_6`), ['10.1007/978-3-642-04128-0_6']);
const vancouver = parseReference('[57] Mortari D, Wilkins MP, Bruccoleri C. The Flower Constellations. The Journal of the Astronautical Sciences, 2004, 52(1-2): 107-127, doi:10.1007/BF03546424.');
assert.equal(vancouver.title, 'The Flower Constellations');
assert.deepEqual(vancouver.authors.map(person => person.family), ['Mortari', 'Wilkins', 'Bruccoleri']);
assert.equal(parseReference('[2] Oberth H. Wege zur Raumschiffahrt. München & Berlin: R. Oldenbourg, 1929.').title, 'Wege zur Raumschiffahrt');
const translated = parseReference('Starovoytov EI, Poklad MN. Problems in the Earth’s surface orbital illumination systems implementation. Engineering Journal: Science and Innovation, 2017, (5), doi:10.18698/2308-6033-2 017-5-1622, in Russian.');
assert.deepEqual(translated.dois, ['10.18698/2308-6033-2017-5-1622']);
assert.equal(align(translated, fromCrossref({ title: [translated.title], author: [{ family: 'Старовойтов' }, { family: 'Poklad' }] })).authors.matched, 2);
const citedProceedings = parseReference('McKinney, W. 2010, in Proceedings of the 9th Python in Science Conference, 56–61, doi: 10.25080/Majora-92bf1922-00a');
assert.equal(citedProceedings.titleOmitted, true);
assert.equal(citedProceedings.venue, 'Proceedings of the 9th Python in Science Conference');
const registeredPreprint = fromDatacite({ doi: '10.48550/arxiv.math/0611617', publicationYear: 2006, dates: [
  { date: '2009-10-23', dateType: 'Submitted', dateInformation: 'v2' },
  { date: '2026-01-01', dateType: 'Updated', dateInformation: 'v2' },
] });
assert.deepEqual(registeredPreprint.years, [2006, 2009]);
const positioned = (text: string, x: number, y: number, w = 230): Line => ({ text, page: 1, x, y, w, size: 9 });
const mixed = [
  ...Array.from({ length: 8 }, (_, k) => positioned('Full width preceding body line', 42, k * 16, 500)),
  positioned('REFERENCES', 270, 160, 60),
  positioned('Abdurro’uf, Accetta, K., Aerts, C., et al. 2022, ApJS, 259,', 45, 180),
  positioned('Astropy Collaboration, Price-Whelan, A. M., Lim, P. L.,', 325, 180),
  positioned('35, doi: 10.3847/1538-4365/ac4414', 54, 195),
  positioned('et al. 2022, ApJ, 935, 167, doi: 10.3847/1538-4357/ac7c74', 334, 195),
];
const ordered = orderLines(mixed, new Map([[1, 600]]));
assert.deepEqual(splitEntries(ordered.slice(9)).map(extractDois), [['10.3847/1538-4365/ac4414'], ['10.3847/1538-4357/ac7c74']]);
const catalog = parseReference('Dere, K. 2013, ChiantiPy. Astrophysics Source Code Library, record ascl:1308.017');
assert.equal(catalog.kind, 'software');
assert.ok(catalog.urls.includes('https://ascl.net/1308.017'));
const registeredRelease = fromDatacite({
  doi: '10.5281/zenodo.14757042', titles: [{ title: 'fiasco' }], types: { resourceTypeGeneral: 'Software' }, version: 'v0.4.0',
  relatedIdentifiers: [{ relatedIdentifierType: 'URL', relatedIdentifier: 'https://github.com/wtbarnes/fiasco/tree/v0.4.0' }],
});
const release = 'Barnes, W., Stansby, D., Murphy, N., et al. 2025, wtbarnes/fiasco: v0.4.0, v0.4.0 Zenodo, doi: 10.5281/zenodo.14757042';
assert.equal(align(parseReference(release), registeredRelease).title, 1);
assert.ok(align(parseReference(release.replace('wtbarnes/fiasco: v0.4.0', 'wtbarnes/fiasco: v0.5.0')), registeredRelease).title < 1);
const pmlr = 'https://proceedings.mlr.press/v306/shenfeld26a.html';
const proceedingsHtml = '<meta name="citation_title" content="Self-Distillation Enables Continual Learning"><meta name="citation_author" content="Idan Shenfeld"><meta name="citation_publication_date" content="2026/09/29"><meta name="citation_conference_title" content="International Conference on Machine Learning">';
const proceedingsHttp = { get: async (url: string, params?: { as?: string }) => {
  if (url !== pmlr) return {};
  assert.equal(params?.as, 'text');
  return proceedingsHtml;
} } as unknown as Http;
assert.equal((await pmlrByUrl(proceedingsHttp, pmlr))?.volume, '306');
assert.equal(await pmlrByUrl(proceedingsHttp, pmlr.replace('.press/', '.press.example/')), null);
const published = await verifyReference('Idan Shenfeld. Self-Distillation Enables Continual Learning. International Conference on Machine Learning, 2026. URL https://proceedings. mlr.press/v306/shenfeld26a.html.', {http: proceedingsHttp, sources: ['pmlr']});
assert.equal(published.verdict, 'verified');
assert.equal(published.match?.url, pmlr);
console.log('Review workflow fixtures passed');

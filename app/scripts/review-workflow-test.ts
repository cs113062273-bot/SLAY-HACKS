import assert from 'node:assert/strict';
import { findCitations, type Citance } from '../src/core/doc';
import type { RefResult, Verdict, WorkRecord } from '../src/core/types';
import { parseBibtex } from '../src/core/bibtex';
import { compareClaimEffects } from '../src/core/claimAlignment';
import { mainClauseOppositeEffect, oppositeEffect } from '../src/core/claimProbe';
import type { Http } from '../src/core/http';
import { europePmcFullText, fromCrossref } from '../src/core/sources';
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
assert.equal(exported, original.replace('year = "2002"', 'year = {1991}').replace('@article{withdrawnKey', '% Veracite: RETRACTED. Retained for manual replacement.\n@article{withdrawnKey'));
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
console.log('Review workflow fixtures passed');

/** Bounded pre-audit fixes: compare exact-span optimization with the frozen fuzzy routine and preserve venue mismatches. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fuzzyFind, ratio, tokens } from '../src/core/text';
import { parseReference } from '../src/core/parse';
import type { Http } from '../src/core/http';
import { venueGeneralCheck, verifyReference, type VerifyContext } from '../src/core/verify';
import type { WorkRecord } from '../src/core/types';
import { claimParts, partsForMarker } from '../src/core/claimParts';
import { buildDoc, normalizeClaim, type Line } from '../src/core/doc';
import { sourceIdentity } from '../src/core/sourceIdentity';
import { jointFromParts } from '../src/engine/claimConfig';
import type { RefResult } from '../src/core/types';

// Reference algorithm from 497cb22, before the exact-span fast path.
function frozenFuzzy(needle: string, haystack: string) {
  const n = tokens(needle), h = tokens(haystack);
  if (!n.length || !h.length) return { score: 0, start: -1, end: -1 };
  const nj = n.join(' ');
  let best = { score: 0, start: -1, end: -1 };
  for (let i = 0; i < h.length; i++) {
    for (let w = Math.max(1, n.length - 3); w <= n.length + 3 && i + w <= h.length; w++) {
      const seg = h.slice(i, i + w).join(' ');
      if (Math.abs(seg.length - nj.length) > nj.length * .5) continue;
      const s = ratio(seg, nj);
      if (s > best.score) best = { score: s, start: i, end: i + w };
    }
  }
  return best;
}
const frozen = JSON.parse(readFileSync('../data/blind/results.json', 'utf8'));
const examples = frozen.papers.flatMap((p: any) => p.flags).filter((f: any) => f.match?.title).slice(0, 20);
for (const f of examples) assert.deepEqual(fuzzyFind(f.match.title, f.raw), frozenFuzzy(f.match.title, f.raw));
for (const [n, h] of [['', 'text'], ['term', 'a term and term'], ['two words', 'two-words two words'], ['new title', 'a different phrase']]) assert.deepEqual(fuzzyFind(n, h), frozenFuzzy(n, h));

const aas = parseReference('Harris, C. R., Millman, K. J., van der Walt, S. J., et al. 2020, Array programming with NumPy, Nature, 585, 357, doi:10.1038/s41586-020-2649-2');
assert.equal(aas.year, 2020);
assert.equal(aas.authors[0].family, 'Harris');
assert.equal(aas.title, 'Array programming with NumPy');
assert.equal(aas.venue, 'Nature');
const untitledAas = 'Harris, C. R., Millman, K. J., van der Walt, S. J., et al. 2020, Nature, 585, 357, doi: 10.1038/s41586-020-2649-2';
const untitledParsed = parseReference(untitledAas);
assert.equal(untitledParsed.title, undefined);
assert.equal(untitledParsed.titleOmitted, true);
assert.deepEqual([untitledParsed.venue, untitledParsed.volume, untitledParsed.pages], ['Nature', '585', '357']);
assert.equal(parseReference('Brandt, T. D. 2026, arXiv e-prints, arXiv:2601.14459, doi: 10.48550/arXiv.2601.14459').titleOmitted, true);
const planck = parseReference('Planck Collaboration, Aghanim, N., Akrami, Y., et al. 2020, Planck 2018 results. VI. Cosmological parameters, Astronomy and Astrophysics, 641, A6.');
assert.equal(planck.year, 2020);
assert.equal(planck.venue, 'Astronomy and Astrophysics');
const dated = parseReference('A. Miller. 2022. A useful scientific study. (December 2022).');
assert.equal(dated.venue, undefined);
const realVenue = parseReference('A. Miller. 2022. A useful scientific study. Nature, December 2022.');
assert.ok(realVenue.venue?.includes('Nature'));

const title = 'Automatic Prompt Optimization with Gradient Descent and Beam Search';
const rec = { title, venue: 'Proceedings of the 2023 Conference on Empirical Methods in Natural Language Processing', venueAliases: [] } as unknown as WorkRecord;
const ref = { ...parseReference(`A. Miller. ${title}. In EMNLP, 2023.`), title: 'Automatic Prompt Optimization with Gradient Descent', venue: 'and Beam Search' };
assert.equal(venueGeneralCheck(ref, [rec]), 'match');
assert.equal(venueGeneralCheck({ ...ref, raw: `A. Miller. ${title}. In ICML, 2023.`, venue: 'ICML' }, [rec]), 'mismatch');
assert.notEqual(venueGeneralCheck({ ...ref, raw: `A. Miller. ${title}. Imaginary Symposium, 2023. https://emnlp.org/` }, [rec]), 'match');

const arxiv = {
  get: async () => ({ data: { attributes: {
    doi: '10.48550/arxiv.2405.11348', publicationYear: 2024, publisher: 'arXiv',
    titles: [{ title: 'Chiral symmetry and Atiyah-Patodi-Singer index theorem for staggered fermions' }],
    creators: [{ familyName: 'Nguyen', givenName: 'Minh' }, { familyName: 'Singh', givenName: 'Hersh' }],
  } } }),
} as unknown as Http;
const arxivContext: VerifyContext = { http: arxiv, sources: ['datacite'], checkRetractions: false };
assert.equal((await verifyReference('M. Nguyen and H. Singh, arXiv:2405.11348.', arxivContext)).verdict, 'verified_minor');
assert.equal((await verifyReference('M. Nguyen and H. Singh, "Global empirical bounds on heliospheric perturbations," arXiv:2405.11348.', arxivContext)).verdict, 'id_mismatch');

const journal = {
  get: async () => ({ message: { items: [{
    title: ['A model of hypothetical stellar dynamics'], author: [{ family: 'Bae', given: 'J' }], DOI: '10.1000/local-fixture',
    'container-title': ['The Astrophysical Journal'], volume: '859', 'article-number': 'A6', issued: { 'date-parts': [[2018]] },
  }] } }),
} as unknown as Http;
const journalContext: VerifyContext = { http: journal, sources: ['crossref'], checkRetractions: false };
assert.equal((await verifyReference('Bae J., 2018, ApJ, 859, A6', journalContext)).verdict, 'verified_minor');
assert.equal((await verifyReference('Bae J., 2018, ApJ, 859, L6', journalContext)).verdict, 'unverifiable');
const numpyRecord = {
  title: ['Array programming with NumPy'], DOI: '10.1038/s41586-020-2649-2',
  author: [{ family: 'Harris', given: 'Charles R.' }, { family: 'Millman', given: 'K. Jarrod' }, { family: 'van der Walt', given: 'Stéfan J.' }],
  'container-title': ['Nature'], volume: '585', page: '357-362', issued: { 'date-parts': [[2020]] },
};
const numpyHttp = { get: async () => ({ message: numpyRecord }) } as unknown as Http;
const numpyContext: VerifyContext = { ...journalContext, http: numpyHttp };
assert.equal((await verifyReference(untitledAas, numpyContext)).verdict, 'verified_minor');
assert.equal((await verifyReference(untitledAas.replace('585, 357', '586, 229'), numpyContext)).verdict, 'id_mismatch');
const titlelessQueries: string[] = [];
const retractingRecord = { ...numpyRecord, 'updated-by': [{ type: 'retraction', DOI: '10.1000/local-notice' }] };
const titlelessHttp = { get: async (url: string) => {
  titlelessQueries.push(url);
  return url.includes('/works/') ? { message: retractingRecord } : { message: { items: [] } };
} } as unknown as Http;
const titlelessRetraction = await verifyReference(untitledAas, { http: titlelessHttp });
assert.equal(titlelessRetraction.verdict, 'retracted');
assert.equal(titlelessRetraction.match?.doi, numpyRecord.DOI);
assert.ok(titlelessQueries.every((url) => new URL(url).hostname === 'api.crossref.org'));

const editedProceedings = parseReference('4. Bertschinger, D., Hertrich, C., Jungeblut, P., Miltzow, T., Weber, S.: Training Fully Connected Neural Networks is ∃R-Complete. In: Oh, A., Naumann, T. (eds.) Advances in Neural Information Processing Systems 36 (2023), https://proceedings.neurips.cc/paper/ 71c31ebf577ffdad5f4a74156daad518-Abstract.html');
assert.deepEqual(editedProceedings.authors.map((a) => a.family), ['Bertschinger', 'Hertrich', 'Jungeblut', 'Miltzow', 'Weber']);
assert.equal(editedProceedings.title, 'Training Fully Connected Neural Networks is ∃R-Complete');
assert.equal(editedProceedings.urls[0], 'https://proceedings.neurips.cc/paper/71c31ebf577ffdad5f4a74156daad518-Abstract.html');
const truncatedAuthors = parseReference('[6] J. O. Burns, G. Hallinan, J. Lux, et al., NASA probe study report: Farside Array for Radio Science Investigations of the Dark ages and Exoplanets (FARSIDE) (2019), arXiv:1911.08649.');
assert.deepEqual(truncatedAuthors.authors.map((a) => a.family), ['Burns', 'Hallinan', 'Lux']);
assert.equal(truncatedAuthors.etAl, true);
const alphabetic = parseReference('[Liv72] Alexander N. Livšic, Cohomology of dynamical systems, Izv. Akad. Nauk SSSR Ser. Mat. 36 (1972), 1296–1320. MR 334287');
assert.equal(alphabetic.title, 'Cohomology of dynamical systems');
assert.equal(alphabetic.authors[0]?.family, 'Livšic');

const identifiers = parseReference('Bzdak A, 2013. https://doi.org/10. 1103/PhysRevC.87.014901 arXiv:1203.4529.');
assert.deepEqual(identifiers.dois, ['10.1103/physrevc.87.014901']);
assert.deepEqual(identifiers.arxivIds, ['1203.4529']);
const titledPreprint = parseReference('Leon Hale, Marie Dubois, Mina Park, Joseph Wang, and Roland Miller. 2026. Streaming interventions: Can language models correct mistakes as they occur? arXiv:2606.09547.');
assert.equal(titledPreprint.title, 'Streaming interventions: Can language models correct mistakes as they occur?');
assert.equal(titledPreprint.titleOmitted, undefined);
const spacedOldArxiv = parseReference('[Sch09] Olivier Schiffmann. Lectures on Hall Algebras. Oct. 2009. doi: 10 . 48550 / arXiv . math / 0611617. arXiv: math / 0611617.');
assert.deepEqual([spacedOldArxiv.authors[0]?.family, spacedOldArxiv.title, spacedOldArxiv.arxivIds[0]], ['Schiffmann', 'Lectures on Hall Algebras', 'math/0611617']);
const keyedAuthor = parseReference('[Kap96] M. M. Kapranov. Eisenstein Series and Quantum Affine Algebras. Nov. 1996. doi: 10.48550/arXiv.alggeom/ 9604018. arXiv: alg-geom/9604018.');
assert.deepEqual([keyedAuthor.authors.map((a) => a.family), keyedAuthor.title], [['Kapranov'], 'Eisenstein Series and Quantum Affine Algebras']);
const parenLabel = parseReference('3) Y. Nakatani, H. Aratani, T. Mori, and A. Sekiyama, Phys. Rev. B 97, 115160 (2018).');
assert.deepEqual([parenLabel.authors[0]?.family, parenLabel.venue, parenLabel.volume, parenLabel.pages], ['Nakatani', 'Phys. Rev. B', '97', '115160']);
const yearNotIssue = parseReference('[12] J. Schmidhuber, Deep learning in neural networks: An overview, Neural Networks 61, 85 (2015).');
assert.deepEqual([yearNotIssue.venue, yearNotIssue.volume, yearNotIssue.issue, yearNotIssue.pages], ['Neural Networks', '61', undefined, '85']);
const volumeDotIssue = parseReference('[7] D. Kazhdan. Some title of a paper. Inventiones mathematicae 147.1 (Jan. 2002), pp. 1-30.');
assert.deepEqual([volumeDotIssue.venue, volumeDotIssue.volume, volumeDotIssue.issue], ['Inventiones mathematicae', '147', '1']);
const spacedMd = parseReference('38. Matin MM, Matin P, Rahman M d R, Ben Hadda T, Almalki FA, Mahmud S. Triazoles and their derivatives: Chemistry, synthesis, and therapeutic applications. Front Mol Biosci. 2022;9:864286.');
assert.equal(spacedMd.authors.length, 6);
const sentenceEtAl = parseReference('[2] A. Vaswani, N. Shazeer, N. Parmar, et al. Attention is all you need. In NeurIPS, 2017.');
assert.deepEqual([sentenceEtAl.title, sentenceEtAl.venue, sentenceEtAl.etAl], ['Attention is all you need', 'NeurIPS', true]);
const fullNames = parseReference('Earl K. Miller and Jonathan D. Cohen. An integrative theory of prefrontal cortex function. Annual Review of Neuroscience, 24:167-202, 2001.');
assert.deepEqual([fullNames.authors.map((a) => a.family), fullNames.title], [['Miller', 'Cohen'], 'An integrative theory of prefrontal cortex function']);
assert.equal(parseReference('Anderson JR. Acquisition of cognitive skill. Psychol Rev. 1982;89(4):369-406.').authors[0]?.family, 'Anderson');
const accessed = parseReference('[75] Hersbach H, Bell B. ERA5 hourly data on single levels from 1940 to present. Copernicus Climate Change Service, 2023, doi:10.24381/cds.adbb2d47, accessed 19 October 2026.');
assert.equal(accessed.year, 2023);
assert.equal(parseReference('[Kha19] Adeel A. Khan. Virtual Fundamental Classes of Derived Stacks I. Sept. 2019. arXiv: 1909.01332 [math].').title, 'Virtual Fundamental Classes of Derived Stacks I');
// Field-sample regressions against older frozen parsers (alphabetic keys with full names, full-name Vancouver lookalike, "spp.")
const alphaFull = parseReference('[BCMV14] Aditya Bhaskara, Moses Charikar, Ankur Moitra, and Aravindan Vijayaraghavan. Smoothed analysis of tensor decompositions. In Proceedings of the 46th Annual ACM Symposium on Theory of Computing, pages 594-603, 2014.');
assert.deepEqual([alphaFull.authors.length, alphaFull.title], [4, 'Smoothed analysis of tensor decompositions']);
const alphaComma = parseReference('[AS87] Toshiaki Adachi and Toshikazu Sunada, Twisted Perron-Frobenius theorem and Lfunctions, J. Funct. Anal. 71 (1987), no. 1, 1-46. MR 879699');
assert.deepEqual([alphaComma.authors.length, alphaComma.title, alphaComma.volume], [2, 'Twisted Perron-Frobenius theorem and Lfunctions', '71']);
const middleInitials = parseReference('[17] Jenny C. A. Read, Andrew J. Parker, and Bruce G. Cumming. A simple model accounts for the response of disparity-tuned v1 neurons to anticorrelated images. Visual Neuroscience, 19(6): 735-753, 2002.');
assert.deepEqual([middleInitials.authors.map((a) => a.family), middleInitials.venue], [['Read', 'Parker', 'Cumming'], 'Visual Neuroscience']);
assert.equal(parseReference('21. Burri C, Schumann O, Schumann C, Gern L. Are Apodemus spp. mice and Myodes glareolus reservoirs for Borrelia miyamotoi? Ticks Tick-Borne Dis. 2014;5:245-51.').title, 'Are Apodemus spp. mice and Myodes glareolus reservoirs for Borrelia miyamotoi?');
// compound citing sentences split into separate assertions; one noun phrase with "and" does not
assert.deepEqual(claimParts('Exercise reduced systolic blood pressure by 5 mmHg, while diastolic pressure was unchanged in older adults.'), ['Exercise reduced systolic blood pressure by 5 mmHg.', 'Diastolic pressure was unchanged in older adults.']);
assert.deepEqual(claimParts('Transformers outperform recurrent networks on translation; they also train faster on modern hardware.').length, 2);
assert.deepEqual(claimParts('The effect of exercise on blood pressure and the effect of diet on weight in older adults.'), []);
assert.deepEqual(claimParts('Prior work studied this and it failed.'), []);
assert.deepEqual(claimParts('In mice, the drug reduces tumor growth and improves survival over ten weeks.'), ['In mice, the drug reduces tumor growth.', 'In mice, the drug improves survival over ten weeks.']);
assert.deepEqual(claimParts('Secukinumab, ixekizumab and brodalumab, as inhibitors of IL-17 and its receptor, have been shown to be effective in psoriasis.'), []);
assert.deepEqual(claimParts('Aspirin reduces headaches and seizures in children with migraine.'), []);
assert.deepEqual(claimParts('Instances of diabetes have increased and it is expected that there will be over 472 million people with diabetes by 2030.'), []);
{
  const s = 'For example, semantic entropy has been proposed to quantify aleatoric uncertainty by clustering generated outputs into semantic equivalence classes [1], while mutual information computed via iterative prompting has been used to lower-bound certain forms of epistemic uncertainty [2].';
  const parts = claimParts(s.replace(/ \[\d\]/g, ''));
  assert.equal(parts.length, 2);
  const at = (m: string, t = s) => ({ at: t.indexOf(m), len: m.length });
  assert.deepEqual(partsForMarker(parts, s, [at('[2]')], [at('[1]')]), [{ text: parts[1], shared: false }]);
  assert.deepEqual(partsForMarker(parts, s, [at('[1]')], [at('[2]')]), [{ text: parts[0], shared: false }]);
  assert.equal(partsForMarker(parts, s, [at('[1]')], []).length, 2);
  const n = 'Smith et al. (2020) showed that exercise lowers blood pressure, while Jones (2021) found that diet reduces weight.';
  const np = claimParts(n.replace(/ \(\d{4}\)/g, ''));
  assert.equal(np.length, 2);
  assert.deepEqual(partsForMarker(np, n, [at('Jones (2021)', n)], [at('Smith et al. (2020)', n)]).map((x) => x.text), [np[1]]);
  // a marker repeated in one sentence: the exact offset, not the first occurrence, decides
  const r = 'Exercise reduced systolic blood pressure by 5 mmHg [1], while diastolic pressure was unchanged in older adults [2], as reviewed previously [1].';
  const rp = claimParts(normalizeClaim(r));
  assert.equal(rp.length, 2);
  const first = { at: r.indexOf('[1]'), len: 3 }, last = { at: r.lastIndexOf('[1]'), len: 3 };
  assert.deepEqual(partsForMarker(rp, r, [first, last], [at('[2]', r)]).map((x) => x.text), [rp[0]]);
  assert.deepEqual(partsForMarker(rp, r, [at('[2]', r)], [first, last]).map((x) => x.text), [rp[1]]);
}
{
  const ref = { parsed: parseReference('Yasin Abbasi Yadkori, Ilja Kuzborskij, András György, and Csaba Szepesvári. To believe or not to believe your llm. arXiv:2406.02543, 2024.') } as RefResult;
  // a printed identifier no index has checked makes the file likely, not confirmed
  assert.equal(sourceIdentity('arXiv:2406.02543v3 [cs.LG] 17 Jul 2024 Some other heading', ref).status, 'likely');
  const verified = { ...ref, verdict: 'verified', checks: [{ field: 'title', status: 'match' }], match: { title: 'To believe or not to believe your LLM', arxivId: '2406.02543', authors: [{ family: 'Abbasi Yadkori' }] } } as unknown as RefResult;
  assert.equal(sourceIdentity('arXiv:2406.02543v3 [cs.LG] 17 Jul 2024 Some other heading', verified).status, 'confirmed');
  assert.equal(sourceIdentity('To Believe or Not to Believe Your LLM Yasin Abbasi Yadkori, Ilja Kuzborskij Google DeepMind', ref).status, 'confirmed');
  assert.equal(sourceIdentity('Attention Is All You Need Ashish Vaswani Google Brain', ref).status, 'unconfirmed');
}
{
  // the printed DOI resolves to a different work: a PDF showing it is that other work, never the cited one
  const parsed = parseReference('Gaitsgory, D. A "strange" functional equation for Eisenstein series and miraculous duality on the moduli stack of bundles. Ann. Sci. ENS 50.5 (2017). doi: 10.24033/asens.2641');
  assert.ok(parsed.dois.includes('10.24033/asens.2641'));
  const intended = { title: 'A "strange" functional equation for Eisenstein series and miraculous duality on the moduli stack of bundles', doi: '10.24033/asens.2341', authors: [{ family: 'Gaitsgory' }], year: 2017 };
  const titleMatched = { parsed, verdict: 'id_mismatch', checks: [{ field: 'title', status: 'match' }, { field: 'identifier', status: 'mismatch' }], match: intended } as unknown as RefResult;
  const other = 'Annales scientifiques de l ENS doi:10.24033/asens.2641 Algebraization techniques and rigid-analytic Artin-Grothendieck vanishing';
  const wrong = sourceIdentity(other, titleMatched);
  assert.equal(wrong.status, 'unconfirmed');
  assert.match(wrong.conflict ?? '', /asens\.2641/);
  assert.equal(sourceIdentity('doi:10.24033/asens.2341 A strange functional equation for Eisenstein series D. Gaitsgory', titleMatched).status, 'confirmed');
  // the record found through the wrong DOI (title does not match) is not the cited work either
  const resolvedOnly = { parsed, verdict: 'id_mismatch', checks: [{ field: 'title', status: 'mismatch' }], match: { title: 'Algebraization techniques and rigid-analytic Artin-Grothendieck vanishing', doi: '10.24033/asens.2641', authors: [{ family: 'Other' }] } } as unknown as RefResult;
  assert.equal(sourceIdentity(other, resolvedOnly).status, 'unconfirmed');
}
{
  // joint support is part-wise: each part needs one work that supports it alone, and the parts need different works
  const r = (ref: number, label: 'supported' | 'unclear' | 'review', support: number) => ({ ref, label, support });
  const complementary = jointFromParts([{ text: 'A reduces X.', results: [r(3, 'supported', 0.9), r(4, 'unclear', 0.3)] }, { text: 'B raises Y.', results: [r(3, 'unclear', 0.2), r(4, 'supported', 0.8)] }]);
  assert.equal(complementary.label, 'supported');
  assert.deepEqual(complementary.parts.map((x) => x.ref), [3, 4]);
  // one part that no single work supports keeps the sentence unclear, whatever the pooled text might say
  assert.equal(jointFromParts([{ text: 'A reduces X in mice.', results: [r(3, 'supported', 0.9)] }, { text: 'A reduces X in patients.', results: [r(3, 'unclear', 0.4), r(4, 'unclear', 0.45)] }]).label, 'unclear');
  // every part supported by the same work is that work's finding, not joint support
  assert.equal(jointFromParts([{ text: 'A.', results: [r(3, 'supported', 0.9), r(4, 'unclear', 0.1)] }, { text: 'B.', results: [r(3, 'supported', 0.8), r(4, 'unclear', 0.1)] }]).label, 'unclear');
  assert.equal(jointFromParts([{ text: 'A.', results: [r(3, 'supported', 0.9)] }]).label, 'unclear');
}
{
  // superscript citations (AIP/ACS/Nature style): read only when the body has no other citations and they form a sequence
  const L = (text: string, y: number, extra: Partial<Line> = {}): Line => ({ text, page: 2, x: 50, y, w: 400, size: 10, ...extra });
  const body = ['Crowding alters chemical equilibria and transport.⟦1–3⟧ Models need many reaction channels.⟦4,5⟧',
    'Lattice models represent diffusion as hops between neighbouring subvolumes.⟦6⟧ Occupancy changes equilibria.⟦7⟧',
    'Whole-cell models include ribosomes explicitly.⟦8⟧ Their energy scales as r².'];
  const refs = Array.from({ length: 8 }, (_, k) => L(`${k + 1}A. Author${k}, B. Writer, J. Chem. Phys. ${100 + k}, ${k + 1}0${k} (201${k}).`, 400 + 12 * k, { size: 8 }));
  const lines = [...body.map((t, k) => L(t.replace(/⟦[^⟧]*⟧/g, (m) => m.slice(1, -1).replace(/,/g, '')), 100 + 12 * k, { supText: t })), L('REFERENCES', 380, { bold: true }), ...refs];
  const d = buildDoc(lines, new Map([[2, 600]]));
  assert.equal(d.references.length, 8);
  assert.deepEqual(d.citances.find((c) => c.marker === '[1–3]')?.refIndices, [0, 1, 2]);
  assert.ok(!d.citances.some((c) => /r²|r2/.test(c.marker)));
  assert.equal(d.citances.length, 5);
}
{
  // REVTeX prints a bare identifier last; a DOI suffix that looks like one is not an identifier
  assert.deepEqual(parseReference('[55] M. T. Jarema, M. Tajik, and T. Haas (2025), 2510.13783.').arxivIds, ['2510.13783']);
  assert.deepEqual(parseReference('Costigan, G., et al. 2012, MNRAS, 427, 1344, doi: 10.1111/j.1365-2966.2012.22008.x').arxivIds, []);
}
console.log(JSON.stringify({ passed: true, claimPartAssertions: 15, sourceIdentityAssertions: 8, jointSupportAssertions: 5, superscriptCitationAssertions: 4, liveSmokeParsingAssertions: 5, fieldSampleParsingAssertions: 4, fuzzyEquivalenceCases: examples.length + 4, structuralYearDateAssertions: 8, venueAssertions: 3, titlelessDecisions: 7, titlelessParsingAssertions: 4, parsedAuthorshipAssertions: 7, adjacentIdentifierAssertions: 2, titledPreprintAssertions: 2, roundSevenParsingAssertions: 6, bareArxivAssertions: 2, networkRequests: 0 }));

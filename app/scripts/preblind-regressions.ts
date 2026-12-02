/** Bounded pre-audit fixes: compare exact-span optimization with the frozen fuzzy routine and preserve venue mismatches. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fuzzyFind, ratio, tokens } from '../src/core/text';
import { parseReference } from '../src/core/parse';
import type { Http } from '../src/core/http';
import { venueGeneralCheck, verifyReference, type VerifyContext } from '../src/core/verify';
import type { WorkRecord } from '../src/core/types';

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
console.log(JSON.stringify({ passed: true, fuzzyEquivalenceCases: examples.length + 4, structuralYearDateAssertions: 8, venueAssertions: 3, titlelessDecisions: 7, titlelessParsingAssertions: 4, parsedAuthorshipAssertions: 7, adjacentIdentifierAssertions: 2, titledPreprintAssertions: 2, networkRequests: 0 }));

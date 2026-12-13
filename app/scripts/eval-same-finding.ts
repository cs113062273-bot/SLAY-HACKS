/**
 * Does the trail's same-finding test tell a credited work that states the claim's finding from one on the same topic
 * that reports a different finding? Citation-Integrity claims that experts marked ACCURATE against one cited abstract,
 * with the evidence sentences they chose, are the "same finding" pairs. Each claim is then changed by a fixed rule so
 * that the topic and nearly all words stay but the finding differs, and both tests are asked again:
 *   direction   the first effect verb reversed (reduced → increased, …)
 *   population  the first population swapped (patients/adults → children, men ↔ women, mice/rats → children)
 *   causal      "associated with" → "caused"
 *   number      the first percentage doubled
 * "words" is the wording test alone (statesSameFinding); "shared" adds the study-result alignment (sameFinding).
 * The rules were written before the first run and were not changed after it.
 * Usage: npx tsx scripts/eval-same-finding.ts
 */
import { readFileSync } from 'node:fs';
import { sameFinding, statesSameFinding } from '../src/core/trail';

const CI = '../data/Citation-Integrity/Data/multivers-format';
const corpus = new Map<number, string[]>();
for (const l of readFileSync(`${CI}/corpus.jsonl`, 'utf8').trim().split('\n')) { const j = JSON.parse(l); corpus.set(j.doc_id, j.abstract); }

const FLIP: Record<string, string> = {
  reduces: 'increases', reduced: 'increased', reduce: 'increase', decreases: 'increases', decreased: 'increased', decrease: 'increase',
  increases: 'decreases', increased: 'decreased', increase: 'decrease', lowers: 'raises', lowered: 'raised', improves: 'worsens',
  improved: 'worsened', higher: 'lower', lower: 'higher', inhibits: 'promotes', inhibited: 'promoted', promotes: 'inhibits',
  promoted: 'inhibited', suppresses: 'enhances', suppressed: 'enhanced', enhances: 'suppresses', enhanced: 'suppressed',
};
const POP: Record<string, string> = { patients: 'children', adults: 'children', participants: 'children', men: 'women', women: 'men', mice: 'children', rats: 'children' };
const variants: Record<string, (c: string) => string | undefined> = {
  direction: (c) => {
    const m = c.match(new RegExp(`\\b(${Object.keys(FLIP).join('|')})\\b`, 'i'));
    return m ? c.slice(0, m.index) + FLIP[m[1].toLowerCase()] + c.slice(m.index! + m[1].length) : undefined;
  },
  population: (c) => {
    const m = c.match(new RegExp(`\\b(in|among|for)\\s+((?:[\\p{L}-]+\\s+){0,3}?)(${Object.keys(POP).join('|')})\\b`, 'iu'));
    return m ? c.replace(m[0], `${m[1]} ${m[2]}${POP[m[3].toLowerCase()]}`) : undefined;
  },
  causal: (c) => (/\b(?:is|are|was|were) (?:significantly |positively |inversely )?associated with\b/i.test(c) ? c.replace(/\b(?:is|are|was|were) (?:significantly |positively |inversely )?associated with\b/i, 'caused') : undefined),
  number: (c) => {
    const m = c.match(/\b(\d+(?:\.\d+)?)\s*%/);
    return m ? c.replace(m[0], `${+(Number(m[1]) * 2).toFixed(1)}%`) : undefined;
  },
};

const tally: Record<string, { n: number; words: number; shared: number }> = {};
let group = '';
const add = (name: string, words: boolean, shared: boolean) => {
  const k = `${group} ${name}`;
  const t = (tally[k] ??= { n: 0, words: 0, shared: 0 });
  t.n++; if (words) t.words++; if (shared) t.shared++;
};
const examples: string[] = [];
// dev and train are used to develop the parser; test is reported apart and was not inspected case by case
for (const split of ['dev', 'train', 'test']) {
  group = split === 'test' ? 'test' : 'dev+train';
  for (const l of readFileSync(`${CI}/claims-${split}.jsonl`, 'utf8').trim().split('\n')) {
    const r = JSON.parse(l);
    const claim = r.claim.replace(/\s*\[?<\|(?:multi_)?cit\|>\]?/g, '').replace(/\s+([.,;:])/g, '$1').trim();
    for (const [doc, ev] of Object.entries(r.evidence as Record<string, { sentences: number[]; label: string }[]>)) {
      const abs = corpus.get(Number(doc));
      if (!abs || !ev.length || ev.some((e) => e.label !== 'ACCURATE')) continue;
      const passages = [...new Set(ev.flatMap((e) => e.sentences))].map((k) => abs[k]).filter(Boolean);
      if (!passages.length) continue;
      const words = statesSameFinding(claim, passages);
      add('original', words, sameFinding(claim, passages, abs).same);
      // a variant is informative only where the wording test accepted the original
      if (!words) continue;
      for (const [name, change] of Object.entries(variants)) {
        const v = change(claim);
        if (!v || v === claim) continue;
        const w = statesSameFinding(v, passages);
        const s = sameFinding(v, passages, abs);
        add(name, w, s.same);
        if (w && !s.same && examples.length < 12) examples.push(`${name}: ${v}\n    caught by: ${s.facets.filter((f) => f.status !== 'match').map((f) => `${f.dimension} ${f.status}`).join(', ')}`);
      }
    }
  }
}
console.log('pairs and variants: how many each test still calls "the same finding"');
for (const [k, t] of Object.entries(tally).sort(([a], [b]) => a.localeCompare(b))) console.log(`${k.padEnd(22)} n=${String(t.n).padStart(4)}  words ${t.words} (${(100 * t.words / t.n).toFixed(0)}%)  shared ${t.shared} (${(100 * t.shared / t.n).toFixed(0)}%)`);
console.log('\nexamples the wording test accepted and the shared alignment rejected:');
for (const e of examples) console.log(' ', e);

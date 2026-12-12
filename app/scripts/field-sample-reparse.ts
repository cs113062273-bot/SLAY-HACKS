// Re-parse the raw strings of a frozen field sample with the current parser and
// print the fields next to the manual judgement. Development aid on spent data.
import { readFileSync } from 'node:fs';
import { parseReference } from '../src/core/parse';

const set = process.argv[2] ?? '7';
const field = process.argv[3] ?? 'venue';
const dir = `../data/blind${set}`;
const samples = JSON.parse(readFileSync(`${dir}/field_sample.json`, 'utf8')) as any[];
const reviews = JSON.parse(readFileSync(`${dir}/reviews.json`, 'utf8')).fields as Record<string, any>;
const showAll = process.argv.includes('--all');
for (const s of samples) {
  const key = `${s.file}#${s.n}`;
  const judged = reviews[key]?.correct?.[field];
  if (!showAll && judged !== false) continue;
  const p = parseReference(s.parsed.raw);
  console.log(`${key} judged=${judged}`);
  console.log(`  RAW   ${s.parsed.raw.slice(0, 220)}`);
  console.log(`  old   venue=${JSON.stringify(s.parsed.venue)} title=${JSON.stringify((s.parsed.title ?? '').slice(0, 70))}`);
  console.log(`  new   venue=${JSON.stringify(p.venue)} vol=${p.volume ?? ''} pages=${p.pages ?? ''} title=${JSON.stringify((p.title ?? '').slice(0, 70))} authors=${p.authors.map((a) => a.family).join('|')}`);
}

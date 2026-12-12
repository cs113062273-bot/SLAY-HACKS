// Compare current parser output against the frozen parse on every field-sample entry
// judged correct, and list the ones whose title, venue or first author changed.
import { readFileSync } from 'node:fs';
import { parseReference } from '../src/core/parse';
const set = process.argv[2] ?? '7';
const dir = `../data/blind${set}`;
const samples = JSON.parse(readFileSync(`${dir}/field_sample.json`, 'utf8')) as any[];
const reviews = JSON.parse(readFileSync(`${dir}/reviews.json`, 'utf8')).fields as Record<string, any>;
const norm = (s?: string) => (s ?? '').replace(/\s+/g, ' ').trim();
for (const s of samples) {
  const key = `${s.file}#${s.n}`;
  const c = reviews[key]?.correct ?? {};
  const p = parseReference(s.parsed.raw);
  const o = s.parsed;
  const out: string[] = [];
  if (c.venue === true && norm(o.venue) !== norm(p.venue)) out.push(`venue ${JSON.stringify(o.venue)} -> ${JSON.stringify(p.venue)}`);
  if (c.title === true && norm(o.title) !== norm(p.title)) out.push(`title ${JSON.stringify(o.title)} -> ${JSON.stringify(p.title)}`);
  if (c.authors === true && (o.authors?.[0]?.family ?? '') !== (p.authors[0]?.family ?? '')) out.push(`author ${o.authors?.[0]?.family} -> ${p.authors[0]?.family}`);
  if (c.authors === true && (o.authors?.length ?? 0) !== p.authors.length) out.push(`nauthors ${o.authors?.length} -> ${p.authors.length}`);
  if (out.length) console.log(key, '\n  ', s.parsed.raw.slice(0, 200), '\n  ', out.join('\n   '));
}

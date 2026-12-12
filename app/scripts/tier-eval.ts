/**
 * Development check of alert tiers on spent data: re-verify every manually reviewed flag of the frozen PDF audits
 * (data/reviewed-flags.jsonl, rounds 3-7) with the current core and cross-tabulate the alert tier against the human
 * judgement. Use with VERACITE_REPLAY=<cache paths> so that lookups come from recorded responses.
 *   npx tsx scripts/tier-eval.ts [--show possible|confirmed|real]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Http } from '../src/core/http';
import { FLAGGED_VERDICTS, type RefResult } from '../src/core/types';
import { verifyReference } from '../src/core/verify';
import { makeCache, replayMisses, replayRef } from './node-cache';

const root = fileURLToPath(new URL('../../data/', import.meta.url));
const rows = readFileSync(`${root}reviewed-flags.jsonl`, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const cache = makeCache(`${root}cache/http.json`);
const replay = !!process.env.VERACITE_REPLAY;
const http = new Http({ cache, maxRetries: replay ? 0 : 6 });
const show = process.argv.includes('--show') ? process.argv[process.argv.indexOf('--show') + 1] : undefined;

const results: RefResult[] = new Array(rows.length);
let next = 0;
async function worker() {
  while (next < rows.length) {
    const i = next++;
    results[i] = await replayRef.run(i, () => verifyReference(rows[i].result.parsed.raw, { http }, i));
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
if (!replay) cache.flush();

const table: Record<string, Record<string, number>> = {};
const out: unknown[] = [];
rows.forEach((row, i) => {
  const r = results[i];
  const flagged = FLAGGED_VERDICTS.includes(r.verdict);
  const tier = flagged ? r.alert?.tier ?? '?' : r.verdict === 'unchecked' ? 'now unchecked' : 'no longer flagged';
  (table[row.judgement || 'unjudged'] ??= {})[tier] = (table[row.judgement || 'unjudged']?.[tier] ?? 0) + 1;
  out.push({ key: row.key, judgement: row.judgement, verdict: r.verdict, tier, basis: r.alert?.basis, issues: r.issues, misses: replayMisses.get(i)?.length ?? 0 });
  if (show && flagged && (tier === show || (show === 'real' && row.judgement === 'real') || (show === 'false-confirmed' && tier === 'confirmed' && row.judgement !== 'real')))
    console.log(`${row.judgement.padEnd(9)} ${tier.padEnd(11)} ${row.key}\n   ${row.result.parsed.raw.slice(0, 180)}\n   ! ${r.issues.join(' | ').slice(0, 220)}\n   = ${r.alert?.basis ?? ''}\n   review: ${row.review.slice(0, 160)}`);
});
const tiers = ['confirmed', 'possible', 'not_located', 'no longer flagged', 'now unchecked'];
console.log(`\njudgement   ${tiers.map((t) => t.padStart(18)).join('')}`);
for (const [j, t] of Object.entries(table)) console.log(`${j.padEnd(11)} ${tiers.map((x) => String(t[x] ?? 0).padStart(18)).join('')}`);
writeFileSync(`${root}reviewed-flags-tiers.json`, JSON.stringify(out, null, 1));

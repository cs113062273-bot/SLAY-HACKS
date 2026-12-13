/**
 * Adds recorded responses to an existing sample snapshot without rebuilding it: verification of the given references
 * (by index), their claim sources fetched as claims.ts does, and the credited works a citation trail reads.
 * Usage: npx tsx scripts/seed-add.ts <sample-name> <ref-index,...> [credited-doi,...]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildDocFromText } from '../src/core/doc';
import { Http, type Cache } from '../src/core/http';
import { europePmcByDoi, europePmcXml } from '../src/core/sources';
import { verifyReference } from '../src/core/verify';
import { FileCache } from './node-cache';

const [name, refs, credited = ''] = process.argv.slice(2);
const base = new FileCache(fileURLToPath(new URL('../../data/cache/http.json', import.meta.url)));
const used: Record<string, unknown> = {};
const rec: Cache = {
  async get(k) { const v = await base.get(k); if (v !== undefined) used[k] = v; return v; },
  async set(k, v) { used[k] = v; await base.set(k, v); },
};
const http = new Http({ cache: rec, maxRetries: 6 });
const doc = buildDocFromText(readFileSync(`public/samples/${name}.txt`, 'utf8'));
for (const i of refs.split(',').map(Number)) {
  const r = await verifyReference(doc.references[i], { http }, i);
  console.log(i + 1, r.verdict, r.match?.doi);
  if (!r.match?.doi) continue;
  const epmc = await europePmcByDoi(http, r.match.doi);
  if (epmc?.pmcid && epmc.isOA) console.log('  full text', epmc.pmcid, !!(await europePmcXml(http, epmc.pmcid)));
}
for (const doi of credited.split(',').filter(Boolean)) console.log('credited', doi, !!(await europePmcByDoi(http, doi))?.abstract);
const path = `public/samples/${name}.seed.json`;
const seed = JSON.parse(readFileSync(path, 'utf8'));
const before = Object.keys(seed).length;
Object.assign(seed, used);
writeFileSync(path, JSON.stringify(seed));
base.flush();
console.log('responses', before, '->', Object.keys(seed).length);
process.exit(0);

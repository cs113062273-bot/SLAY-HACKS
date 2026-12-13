/** Re-score a finished trail run with the current same-finding rule, on the stored passages only (approximation). */
import { readFileSync } from 'node:fs';
import { sameFinding, trailOutcome } from '../src/core/trail';
for (const file of process.argv.slice(2)) {
  const rows = JSON.parse(readFileSync(file, 'utf8'));
  const before: Record<string, number> = {}, after: Record<string, number> = {};
  for (const r of rows.filter((x: any) => x.relayCandidate)) {
    const was = r.outcome;
    const origins = r.origins.map((o: any) => ({ ...o, ...(o.status === 'done' ? sameFinding(r.claim, o.evidence) : {}) }));
    const now = trailOutcome(r.label === 'supported', origins);
    if (was === 'origin-supports' || was === 'recovered' || now === 'origin-supports' || now === 'recovered') {
      const k = `${r.gold} ${was}`; before[k] = (before[k] ?? 0) + 1;
      const k2 = `${r.gold} ${now}`; after[k2] = (after[k2] ?? 0) + 1;
      if (was !== now) console.log(`${r.id} ${r.gold}: ${was} -> ${now} | ${r.claim.slice(0, 90)} | ${origins.filter((o: any) => o.facets).map((o: any) => o.facets.filter((f: any) => f.status !== 'match').map((f: any) => f.dimension + ' ' + f.status).join(',')).join(' / ')}`);
    }
  }
  console.log(file, '\n before', before, '\n after ', after);
}

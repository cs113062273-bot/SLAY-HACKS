/**
 * Claim repair on natural journal citations (Zhang & Abernethy workbook, 250 expert-labelled pairs, abstract evidence).
 * Runs the product's check (retrieval, verifier, effect checks) and, as the app does, attempts a repair when the claim is
 * not Supported or the alignment finds a blocking departure. Reports where repairs are offered by gold label.
 * Usage: npx tsx scripts/eval-repair.ts <natural.json> <out.json>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AutoModelForSequenceClassification, AutoTokenizer, env, pipeline } from '@huggingface/transformers';
import { splitSentences } from '../src/core/doc';
import { MODELS } from '../src/engine/models';
import { chooseEvidence, rankSentences } from '../src/engine/rank';
import { assessClaim } from '../src/engine/claimConfig';
import { alignClaim } from '../src/core/claimRepair';
import { needsRepair, searchRepair } from '../src/engine/repair';

env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = resolve('public/models') + '/';
const embedder: any = await pipeline('feature-extraction', MODELS.embedder.id, { dtype: 'q8' } as any);
const tok: any = await AutoTokenizer.from_pretrained(MODELS.verifier.id);
const verifier: any = await AutoModelForSequenceClassification.from_pretrained(MODELS.verifier.id, { dtype: 'q4' } as any);
const embed = async (texts: string[], query: boolean) => (await embedder(texts.map((t) => (query ? MODELS.embedder.queryPrefix : MODELS.embedder.passagePrefix) + t), { pooling: MODELS.embedder.pooling, normalize: true })).tolist() as number[][];
const softmax = (row: number[]) => { const mx = Math.max(...row); const ex = row.map((v) => Math.exp(v - mx)); const s = ex.reduce((a, b) => a + b, 0); return ex.map((v) => v / s); };
async function check(claim: string, sents: string[]) {
  const ranked = (await rankSentences(claim, sents, embed)).map(([, j]) => ({ text: sents[j], position: j }));
  const chosen = chooseEvidence((c, e) => tok.encode(c, { text_pair: e }).length, claim, ranked, MODELS.verifier.maxLen);
  if (!chosen) return undefined;
  const { logits } = await verifier(tok([claim], { text_pair: [chosen.evidence], padding: true, truncation: true, max_length: MODELS.verifier.maxLen }));
  const probs = softmax((logits.tolist() as number[][])[0]);
  const used = ranked.slice(0, chosen.count).map((p) => ({ text: p.text }));
  return { label: assessClaim(probs, 1, claim, used).label as string, support: probs[0], used };
}

const rows: { id: number; gold: string; claim: string; source: string }[] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const out = [];
for (const [n, r] of rows.entries()) {
  const sents = splitSentences(r.source.replace(/\s+/g, ' ')).filter((s) => s.length > 20);
  if (sents.length < 2) { out.push({ id: r.id, gold: r.gold, skipped: 'no abstract' }); continue; }
  const context = sents.map((text) => ({ text }));
  const c0 = await check(r.claim, sents);
  if (!c0) { out.push({ id: r.id, gold: r.gold, skipped: 'too long' }); continue; }
  const a = alignClaim(r.claim, c0.used, context);
  const attempt = needsRepair(c0.label, a);
  const rep = attempt ? await searchRepair(r.claim, c0.used, context, c0.support, (t) => check(t, sents)) : undefined;
  out.push({ id: r.id, gold: r.gold, claim: r.claim, label: c0.label, support: c0.support, facets: a.facets.filter((f) => f.status !== 'match'), attempt, repair: rep && { status: rep.status, text: rep.text, edits: rep.edits?.map((e) => e.dimension), after: rep.after, tried: rep.tried, reason: rep.reason } });
  if (n % 25 === 0) console.log(n);
}
writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
const by = (g: string) => out.filter((x: any) => x.gold === g && !x.skipped);
for (const g of ['supported', 'partial', 'unsupported']) {
  const xs: any[] = by(g);
  console.log(g, xs.length, 'attempted', xs.filter((x) => x.attempt).length, 'repaired', xs.filter((x) => x.repair?.status === 'repaired').length, 'blocking facets', xs.filter((x) => x.facets.some((f: any) => f.status !== 'unsupported' || f.dimension === 'Effect size')).length);
}

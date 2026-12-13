/**
 * Development probe: score claims against a source with the product's own retrieval and verifier (Node, CPU).
 * Usage: npx tsx scripts/repair-probe.ts <input.json>
 *   input: [{ source: string (abstract text), claims: string[] }]
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AutoModelForSequenceClassification, AutoTokenizer, env, pipeline } from '@huggingface/transformers';
import { splitSentences } from '../src/core/doc';
import { MODELS } from '../src/engine/models';
import { chooseEvidence, rankSentences } from '../src/engine/rank';
import { assessClaim } from '../src/engine/claimConfig';
import { alignClaim, repairEdits } from '../src/core/claimRepair';
import { searchRepair } from '../src/engine/repair';

env.allowLocalModels = true;
env.allowRemoteModels = false;
env.localModelPath = resolve('public/models') + '/';
const embedder: any = await pipeline('feature-extraction', MODELS.embedder.id, { dtype: 'q8' } as any);
const tok: any = await AutoTokenizer.from_pretrained(MODELS.verifier.id);
const verifier: any = await AutoModelForSequenceClassification.from_pretrained(MODELS.verifier.id, { dtype: 'q4' } as any);
const embed = async (texts: string[], query: boolean) => {
  const out = await embedder(texts.map((t) => (query ? MODELS.embedder.queryPrefix : MODELS.embedder.passagePrefix) + t), { pooling: MODELS.embedder.pooling, normalize: true });
  return out.tolist() as number[][];
};
const softmax = (row: number[]) => {
  const mx = Math.max(...row);
  const ex = row.map((v) => Math.exp(v - mx));
  const s = ex.reduce((a, b) => a + b, 0);
  return ex.map((v) => v / s);
};
export async function score(claim: string, sents: string[], fixed?: { text: string; position: number }[]) {
  const ranked = fixed ?? (await rankSentences(claim, sents, embed)).map(([, j]) => ({ text: sents[j], position: j }));
  const chosen = chooseEvidence((c, e) => tok.encode(c, { text_pair: e }).length, claim, ranked, MODELS.verifier.maxLen);
  if (!chosen) return null;
  const enc = tok([claim], { text_pair: [chosen.evidence], padding: true, truncation: true, max_length: MODELS.verifier.maxLen });
  const { logits } = await verifier(enc);
  return { probs: softmax((logits.tolist() as number[][])[0]), ranked, count: chosen.count };
}

const items: { source: string; claims: string[] }[] = JSON.parse(readFileSync(process.argv[2], 'utf8'));
for (const it of items) {
  const sents = splitSentences(it.source.replace(/\s+/g, ' '));
  const context = sents.map((text) => ({ text }));
  for (const c of it.claims) {
    const r0 = await score(c, sents);
    const used = r0 ? r0.ranked.slice(0, r0.count).map((p) => ({ text: p.text })) : [];
    const label0 = r0 ? assessClaim(r0.probs, 1, c, used).label : 'too long';
    console.log(`\n${(r0 ? r0.probs[0] * 100 : 0).toFixed(0).padStart(3)} ${label0}  ${c}`);
    const a = alignClaim(c, used, context);
    for (const f of a.facets) console.log(`   ${f.dimension.padEnd(12)} ${f.status.padEnd(11)} ${f.claim}  →  ${f.source}`);
    if (process.argv[3] === 'align') continue;
    for (const e of repairEdits(c, a, context)) console.log(`   edit ${e.dimension}: “${c.slice(e.start, e.end)}” → “${e.text}”`);
    const rep = await searchRepair(c, used, context, r0?.probs[0] ?? 0, async (text) => {
      const r = await score(text, sents);
      if (!r) return undefined;
      const u = r.ranked.slice(0, r.count).map((p) => ({ text: p.text }));
      const { label } = assessClaim(r.probs, 1, text, u);
      console.log(`      ${(r.probs[0] * 100).toFixed(0).padStart(3)} ${label.padEnd(9)} ${text}`);
      return { label, support: r.probs[0], used: u };
    });
    console.log(`   => ${rep.status} ${rep.text ?? rep.reason} (${rep.tried} tried)`);
  }
}

/**
 * The browser's claim pipeline run in Node on fixed inputs, for parity with the Python harness (ml/browser_pipeline.py).
 * Same code (rank.ts, claimConfig.ts), same model files (public/models), transformers.js on onnxruntime-node.
 * Usage: npx tsx scripts/parity-node.ts <input.json> <output.json>
 *   input: [{ id, claim, sents }]; output: per item the BM25 candidates, the fused top 5, the passages read,
 *   the verifier's input token ids, probabilities, the model label and the final label.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { AutoModelForSequenceClassification, AutoTokenizer, env, pipeline } from '@huggingface/transformers';
import { bm25 } from '../src/core/bm25';
import { assessClaim, CLAIM_CONFIG } from '../src/engine/claimConfig';
import { MODELS } from '../src/engine/models';
import { chooseEvidence, rankSentences } from '../src/engine/rank';

const [input, output] = process.argv.slice(2);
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

const items: { id: string; claim: string; sents: string[] }[] = JSON.parse(readFileSync(input, 'utf8'));
const rows = [];
for (const [n, x] of items.entries()) {
  const bmAll = bm25(x.claim, x.sents);
  const cand = bmAll.map((s, j) => [s, j] as const).sort((a, b) => b[0] - a[0]).slice(0, CLAIM_CONFIG.prefilter).map(([, j]) => j);
  const order = await rankSentences(x.claim, x.sents, embed);
  const ranked = order.map(([, j]) => ({ text: x.sents[j], position: j }));
  const chosen = chooseEvidence((c, e) => tok.encode(c, { text_pair: e }).length, x.claim, ranked, MODELS.verifier.maxLen);
  let probs: number[] | null = null;
  let ids: number[] = [];
  let modelLabel = 'unclear';
  let label = 'unclear';
  if (chosen) {
    ids = tok.encode(x.claim, { text_pair: chosen.evidence });
    const enc = tok([x.claim], { text_pair: [chosen.evidence], padding: true, truncation: true, max_length: MODELS.verifier.maxLen });
    const { logits } = await verifier(enc);
    probs = softmax((logits.tolist() as number[][])[0]);
    const used = order.slice(0, chosen.count).map(([, j]) => ({ text: x.sents[j] }));
    ({ modelLabel, label } = assessClaim(probs, 1, x.claim, used) as { modelLabel: string; label: string });
  }
  rows.push({ id: x.id, cand, top: order.map(([, j]) => j), count: chosen?.count ?? 0, ids, probs, modelLabel, label });
  if (n % 50 === 0) console.log(n);
}
writeFileSync(output, JSON.stringify(rows));

import { useState } from 'react';
import { alignClaim, isBlocking, type SourceSentence } from '../core/claimRepair';
import { ambiguousEffect, mainClauseOppositeEffect } from '../core/claimProbe';
import { assessClaim } from '../engine/claimConfig';

// Hold the evidence fixed so the writer can isolate the effect of a wording change.
// This is a single statement check and never writes to the audit or the export plan.
async function check(text: string, excerpts: SourceSentence[]) {
  const { verifyPassages } = await import('../engine/mlClient');
  const ranked = excerpts.map(({ text }, position) => ({ text, position }));
  const { probs, count } = await verifyPassages(text, ranked);
  if (!probs || !count) return { reason: 'Shorten the statement and try again.' };
  const used = excerpts.slice(0, count);
  const { label } = assessClaim(probs, 1, text, used);
  const flags = alignClaim(text, used).facets.filter(isBlocking);
  const opposite = label === 'supported' && !flags.length && mainClauseOppositeEffect(text);
  if (opposite) {
    const other = await verifyPassages(opposite, ranked.slice(0, count));
    if (!other.probs || other.count !== count || ambiguousEffect(probs[0], other.probs[0])) {
      return { reason: 'The model could not distinguish the direction of the effect.' };
    }
  }
  return { count, flags, supported: label === 'supported' && flags.length === 0 };
}

export function Wording({ original, suggestion, excerpts }: {
  original: string; suggestion?: string; excerpts: SourceSentence[];
}) {
  const [text, setText] = useState(original);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Awaited<ReturnType<typeof check>>>();
  const edit = (value: string) => { setText(value); setResult(undefined); };
  const run = async () => {
    setBusy(true);
    try { setResult(await check(text.trim(), excerpts)); }
    catch { setResult({ reason: 'The local verifier could not complete this check.' }); }
    finally { setBusy(false); }
  };
  return <div className="wording">
    <textarea className="cite" rows={4} aria-label="Your wording" value={text} readOnly={busy}
      onChange={e => edit(e.target.value)} />
    <div className="wording-actions">
      <button className="btn primary" onClick={run} disabled={busy || !text.trim()}>{busy ? 'Checking…' : 'Check wording'}</button>
      {suggestion && <button className="linkbtn" disabled={busy} onClick={() => edit(suggestion)}>Try suggestion</button>}
      <button className="linkbtn" disabled={busy} onClick={() => edit(original)}>Reset</button>
    </div>
    <div role="status">
      {result && (result.reason ? <p>{result.reason}</p> :
        <div className={result.supported ? 'wording-ok' : 'wording-review'}>
          <strong>{result.supported ? 'Support found' : 'Needs review'}</strong>
          <span> · {result.count === 1 ? 'First passage checked' : 'First ' + result.count + ' passages checked'}</span>
          {result.flags?.map(f => <p key={f.dimension + f.claim}><b>{f.dimension}</b> · {f.claim} → {f.source}</p>)}
          {!result.supported && !result.flags?.length && <p>These passages give too little support for this wording.</p>}
        </div>)}
    </div>
    <small>Test one statement against the passages shown here. Your draft and exports stay unchanged.</small>
  </div>;
}

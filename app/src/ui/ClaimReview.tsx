import { useState, type ReactNode } from 'react';
import { applyToSentence, wordDiff, type Edit, type Facet, type SourceSentence } from '../core/claimRepair';
import { approveRepair, repairClaimNow, repairKey, useSession, type ClaimCheck } from '../engine/session';
import { claimIssue } from './issues';
import { TrailPane } from './TrailPane';

const STATUS: Record<Facet['status'], { label: string; tone: string }> = {
  match: { label: 'Matches', tone: 'ok' },
  conflict: { label: 'Contradicts', tone: 'bad' },
  overstated: { label: 'Overstated', tone: 'warn' },
  unsupported: { label: 'Not stated', tone: 'muted' },
};
const status = (f: Facet) => (f.status === 'unsupported' && f.dimension === 'Effect size' ? { label: 'Not in source', tone: 'warn' } : STATUS[f.status]);

/** the words of the claim a facet is about, for highlighting in the sentence */
function facetPhrase(f: Facet) {
  if (f.dimension === 'Certainty') return f.claim.replace(/ \(causal\)$/, '');
  if (f.dimension === 'Significance') return 'significantly';
  return f.claim;
}

/** Highlight phrases (first occurrence each) and the citation marker in a sentence. */
function marked(text: string, phrases: { text: string; cls: string }[], marker?: string): ReactNode[] {
  const spans: { start: number; end: number; cls: string }[] = [];
  const lower = text.toLowerCase();
  for (const p of phrases) {
    const k = p.text ? lower.indexOf(p.text.toLowerCase()) : -1;
    if (k >= 0 && !spans.some((s) => k < s.end && k + p.text.length > s.start)) spans.push({ start: k, end: k + p.text.length, cls: p.cls });
  }
  if (marker) {
    const k = text.indexOf(marker);
    if (k >= 0 && !spans.some((s) => k < s.end && k + marker.length > s.start)) spans.push({ start: k, end: k + marker.length, cls: 'marker' });
  }
  spans.sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let at = 0;
  spans.forEach((s, k) => {
    out.push(text.slice(at, s.start));
    out.push(<mark key={k} className={s.cls}>{text.slice(s.start, s.end)}</mark>);
    at = s.end;
  });
  out.push(text.slice(at));
  return out;
}

function editLine(e: Edit, claim: string) {
  const from = claim.slice(e.start, e.end).trim();
  const to = e.text.trim();
  const why: Record<string, string> = {
    Direction: 'The cited study reports no such effect',
    Certainty: 'An observational study shows an association, not an effect',
    Significance: 'The cited text does not report significance',
    Population: 'The population the study enrolled',
    Scope: 'The population the study enrolled',
    Outcome: 'The endpoint the study reports',
    'Effect size': 'This number is not printed in the cited text',
  };
  return (
    <li key={`${e.start}-${e.dimension}`}>
      <span className="dim">{e.dimension}</span>
      <span className="change">
        {from && <del>{from}</del>}
        {from && to && <span aria-hidden="true"> → </span>}
        {to ? <ins>{to}</ins> : <span className="removed"> removed</span>}
      </span>
      <span className="why">{why[e.dimension]}{e.quote && <> · source: <q className="cite">{e.quote.length > 90 ? e.quote.slice(0, 88) + '…' : e.quote}</q></>}</span>
    </li>
  );
}

function SupportBar({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="support-bar">
      <span>{label}</span>
      <span className="track" aria-hidden="true"><i className={tone} style={{ width: `${Math.max(2, value * 100)}%` }} /></span>
      <b className="num">{Math.round(value * 100)}%</b>
    </div>
  );
}

export function ClaimReview({ i, sourceUrl, sourceName }: { i: number; sourceUrl?: string; sourceName: string }) {
  const doc = useSession((s) => s.doc)!;
  const c: ClaimCheck = useSession((s) => s.claims[i]);
  const claimPhase = useSession((s) => s.claimPhase);
  const approved = useSession((s) => s.approvedRepairs[repairKey(c)]);
  const [copied, setCopied] = useState(false);
  const ci = doc.citances[c.citanceId];
  const page = doc.sentencePages?.[ci.sentenceIndex];
  const claimText = c.scope?.text ?? ci.claim;
  const facets = c.alignment?.facets ?? [];
  const open = facets.filter((f) => f.status !== 'match');
  const issue = claimIssue(c);
  const repair = c.repair;
  const edits = repair?.status === 'repaired' ? repair.edits ?? [] : [];
  const corrected = repair?.status === 'repaired' && repair.text ? applyToSentence(ci.sentence, claimText, edits) ?? `${repair.text.replace(/\.$/, '')} ${ci.marker}.` : undefined;

  // what to highlight: the spans a correction changes, else the phrases of the departing facets
  const phrases = edits.length
    ? edits.filter((e) => e.end > e.start).map((e) => ({ text: claimText.slice(e.start, e.end).trim(), cls: 'off' }))
    : open.map((f) => ({ text: facetPhrase(f) ?? '', cls: 'off' }));

  // source sentences: those that ground a facet or an edit first, then the passages the verifier read
  const tagged = new Map<string, { s: SourceSentence; dims: Set<string>; quotes: Set<string> }>();
  const add = (s: SourceSentence | undefined, dim?: string, quote?: string) => {
    if (!s) return;
    const e = tagged.get(s.text) ?? { s, dims: new Set<string>(), quotes: new Set<string>() };
    if (dim) e.dims.add(dim);
    if (quote && s.text.toLowerCase().includes(quote.toLowerCase())) e.quotes.add(quote);
    tagged.set(s.text, e);
  };
  for (const f of open) add(f.evidence, f.dimension, f.quote);
  for (const e of edits) add(e.evidence, e.dimension, e.quote);
  if (!open.length) for (const f of facets) add(f.evidence, f.dimension, f.quote);
  for (const e of c.evidence.slice(0, 3)) add(e);
  const sourceRows = [...tagged.values()].slice(0, 3);

  const copy = async () => {
    if (!corrected) return;
    await navigator.clipboard.writeText(corrected).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="claim-review">
      <div className="review-pair">
        <section className="pane manuscript-pane claim-manuscript" aria-label="Manuscript">
          <header>
            <h3>Manuscript</h3>
            <small>Claim {ci.marker} · {page ? `page ${page}` : `sentence ${ci.sentenceIndex + 1}`}</small>
          </header>
          <p className="cite pane-text">{marked(ci.sentence, phrases, ci.marker)}</p>
          {open.length > 0 && <ul className={`facet-tags tone-${open.some((f) => f.status === 'conflict') ? 'bad' : 'warn'}`}>
            {open.map((f) => <li key={f.dimension} className={`tone-${status(f).tone}`}>{f.dimension} {f.status === 'overstated' ? 'overstated' : f.status === 'conflict' ? 'mismatch' : 'not in source'}</li>)}
          </ul>}
          {!open.length && c.label === 'supported' && <ul className="facet-tags"><li className="tone-ok">Consistent with the source</li></ul>}
        </section>
        <section className="pane source-pane" aria-label="Source evidence">
          <header>
            <h3>Source evidence</h3>
            <small>{sourceName} · {c.sourceKind === 'your PDF' ? 'your PDF' : c.sourceKind}{c.alignment?.design ? ` · ${c.alignment.design}` : ''}</small>
            {sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer">Open ↗</a>}
          </header>
          {sourceRows.length ? <ol className="source-rows">
            {sourceRows.map(({ s, dims, quotes }) => (
              <li key={s.text}>
                <p className="cite">{marked(s.text, [...quotes].map((q) => ({ text: q, cls: 'grounds' })))}</p>
                {(dims.size > 0 || s.page) && <small>{[...dims].join(' · ')}{dims.size && s.page ? ' · ' : ''}{s.page && sourceUrl ? <a href={`${sourceUrl}#page=${s.page}`} target="_blank" rel="noreferrer">page {s.page}</a> : s.page ? `page ${s.page}` : ''}</small>}
              </li>
            ))}
          </ol> : <p className="pane-empty">No passages were retrieved from the cited work.</p>}
        </section>
      </div>

      <TrailPane i={i} sourceName={sourceName} />

      {(issue || repair || c.repairState) && c.trail?.outcome !== 'recovered' && (
        <section className={`pane correction-pane${approved ? ' approved' : ''}`} aria-label="Evidence-grounded correction">
          <header>
            <h3>Evidence-grounded correction</h3>
            {repair?.status === 'repaired' && <small>{edits.length} {edits.length === 1 ? 'edit' : 'edits'} from the source's own words · re-checked</small>}
            {repair?.status === 'repaired' && corrected && <span className="correction-actions">
              <button className="btn ghost" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
              {approved
                ? <button className="btn" onClick={() => approveRepair(repairKey(c))}>Undo approval</button>
                : <button className="btn primary approve" onClick={() => approveRepair(repairKey(c), corrected)}>Approve fix</button>}
            </span>}
          </header>
          {c.repairState === 'running' && <p className="pane-status"><span className="spinner" aria-hidden="true" />Trying corrections the cited text supports and re-checking each one…</p>}
          {c.repairState === 'queued' && !repair && (
            <div className="correction-body">
              <p className="pane-status">Not searched yet.</p>
              <div className="correction-actions"><button className="btn" disabled={claimPhase !== 'done'} onClick={() => void repairClaimNow(i)}>Find a grounded correction</button></div>
            </div>
          )}
          {repair?.status === 'repaired' && corrected && (
            <div className="correction-body">
              <p className="cite corrected">{wordDiff(ci.sentence, corrected).map((d, k) => <span key={k}>{k > 0 && ' '}{d.kind === 'same' ? d.text : d.kind === 'del' ? <del>{d.text}</del> : <ins>{d.text}</ins>}</span>)}</p>
              <ul className="edit-list">{edits.map((e) => editLine(e, claimText))}</ul>
              <div className="correction-foot">
                <div className="support-bars">
                  <SupportBar label="As written" value={repair.before} tone={repair.before >= 0.5 ? 'warn' : 'bad'} />
                  <SupportBar label="Corrected" value={repair.after ?? 0} tone="ok" />
                </div>
              </div>
              {repair.before >= 0.5 && <p className="verifier-note">The verifier alone scored the original sentence as supported. The evidence alignment found where it departs from the source.</p>}
              {approved && <p className="approved-note">Approved. The revised manuscript and the correction log include this sentence.</p>}
            </div>
          )}
          {repair?.status === 'none' && (
            <div className="correction-body">
              <p className="no-fix"><b>No correction offered.</b> {repair.reason} Cite a work that reports this finding, or remove the claim.</p>
            </div>
          )}
        </section>
      )}
      {facets.length > 0 && (
        <section className="pane alignment-pane" aria-label="Evidence alignment">
          <header><h3>Evidence alignment</h3><small>{open.length ? `${open.length} of ${facets.length} dimensions depart from the source` : 'Every dimension checked agrees with the source'}</small></header>
          <table>
            <thead><tr><th>Dimension</th><th>Manuscript</th><th>Cited source</th><th aria-label="Status" /></tr></thead>
            <tbody>
              {facets.map((f) => (
                <tr key={f.dimension + f.claim} className={f.status === 'match' ? undefined : 'departs'}>
                  <td>{f.dimension}</td>
                  <td className="cite">{f.claim}</td>
                  <td className="cite">{f.source}</td>
                  <td><span className={`pill tone-${status(f).tone}`}>{status(f).label}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

    </div>
  );
}

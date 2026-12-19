import { useState, type ReactNode } from 'react';
import { sentenceProposal } from './exporters';
import { wordDiff, type Edit, type Facet, type SourceSentence } from '../core/claimRepair';
import { approveRepair, repairClaimNow, repairKey, useSession, type ClaimCheck } from '../engine/session';
import { Wording } from './Wording';
import { ProofText } from './Proof';
import { TrailPane } from './TrailPane';
import { Threads, missingLabel } from './Threads';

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
type Phrase = { text: string; cls: string; from?: string; to?: string; missing?: string };
function marked(text: string, phrases: Phrase[], marker?: string): ReactNode[] {
  const spans: (Phrase & { start: number; end: number })[] = [];
  const lower = text.toLowerCase();
  for (const p of phrases) {
    const k = p.text ? lower.indexOf(p.text.toLowerCase()) : -1;
    if (k >= 0 && !spans.some((s) => k < s.end && k + p.text.length > s.start)) spans.push({ ...p, start: k, end: k + p.text.length });
  }
  if (marker) {
    const k = text.indexOf(marker);
    if (k >= 0 && !spans.some((s) => k < s.end && k + marker.length > s.start)) spans.push({ text: marker, start: k, end: k + marker.length, cls: 'marker' });
  }
  spans.sort((a, b) => a.start - b.start);
  const out: ReactNode[] = [];
  let at = 0;
  spans.forEach((s, k) => {
    out.push(text.slice(at, s.start));
    out.push(<mark key={k} className={s.cls} data-thread-from={s.from} data-thread-to={s.to} data-thread-missing={s.missing}>{text.slice(s.start, s.end)}</mark>);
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
  const canRevise = useSession((s) => !!(s.sourceDocx || s.sourceText));
  const approved = useSession((s) => s.approvedRepairs[repairKey(c)]);
  const [copied, setCopied] = useState(false);
  const [selectedEdit, selectEdit] = useState<Edit>();
  const [trying, setTrying] = useState(false);
  const [showChanges, setShowChanges] = useState(false);
  const [hover, setHover] = useState<string>();
  const ci = doc.citances[c.citanceId];
  const page = doc.sentencePages?.[ci.sentenceIndex];
  const claimText = c.scope?.text ?? ci.claim;
  const facets = c.alignment?.facets ?? [];
  const open = facets.filter((f) => f.status !== 'match');
  const repair = c.repair;
  const edits = repair?.status === 'repaired' ? repair.edits ?? [] : [];
  const active = selectedEdit && edits.includes(selectedEdit) ? selectedEdit : edits[0];
  const hasOrigin = c.trail?.outcome === 'origin-supports' || c.trail?.outcome === 'recovered';
  const corrected = useSession((s) => sentenceProposal(s, c));

  // what to highlight: the spans a correction changes, else the phrases of the departing facets
  const phrases: Phrase[] = edits.length
    ? edits.filter((e) => e.end > e.start).map((e) => {
      const text = claimText.slice(e.start, e.end).trim();
      return { text, cls: 'off', from: e.dimension, missing: e.evidence ? undefined : missingLabel(text) };
    })
    : open.length ? open.map((f) => ({ text: facetPhrase(f) ?? '', cls: 'off', from: f.dimension, missing: f.evidence ? undefined : missingLabel(facetPhrase(f) ?? '') }))
    // every dimension agrees: tie each phrase to the passage that states it
    : c.label === 'supported' ? facets.filter((f) => f.evidence).map((f) => ({ text: facetPhrase(f) ?? '', cls: 'agrees', from: f.dimension })) : [];

  // source sentences: those that ground a facet or an edit first, then the passages the verifier read
  const tagged = new Map<string, { s: SourceSentence; dims: Set<string>; quotes: Map<string, Set<string>> }>();
  const add = (s: SourceSentence | undefined, dim?: string, quote?: string) => {
    if (!s) return;
    const e = tagged.get(s.text) ?? { s, dims: new Set<string>(), quotes: new Map<string, Set<string>>() };
    if (dim) e.dims.add(dim);
    if (quote && s.text.toLowerCase().includes(quote.toLowerCase())) {
      const q = e.quotes.get(quote) ?? new Set<string>();
      if (dim) q.add(dim);
      e.quotes.set(quote, q);
    }
    tagged.set(s.text, e);
  };
  if (active) add(active.evidence, active.dimension, active.quote);
  for (const f of open) add(f.evidence, f.dimension, f.quote);
  for (const e of edits) add(e.evidence, e.dimension, e.quote);
  if (!open.length) for (const f of facets) add(f.evidence, f.dimension, f.quote);
  for (const e of c.evidence.slice(0, 3)) add(e);
  const sourceRows = [...tagged.values()].slice(0, 3);
  // with a correction open, show every passage that grounds an edit so each thread has its end in view
  const grounding = sourceRows.filter((r) => r.dims.size);
  const shownRows = active && !trying ? (grounding.length ? grounding : sourceRows.slice(0, 1)) : sourceRows;
  const moreRows = sourceRows.filter((r) => !shownRows.includes(r));
  const agrees = !trying && !edits.length && !open.length && c.label === 'supported' && phrases.length > 0;
  // the phrase latest in the sentence: its thread leaves below the text
  const lastPhrase = [...phrases].sort((a, b) => claimText.toLowerCase().indexOf(b.text.toLowerCase()) - claimText.toLowerCase().indexOf(a.text.toLowerCase()))[0]?.from;
  const openThreads = trying ? 0 : phrases.filter((p) => p.missing && claimText.toLowerCase().includes(p.text.toLowerCase())).length;
  const pickThread = (target: EventTarget) => {
    const dim = (target as HTMLElement).closest<HTMLElement>('[data-thread-to]')?.dataset.threadTo?.split(' ')[0];
    const edit = edits.find((e) => e.dimension === dim);
    if (edit) selectEdit(edit);
  };

  const copy = async () => {
    if (!corrected) return;
    const ok = await navigator.clipboard.writeText(corrected).then(() => true, () => false);
    setCopied(ok);
    setTimeout(() => setCopied(false), 1500);
  };

  const passage = ({ s, dims, quotes }: typeof sourceRows[number]) => {
    const marked_ = new Set([...quotes.values()].flatMap((d) => [...d]));
    const loose = [...dims].filter((d) => !marked_.has(d)).join(' ') || undefined;
    return (
    <li key={s.text} data-thread-to={loose}>
      <p className="cite">{marked(s.text, [...quotes].map(([q, d]) => ({ text: q, cls: 'grounds', to: [...d].join(' ') || undefined })))}</p>
      {(dims.size > 0 || s.page) && <small>{[...dims].join(' · ')}{dims.size && s.page ? ' · ' : ''}{s.page && sourceUrl ? <a href={`${sourceUrl}#page=${s.page}`} target="_blank" rel="noreferrer">page {s.page}</a> : s.page ? `page ${s.page}` : ''}</small>}
    </li>
    );
  };

  const pair = (
    <div className={`review-pair${trying ? '' : ' threaded'}${agrees ? ' agrees' : ''}`}
      onMouseOver={agrees ? (e) => { const d = (e.target as HTMLElement).closest<HTMLElement>('[data-thread-from], [data-thread-to]'); const id = d?.dataset.threadFrom ?? d?.dataset.threadTo?.split(' ')[0]; if (id) setHover(id); } : undefined}>
      {!trying && <Threads active={active && !hasOrigin ? active.dimension : agrees ? hover ?? lastPhrase : undefined} solo={agrees} deps={[active, shownRows.length, edits.length, c.label, i]} />}
      <section className="pane manuscript-pane" aria-label="Manuscript">
        <header>
          <h3>{trying ? 'Your wording' : 'Manuscript'}</h3>
          {!hasOrigin && c.probs && sourceRows.length > 0 && (trying || claimPhase === 'done') && <button className="linkbtn try-wording" aria-expanded={trying} onClick={() => setTrying(!trying)}>
            {trying ? 'Back to claim' : 'Try your wording'}
          </button>}
          <small>Claim {ci.marker} · {page ? `page ${page}` : `sentence ${ci.sentenceIndex + 1}`}</small>
        </header>
        {trying ? <Wording original={claimText} suggestion={repair?.text} excerpts={sourceRows.map(row => row.s)} /> : <>
          <p className="cite pane-text">{active && !hasOrigin
            ? <ProofText sentence={ci.sentence} claim={claimText} edits={edits} active={active} select={selectEdit} />
            : marked(ci.sentence, phrases, ci.marker)}</p>
          {active && !hasOrigin && <div className="edit-focus" aria-live="polite">
            <b>{active.dimension}</b>
            {active.text.trim() ? <>Replace with <ins>{active.text.trim()}</ins></> : <>Remove <del>{claimText.slice(active.start, active.end).trim()}</del></>}
          </div>}
          {!active && open.length > 0 && <ul className={`facet-tags tone-${open.some((f) => f.status === 'conflict') ? 'bad' : 'warn'}`}>
            {open.map((f) => <li key={f.dimension} className={`tone-${status(f).tone}`}>{f.dimension} {f.status === 'overstated' ? 'overstated' : f.status === 'conflict' ? 'mismatch' : 'not in source'}</li>)}
          </ul>}
          {!active && !open.length && c.label === 'supported' && <ul className="facet-tags"><li className="tone-ok">Consistent with the source</li></ul>}
        </>}
      </section>
      <section className="pane source-pane" style={openThreads ? { paddingBottom: 34 + 40 * openThreads } : undefined} aria-label="Source evidence" data-thread-dock onClick={(e) => pickThread(e.target)}>
        <header>
          <h3>Source evidence</h3>
          <small>{sourceName} · {c.sourceKind === 'your PDF' ? 'your PDF' : c.sourceKind}{!hasOrigin && c.alignment?.design ? ` · ${c.alignment.design}` : ''}</small>
          {sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer">Open ↗</a>}
        </header>
        {sourceRows.length ? <ol className="source-rows">
          {shownRows.map(passage)}
        </ol> : <p className="pane-empty">No passages were retrieved from the cited work.</p>}
        {!trying && moreRows.length > 0 && <details className="extra-evidence">
          <summary>More passages ({moreRows.length})</summary>
          <ol className="source-rows">{moreRows.map(passage)}</ol>
        </details>}
      </section>
    </div>
  );

  return (
    <div className="claim-review">
      {!hasOrigin && pair}
      {!trying && <TrailPane i={i} sourceName={sourceName} />}
      {hasOrigin && <details className="extra-evidence"><summary>Compare with the cited paper</summary>{pair}</details>}

      {!trying && (repair || c.repairState) && !hasOrigin && (
        <section className={`pane correction-pane${approved ? ' approved' : ''}`} aria-label="Evidence-grounded correction">
          <header>
            <h3>Suggested correction</h3>
            {repair?.status === 'repaired' && <small>{edits.length} {edits.length === 1 ? 'edit' : 'edits'} · checked against the source</small>}
            {repair?.status === 'repaired' && corrected && <span className="correction-actions">
              <button className="btn ghost" aria-pressed={showChanges} onClick={() => setShowChanges(!showChanges)}>Show changes</button>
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
          {repair?.status === 'repaired' && !corrected && <p className="pane-status">Review this edit manually. The words could not be located in the original sentence.</p>}
          {repair?.status === 'repaired' && corrected && (
            <div className="correction-body">
              <p className="cite corrected">{wordDiff(ci.sentence, corrected).filter(d => showChanges || d.kind !== 'del').map((d, k) => <span key={k}>{k > 0 && ' '}{d.kind === 'same' ? d.text : d.kind === 'del' ? <del>{d.text}</del> : <ins>{d.text}</ins>}</span>)}</p>
              <details className="edit-details">
                <summary>Why these edits? <span>View evidence and model scores</span></summary>
                <ul className="edit-list">{edits.map((e) => editLine(e, claimText))}</ul>
                <div className="correction-foot">
                  <div className="support-bars">
                    <SupportBar label="As written" value={repair.before} tone={repair.before >= 0.5 ? 'warn' : 'bad'} />
                    <SupportBar label="Corrected" value={repair.after ?? 0} tone="ok" />
                  </div>
                </div>
                {repair.before >= 0.5 && <p className="verifier-note">The verifier alone scored the original sentence as supported. The evidence alignment found where it departs from the source.</p>}
              </details>
              {approved && <p className="approved-note">Approved. {canRevise ? 'Export the revised manuscript or correction log.' : 'Export the correction log to apply the change in your draft.'}</p>}
            </div>
          )}
          {repair?.status === 'none' && (
            <div className="correction-body">
              <p className="no-fix"><b>No correction offered.</b> {repair.reason} Review the source before changing the claim.</p>
            </div>
          )}
        </section>
      )}

    </div>
  );
}

/** Every dimension compared, the claim's wording against the cited source. */
export function AlignmentTable({ i }: { i: number }) {
  const c: ClaimCheck = useSession((s) => s.claims[i]);
  const facets = c.alignment?.facets ?? [];
  const open = facets.filter((f) => f.status !== 'match');
  if (!facets.length) return null;
  return (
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
  );
}

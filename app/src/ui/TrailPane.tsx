import { useState } from 'react';
import type { CitedWork } from '../core/trail';
import { approveSwap, repairKey, traceClaimNow, useSession, type ClaimCheck, type TrailOrigin } from '../engine/session';

/** "Smith 2010", else a shortened title */
export function workName(w: CitedWork) {
  if (w.first) return `${w.first}${w.year ? ` ${w.year}` : ''}`;
  const t = w.title ?? w.text;
  return t.length > 48 ? `${t.slice(0, 46)}…` : t;
}
const workLink = (w: CitedWork, o?: TrailOrigin) => o?.url ?? (w.doi ? `https://doi.org/${w.doi}` : w.arxiv ? `https://arxiv.org/abs/${w.arxiv}` : w.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${w.pmid}/` : undefined);

function verdict(o: TrailOrigin) {
  if (o.status !== 'done') return { label: 'Not readable', tone: 'muted' };
  if (o.label === 'supported' && o.same) return { label: 'Supports the claim', tone: 'ok' };
  if (o.label === 'supported') return { label: 'Related, not the same finding', tone: 'muted' };
  return { label: 'Does not support it', tone: 'warn' };
}

const HEADLINE = {
  'origin-supports': (o: string) => <><b>Your source repeats this finding from {o}.</b> {o} supports the claim on its own, so it can be cited directly.</>,
  recovered: (o: string) => <><b>The cited work does not support this claim, but {o}, which it credits for the closest passage, does.</b> Citing {o} keeps the sentence as written.</>,
  'source-own': () => <><b>None of the works your source credits here states this claim.</b> The finding appears to be your source's own, so citing it directly is appropriate.</>,
  unresolved: () => <>The works your source credits for this passage could not be read, or none of them settles the claim.</>,
};

export function TrailPane({ i, sourceName }: { i: number; sourceName: string }) {
  const c: ClaimCheck = useSession((s) => s.claims[i]);
  const claimPhase = useSession((s) => s.claimPhase);
  const doc = useSession((s) => s.doc)!;
  const key = repairKey(c);
  const swapped = useSession((s) => s.approvedSwaps[key]);
  const [copied, setCopied] = useState(false);
  const t = c.trail;
  const marker = doc.citances[c.citanceId].marker;

  if (c.trailState === 'queued' && !t) {
    return (
      <section className="pane trail-pane" aria-label="Citation trail">
        <header><h3>Citation trail</h3><small>The passage this claim rests on cites other work.</small></header>
        <div className="correction-actions"><button className="btn" disabled={claimPhase !== 'done'} onClick={() => void traceClaimNow(i)}>Follow the citation back</button></div>
      </section>
    );
  }
  if (c.trailState === 'running') {
    return (
      <section className="pane trail-pane" aria-label="Citation trail">
        <header><h3>Citation trail</h3></header>
        <p className="pane-status"><span className="spinner" aria-hidden="true" />Reading the works your source credits for this passage and checking the claim against each…</p>
      </section>
    );
  }
  if (!t || (t.outcome === 'unresolved' && !t.origins.length)) return null;

  const backing = t.origins.find((o) => o.label === 'supported' && o.same);
  const lead = backing ?? t.origins[0];
  const name = backing ? workName(backing.work) : '';
  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <section className={`pane trail-pane outcome-${t.outcome}${swapped ? ' approved' : ''}`} aria-label="Citation trail">
      <header>
        <h3>Citation trail</h3>
        <small>{t.origins.length} {t.origins.length === 1 ? 'work' : 'works'} credited by your source · each read and checked against the claim</small>
        {backing && <span className="correction-actions">
          <button className="btn ghost" onClick={() => void copy(backing.work.text)}>{copied ? 'Copied' : 'Copy reference'}</button>
          {swapped
            ? <button className="btn" onClick={() => approveSwap(key)}>Undo</button>
            : <button className="btn primary approve" onClick={() => approveSwap(key, backing.work.text)}>Cite {name}</button>}
        </span>}
      </header>

      <ol className="trail-chain" aria-label="Who the claim is attributed to">
        <li className="node manuscript">
          <span className="role">Your manuscript</span>
          <span className="name">cites {marker}</span>
        </li>
        <li className={`node relay tone-${c.label === 'supported' ? 'ok' : 'warn'}`}>
          <span className="role">Cited source</span>
          <span className="name" title={sourceName}>{sourceName.length > 40 ? `${sourceName.slice(0, 38)}…` : sourceName}</span>
          <span className={`pill tone-${c.label === 'supported' ? 'ok' : 'warn'}`}>{c.label === 'supported' ? 'Supports' : 'Does not support'}</span>
        </li>
        {t.origins.map((o, k) => {
          const v = verdict(o);
          return (
            <li key={k} className={`node origin tone-${v.tone}${o === backing ? ' lead' : ''}`}>
              <span className="role">{o.relays ? 'Credited · cites further' : 'Credited work'}</span>
              <span className="name" title={o.work.title ?? o.work.text}>{workName(o.work)}</span>
              <span className={`pill tone-${v.tone}`}>{v.label}</span>
            </li>
          );
        })}
      </ol>

      <p className="trail-headline">{HEADLINE[t.outcome](name)}</p>

      <div className="trail-evidence">
        <div>
          <h4>Your source's passage</h4>
          <p className="cite">{t.passage.text}</p>
          <small>credits {t.origins.map((o) => workName(o.work)).join(', ')}{t.passage.page ? ` · page ${t.passage.page}` : ''}</small>
        </div>
        {lead && (
          <div>
            <h4>{lead.status === 'done' ? `What ${workName(lead.work)} says` : workName(lead.work)}</h4>
            {lead.status === 'done' && lead.evidence?.length
              ? lead.evidence.slice(0, 2).map((e) => <p key={e.text} className="cite">{e.text}</p>)
              : <p className="pane-empty">No abstract or open full text could be read.</p>}
            {lead.status === 'done' && <FindingCheck o={lead} />}
            <small>
              {lead.sourceKind && `${lead.sourceKind} · `}
              {workLink(lead.work, lead) && <a href={workLink(lead.work, lead)} target="_blank" rel="noreferrer">Open ↗</a>}
            </small>
          </div>
        )}
      </div>
      {swapped && <p className="approved-note">{doc.style === 'numeric'
        ? <>Approved. The revised manuscript cites {name} in this sentence and adds it to the reference list; other sentences citing {sourceName} keep it.</>
        : <>Approved. The correction log lists this citation change: cite {name} for this sentence.</>}</p>}
    </section>
  );
}

const MAIN = ['Direction', 'Population', 'Outcome', 'Effect size'];

/** The claim's study result compared with the credited work's (the alignment claim repair uses), one chip per dimension. */
function FindingCheck({ o }: { o: TrailOrigin }) {
  const seen = new Set<string>();
  const facets = (o.facets ?? []).filter((f) => !seen.has(f.dimension) && !!seen.add(f.dimension));
  if (!facets.length) return <p className="finding-check">No study result in the claim to compare: matched on its wording.</p>;
  return (
    <p className="finding-check">
      <span>Compared on</span>
      {facets.map((f) => (
        <span key={f.dimension} className={`facet-chip ${f.status === 'match' ? 'ok' : 'off'}`} title={f.quote ?? f.source}>
          {f.dimension}{f.status === 'match' ? ' ✓' : ` · ${f.status === 'conflict' ? 'differs' : f.status}`}
        </span>
      ))}
      {/* a dimension the claim does not state, or the parser does not read, is not checked: say so rather than imply agreement */}
      {MAIN.filter((d) => !seen.has(d)).length > 0 && <span>· not compared: {MAIN.filter((d) => !seen.has(d)).join(', ').toLowerCase()}</span>}
    </p>
  );
}

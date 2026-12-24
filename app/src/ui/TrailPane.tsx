import { useState } from 'react';
import { Threads } from './Threads';
import { CitationPath } from './CitationPath';
import { citationRevision } from './exporters';
import type { CitedWork } from '../core/trail';
import { approveSwap, repairKey, traceClaimNow, useSession, type ClaimCheck, type TrailOrigin } from '../engine/session';

/** "Smith 2010", else a shortened title */
function workName(w: CitedWork) {
  if (w.first) return `${w.first}${w.year ? ` ${w.year}` : ''}`;
  const t = w.title ?? w.text;
  return t.length > 48 ? `${t.slice(0, 46)}…` : t;
}
const workLink = (w: CitedWork, o?: TrailOrigin) => o?.url ?? (w.doi ? `https://doi.org/${w.doi}` : w.arxiv ? `https://arxiv.org/abs/${w.arxiv}` : w.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${w.pmid}/` : undefined);

function verdict(o: TrailOrigin) {
  if (o.status !== 'done') return { label: 'Not readable', tone: 'muted' };
  if (o.label === 'supported' && o.same) return { label: 'Supports the claim', tone: 'ok' };
  if (o.label === 'supported') return { label: 'Related, not the same finding', tone: 'muted' };
  return { label: o.label === 'review' ? 'Needs review' : 'Inconclusive', tone: 'warn' };
}

const HEADLINE = {
  'origin-supports': (o: string) => <><b>Both papers support this claim.</b> Your source credits {o} for the finding. You can cite it directly.</>,
  recovered: (o: string) => <><b>{o} supports this claim.</b> Your citation points to a paper that credits this work.</>,
  'source-own': () => <>The other works checked here did not establish a closer source for this claim.</>,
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
  const [chosen, setChosen] = useState<number>();
  const ci = doc.citances[c.citanceId];
  const marker = ci.marker;
  const changed = useSession((s) => swapped ? citationRevision(s, key)?.sentence : undefined);

  const changedMarker = useSession(s => swapped ? citationRevision(s, key)?.marker : undefined);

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

  const approvedOrigin = swapped ? t.origins.find(o => o.work.text === swapped) : undefined;
  const firstMatch = t.origins.find(o => o.label === 'supported' && o.same);
  const lead = chosen === undefined ? approvedOrigin ?? firstMatch ?? t.origins[0] : t.origins[chosen];
  const backing = approvedOrigin ?? (lead?.label === 'supported' && lead.same ? lead : undefined);
  // Highlight the same quantities in the claim and both passages. A textual
  // match is a reading aid only and never changes the verifier's result.
  const quantity = /(\b\d+(?:[.,]\d+)?(?:%| (?:years?|months?|days?|weeks?)\b))/gi;
  const anchors = new Set((c.scope?.text ?? ci.claim).match(quantity));
  const marked = (text: string, end?: 'from' | 'to') => text.split(quantity).map((part, k) =>
    k % 2 && anchors.has(part) ? <mark key={k} data-thread-from={end === 'from' ? part.replace(/\s/g, '_') : undefined}
      data-thread-to={end === 'to' ? part.replace(/\s/g, '_') : undefined}>{part}</mark> : part);

  const hits = (text: string) => (text.match(quantity) ?? []).filter(q => anchors.has(q)).length;
  const evidence = [...(lead?.evidence ?? [])].sort((a, b) => hits(b.text) - hits(a.text));
  const name = backing ? workName(backing.work) : '';
  const copy = async (text: string) => {
    const ok = await navigator.clipboard.writeText(text).then(() => true, () => false);
    setCopied(ok);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <section className={`pane trail-pane outcome-${t.outcome}${swapped ? ' approved' : ''}`} aria-label="Citation trail">
      <header>
        <h3>Citation trail</h3>
        <small>{t.origins.filter(o => o.status === 'done').length} of {t.origins.length} credited {t.origins.length === 1 ? 'work' : 'works'} checked</small>
        {backing && <span className="correction-actions">
          <button className="btn ghost" onClick={() => void copy(backing.work.text)}>{copied ? 'Copied' : 'Copy reference'}</button>
          {swapped
            ? <button className="btn" onClick={() => approveSwap(key)}>Undo</button>
            : <button className="btn primary approve" onClick={() => approveSwap(key, backing.work.text)}>Cite {name}</button>}
        </span>}
      </header>

      {firstMatch && <p className="cite trail-claim" aria-live="polite">{marked(changed || ci.sentence)}</p>}
      {changed && <div className="direct-link" role="status">Approved · This sentence now cites <b>{name}</b> directly.</div>}
      {backing && t.origins.length === 1 && t.outcome === 'origin-supports' ? (
        <CitationPath marker={changedMarker ?? marker}
          source={sourceName} origin={name} direct={!!changed} />
      ) : <ol className="trail-chain" aria-label="Who the claim is attributed to">
        <li className="node manuscript">
          <span className="role">Original draft</span>
          <span className="name">cites {marker}</span>
        </li>
        <li className={`node relay tone-${c.label === 'supported' ? 'ok' : 'warn'}`}>
          <span className="role">Cited source</span>
          <span className="name" title={sourceName}>{sourceName.length > 40 ? `${sourceName.slice(0, 38)}…` : sourceName}</span>
          <span className={`pill tone-${c.label === 'supported' ? 'ok' : 'warn'}`}>{c.label === 'supported' ? 'Supports' : 'Support unclear'}</span>
        </li>
        <li className="branches">
          {t.origins.map((o, k) => {
            const v = verdict(o);
            return (
              <button key={k} disabled={t.origins.length === 1} aria-pressed={o === lead} onClick={() => setChosen(k)} className={`node origin tone-${v.tone}${o === backing ? ' lead' : ''}`}>
                <span className="role">{o.relays ? 'Credited · cites further' : 'Credited work'}</span>
                <span className="name" title={o.work.title ?? o.work.text}>{workName(o.work)}</span>
                <span className={`pill tone-${v.tone}`}>{v.label}</span>
              </button>
            );
          })}
        </li>
      </ol>}

      {!swapped && <p className="trail-headline">{firstMatch && !backing
        ? <>This passage does not establish the same finding. Select <b>{workName(firstMatch.work)}</b> to compare a supporting source.</>
        : HEADLINE[t.outcome](name)}</p>}

      <div className="trail-evidence">
        {lead?.status === 'done' && <Threads hug deps={[lead, swapped, i]} />}
        <div>
          <h4>Your source's passage</h4>
          <p className="cite">{marked(t.passage.text, 'from')}</p>
          <small>credits {t.origins.map((o) => workName(o.work)).join(', ')}{t.passage.page ? ` · page ${t.passage.page}` : ''}</small>
        </div>
        {lead && (
          <div>
            <h4>{lead.status === 'done' ? `What ${workName(lead.work)} says` : workName(lead.work)}</h4>
            {lead.status === 'done' && lead.evidence?.length
              ? evidence.slice(0, 2).map((e) => <p key={e.text} className="cite">{marked(e.text, 'to')}</p>)
              : <p className="pane-empty">No abstract or open full text could be read.</p>}
            {lead.status === 'done' && <FindingCheck o={lead} />}
            <small>
              {lead.sourceKind && `${lead.sourceKind} · `}
              {workLink(lead.work, lead) && <a href={workLink(lead.work, lead)} target="_blank" rel="noreferrer">Open ↗</a>}
            </small>
          </div>
        )}
      </div>
      {swapped && !changed && <p className="approved-note">{doc.style === 'numeric'
        ? <>Saved in the correction log. Check the citation marker manually.</>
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

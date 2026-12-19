import { Fragment, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { wordDiff } from '../core/claimRepair';
import { approveRepair, approveSwap, repairKey, useSession, type State } from '../engine/session';
import { addedReferences, approvedSentences, citationRevision, sentenceProposal } from './exporters';
import { claimIssue } from './issues';
import { CitationPath } from './CitationPath';

/** Proposed edits have their own preview. Only explicit approvals reach the session and exports. */
function collectEdits(state: State) {
  const doc = state.doc!;
  return state.claims.map((c, i) => {
    const ci = doc.citances[c.citanceId];
    const key = repairKey(c);
    const origin = c.trail?.origins.find(o => o.work.text === state.approvedSwaps[key])
      ?? c.trail?.origins.find(o => o.label === 'supported' && o.same);
    const proposal = origin ? undefined : sentenceProposal(state, c);
    const approved = !!(state.approvedRepairs[key] || state.approvedSwaps[key]);
    const work = state.results[c.refIndex]?.match;
    const name = work ? [work.authors[0]?.family ?? work.title, work.year].join(' ') : ci.marker;
    return { c, i, ci, key, name, origin, proposal, approved };
  }).filter(x => x.proposal || x.origin).sort((a, b) => a.ci.sentenceIndex - b.ci.sentenceIndex);
}

function Redline({ before, after }: { before: string; after: string }) {
  return wordDiff(before, after).map((d, i) => <Fragment key={i}>
    {i > 0 && ' '}{d.kind === 'del' ? <del>{d.text}</del> : d.kind === 'ins' ? <ins>{d.text}</ins> : d.text}
  </Fragment>);
}

const views = ['Original', 'Suggestions', 'Approved'] as const;

export function Manuscript({ initial, inspect }: { initial?: number; inspect: (i: number) => void }) {
  const state = useSession(s => s);
  const doc = state.doc!;
  const edits = useMemo(() => collectEdits(state), [state]);
  const [id, select] = useState(initial);
  const [view, setView] = useState<typeof views[number]>('Suggestions');
  const ref = useRef<HTMLButtonElement>(null);
  const thread = useRef<SVGSVGElement>(null);
  const note = useRef<HTMLElement>(null);
  const index = Math.max(0, edits.findIndex(x => x.i === id));
  const current = edits[index];
  const approved = edits.filter(x => x.approved).length;
  const all = useMemo(() => {
    const preview = { ...state, approvedRepairs: { ...state.approvedRepairs }, approvedSwaps: { ...state.approvedSwaps } };
    for (const e of edits) {
      if (e.proposal) preview.approvedRepairs[e.key] = e.proposal;
      if (e.origin) preview.approvedSwaps[e.key] = e.origin.work.text;
    }
    return preview;
  }, [state, edits]);
  const shown = view === 'Suggestions' ? all : state;
  const changes = useMemo(() => new Map(approvedSentences(shown).map(r => [r.sentenceIndex, r.corrected])), [shown]);
  const refs = view === 'Original' ? [] : addedReferences(shown);
  const lines = new Map<number, number>();
  for (const e of edits) if (!lines.has(e.ci.sentenceIndex)) lines.set(e.ci.sentenceIndex, e.i);
  const focus = current?.ci.sentenceIndex;
  useLayoutEffect(() => {
    const row = ref.current;
    const page = row?.parentElement;
    const svg = thread.current;
    const end = note.current;
    if (!row || !page || !svg || !end) return;
    row.scrollIntoView({ block: 'nearest' });
    const draw = () => {
      const start = row.getBoundingClientRect();
      const panel = end.getBoundingClientRect();
      const box = svg.getBoundingClientRect();
      const clip = page.getBoundingClientRect();
      const x = start.right - box.left;
      const y = start.top + start.height / 2 - box.top;
      const tx = panel.left - box.left;
      const ty = panel.top - box.top + 32;
      const mid = (tx + x) / 2;
      svg.style.visibility = y + box.top < clip.top || y + box.top > clip.bottom ? 'hidden' : 'visible';
      svg.querySelector('path')?.setAttribute('d', `M${x} ${y} C${mid + 12} ${y} ${mid - 12} ${ty} ${tx} ${ty}`);
      svg.querySelector('circle')?.setAttribute('transform', `translate(${tx},${ty})`);
    };
    const observer = new ResizeObserver(draw);
    for (const element of [page, row, end]) observer.observe(element);
    page.addEventListener('scroll', draw);
    draw();
    return () => {
      observer.disconnect();
      page.removeEventListener('scroll', draw);
    };
  }, [focus, view, current?.key, approved]);
  if (!current) return <main className="reader-empty">No suggested edits. Return to the audit to inspect the evidence.</main>;
  const { c, ci, key, origin, proposal, name } = current;
  const swap = origin && view !== 'Original' ? citationRevision(state, key) : undefined;
  const source = origin?.work;
  const earlier = source && [source.first ?? source.title ?? source.text, source.year].join(' ');
  const change = () => {
    if (origin) approveSwap(key, current.approved ? undefined : origin.work.text);
    else approveRepair(key, current.approved ? undefined : proposal);
    if (view === 'Original') setView('Approved');
  };
  const excerpt = c.repair?.edits?.find(e => e.evidence);
  const quantities = ci.claim.match(/\b\d+(?:\.\d+)?%/g) ?? [];
  const evidence = origin?.evidence?.find(e => quantities.some(q => e.text.includes(q))) ?? origin?.evidence?.[0]
    ?? excerpt?.evidence ?? c.evidence[0];
  const anchor = origin ? quantities.find(q => evidence?.text.includes(q)) : excerpt?.quote;
  const at = anchor && evidence ? evidence.text.toLowerCase().indexOf(anchor.toLowerCase()) : -1;
  const accepted = new Set(edits.filter(e => e.approved).map(e => e.ci.sentenceIndex));
  return (
    <main className="reader">
      <section className="proof-copy" aria-label="Manuscript text preview">
        <header>
          <h2>Manuscript</h2>
          <div role="group" aria-label="Wording">
            {views.map(v => <button key={v} aria-pressed={v === view} onClick={() => setView(v)}>{v}</button>)}
          </div>
        </header>
        <article className="page-text cite">
          {doc.sentences.map((text, n) => {
            const target = lines.get(n);
            if (target === undefined) return <span key={n}>{text} </span>;
            const after = changes.get(n);
            return <button key={n} ref={n === focus ? ref : undefined} aria-pressed={n === focus}
              className={`annotated${accepted.has(n) ? ' accepted' : ''}`} onClick={() => select(target)}>
              {view === 'Original' || !after ? text : view === 'Approved' ? after : <Redline before={text} after={after} />}
            </button>;
          })}
          {refs.length > 0 && <section className="new-refs">
            <h3>{view === 'Suggestions' ? 'Suggested references' : 'Added references'}</h3>
            {refs.map(r => <p key={r.text}>{r.text}</p>)}
          </section>}
        </article>
      </section>
      <aside className="margin-notes" aria-label="Edit review">
        <div className="reader-controls">
          <span>Edit {index + 1} of {edits.length}</span>
          <div>
            <button className="btn" aria-label="Previous suggestion" disabled={!index} onClick={() => select(edits[index - 1].i)}>←</button>
            <button className="btn" aria-label="Next suggestion" disabled={index === edits.length - 1} onClick={() => select(edits[index + 1].i)}>→</button>
          </div>
        </div>
        <section className="margin-proof" key={key} ref={note}>
          <h2>{claimIssue(c)?.label ?? 'Suggested edit'}</h2>
          {earlier && <CitationPath marker={swap?.marker ?? ci.marker} source={name} origin={earlier} direct={!!swap} />}
          {proposal && <>
            <h3 className="reading-label">{current.approved ? 'Approved wording' : 'Proposed wording'}</h3>
            <p className="cite reading-fix">{proposal}</p>
          </>}
          {origin && <p>{name} credits {earlier} for this passage. The earlier paper also supports the claim.</p>}
          <h3>{earlier ?? name}</h3>
          {evidence && <blockquote className="cite">{anchor && at >= 0 ? <>
            {evidence.text.slice(0, at)}<mark>{evidence.text.slice(at, at + anchor.length)}</mark>{evidence.text.slice(at + anchor.length)}
          </> : evidence.text}</blockquote>}
          <button className="linkbtn" onClick={() => inspect(current.i)}>Inspect full evidence →</button>
          {origin && !citationRevision(all, key) &&
            <p>This citation change goes in the correction log for manual editing.</p>}
        </section>
        <footer>
          <button className={`btn ${current.approved ? '' : 'primary'}`} onClick={change}>
            {current.approved ? 'Undo approval' : origin ? 'Approve citation' : 'Approve edit'}
          </button>
          <span role="status">{approved} of {edits.length} approved</span>
          <small>{state.sourceText ? 'Only approved edits go into your revised file.' : 'Export the correction log to apply approved edits to your draft.'}</small>
        </footer>
      </aside>
      <svg className="reader-thread" ref={thread} aria-hidden="true"><path /><circle r="4" /></svg>
    </main>
  );
}

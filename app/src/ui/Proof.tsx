import { useState } from 'react';
import { missingLabel } from './Threads';
import { alignClaim, applyEdits, repairEdits, wordDiff, type Edit } from '../core/claimRepair';

/** Locate edits on the printed sentence, preserving citation markers and punctuation. */
export function ProofText({ sentence, claim, edits, active, select }: {
  sentence: string; claim: string; edits: Edit[]; active: Edit; select: (e: Edit) => void;
}) {
  let cursor = 0;
  const parts = [];
  for (const edit of [...edits].sort((a, b) => a.start - b.start)) {
    const phrase = claim.slice(edit.start, edit.end).trim();
    const start = phrase ? sentence.indexOf(phrase, cursor) : -1;
    if (start < 0) continue;
    const before = sentence.slice(cursor, start);
    cursor = start + phrase.length;
    parts.push(<span key={edit.start}>{before}<button className="proof-word" aria-pressed={active === edit}
      data-thread-from={edit.dimension} data-thread-missing={edit.evidence ? undefined : missingLabel(phrase)}
      onClick={() => select(edit)} title={`Inspect ${edit.dimension.toLowerCase()}`}>
      {phrase}
      {active === edit && <svg aria-hidden="true" viewBox="0 0 160 50" preserveAspectRatio="none">
        <path d="M132 6C106 -1 24 2 8 17C-9 33 16 47 74 47C115 47 157 43 158 25C159 9 120 5 94 6" />
      </svg>}
    </button></span>);
  }
  return <>{parts}{sentence.slice(cursor)}</>;
}

// Short excerpts from the bundled Freedman abstract. This preview uses the real
// alignment and span editor. Only the full audit runs retrieval and verification.
const draft = 'Drinking coffee reduces mortality by 30% in all adults';
const excerpts = [
  { text: 'We examined the association of coffee drinking … 50 to 71 years of age at baseline.' },
  { text: 'a significant inverse association between coffee consumption and mortality' },
];
const alignment = alignClaim(draft, excerpts);
const changes = repairEdits(draft, alignment, excerpts)
  .filter((edit) => !edit.rank).sort((a, b) => a.start - b.start);
const revision = applyEdits(draft, changes);

export function SampleProof() {
  const [active, select] = useState(changes[0]);
  const [revised, setRevised] = useState(false);
  const index = changes.indexOf(active);
  const annotations: Partial<Record<Edit['dimension'], string>> = {
    Certainty: 'Cause or correlation?',
    Scope: 'Which adults?',
    'Effect size': 'Where’s the 30%?',
  };
  const notes: Partial<Record<Edit['dimension'], React.ReactNode>> = {
    Certainty: <>The study reports an <mark>“inverse association”</mark>. The verb <i>reduces</i> implies cause and effect.</>,
    Scope: <>Participants were <mark>“50 to 71 years of age”</mark> at baseline. The claim extends the finding to every adult.</>,
    'Effect size': <>The abstract reports separate estimates by coffee intake. It gives <mark>no single 30% reduction</mark>.</>,
  };
  return (
    <figure className="sample-sheet" aria-label="Interactive sample correction">
      <figcaption>
        <span>{revised ? 'Proposed revision' : 'Sample manuscript'}</span>
        {revision && <button className="proof-toggle" onClick={() => setRevised(!revised)}>
          {revised ? 'Show original' : 'Preview correction'} <span aria-hidden="true">{revised ? '↶' : '→'}</span>
        </button>}
      </figcaption>
      <p className="sample-sentence cite" aria-live="polite">
        {revised && revision ? wordDiff(draft, revision).map((d, k) =>
          d.kind === 'del' ? null : <span key={k}>{k > 0 && ' '}{d.kind === 'ins' ? <ins>{d.text}</ins> : d.text}</span>)
          : <ProofText sentence={draft} claim={draft} active={active} edits={changes} select={select} />}
        <sup> [1]</sup>.
      </p>
      <div className="scribble" data-mark={revised ? 'revised' : index} key={revised ? 'done' : active.dimension} aria-hidden="true">
        {!revised && (index === 0
          ? <svg viewBox="0 0 110 90" fill="none"><path d="M99 86Q109 30 14 7M21 20L12 6L30 3" /></svg>
          : <svg viewBox="0 0 76 48" fill="none"><path d="M72 42Q15 46 9 5M2 21L9 4L23 17" /></svg>)}
        {revised ? 'An association.' : annotations[active.dimension]}
      </div>
      <div className="proof-note">
        <div className="proof-byline">
          <strong>{revised ? 'Revised wording' : active.dimension}</strong>
          {!revised && <div className="proof-pager">
            <button aria-label="Previous edit" onClick={() => select(changes[(index + changes.length - 1) % changes.length])}>←</button>
            <span>{index + 1} / {changes.length}</span>
            <button aria-label="Next edit" onClick={() => select(changes[(index + 1) % changes.length])}>→</button>
          </div>}
        </div>
        <p aria-live="polite">{revised ? 'The edit removes the unsupported percentage and limits the claim to the ages studied.' : notes[active.dimension]}</p>
        <a href="https://doi.org/10.1056/NEJMoa1112010" target="_blank" rel="noreferrer">[1] Freedman et al. · NEJM, 2012 ↗</a>
      </div>
    </figure>
  );
}

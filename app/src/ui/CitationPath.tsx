import { useState } from 'react';
import { swapCitation } from './exporters';

/** A direct citation bypasses the middle paper. Keep the old route in view. */
export function CitationPath({ marker, source, origin, direct, selected, onSelect }: {
  marker: string; source: string; origin: string; direct: boolean;
  selected?: number; onSelect?: (index: number) => void;
}) {
  const nodes = [
    ['Manuscript', marker],
    ['Cited paper', source],
    ['Earlier study', origin],
  ];
  return <div className={`citation-path${direct ? ' direct' : ''}`} aria-label="Citation path">
    <svg viewBox="0 0 600 70" preserveAspectRatio="none" aria-hidden="true">
      <path className="indirect" d="M100 58H500" />
      <path className="shortcut" pathLength="1" d="M100 58C175 -10 425 -10 500 58" />
      <path className="arrowheads" d="m205 52 6 6-6 6m200-12 6 6-6 6" />
    </svg>
    {nodes.map(([role, name], index) => {
      const label = <><span className="path-stop" aria-hidden="true" /><small>{role}</small><b>{name}</b></>;
      return onSelect
        ? <button key={role} className="path-label" aria-pressed={selected === index} onClick={() => onSelect(index)}>{label}</button>
        : <div key={role} className="path-label">{label}</div>;
    })}
    <span className="route-label">{direct ? 'Direct citation' : 'Via cited paper'}</span>
  </div>;
}

// Excerpts from the bundled claim [8] and the two records in claims.seed.json.
const sentence = 'Intensive lifestyle counselling reduced the incidence of type 2 diabetes by 43% over a median follow-up of 7 years [8].';
const directSentence = swapCitation(sentence, '[8]', undefined, 8, 9);

export function SampleTrail() {
  const [direct, setDirect] = useState(false);
  const [step, setStep] = useState(1);
  const excerpts = [
    { title: 'Sample manuscript', text: direct && directSentence ? directSentence : sentence },
    { title: 'Hu · Diabetes Care, 2011', text: '“…the Finnish Diabetes Prevention Study showed a 43% reduction in diabetes risk over a median of 7 years…”', doi: '10.2337/dc11-0442' },
    { title: 'Lindström et al. · The Lancet, 2006', text: '“…indicating 43% reduction in relative risk.”', doi: '10.1016/S0140-6736(06)69701-8' },
  ];
  const passage = excerpts[step];
  return <figure className="sample-sheet trail-sheet" aria-label="Sample citation trail">
    <figcaption>
      <span>Sample citation trail</span>
      <button className="proof-toggle" onClick={() => { setDirect(!direct); setStep(0); }}>
        {direct ? 'Restore citation ↶' : 'Cite the study directly →'}
      </button>
    </figcaption>
    <CitationPath marker={direct ? '[9]' : '[8]'} source="Hu 2011" origin="Lindström 2006" direct={direct} selected={step} onSelect={setStep} />
    <div className="proof-note" aria-live="polite">
      <strong>{passage.doi ? <a href={`https://doi.org/${passage.doi}`} target="_blank" rel="noreferrer">{passage.title} ↗</a> : passage.title}</strong>
      <p className="cite">{passage.text.split(/(43%|\[9\])/).map((word, i) => i % 2 ? <mark key={i}>{word}</mark> : word)}</p>
    </div>
  </figure>;
}

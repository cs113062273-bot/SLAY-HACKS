import { useEffect, useRef, useState } from 'react';
import { parseArxivInput } from '../engine/inputs';
import { analyze, reset, saveMode, savedMode, useSession, type Mode } from '../engine/session';
import { Brand } from './Brand';
import { SettingsButton } from './Settings';
import { Tabs } from './Tabs';

const repo = 'https://github.com/cs113062273-bot/SLAY-HACKS';

const inputs = [
  { value: 'file', label: 'Upload file' },
  { value: 'paste', label: 'Paste text' },
  { value: 'arxiv', label: 'Import arXiv' },
] as const;

const modes = [
  { value: 'quick', label: 'References', detail: 'Compare with scholarly records' },
  { value: 'full', label: 'References + claims', detail: 'Check claims, propose fixes · 136 MB once' },
] as const;

export function Landing() {
  const phase = useSession((s) => s.phase);
  const error = useSession((s) => s.error);
  const inputName = useSession((s) => s.inputName);
  const readProgress = useSession((s) => s.readProgress);
  const [method, setMethod] = useState<(typeof inputs)[number]['value']>('file');
  const [mode, setMode] = useState<Mode>(savedMode);
  const [over, setOver] = useState(false);
  const [text, setText] = useState('');
  const [arxiv, setArxiv] = useState('');
  const [inputError, setInputError] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const notice = useRef<HTMLDivElement>(null);
  const active = phase === 'reading';

  useEffect(() => {
    if (phase === 'reading' || phase === 'error') notice.current?.focus({ preventScroll: true });
  }, [phase]);

  function selectMethod(next: typeof method) {
    setMethod(next);
    setInputError('');
    if (phase === 'error') reset();
  }

  function onFiles(files: FileList | null) {
    const picked = files?.[0];
    if (!picked) return;
    if (!/\.(pdf|docx|bib|txt|md)$/i.test(picked.name) && picked.type !== 'application/pdf') {
      setInputError('Choose a PDF, DOCX, BibTeX, TXT or Markdown file.');
      return;
    }
    setInputError('');
    analyze({ kind: 'file', file: picked }, mode);
  }

  function importArxiv() {
    const id = parseArxivInput(arxiv);
    if (!id) {
      setInputError('Enter an arXiv ID such as 1706.03762 or paste its abstract or PDF URL.');
      return;
    }
    setInputError('');
    analyze({ kind: 'arxiv', id }, mode);
  }

  function cancel() {
    reset();
    requestAnimationFrame(() => document.getElementById(`input-tab-${method}`)?.focus());
  }

  return (
    <div className="landing">
      <a className="skip-link" href="#manuscript">Skip to audit</a>
      <header className="topbar landing-bar">
        <div className="page-width">
          <Brand />
          <nav aria-label="Product">
            <a href="#benchmarks">Evaluation</a>
            <SettingsButton />
          </nav>
        </div>
      </header>
      <main>
        <section className="hero page-width" aria-labelledby="audit-heading">
          <div className="hero-intro">
            <h1 id="audit-heading">Make every citation<br />say what the <em>source</em> says.</h1>
            <p className="lede">BibWarden checks each reference and citing sentence against the cited paper, follows the claim back to the work that paper credits, and proposes a correction built from the source’s own words.</p>
            <figure className="finding-preview repair-preview" aria-labelledby="finding-caption">
              <figcaption id="finding-caption"><span className="chip issue-chip tone-warn">Overstated effect</span><span>Sample manuscript, checked against Freedman et al., <i>N Engl J Med</i> 2012</span></figcaption>
              <p className="cite before">Drinking coffee <mark>reduces</mark> mortality <mark>by 30%</mark> in <mark>all adults</mark> [1].</p>
              <p className="cite after">Drinking coffee <ins>is associated with lower</ins> mortality in adults <ins>aged 50 to 71 years</ins> [1].</p>
              <dl>
                <div><dt>Source says</dt><dd className="cite">“a significant <b>inverse association</b> between coffee consumption and mortality” · “<b>50 to 71 years of age</b>” · no 30% figure</dd></div>
                <div><dt>Verifier support</dt><dd><span className="num">3%</span> as written → <span className="num ok">82%</span> corrected</dd></div>
              </dl>
              <a className="linkbtn" href="#sample-claims">Open the sample manuscript</a>
            </figure>
          </div>
          <section className="intake" id="manuscript" aria-labelledby="intake-heading" tabIndex={-1}>
            <header className="intake-header">
              <h2 id="intake-heading">Audit a manuscript</h2>
            </header>
            <fieldset className="mode" disabled={active}>
              <legend>Audit scope</legend>
              <div className="mode-options">
                {modes.map((option) => (
                  <label key={option.value}>
                    <input type="radio" name="mode" value={option.value} checked={mode === option.value} onChange={() => { setMode(option.value); saveMode(option.value); }} />
                    <span><b>{option.label}</b><small>{option.detail}</small></span>
                  </label>
                ))}
              </div>
            </fieldset>
            <Tabs id="input" label="Manuscript input" options={inputs} value={method} onChange={selectMethod} disabled={active} />
            <div className="input-panels" hidden={active}>
              <div role="tabpanel" id="input-panel-file" aria-labelledby="input-tab-file" hidden={method !== 'file'}>
                <div className={`drop${over ? ' over' : ''}`}
                  onDragOver={(event) => { event.preventDefault(); setOver(true); }}
                  onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
                  onDrop={(event) => { event.preventDefault(); setOver(false); onFiles(event.dataTransfer.files); }}>
                  <div className="upload-illustration" aria-hidden="true"><span /></div>
                  <strong>Drop your manuscript here</strong>
                  <span className="file-formats">PDF, DOCX, BibTeX, TXT or Markdown</span>
                  <button type="button" className="btn primary" onClick={() => file.current?.click()}>Choose a file</button>
                  <input ref={file} id="file-input" type="file" accept=".pdf,.docx,.bib,.txt,.md,application/pdf" hidden
                    onChange={(event) => { onFiles(event.target.files); event.target.value = ''; }} />
                </div>
              </div>
              <form role="tabpanel" id="input-panel-paste" aria-labelledby="input-tab-paste" hidden={method !== 'paste'}
                onSubmit={(event) => { event.preventDefault(); if (text.trim()) analyze({ kind: 'text', text }, mode); }}>
                <label htmlFor="paste-input">Manuscript or references</label>
                <textarea id="paste-input" name="manuscript" placeholder="Paste a manuscript with its bibliography, a reference list or BibTeX…" value={text}
                  onChange={(event) => { setText(event.target.value); if (phase === 'error') reset(); }} spellCheck={false} required />
                <div className="input-actions"><button type="submit" className="btn primary" disabled={!text.trim()}>Audit pasted text <span aria-hidden="true">↗</span></button></div>
              </form>
              <form role="tabpanel" id="input-panel-arxiv" aria-labelledby="input-tab-arxiv" hidden={method !== 'arxiv'}
                onSubmit={(event) => { event.preventDefault(); importArxiv(); }}>
                <label htmlFor="arxiv-input">arXiv ID or URL</label>
                <input id="arxiv-input" name="arxiv" autoComplete="off" spellCheck={false} placeholder="e.g. 1706.03762" value={arxiv}
                  aria-invalid={!!inputError || undefined} aria-describedby={inputError ? 'input-error' : undefined}
                  onChange={(event) => { setArxiv(event.target.value); setInputError(''); if (phase === 'error') reset(); }} required />
                <p>BibWarden fetches the public PDF from arXiv.</p>
                <div className="input-actions"><button type="submit" className="btn primary" disabled={!arxiv.trim()}>Fetch &amp; audit <span aria-hidden="true">↗</span></button></div>
              </form>
              {inputError && <p className="input-error" id="input-error" role="alert">{inputError}</p>}
            </div>
            {active && (
              <div className="reading-notice" tabIndex={-1} ref={notice}>
                <div role="status">
                  <strong>Reading manuscript…</strong>
                  <p>{inputName}</p>
                </div>
                <progress aria-label="Reading manuscript" value={readProgress > 0 ? readProgress : undefined} max={1} />
                <button type="button" className="btn" onClick={cancel}>Cancel</button>
              </div>
            )}
            {phase === 'error' && !inputError && (
              <div className="input-error audit-error" tabIndex={-1} ref={notice} role="alert">
                <strong>Couldn’t start the audit</strong>
                <p>{error}</p>
              </div>
            )}
            <footer className="intake-note">Your manuscript stays on this device. Citation details are sent to scholarly indexes.</footer>
          </section>
        </section>
        <section className="evaluation" id="benchmarks" aria-labelledby="evaluation-heading">
          <div className="page-width">
            <div className="evaluation-heading">
              <div>
                <h2 id="evaluation-heading">Measured results</h2>
                <p>Public benchmarks and eight frozen audits of previously unseen PDFs</p>
              </div>
              <a href={`${repo}/blob/main/docs/EVALUATION.md`} target="_blank" rel="noreferrer">Read the evaluation <span aria-hidden="true">↗</span></a>
            </div>
            <dl className="evaluation-metrics">
              <div><dt>Reference benchmark</dt><dd><strong>.971 F1</strong><span>best of five published checkers: .644</span></dd></div>
              <div><dt>HALLMARK held-out test</dt><dd><strong>.937 F1</strong><span>831 citations, no language model</span></dd></div>
              <div><dt>References recovered</dt><dd><strong>99.2%</strong><span>772 of 778 entries in 14 unseen PDFs</span></dd></div>
              <div><dt>False alarms</dt><dd><strong>4.5%</strong><span>35 of 772 references in the same audit</span></dd></div>
            </dl>
          </div>
        </section>
      </main>
      <footer className="footer page-width">
        <Brand />
        <a href={repo} target="_blank" rel="noreferrer">Source code <span aria-hidden="true">↗</span></a>
      </footer>
    </div>
  );
}

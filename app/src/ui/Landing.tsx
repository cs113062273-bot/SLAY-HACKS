import { useRef, useState } from 'react';
import { analyze, saveMode, savedMode, type Mode } from '../engine/session';
import { Brand } from './Brand';
import { SettingsButton } from './Settings';

const SAMPLES = [
  {
    title: 'NeurIPS 2025 preprint with fabricated references',
    note: 'arXiv 2510.21310v1 · 65 references · audited in Badalova & Mayr (2026)',
    run: () => analyze({ kind: 'sample', url: 'https://arxiv.org/pdf/2510.21310v1', name: 'arXiv 2510.21310v1', seed: `${import.meta.env.BASE_URL}samples/neurips.seed.json` }),
  },
  {
    title: 'Attention Is All You Need',
    note: 'arXiv 1706.03762 · 40 references · a clean control',
    run: () => analyze({ kind: 'sample', url: 'https://arxiv.org/pdf/1706.03762', name: 'Attention Is All You Need (arXiv 1706.03762)', seed: `${import.meta.env.BASE_URL}samples/attention.seed.json` }),
  },
  {
    title: 'Reference list with planted errors',
    note: '12 references · real fabrication patterns from NeurIPS 2025',
    run: (focusReference?: number) => analyze({ kind: 'sample', url: `${import.meta.env.BASE_URL}samples/planted.txt`, name: 'Reference list with planted errors', seed: `${import.meta.env.BASE_URL}samples/planted.seed.json`, focusReference }, 'quick'),
  },
];

/** Every number: source, version and conditions in the note; reproducible with app/scripts/bench-*.ts and ml/eval_shipped.py (README). */
const BENCH: { name: string; what: string; metric: string; bars: { label: string; v: number; ours?: boolean }[]; note: string }[] = [
  {
    name: 'Reference verification',
    what: '104 manually verified references (33 problematic) on which five published checkers were evaluated.',
    metric: 'F1',
    bars: [
      { label: 'Veracite', v: 0.971, ours: true },
      { label: 'Hallucinator (best of 5)', v: 0.644 },
    ],
    note: 'Badalova & Mayr 2026, Zenodo 10.5281/zenodo.21457492. The fourth frozen PDF audit flagged 18 of 469 extracted entries in error (3.84%).',
  },
  {
    name: 'Hallucinated-citation detection',
    what: 'HALLMARK v1.2 test_public: 825 citations, 14 fabrication types. Historical held-out run.',
    metric: 'F1',
    bars: [
      { label: 'Paid agent cascade', v: 0.986 },
      { label: 'Veracite (no LLM)', v: 0.959, ours: true },
      { label: 'Claude Sonnet 4.6', v: 0.916 },
    ],
    note: 'Reizinger et al. 2026; baselines from the paper. Cascade = bibtex-updater + Claude Sonnet 4.6 agent. OpenAlex quota ran out during our run.',
  },
];

/** Deep links: #sample-planted, #sample-neurips, #sample-attention, #arxiv-2510.21310v1 */
export function runFromHash(): boolean {
  const h = location.hash.slice(1);
  const s = { 'sample-neurips': 0, 'sample-attention': 1, 'sample-planted': 2 }[h];
  if (s !== undefined) {
    SAMPLES[s].run();
    return true;
  }
  const ax = h.match(/^arxiv-(\d{4}\.\d{4,5}(?:v\d+)?)$/);
  if (ax) {
    analyze({ kind: 'arxiv', id: ax[1] });
    return true;
  }
  return false;
}

export function Landing() {
  const [over, setOver] = useState(false);
  const [text, setText] = useState('');
  const [arxiv, setArxiv] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const [mode, setModeState] = useState<Mode>(savedMode);
  const pickMode = (m: Mode) => {
    saveMode(m);
    setModeState(m);
  };

  const onFiles = (fs: FileList | null) => {
    const f = fs?.[0];
    if (f) analyze({ kind: 'file', file: f });
  };

  return (
    <div className="landing">
      <header className="topbar">
        <Brand />
        <div className="spacer" />
        <SettingsButton />
      </header>
      <main>
        <section className="hero" aria-labelledby="audit-heading">
          <div className="hero-intro">
            <p className="hero-domain">Independent citation audit</p>
            <h1 id="audit-heading">One identifier.<br />Two different papers.</h1>
            <p className="lede">
              Check what your manuscript cites, then trace its claims to the evidence. Your manuscript stays on your device.
            </p>
            <div className="hero-actions">
              <button className="btn primary" onClick={() => SAMPLES[2].run(3)}>Investigate this citation</button>
              <a className="btn hero-upload" href="#manuscript">Audit a manuscript</a>
            </div>
            <a href="#benchmarks" className="hero-score"><strong>.959</strong> F1 on the historical HALLMARK test</a>
          </div>
          <figure className="evidence-case">
            <figcaption>
              <span>Reference audit</span>
              <span className="chip v-id_mismatch">Wrong identifier</span>
            </figcaption>
            <div className="case-id"><a href="https://arxiv.org/abs/2107.13586" target="_blank" rel="noreferrer">arXiv:2107.13586 ↗</a><span>Identifier as cited</span></div>
            <div className="case-papers">
              <div>
                <span>Manuscript reference</span>
                <h2>Efficient Few-Shot Learning with EFL</h2>
                <p>Wang et al. · 2021</p>
              </div>
              <div>
                <span>Resolved publication</span>
                <h2>Pre-train, Prompt, and Predict</h2>
                <p>Liu et al. · 2021</p>
              </div>
            </div>
            <dl className="case-diff">
              <div><dt>Identifier</dt><dd>Resolves</dd></div>
              <div className="conflict"><dt>Title</dt><dd>Mismatch</dd></div>
              <div className="conflict"><dt>Authors</dt><dd>Mismatch</dd></div>
              <div><dt>Year</dt><dd>Matches</dd></div>
            </dl>
            <p className="case-caption">Recorded case from a NeurIPS 2025 paper.</p>
          </figure>
        </section>
        <section className="intake-area" id="manuscript" aria-labelledby="intake-heading">
          <div className="intake-intro">
            <h2 id="intake-heading">Audit a manuscript</h2>
            <p>Review the bibliography first. Run claim checks when you’re ready to read the source evidence.</p>
            <div className="samples">
              <h3>Sample audits</h3>
              {SAMPLES.slice(0, 2).map((s) => (
                <button key={s.title} className="sample" onClick={() => s.run()}>
                  <b>{s.title}</b>
                  <small>{s.note}</small>
                  <span className="go">Open</span>
                </button>
              ))}
            </div>
          </div>
          <div className="intake">
            <div className="mode" role="radiogroup" aria-label="Audit depth">
              {(
                [
                  ['quick', 'Quick check', 'References only, fastest. Claim support stays one click away.'],
                  ['full', 'Full audit', 'References and claim support. Downloads 136 MB of models once.'],
                ] as const
              ).map(([m, label, help]) => (
                <button key={m} role="radio" aria-checked={mode === m} className={mode === m ? 'on' : ''} onClick={() => pickMode(m)}>
                  <b>{label}</b>
                  <small>{help}</small>
                </button>
              ))}
            </div>
            <div
              className={`drop${over ? ' over' : ''}`}
              role="button"
              tabIndex={0}
              onClick={() => file.current?.click()}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && file.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                onFiles(e.dataTransfer.files);
              }}
            >
              <strong>Drop a paper to audit</strong>
              <span>PDF, Word (.docx), BibTeX (.bib) or plain text. The file stays on your device.</span>
              <input ref={file} id="file-input" type="file" accept=".pdf,.docx,.bib,.txt,.md,application/pdf" hidden onChange={(e) => onFiles(e.target.files)} />
            </div>
            <div className="intake-row">
              <input id="arxiv-input" placeholder="arXiv ID or URL, e.g. 2510.21310" value={arxiv} onChange={(e) => setArxiv(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && arxiv.trim() && analyze({ kind: 'text', text: arxiv })} />
              <button className="btn" disabled={!arxiv.trim()} onClick={() => analyze({ kind: 'text', text: arxiv })}>
                Fetch &amp; audit
              </button>
            </div>
            <textarea id="paste-input" placeholder="…or paste a reference list, a BibTeX file, or a whole paper with its References section." value={text} onChange={(e) => setText(e.target.value)} />
            <div className="intake-row">
              <div style={{ flex: 1 }} />
              <button className="btn primary" disabled={!text.trim()} onClick={() => analyze({ kind: 'text', text })}>
                Audit pasted text
              </button>
            </div>
          </div>
        </section>
        <section className="how">
          <div>
            <div className="eyebrow">Read</div>
            <h3>Layout-aware parsing</h3>
            <p>Reads two-column PDFs and connects numbered and author–year citations to their bibliography entries.</p>
          </div>
          <div>
            <div className="eyebrow">Resolve</div>
            <h3>Scholarly indexes</h3>
            <p>Crossref, OpenAlex, Semantic Scholar, DataCite, Europe PMC and INSPIRE-HEP, plus GitHub and Hugging Face for software and models.</p>
          </div>
          <div>
            <div className="eyebrow">Cross-verify</div>
            <h3>Field by field</h3>
            <p>Title, every author, year, venue and identifier must point to the same record. That is what catches hijacked DOIs and swapped authors.</p>
          </div>
          <div>
            <div className="eyebrow">Ground</div>
            <h3>Claim support</h3>
            <p>Inspect the passages the local AI read and jump to the cited PDF page when available.</p>
          </div>
        </section>
        <section className="bench" id="benchmarks">
          <div className="eyebrow">Measured on public benchmarks</div>
          <div className="bench-grid">
            {BENCH.map((b) => (
              <div key={b.name} className="bench-row">
                <div className="bench-name">
                  <b>{b.name}</b>
                  <small>{b.what}</small>
                </div>
                <div className="bench-bars" role="img" aria-label={`${b.metric}: ${b.bars.map((x) => `${x.label} ${x.v.toFixed(3)}`).join(', ')}`}>
                  {b.bars.map((x) => (
                    <div key={x.label} className="bench-bar">
                      <span>{x.label}</span>
                      <i style={{ width: `${x.v * 100}%` }} className={x.ours ? 'ours' : undefined} />
                      <em className="num">{x.v.toFixed(2)}</em>
                    </div>
                  ))}
                  <small className="bench-note">{b.note}</small>
                </div>
                <div className="bench-metric">{b.metric}</div>
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer className="footer">
        <span>Document parsing and claim inference run locally. Reference details are sent to scholarly indexes.</span>
      </footer>
    </div>
  );
}

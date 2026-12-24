import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { AlertTier, FieldCheck, RefResult, Verdict } from '../core/types';
import { titleSim } from '../core/text';
import { compareClaimEffects, type ClaimFrame } from '../core/claimAlignment';
import { hasClaimSource } from '../engine/claimConfig';
import { MAX_TASKS, isProse, planClaimChecks } from '../engine/claimPlan';
import { formatReference, kindLabel, sourceLabel, toBibtex } from '../core/verify';
import { approveBibliographyField, attachSourcePdf, getState, markReferenceReviewed, removeSourcePdf, reset, retryClaimModel, retryUnchecked, runClaimAudit, SourceIdentityError, useSession, type ClaimCheck, type SourceIdentity } from '../engine/session';
import { Manuscript } from './Manuscript';
import { Brand } from './Brand';
import { Tabs } from './Tabs';
import { addedReferences, approvedChangeCount, approvedSentences, bibliographyCorrection, correctedBibtex, correctionLog, download, jsonReport, markdownReport, revisedManuscript } from './exporters';
import { ALERT, ALERT_ORDER, SUPPORT, VERDICT, VERDICT_ORDER, alertTier, isProblem, shortLabel } from './labels';
import { buildIssues, claimIssue, reviewLabel, type Issue } from './issues';
import { AlignmentTable, ClaimReview } from './ClaimReview';

type Filter = Verdict | AlertTier | 'problems' | null;
const isTier = (f: Filter): f is AlertTier => f === 'confirmed' || f === 'possible' || f === 'not_located';
const filterLabel = (f: Exclude<Filter, null>) => f === 'problems' ? 'Needs attention' : isTier(f) ? ALERT[f].label : VERDICT[f].label;

type Sel = { kind: 'ref'; i: number } | { kind: 'claim'; i: number } | null;
type Tab = 'issues' | 'refs' | 'claims';

export function Report() {
  const doc = useSession((s) => s.doc);
  const results = useSession((s) => s.results);
  const claims = useSession((s) => s.claims);
  const phase = useSession((s) => s.phase);
  const replayed = useSession((s) => s.replayed);
  const focusReference = useSession((s) => s.focusReference);
  const reviewed = useSession((s) => s.reviewed);
  const approvedRepairs = useSession((s) => s.approvedRepairs);
  const approvedSwaps = useSession((s) => s.approvedSwaps);
  const [tab, setTab] = useState<Tab>('issues');
  const [filter, setFilter] = useState<Filter>(null);
  const [q, setQ] = useState('');
  const [sel, setSel] = useState<Sel>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const [documentOrder, setDocumentOrder] = useState(false);

  function selectTab(next: Tab) {
    if (next === tab) return;
    setTab(next);
    setQ('');
    setSel(null);
  }

  const say = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(null), 1800);
  };

  const refRows = useMemo(() => {
    if (!doc) return [];
    const ql = q.trim().toLowerCase();
    // confirmed errors first, then differences to check, then works no index holds
    const rank = (i: number, r: RefResult | null) => reviewed[i] ? 100 : r && isProblem(r.verdict) ? ALERT_ORDER.indexOf(alertTier(r)!) * 10 + VERDICT_ORDER.indexOf(r.verdict) : r?.verdict === 'unchecked' ? 40 : 50;
    return doc.references
      .map((p, i) => ({ p, i, r: results[i] }))
      .filter(({ p, i, r }) => {
        if (ql && !p.raw.toLowerCase().includes(ql)) return false;
        if (!filter) return true;
        if (!r) return false;
        if (filter === 'problems') return isProblem(r.verdict) && !reviewed[i];
        if (isTier(filter)) return alertTier(r) === filter;
        return r.verdict === filter;
      })
      .sort((a, b) => documentOrder ? a.i - b.i : rank(a.i, a.r) - rank(b.i, b.r) || a.i - b.i);
  }, [doc, results, filter, q, documentOrder, reviewed]);

  const reviewAndAdvance = (i: number) => {
    markReferenceReviewed(i, true);
    const next = refRows.find((row) => row.i !== i && row.r && !reviewed[row.i] && isProblem(row.r.verdict));
    if (next) setSel({ kind: 'ref', i: next.i });
    say(next ? 'Marked reviewed' : 'Marked reviewed. No other issues in this view.');
  };

  const claimPhase = useSession((s) => s.claimPhase);
  const eligibleClaims = useSession((s) => s.eligibleClaims);
  const claimRows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const rows = claims.map((c, i) => ({ c, i })).filter(({ c }) => !ql || doc!.citances[c.citanceId].claim.toLowerCase().includes(ql));
    // once all claims are checked, list what needs action first (rows stay in document order while checks stream in)
    if (claimPhase !== 'done') return rows;
    const rank = (c: ClaimCheck) => ({ review: 0, supported: 1, unclear: 2, none: 3, mention: 4 })[reviewLabel(c) ?? 'unclear'];
    return rows.sort((a, b) => rank(a.c) - rank(b.c) || a.i - b.i);
  }, [claims, q, doc, claimPhase]);

  const issues = useMemo(() => doc ? buildIssues(doc, results, claims, reviewed, approvedRepairs, approvedSwaps) : [], [doc, results, claims, reviewed, approvedRepairs, approvedSwaps]);
  const issueRows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return ql ? issues.filter((x) => x.text.toLowerCase().includes(ql) || x.label.toLowerCase().includes(ql)) : issues;
  }, [issues, q]);

  const selected = sel && (tab === 'refs'
    ? sel.kind === 'ref' && refRows.some((row) => row.i === sel.i)
    : tab === 'claims' ? sel.kind === 'claim' && claimRows.some((row) => row.i === sel.i)
    : issueRows.some((x) => x.kind === sel.kind && x.i === sel.i)) ? sel : null;

  // Show the first available evidence immediately. When a fix arrives it can
  // take the lead until the reader chooses a row or interacts with the detail.
  function firstAvailable(): Sel {
    if (tab === 'issues') {
      if (location.hash === '#sample-trail') {
        const route = issueRows.find(x => x.kind === 'claim' && x.optional);
        if (route) return { kind: 'claim', i: route.i };
      }
      // the sample opens on the claim the landing page showed: the correction with the most edits
      if (location.hash === '#sample-claims') {
        const edits = (x: Issue) => x.kind === 'claim' ? claims[x.i]?.repair?.edits?.length ?? 0 : 0;
        const richest = issueRows.filter((x) => !x.resolved && x.fix).sort((a, b) => edits(b) - edits(a))[0];
        if (richest && edits(richest) > 1) return { kind: richest.kind, i: richest.i };
      }
      const first = issueRows.find((x) => !x.resolved && x.fix) ?? issueRows.find((x) => !x.resolved) ?? issueRows[0];
      return first ? { kind: first.kind, i: first.i } : null;
    }
    if (tab === 'claims') {
      const first = claimPhase === 'done' ? claimRows[0] : claimRows.find(({ c }) => c.status === 'done' && c.evidence.length);
      return first ? { kind: 'claim', i: first.i } : null;
    }
    if (focusReference !== undefined && refRows.some((row) => row.i === focusReference)) return { kind: 'ref', i: focusReference };
    const first = refRows.find(({ r }) => r && isProblem(r.verdict)) ?? (phase === 'done' || q ? refRows[0] : undefined);
    return first ? { kind: 'ref', i: first.i } : null;
  }
  const selection = selected ?? firstAvailable();
  const inviting = useSession(invitesClaims);
  const detail = useRef<HTMLElement>(null);
  useEffect(() => {
    if (detail.current) detail.current.scrollTop = 0;
  }, [selection?.kind, selection?.i, reading]);

  const listRef = useRef<HTMLDivElement>(null);
  function navigateRows(event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowDown', 'ArrowUp', 'j', 'k'].includes(event.key)) return;
    const rows = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('.row'));
    const current = rows.findIndex((row) => row === event.target);
    if (current < 0) return;
    event.preventDefault();
    const direction = event.key === 'ArrowDown' || event.key === 'j' ? 1 : -1;
    const next = rows[current + direction];
    next?.focus();
    next?.click();
  }
  useEffect(() => {
    listRef.current?.querySelector('.row.sel')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [selection?.kind, selection?.i, reading]);

  if (!doc) return null;
  const done = results.filter(Boolean).length;
  // the paper's own title when it was extracted cleanly, otherwise the file name / arXiv ID
  const inputName = getState().inputName ?? '';
  const heading = doc.title && doc.title.length >= 8 && doc.title.length <= 220 && !/^arxiv:|^\d+$/i.test(doc.title) ? doc.title : inputName;
  const openIssues = issues.filter((x) => !x.resolved && !x.optional).length;
  const trail = claims.findIndex(c => c.trail?.outcome === 'origin-supports' || c.trail?.outcome === 'recovered');
  const editCount = issues.filter(x => x.fix).length;
  const reviewTabs = [
    { value: 'issues', label: <>Issues{issues.length > 0 && <span className="count num">{openIssues}</span>}</> },
    { value: 'refs', label: <>References<span className="count num">{doc.references.length}</span></> },
    { value: 'claims', label: <>Claims{claims.length > 0 && <span className="count num" title={eligibleClaims ? `${eligibleClaims} eligible checks` : undefined}>
      {eligibleClaims && claims.length < eligibleClaims ? `${claims.length}/${eligibleClaims}` : claims.length}
    </span>}</> },
  ] as const;

  return (
    <div className="report">
      <a className="skip-link" href="#review-panel-refs" onClick={() => { setReading(false); selectTab('refs'); }}>Skip to reference review</a>
      <header className="topbar">
        <Brand />
        <div className="docname">
          <h1 title={heading}>{heading}</h1>
          <small>
            {replayed ? `Index snapshot · ${replayed} · ` : ''}
            {heading !== inputName && inputName && !inputName.toLowerCase().includes(heading.toLowerCase().slice(0, 20)) ? `${inputName} · ` : ''}
            {doc.stats.pages ? `${doc.stats.pages} pages · ` : ''}
            {doc.references.length} {doc.references.length === 1 ? 'reference' : 'references'} · {doc.citances.length} {doc.citances.length === 1 ? 'citing sentence' : 'citing sentences'}
            {doc.style !== 'unknown' ? ` · ${doc.style} citations` : ''}
          </small>
        </div>
        <div className="spacer" />
        {(reading || editCount > 0) && <button className="btn reader-switch" aria-pressed={reading} onClick={() => setReading(!reading)}>
          {reading ? '← Back to audit' : `Review edits (${editCount})`}
        </button>}
        <SourceStatus />
        <ExportMenu onDone={say} />
        <button className="btn" onClick={reset}>
          <span aria-hidden="true">+</span> New audit
        </button>
      </header>
      {reading ? <Manuscript initial={selection?.kind === 'claim' ? selection.i : undefined}
        inspect={(i) => { setReading(false); selectTab('claims'); setQ(''); setSel({ kind: 'claim', i }); }} /> : <>
      <Ledger issues={issues} filter={filter} setFilter={(f) => { setFilter(f); selectTab('refs'); setQ(''); setSel(null); }} openClaims={() => selectTab('claims')} openIssues={() => selectTab('issues')}
        openTrail={trail < 0 ? undefined : () => { selectTab('claims'); setQ(''); setSel({ kind: 'claim', i: trail }); }} />
      <main className="work">
        <div className="docket">
          <div className="docket-tabs">
            <Tabs id="review" label="Review type" options={reviewTabs} value={tab} onChange={selectTab} />
          </div>
            <div className="queue-view">
              <input id="list-search" className="search" type="search" aria-label={tab === 'refs' ? 'Search references' : tab === 'claims' ? 'Search claims' : 'Search issues'} placeholder={tab === 'refs' ? 'Search references…' : tab === 'claims' ? 'Search claims…' : 'Search issues…'} value={q} onChange={(e) => setQ(e.target.value)} />
              {tab === 'refs' && <select id="review-order" aria-label="Reference order" value={documentOrder ? 'document' : 'priority'} onChange={(event) => setDocumentOrder(event.target.value === 'document')}>
                <option value="priority">Needs attention first</option>
                <option value="document">Document order</option>
              </select>}
            </div>
          {tab === 'refs' && filter && <div className="active-filter">
            <span>{filterLabel(filter)}</span>
            <button className="linkbtn" onClick={() => { setFilter(null); setSel(null); }}>Clear filter</button>
          </div>}
          <div role="tabpanel" id={`review-panel-${tab}`} aria-labelledby={`review-tab-${tab}`} tabIndex={-1} className="list" ref={listRef} onKeyDown={navigateRows}>
            {tab === 'refs' &&
              refRows.map(({ p, i, r }) => {
                const v = r?.verdict ?? 'pending';
                return (
                  <button key={i} className={`row${selection?.kind === 'ref' && selection.i === i ? ' sel' : ''}`} aria-pressed={selection?.kind === 'ref' && selection.i === i} onClick={() => setSel({ kind: 'ref', i })}>
                    <span className={`stripe stripe-${v}`} />
                    <span className="idx">{shortLabel(p.label, i)}</span>
                    <span className="t">
                      <b>{p.title ?? p.raw}</b>
                      <small>{r && r.issues[0] && isProblem(r.verdict) ? <span className="why">{r.issues[0]}</span> : [p.authors.slice(0, 3).map((a) => a.family).join(', ') + (p.authors.length > 3 || p.etAl ? ' et al.' : ''), p.year].filter(Boolean).join(' · ')}</small>
                    </span>
                    {r ? reviewed[i] ? <span className="chip v-verified">Reviewed</span>
                      : isProblem(r.verdict) ? <span className={`chip a-${alertTier(r)}`} title={ALERT[alertTier(r)!].help}>{alertTier(r) === 'confirmed' ? VERDICT[v].short : ALERT[alertTier(r)!].short}</span>
                      : <span className={`chip v-${v}`}>{VERDICT[v].short}</span>
                      : <span className="chip v-pending">Checking</span>}
                  </button>
                );
              })}
            {tab === 'refs' && refRows.length === 0 && <p className="queue-empty">{q ? 'No references match your search.' : filter === 'problems' ? 'No references waiting for review.' : 'No references match this filter.'}</p>}
            {tab === 'issues' && <IssueList rows={issueRows} sel={selection} setSel={setSel} done={phase === 'done' && claimPhase !== 'running' && claimPhase !== 'loading-model'} verified={results.filter((r) => r && (r.verdict === 'verified' || r.verdict === 'verified_minor')).length} supported={claims.filter(c => reviewLabel(c) === 'supported').length} onVerified={() => selectTab('refs')} />}
            {tab === 'claims' && (q && !claimRows.length && claims.length ? <p className="queue-empty">No claims match your search.</p> : <ClaimList rows={claimRows} sel={selection} setSel={setSel} />)}
          </div>
          {(['issues', 'refs', 'claims'] as const).filter((t) => t !== tab).map((t) => <div key={t} role="tabpanel" id={`review-panel-${t}`} aria-labelledby={`review-tab-${t}`} hidden />)}
        </div>
        <section className="detail" ref={detail} onFocusCapture={() => {
          if (!selected && selection) setSel(selection);
        }} aria-label={selection?.kind === 'ref' ? 'Reference evidence' : 'Claim evidence'}>
          {selection?.kind === 'ref' && <RefDetail key={selection.i} i={selection.i} onToast={say} onReview={() => reviewAndAdvance(selection.i)} openClaim={(i) => { selectTab('claims'); setSel({ kind: 'claim', i }); }} />}
          {selection?.kind === 'claim' && <ClaimDetail key={selection.i} i={selection.i} openRef={(i) => { selectTab('refs'); setFilter(null); setSel({ kind: 'ref', i }); }} />}
          {!selection && tab === 'issues' && !q && <ClaimInvite open={() => selectTab('claims')} />}
          {!selection && tab === 'issues' && !(!q && inviting) && <div className="detail-placeholder">
            <h2>{q ? 'No matching issues' : 'Review queue'}</h2>
            <p>{q ? 'Try a different search.' : phase !== 'done' || claimPhase === 'running' || claimPhase === 'loading-model' ? 'Checking references and matching passages…' : 'No issues flagged in the completed checks.'}</p>
          </div>}
          {!selection && tab !== 'issues' && <div className="detail-placeholder">
            <h2>{tab === 'refs' ? 'Reference evidence' : 'Claim evidence'}</h2>
            <p>{tab === 'refs'
              ? phase === 'checking' && !done ? 'Scholarly records will appear as references are checked.' : 'Select a reference to compare it with the published record.'
              : claims.length ? 'Select a claim to read its source passages.' : 'Checked claims and their source passages will appear here.'}</p>
          </div>}
        </section>
      </main>
      </>}
      {toast && <div className="toast" role="status">{toast}</div>}
    </div>
  );
}

/* ------------------------------ ledger ------------------------------ */

function Ledger({ issues, filter, setFilter, openClaims, openIssues, openTrail }: { openTrail?: () => void; issues: Issue[]; filter: Filter; setFilter: (f: Filter) => void; openClaims: () => void; openIssues: () => void }) {
  const claimSelection = useSession((s) => s.claimSelection);
  const doc = useSession((s) => s.doc)!;
  const results = useSession((s) => s.results);
  const phase = useSession((s) => s.phase);
  const claims = useSession((s) => s.claims);
  const claimPhase = useSession((s) => s.claimPhase);
  const modelProgress = useSession((s) => s.modelProgress);
  const mode = useSession((s) => s.mode);
  const remainingClaims = useMemo(() =>
    claimSelection && (claimPhase === 'done' || claimPhase === 'unavailable') ? planClaimChecks(doc.citances, results, undefined, claims).remaining : 0,
  [claimSelection, claimPhase, doc.citances, results, claims]);
  const rs = results.filter((r): r is RefResult => !!r);
  const unchecked = rs.filter((r) => r.verdict === 'unchecked').length;
  const good = rs.filter((r) => r.verdict === 'verified' || r.verdict === 'verified_minor').length;
  const total = doc.references.length;
  const checked = claims.filter((c) => c.status === 'done');
  const missing = claims.filter((c) => c.status === 'no_source').length;
  const supported = claims.filter(c => reviewLabel(c) === 'supported').length;
  const open = issues.filter((x) => !x.resolved && !x.optional);
  const fixes = open.filter((x) => x.fix).length;
  // optional suggestions (a direct citation) are edits too, so the count matches "Review edits (n)"
  const optionalFixes = issues.filter((x) => !x.resolved && x.optional && x.fix).length;
  const approved = useSession(approvedChangeCount);
  const searching = claims.filter((c) => c.repairState === 'running' || c.repairState === 'queued').length;

  return (
    <div className="ledger summary" aria-label="Audit overview">
      <section>
        <div className="stat-label">References verified</div>
        <div className="score"><span className="val num">{good}</span><span className="of num">/{total}</span></div>
        <p>
          {phase === 'checking' ? (rs.length < total ? `Checking ${rs.length} of ${total}…` : 'Retrying unchecked…')
            : <button className="linkbtn" aria-pressed={filter === 'problems'} onClick={() => setFilter(filter === 'problems' ? null : 'problems')}>{rs.filter((r) => isProblem(r.verdict)).length} flagged</button>}
          {phase === 'done' && unchecked > 0 && <> · <button className="linkbtn" onClick={() => retryUnchecked()}>Retry {unchecked} unchecked</button></>}
        </p>
      </section>
      <section>
        <div className="stat-label">Claims checked
          {openTrail && <button className="trail-jump" onClick={openTrail}>Trace a citation →</button>}
        </div>
        {claimPhase === 'idle' && mode === 'quick' && doc.citances.length > 0 ? (
          <div className="claim-offer">
            <button className="btn primary" disabled={phase !== 'done'} onClick={() => { runClaimAudit(); openClaims(); }} title={phase !== 'done' ? 'Available when the reference check finishes' : undefined}>
              Check {doc.citances.length} citing {doc.citances.length === 1 ? 'sentence' : 'sentences'}
            </button>
          </div>
        ) : (
          <>
            <div className="score"><span className="val num">{checked.length}</span><span className="of num">/{claims.length || (claimPhase === 'idle' || claimPhase === 'loading-model' ? doc.citances.length : 0)}</span></div>
            <p>
              {claimPhase === 'idle' && (!doc.citances.length ? 'No in-text citations found' : phase === 'checking' ? `Preparing the verifier${modelProgress ? ` · ${Math.round(modelProgress * 100)}%` : '…'}` : 'Starting…')}
              {claimPhase === 'loading-model' && `Loading the verifier · ${Math.round(modelProgress * 100)}%`}
              {claimPhase === 'running' && `Reading cited passages…`}
              {claimPhase === 'done' && (claims.length ? <button className="linkbtn" onClick={openClaims}>{supported} supported as written{missing > 0 && ` · ${missing} without a source`}</button> : 'No checkable claims')}
              {claimPhase === 'unavailable' && <>The verifier could not load. <button className="linkbtn" onClick={() => void retryClaimModel()}>Try again</button></>}
            </p>
            {claimPhase === 'loading-model' && <div className="progress"><i style={{ width: `${modelProgress * 100}%` }} /></div>}
            {remainingClaims > 0 && <button className="linkbtn" disabled={phase !== 'done'} onClick={() => runClaimAudit()}>{remainingClaims > MAX_TASKS ? `Check the next ${MAX_TASKS}` : `Check ${remainingClaims} more`}</button>}
          </>
        )}
      </section>
      <section className="issues-stat">
        <div className="stat-label">Actionable issues</div>
        <div className="score"><button className={`val num linkbtn${open.length ? ' has-issues' : ''}`} onClick={openIssues}>{open.length}</button></div>
        <p>{searching ? `Searching corrections · ${searching} left` : fixes ? `${fixes} ${fixes === 1 ? 'correction' : 'corrections'} ready to approve` : approved ? `${approved} approved` : open.length ? 'Select an issue to review' : phase === 'done' && claimPhase !== 'running' && claimPhase !== 'loading-model' ? 'No open flags' : 'Checking…'}
          {fixes > 0 && optionalFixes > 0 && ` · ${optionalFixes} optional`}
          {fixes > 0 && approved > 0 && ` · ${approved} approved`}</p>
      </section>
    </div>
  );
}

/* ------------------------------ issues list ------------------------------ */

function IssueList({ rows, sel, setSel, done, verified, supported, onVerified }: { rows: Issue[]; sel: Sel; setSel: (s: Sel) => void; done: boolean; verified: number; supported: number; onVerified: () => void }) {
  if (!rows.length && !done) return <p className="queue-empty">Issues appear here as references and claims are checked.</p>;
  const first = rows.findIndex((x) => x.resolved);
  const firstOptional = rows.findIndex((x) => x.optional && !x.resolved);
  return (
    <>
      {rows.map((x, k) => (
        <div key={`${x.kind}${x.i}`}>
          {k === firstOptional && <div className="queue-group">Optional · cite the earlier study</div>}
          {k === first && <div className="queue-group">Resolved</div>}
          <button className={`row issue-row${sel?.kind === x.kind && sel.i === x.i ? ' sel' : ''}${x.resolved ? ' resolved' : ''}`} aria-pressed={sel?.kind === x.kind && sel.i === x.i} onClick={() => setSel({ kind: x.kind, i: x.i })}>
            <span className={`dot tone-${x.resolved ? 'ok' : x.tone}`} aria-hidden="true" />
            <span className="t">
              <b>{x.label}</b>
              <small><span className="mono">[{x.refNo}]</span> {x.text}</small>
            </span>
            {x.resolved ? <span className="row-state ok">{x.kind === 'claim' ? 'Fixed' : 'Reviewed'}</span> : x.optional ? <span className="row-state opt">Optional</span> : x.fix ? <span className="row-state fix">Fix ready</span> : null}
          </button>
        </div>
      ))}
      {done && <button className="row issue-row verified-row" onClick={onVerified}>
        <span className="dot tone-ok" aria-hidden="true" />
        <span className="t"><b>Verified</b><small>{verified} {verified === 1 ? 'reference' : 'references'}{supported ? ` · ${supported} ${supported === 1 ? 'claim' : 'claims'} supported as written` : ''}</small></span>
      </button>}
    </>
  );
}

/* ------------------------------ claims list ------------------------------ */

function ClaimList({ rows, sel, setSel }: { rows: { c: ClaimCheck; i: number }[]; sel: Sel; setSel: (s: Sel) => void }) {
  const doc = useSession((s) => s.doc)!;
  const mode = useSession((s) => s.mode);
  const claimPhase = useSession((s) => s.claimPhase);
  const phase = useSession((s) => s.phase);
  if (!rows.length) {
    if (doc.citances.length && mode === 'quick' && claimPhase === 'idle')
      return (
        <div className="queue-empty claim-start">
          <p>{phase === 'done' ? `Check ${doc.citances.length} citing ${doc.citances.length === 1 ? 'sentence' : 'sentences'} against the cited passages.` : 'Claim checks are available after the reference audit.'}</p>
          {phase === 'done' && <button className="btn" onClick={() => runClaimAudit()}>Check claim support</button>}
        </div>
      );
    return <p className="queue-empty">{!doc.citances.length ? 'No in-text citations found.' : claimPhase === 'done' ? 'No eligible claims were found.' : 'Claims appear here as they are checked.'}</p>;
  }
  return (
    <>
      {rows.map(({ c, i }) => {
        const ci = doc.citances[c.citanceId];
        const lab = reviewLabel(c);
        const stripe = lab === 'supported' ? 'verified' : lab === 'review' ? 'metadata_error' : 'pending';
        return (
          <button key={i} className={`row${sel?.kind === 'claim' && sel.i === i ? ' sel' : ''}`} aria-pressed={sel?.kind === 'claim' && sel.i === i} onClick={() => setSel({ kind: 'claim', i })}>
            <span className={`stripe stripe-${stripe}`} />
            <span className="idx">{shortLabel(doc.references[c.refIndex].label, c.refIndex)}</span>
            <span className="t">
              <b className="cite" style={{ fontWeight: 400 }}>{ci.claim}</b>
              <small>{claimIssue(c)?.label ?? (c.note ? c.note : c.sourceKind ? `Checked against ${c.sourceKind}` : c.status === 'queued' ? 'Queued' : '')}</small>
            </span>
            {lab ? <span className={`chip s-${lab}`}>{SUPPORT[lab].label}</span> : <span className="skeleton" />}
          </button>
        );
      })}
    </>
  );
}

/* ------------------------------ reference detail ------------------------------ */

const FIELD_NAME: Record<FieldCheck['field'], string> = { title: 'Title', authors: 'Authors', year: 'Year', venue: 'Venue', identifier: 'Identifier', pages: 'Vol. / pages' };

function StatusIcon({ s }: { s: FieldCheck['status'] }) {
  if (s === 'match') return <span className="ok" aria-label="matches">✓</span>;
  if (s === 'minor') return <span className="warn" aria-label="minor difference">≈</span>;
  if (s === 'mismatch' || s === 'missing') return <span className="bad" aria-label="mismatch">✕</span>;
  return <span aria-label="not compared">–</span>;
}

function ManuscriptPage({ page }: { page: number | undefined }) {
  const url = useSession((s) => s.manuscriptUrl);
  if (!page || !url) return null;
  return <a className="document-page" href={`${url}#page=${page}`} target="_blank" rel="noreferrer">PDF page {page} ↗</a>;
}

/** Check this reference's claims against the reader's own PDF of the cited work (read locally, never uploaded). */
function OwnSource({ i, onToast }: { i: number; onToast: (m: string) => void }) {
  const own = useSession((s) => s.userSources[i]);
  const phase = useSession((s) => s.phase);
  const claimPhase = useSession((s) => s.claimPhase);
  const [busy, setBusy] = useState(false);
  const [doubt, setDoubt] = useState<{ file: File; identity: SourceIdentity } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const ready = phase === 'done' && claimPhase !== 'loading-model' && claimPhase !== 'running' && !busy;
  async function pick(file: File | undefined, approved = false) {
    if (!file) return;
    setBusy(true);
    setDoubt(null);
    try {
      const { passages, identity } = await attachSourcePdf(i, file, approved);
      onToast(`Checked against ${passages} passages from ${file.name}${identity.status === 'unconfirmed' ? ' (not confirmed as the cited work)' : ''}`);
    } catch (e) {
      if (e instanceof SourceIdentityError) setDoubt({ file, identity: e.identity });
      else onToast((e as Error).message);
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }
  const id = own?.identity;
  return (
    <div className="own-source">
      {doubt ? (
        <div className="callout warn" role="alert">
          <b>{doubt.file.name} does not look like the cited work.</b> {doubt.identity.conflict
            ? <>Its first page {doubt.identity.conflict}: the citation's identifier is wrong, so this file is probably that other work.</>
            : <>Its first pages show no confirmed DOI or arXiv ID, and not enough of the title and first author{doubt.identity.matched.length ? ` (found: ${doubt.identity.matched.join(', ')})` : ''}.</>}
          Claims checked against the wrong paper are meaningless.
          <div className="own-actions">
            <button className="btn" onClick={() => pick(doubt.file, true)}>Use it anyway, marked unconfirmed</button>
            <button className="btn ghost" onClick={() => setDoubt(null)}>Cancel</button>
          </div>
        </div>
      ) : (
        <p>{own ? <>Claims are checked against <b>{own.name}</b> ({own.sentences.length} passages).{' '}
          {id?.status === 'unconfirmed' ? <span className="identity-bad">Not confirmed as the cited work (you approved it).</span>
            : <span className="identity-ok">{id?.status === 'confirmed' ? 'Identified' : 'Probably the cited work'}: {id?.matched.join(', ')}.</span>}{' '}
          The file stays on this device.</>
          : 'Only the abstract or open full text is checked. If you have the cited paper, check its claims against your copy. The file stays on this device.'}</p>
      )}
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
      <div className="own-actions">
        <button className="btn" disabled={!ready} onClick={() => input.current?.click()}>{busy ? 'Reading PDF…' : own ? 'Use another PDF' : 'Check against my PDF'}</button>
        {own && <button className="btn ghost" disabled={!ready} onClick={() => removeSourcePdf(i)}>Remove my PDF</button>}
      </div>
    </div>
  );
}

/** the reference detail's title says what was found, in words */
const HEADLINE: Record<Verdict, string> = {
  verified: 'Matches the published record',
  verified_minor: 'Matches the published record, with small differences',
  metadata_error: 'The published record has different details',
  id_mismatch: 'This identifier points to another work',
  fabricated: 'No published work matches this reference',
  not_found: 'Not found in the scholarly indexes',
  unverifiable: 'The indexes cannot confirm this work',
  retracted: 'This work has been retracted',
  unchecked: 'The indexes did not answer',
};

function RefDetail({ i, onToast, onReview, openClaim }: { i: number; onToast: (m: string) => void; onReview: () => void; openClaim: (ci: number) => void }) {
  const doc = useSession((s) => s.doc)!;
  const r = useSession((s) => s.results[i]);
  const claims = useSession((s) => s.claims);
  const phase = useSession((s) => s.phase);
  const claimPhase = useSession((s) => s.claimPhase);
  const reviewed = useSession((s) => s.reviewed[i]);
  const approved = useSession((s) => s.approvedFields[i]);
  const p = doc.references[i];
  const myClaims = claims.map((c, ci) => ({ c, ci })).filter(({ c }) => c.refIndex === i);
  // prose first: equations and table text the PDF layer attached to a marker go last, behind "Show all"
  const citing = doc.citances.filter((c) => c.refIndices.includes(i))
    .sort((a, b) => Number(isProse(b.sentence)) - Number(isProse(a.sentence)));
  const [expandedRef, setExpandedRef] = useState<number>();
  const shownCiting = expandedRef === i ? citing : citing.slice(0, 3);

  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      onToast(`${what} copied`);
    } catch {
      onToast('Copy failed; select the text instead');
    }
  };

  if (!r)
    return (
      <>
        <div className="dhead">
          <span className="ref-no">[{shortLabel(p.label, i)}]</span>
          <span className="skeleton" />
        </div>
        <p className="citetext">{p.raw}</p>
        <p className="empty">Searching the indexes…</p>
      </>
    );
  const v = VERDICT[r.verdict];
  // A wrong-identifier or missing reference can carry a loosely similar record; showing it as the match
  // (with Copy BibTeX) would read as the correction. Only show it when it really is the cited work.
  const showMatch = !!r.match && (!['id_mismatch', 'fabricated', 'not_found'].includes(r.verdict) || !p.title || titleSim(p.title, r.match.title) >= 0.85);
  const tone =r.verdict === 'verified' ? 'ok' : r.verdict === 'verified_minor' || r.verdict === 'unverifiable' ? 'muted' : r.verdict === 'metadata_error' ? 'warn' : 'bad';
  const conflict = r.verdict === 'id_mismatch' ? r.checks.find((check) => check.field === 'identifier' && check.status === 'mismatch' && check.found) : undefined;
  const identifier = conflict?.cited?.match(/^(doi|arxiv):(.+)$/i);
  const citedIdentifier = identifier && (identifier[1].toLowerCase() === 'doi' ? 'https://doi.org/' : 'https://arxiv.org/abs/') + encodeURI(identifier[2]);
  const publishedUrl = showMatch && r.match
    ? r.match.doi ? `https://doi.org/${r.match.doi}` : r.match.arxivId ? `https://arxiv.org/abs/${r.match.arxivId}` : r.match.url
    : undefined;
  const catalogUrl = p.urls.find((url) => /^https:\/\/ascl\.net\/\d{4}\.\d{3,4}\/?$/i.test(url));
  return (
    <>
      <div className="dhead">
        <span className="ref-no">[{shortLabel(p.label, i)}]</span>
        {alertTier(r) && <span className={`chip a-${alertTier(r)}`} title={ALERT[alertTier(r)!].help}>{ALERT[alertTier(r)!].label}</span>}
        <span className={`chip v-${r.verdict}`}>{v.label}</span>
        <span className="eyebrow" style={{ marginLeft: 4 }}>{kindLabel(p.kind)}</span>
        <ManuscriptPage page={doc.refPages?.[i]} />
      </div>
      <div className="detail-heading">
        <h2 className="detail-title">{conflict ? 'This identifier points to another work' : r.verdict === 'fabricated' && r.issues.some((x) => /placeholder|template/i.test(x)) ? 'This reference contains placeholder text' : HEADLINE[r.verdict]}</h2>
        {isProblem(r.verdict) && (
          <button className={reviewed ? 'btn' : 'btn primary'} onClick={() => reviewed ? markReferenceReviewed(i, false) : onReview()}>
            {reviewed ? 'Return to review queue' : 'Mark reviewed and continue'}
          </button>
        )}
      </div>
      <div className={`citation-comparison${conflict ? ' identifier-conflict' : ''}`}>
        <section>
          <h3>In the manuscript</h3>
          <p className="cite">{p.raw}</p>
        </section>
        <section>
          <h3>{conflict ? 'Identifier resolves to' : showMatch ? 'Matched publication' : 'Scholarly record'}</h3>
          <p className="cite">{conflict?.found ?? (showMatch && r.match ? formatReference(r.match) : r.verdict === 'unchecked' ? 'No answer from the indexes yet' : 'No matching publication found')}</p>
          {citedIdentifier
            ? <a href={citedIdentifier} target="_blank" rel="noreferrer">Open cited identifier ↗</a>
            : publishedUrl ? <a href={publishedUrl} target="_blank" rel="noreferrer">Open published record ↗</a>
            : catalogUrl && <a href={catalogUrl} target="_blank" rel="noreferrer">Open software catalog entry ↗</a>}
        </section>
      </div>
      {r.alert && <p className={`alert-basis tier-${r.alert.tier}`}>{r.alert.basis}</p>}
      {(!conflict || r.issues.length > 1) && <div className={`callout ${tone}`}>
        {r.issues.length ? (
          <ul>
            {r.issues.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        ) : (
          v.help
        )}
      </div>}

      {r.checks.length > 0 && (
        <table className="diff reference-diff">
          <caption>Field comparison</caption>
          <thead>
            <tr>
              <th>Field</th>
              <th aria-label="Status" />
              <th>As cited</th>
              <th>Published record</th>
            </tr>
          </thead>
          <tbody>
            {r.checks.map((c, k) => {
              const correction = bibliographyCorrection(doc, r, c);
              const included = correction && approved?.[correction.key] === correction.value;
              return <tr key={k} className={c.status === 'mismatch' ? 'field-conflict' : undefined}>
                <td>{FIELD_NAME[c.field]}</td>
                <td className="st">
                  <StatusIcon s={c.status} />
                </td>
                <td className={c.field === 'title' ? 'cite' : c.field === 'identifier' ? 'mono' : ''}>{c.cited || '—'}</td>
                <td className={c.field === 'title' ? 'cite' : c.field === 'identifier' && c.status === 'match' ? 'mono' : ''}>
                  {c.found || '—'}
                  {c.note && <span className="note">{c.note}</span>}
                  {correction && (
                    <label className="approve-field" title={correction.value}>
                      <input type="checkbox" checked={!!included} onChange={(event) => approveBibliographyField(i, correction.key, event.target.checked ? correction.value : undefined)} />
                      Use published {FIELD_NAME[c.field].toLowerCase()} in export
                    </label>
                  )}
                </td>
              </tr>;
            })}
          </tbody>
        </table>
      )}

      {showMatch && r.match && (
        <>
          <div className="section-h">
            <h3>{conflict ? 'Matched work' : 'Bibliography'}</h3>
            <small>{sourceLabel(r.match.source)}</small>
          </div>
          {conflict && <p className="cite">{formatReference(r.match)}</p>}
          <div className="fix-actions">
            {conflict && publishedUrl && <a className="btn" href={publishedUrl} target="_blank" rel="noreferrer">Open matched work ↗</a>}
            {r.verdict !== 'retracted' && r.verdict !== 'id_mismatch' && <button className="btn" onClick={() => copy(toBibtex(r.match!), 'Published record BibTeX')}>
              Copy BibTeX
            </button>}
          </div>
        </>
      )}

      {r.suggestedFix && r.verdict === 'metadata_error' && (
        <>
          <div className="section-h">
            <h3>Suggested correction</h3>
            <small>built from the published record</small>
          </div>
          <pre className="fix">{r.suggestedFix}</pre>
          <div className="fix-actions">
            <button className="btn" onClick={() => copy(r.suggestedFix!, 'Correction')}>
              Copy correction
            </button>
          </div>
        </>
      )}

      {citing.length > 0 && (
        <>
          <div className="section-h">
            <h3>Cited in the text</h3>
            <small>
              {citing.length} sentence{citing.length > 1 ? 's' : ''}
            </small>
          </div>
          {citing.some((c) => c.kind === 'claim') && hasClaimSource(r) && <OwnSource i={i} onToast={onToast} />}
          {shownCiting.map((c) => {
            const cc = myClaims.find((x) => doc.citances[x.c.citanceId].id === c.id);
            const canCheck = c.kind === 'claim' && hasClaimSource(r);
            const canStart = phase === 'done' && claimPhase !== 'loading-model' && claimPhase !== 'running';
            return <ClaimCard key={c.id} claim={c.sentence} marker={c.marker} check={cc?.c} onOpen={cc ? () => openClaim(cc.ci) : undefined}
              onCheck={!cc && canCheck ? () => runClaimAudit({ citanceId: c.id, refIndex: i }) : undefined} checking={!canStart} />;
          })}
          {citing.length > shownCiting.length && <button className="linkbtn show-all-citing" onClick={() => setExpandedRef(i)}>Show all {citing.length} sentences</button>}
        </>
      )}

      {r.candidates.length > 0 && !r.match && (
        <details className="other-records">
          <summary>Other records considered</summary>
          {r.candidates.slice(0, 3).map((c, k) => (
            <p key={k} className="cite" style={{ margin: '0 0 8px', color: 'var(--ink-2)' }}>
              {formatReference(c)} <span className="eyebrow">{sourceLabel(c.source)}</span>
            </p>
          ))}
        </details>
      )}

      <div className="section-h">
        <h3>Sources consulted</h3>
      </div>
      <div className="sources">
        {r.sourcesQueried.map((s) => {
          // a source that answered one lookup and timed out on a later one still informed the result
          const silent = r.sourcesFailed.includes(s) && !r.sourcesAnswered?.includes(s);
          return (
            <span key={s} className={silent ? 'failed' : ''} title={silent ? 'Did not respond' : 'Answered'}>
              {sourceLabel(s)}
              {silent ? ' (no response)' : ''}
            </span>
          );
        })}
      </div>
    </>
  );
}

/* ------------------------------ claims ------------------------------ */

function highlight(sentence: string, marker: string) {
  const k = sentence.indexOf(marker);
  if (k < 0) return sentence;
  return (
    <>
      {sentence.slice(0, k)}
      <mark>{marker}</mark>
      {sentence.slice(k + marker.length)}
    </>
  );
}

function Gauge({ probs }: { probs?: Record<string, number> }) {
  if (!probs) return null;
  const description = `Original model scores · Supported ${Math.round(probs.ACCURATE * 100)}% · Not substantiated ${Math.round(probs.NOT_ACCURATE * 100)}% · Unrelated ${Math.round(probs.NEI * 100)}%`;
  return (
    <span className="gauge" role="img" aria-label={description} title={description}>
      <i style={{ width: `${probs.ACCURATE * 100}%`, background: 'var(--ok)' }} />
      <i style={{ width: `${probs.NOT_ACCURATE * 100}%`, background: 'var(--warn)' }} />
      <i style={{ width: `${probs.NEI * 100}%`, background: 'var(--bad)' }} />
    </span>
  );
}

function ClaimCard({ claim, marker, check, onOpen, onCheck, checking }: { claim: string; marker: string; check?: ClaimCheck; onOpen?: () => void; onCheck?: () => void; checking?: boolean }) {
  const lab = check ? reviewLabel(check) : null;
  return (
    <div className="claim">
      <div className="meta">
        {lab ? <span className={`chip s-${lab}`}>{SUPPORT[lab].label}</span> : check ? <span className="skeleton" /> : <span className="chip s-none">Not checked</span>}
        {check?.sourceKind && <span>against {check.sourceKind === 'your PDF' ? 'your PDF' : `the ${check.sourceKind}`}</span>}
        <span className="gauge-wrap" style={{ marginLeft: 'auto', display: 'flex', gap: 8, alignItems: 'center' }}>
          <Gauge probs={check?.probs} />
          {onCheck && <button className="btn ghost" disabled={checking} onClick={onCheck}>Check this claim</button>}
          {onOpen && (
            <button className="btn ghost" style={{ height: 24, padding: '0 6px' }} onClick={onOpen}>
              Evidence →
            </button>
          )}
        </span>
      </div>
      <p className="q">{highlight(claim, marker)}</p>
    </div>
  );
}

const SHARE_STOP = new Set('this that these those with from have been were which their there about into than then when where while also such using used based both more most other some very between within across over under after before among each'.split(' '));

/** Underline the content words a passage shares with the claim (why it was retrieved). */
function markShared(text: string, claim: string) {
  const stem = (w: string) => w.toLowerCase().replace(/(ing|ed|es|s)$/, '');
  const claimWords = new Set((claim.match(/[\p{L}\d][\p{L}\d-]{3,}/gu) ?? []).map(stem).filter((w) => !SHARE_STOP.has(w)));
  const parts = text.split(/([\p{L}\d][\p{L}\d-]{3,})/u);
  return parts.map((p, j) => (j % 2 === 1 && claimWords.has(stem(p)) && !SHARE_STOP.has(p.toLowerCase()) ? <u key={j} className="shared">{p}</u> : p));
}

function describeFrame(frame: ClaimFrame) {
  const { conditions: { comparator, time, count, population, setting }, measure, significance } = frame;
  const quantity = measure && (measure.unit === '%' ? `${+measure.value.toFixed(3)}%` : `${measure.value} ${measure.unit}`);
  const interval = measure?.interval && `${measure.interval.confidence}% CI ${measure.interval.low}–${measure.interval.high}`;
  return [frame.negated ? 'Negated ' + frame.relation : frame.relation, [quantity, interval].filter(Boolean).join(', '), [count, population].filter(Boolean).join(' '), comparator && 'vs. ' + comparator, time, setting, significance].filter(Boolean).join(' · ');
}

/** quick mode finished with nothing flagged: the next question is whether the sources say what the text claims */
const invitesClaims = (s: ReturnType<typeof getState>) => s.phase === 'done' && s.claimPhase === 'idle' && s.mode === 'quick' && !!s.doc?.citances.length;
function ClaimInvite({ open }: { open: () => void }) {
  const show = useSession(invitesClaims);
  const n = useSession((s) => s.doc?.citances.length ?? 0);
  const refs = useSession((s) => s.doc?.references.length ?? 0);
  if (!show) return null;
  return (
    <div className="claim-invite">
      <p className="invite-kicker">{refs} references checked</p>
      <h2>Does each source <em>say that?</em></h2>
      <p>Your draft cites its references in {n} {n === 1 ? 'sentence' : 'sentences'}. Read each one against the cited paper, see where the wording goes further than the evidence, and get a correction you can approve.</p>
      <button className="btn primary" onClick={() => { runClaimAudit(); open(); }}>Check {n} citing {n === 1 ? 'sentence' : 'sentences'}</button>
      <small>136 MB model, downloaded once</small>
    </div>
  );
}

function ClaimDetail({ i, openRef }: { i: number; openRef: (ri: number) => void }) {
  const doc = useSession((s) => s.doc)!;
  const c = useSession((s) => s.claims[i]);
  const r = useSession((s) => s.results[c.refIndex]);
  const ci = doc.citances[c.citanceId];
  const manuscriptPage = doc.sentencePages?.[ci.sentenceIndex];
  const sourceUrl = c.sourceUrl && /^(?:https?:\/\/|blob:)/i.test(c.sourceUrl) ? c.sourceUrl : undefined;
  const lab = reviewLabel(c);
  const refLabel = (ri: number) => `[${shortLabel(doc.references[ri].label, ri)}]`;
  const alignment = c.status === 'done' ? compareClaimEffects(ci.claim, c.evidence).filter(({ observations }) => observations.length) : [];
  const m = r?.match;
  const sourceName = m ? `${m.authors[0]?.family ?? m.title.split(' ').slice(0, 4).join(' ')}${m.authors.length > 1 ? ' et al.' : ''}${m.year ? ` ${m.year}` : ''}` : `Reference ${refLabel(c.refIndex)}`;
  const issue = claimIssue(c);
  return (
    <>
      <div className="dhead">
        <span className="ref-no">Original claim → [{shortLabel(doc.references[c.refIndex].label, c.refIndex)}]</span>
        {issue && <span className={`chip issue-chip tone-${issue.tone}`}>{issue.label}</span>}
        {issue ? null : lab ? <span className={`chip s-${lab}`}>{SUPPORT[lab].label}</span> : c.status === 'done' ? <span className="chip s-none">Evidence only</span> : <span className="skeleton" />}
        {c.basis === 'parts' && <span className="basis">Label from its parts</span>}
      </div>
      <ClaimReview i={i} sourceUrl={sourceUrl} sourceName={sourceName} />
      {c.sourceKind === 'your PDF' && c.sourceIdentity === 'unconfirmed' && (
        <div className="callout warn">Checked against your PDF, which was not confirmed as the cited work. Treat this result with caution.</div>
      )}
      <details className="claim-more">
        <summary>Details <span>Dimension table, verifier reading and every passage it read</span></summary>
      <AlignmentTable i={i} />
      <div className="section-h verifier-h">
        <h3>How the verifier read the original claim</h3>
        {c.probs && <span className="conf">{c.basis === 'parts' ? 'Model scores for the whole text (not the basis of this label)' : c.scope ? 'Model scores for the cited part' : 'Model scores'} <Gauge probs={c.probs} /></span>}
        <ManuscriptPage page={manuscriptPage} />
      </div>
      {c.scope && (
        <p className="claim-scope"><span>{c.scope.attribution === 'shared' ? 'Checked for this citation (could also belong to another citation in the sentence):' : 'Checked for this citation:'}</span> <span className="cite">{c.scope.text}</span></p>
      )}
      {(lab || c.note) && (
        <div className={`callout ${lab === 'supported' ? 'ok' : lab === 'review' ? 'warn' : 'muted'}`}>
          {c.note ?? (lab && SUPPORT[lab].help)}
          {c.unrelated && ' The retrieved passages barely touch the topic of this sentence, which can mean the wrong work is cited.'}
          {c.sourceKind === 'abstract' && lab !== 'supported' && ' Only the abstract was available, so the full paper may still contain support.'}
        </div>
      )}
      {c.effectProbe && c.probs && (
        <section className="effect-probe" aria-label="Effect direction">
          <div className="section-h">
            <h3>Effect direction</h3>
            <small>Support scores on the same passages</small>
          </div>
          <dl className="probe-scores">
            <div><dt>As written</dt><dd>{Math.round(c.probs.ACCURATE * 100)}%</dd></div>
            <div><dt>Opposite direction</dt><dd>{Math.round(c.effectProbe.support * 100)}%</dd></div>
          </dl>
          <p className="cite">{c.effectProbe.opposite}</p>
        </section>
      )}
      {c.parts && c.parts.length > 1 && (
        <section className="claim-parts" aria-label="Parts of this claim">
          <div className="section-h">
            <h3>Parts of this claim</h3>
            <small>Each part checked against its own closest passages</small>
          </div>
          <ul>
            {c.parts.map((part, k) => {
              const checked = part.status === undefined || part.status === 'done';
              const pl = part.label ?? (part.support >= 0.5 ? 'supported' : 'unclear');
              return (
                <li key={k} className={!checked ? 'part-failed' : pl === 'supported' ? 'part-supported' : 'part-open'}>
                  <div className="part-head">
                    <span className="cite">{part.text}</span>
                    {checked ? <span className={`chip s-${pl}`}>{SUPPORT[pl].label}</span> : <span className="chip s-none">{part.status === 'too long' ? 'Too long to check' : 'Not checked'}</span>}
                    {checked && <span className="part-score num" title="Verifier support for this part">{Math.round(part.support * 100)}%</span>}
                  </div>
                  {(part.bound || part.opposite !== undefined || part.shared) && (
                    <p className="part-flags">{[
                      part.bound && 'Its numbers differ from the passages',
                      part.opposite !== undefined && `The opposite effect scores ${Math.round(part.opposite * 100)}% on the same passages`,
                      part.shared && 'May belong to another citation in this sentence',
                    ].filter(Boolean).join(' · ')}</p>
                  )}
                  {part.evidence?.[0] && (
                    <p className="part-ev">
                      <span className="cite">{markShared(part.evidence[0].text, part.text)}</span>
                      {part.evidence[0].page && sourceUrl && <a href={`${sourceUrl}#page=${part.evidence[0].page}`} target="_blank" rel="noreferrer">Page {part.evidence[0].page} ↗</a>}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
          {c.wholeLabel && <p className="parts-note">As a whole the text scored {SUPPORT[c.wholeLabel].label.toLowerCase()}; the label above follows {c.label === 'supported' ? 'its parts, each supported on its own passages' : 'its weakest part'}.</p>}
          {!c.wholeLabel && c.basis !== 'parts' && c.parts.some((part) => part.status !== 'too long' && part.status !== 'failed' && part.label !== 'supported') && c.parts.some((part) => part.label === 'supported') && <p className="parts-note">The cited text supports only some parts of this sentence. Check the open parts in the source.</p>}
        </section>
      )}
      {c.joint && (
        <section className="claim-joint" aria-label="Joint support">
          <div className="section-h">
            <h3>Cited works together</h3>
            <small>each part checked against {c.joint.refs.map(refLabel).join(' and ')} separately</small>
          </div>
          <p><span className={`chip s-${c.joint.label}`}>{SUPPORT[c.joint.label].label}</span>
            {c.joint.label === 'supported' ? ' No single work supports the whole sentence, but each part is supported by one of the cited works.' : ' Part by part, the cited works do not cover this sentence either.'}
            {' '}Passages from different works are never read as one text, so findings from different studies are not merged.</p>
          <ol className="ev">
            {c.joint.parts.map((x, k) => (
              <li key={k}><span className="cite">{x.text}</span>
                <small>{x.ref !== undefined ? `supported by ${refLabel(x.ref)}` : 'no single cited work supports this part'} · <span className="num">{Math.round(x.support * 100)}%</span>{x.evidence?.page ? ` · page ${x.evidence.page}` : ''}</small>
                {x.evidence && x.ref !== undefined && <span className="cite joint-ev">“{x.evidence.text}”</span>}
              </li>
            ))}
          </ol>
        </section>
      )}
      {c.evidence.length > 0 && (
        <>
          <div className="section-h passage-heading">
            <h3>{c.probs ? 'Passages read by the verifier' : 'Retrieved passages'}</h3>
            {sourceUrl ? <a href={sourceUrl} target="_blank" rel="noreferrer">Open {c.sourceKind} ↗</a> : <small>{c.sourceKind}</small>}
          </div>
          <ol className="ev">
            {c.evidence.map((e, k) => (
              <li key={k} id={`passage-${i}-${k + 1}`} className={k === 0 ? 'top' : ''}>
                <span className="cite">{markShared(e.text, c.scope?.text ?? ci.claim)}</span>
                {e.page && sourceUrl && <a href={`${sourceUrl}#page=${e.page}`} target="_blank" rel="noreferrer">Page {e.page} ↗</a>}
              </li>
            ))}
          </ol>
        </>
      )}
      {alignment.length > 0 && (
        <section className="claim-quantities" aria-label="Effect alignment">
          <div className="section-h"><h3>Effect alignment</h3></div>
          <table className="diff">
            <thead><tr><th>In the claim</th><th>In the displayed passages</th></tr></thead>
            <tbody>{alignment.map(({ claim, observations }, j) => (
              <tr key={j}>
                <td><strong>{claim.subject} · {claim.metric}</strong><br />{describeFrame(claim)}</td>
                <td>{observations.map(({ frame, status, differences, passage, page }, k) => (
                  <div key={k}>
                    <strong>{frame.subject} · {frame.metric}</strong><br />{describeFrame(frame)}
                    <a href={`#passage-${i}-${passage}`} className={status === 'aligned' ? undefined : 'quantity-difference'}>
                      {differences.join(' · ') || 'Aligned'} <small>{page ? 'p. ' + page : 'passage ' + passage}</small>
                    </a>
                  </div>
                ))}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      )}
      </details>
      <div className="section-h">
        <h3>Cited work</h3>
        {r && <span className={`chip v-${r.verdict}`}>{VERDICT[r.verdict].label}</span>}
      </div>
      <p className="cite" style={{ margin: 0 }}>
        {r?.match ? formatReference(r.match) : doc.references[c.refIndex].raw}
      </p>
      <div className="fix-actions">
        <button className="btn" onClick={() => openRef(c.refIndex)}>
          Reference details
        </button>
      </div>
    </>
  );
}

/* ------------------------------ top bar widgets ------------------------------ */

function SourceStatus() {
  const st = useSession((s) => s.sourceStatus);
  const entries = Object.entries(st).filter(([, v]) => v && v.ok + v.limited + v.failed > 0);
  if (!entries.length) return null;
  return (
    <details className="index-status">
      <summary className="btn ghost">Indexes <span className="num">{entries.length}</span></summary>
      <dl className="menu-pop index-menu">
        {entries.map(([key, counts]) => (
          <div key={key}>
            <dt>{sourceLabel(key as keyof typeof st)}</dt>
            <dd>{counts!.ok} answered{counts!.limited ? ` · ${counts!.limited} rate-limited` : ''}{counts!.failed ? ` · ${counts!.failed} failed` : ''}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}

function ExportMenu({ onDone }: { onDone: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const approvedCount = useSession(approvedChangeCount);
  const correctionCount = useSession((s) => s.claims.filter((c) => c.repair || (c.trail && (c.trail.outcome === 'origin-supports' || c.trail.outcome === 'recovered'))).length);
  const name = (getState().inputName ?? 'audit').replace(/\.[a-z]+$/i, '').replace(/[^\w.-]+/g, '_');
  const run = (fn: () => unknown, msg: string) => {
    setOpen(false);
    Promise.resolve().then(fn).then(() => onDone(msg), (e: Error) => onDone(`Export failed: ${e.message}`));
  };
  return (
    <div className="menu" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={(event) => { if (event.key === 'Escape' && open) { setOpen(false); event.currentTarget.querySelector('button')?.focus(); } }}>
      <button className="btn" onClick={() => setOpen(!open)} aria-expanded={open}>
        Export <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="menu-pop">
          {approvedCount > 0 && getState().sourceDocx && <button onClick={() => run(async () => {
            const { revisedDocx } = await import('./docxRevise');
            const { blob, applied } = await revisedDocx(getState().sourceDocx!, approvedSentences(getState()), addedReferences(getState()));
            if (!applied) throw new Error('none of the corrected sentences was found in the Word file');
            download(`${name}-revised.docx`, blob);
          }, 'Word file downloaded with tracked changes')}>
            Revised manuscript (Word)<small>Your file, each approved change as a tracked change</small>
          </button>}
          {approvedCount > 0 && getState().sourceText && !getState().sourceDocx && <button onClick={() => run(() => download(`${name}-revised.txt`, revisedManuscript(getState())!, 'text/plain'), 'Revised manuscript downloaded')}>
            Revised manuscript<small>{approvedCount} approved {approvedCount === 1 ? 'change' : 'changes'} applied</small>
          </button>}
          {correctionCount > 0 && <button onClick={() => run(() => download(`${name}-corrections.md`, [`# Claim corrections: ${getState().inputName ?? 'manuscript'}`, '', ...correctionLog(getState()).filter((l, k) => !(k < 2 && (l === '## Claim corrections' || l === '')))].join('\n'), 'text/markdown'), 'Correction log downloaded')}>
            Correction log<small>Each change with the source words it rests on</small>
          </button>}
          <button onClick={() => run(() => download(`${name}-audit.md`, markdownReport(getState()), 'text/markdown'), 'Report downloaded')}>
            Audit report<small>Markdown, problems and evidence</small>
          </button>
          <button onClick={() => run(() => download(`${name}-review.bib`, correctedBibtex(getState()), 'application/x-bibtex'), 'BibTeX downloaded')}>
            Review bibliography<small>All entries, with approved changes and retraction notes</small>
          </button>
          <button onClick={() => run(() => download(`${name}-audit.json`, jsonReport(getState()), 'application/json'), 'JSON downloaded')}>
            Full results<small>JSON, every check and score</small>
          </button>
        </div>
      )}
    </div>
  );
}

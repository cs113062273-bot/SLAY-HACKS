"""Summarize the frozen run and explicitly count unfinished manual reviews. No network or inference.

Run after blind3 has finished. Fill results.json flags' judgement/review, miss_sample.txt JUDGEMENT ("correct" / "missed error"),
and field_sample.json correct fields (true / false / "na") against primary evidence, then rerun.
If reviews.json exists, read the adjudications from that file and preserve the raw run artifacts.
For blind5 and blind6, scope_review.json maps every PDF filename to {mainEntries, note}.
"""
import json
from pathlib import Path
import re
import statistics
from collections import Counter

ROOT = Path(__file__).resolve().parents[2] / 'data' / ('blind' + __import__('os').environ.get('BLIND_SET', '3'))
manifest = json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))
run = json.loads((ROOT / 'results.json').read_text(encoding='utf-8'))
if not run.get('finishedAt') or len(run['papers']) != len(manifest['picked']):
    raise RuntimeError('Run is incomplete; do not report partial papers as the complete audit')
if run['commit'] != manifest['freezeCommit'] or run['srcDirty']:
    raise RuntimeError('Frozen source identity does not match the manifest')

papers = run['papers']
review_path = ROOT / 'reviews.json'
adjudications = json.loads(review_path.read_text(encoding='utf-8')) if review_path.exists() else {}
refs = sum(p['refs'] for p in papers)
truth = sum(p['truthRefs'] for p in papers)
counts = {}
for paper in papers:
    for label, count in paper['counts'].items():
        counts[label] = counts.get(label, 0) + count
flags = [
    {**f, **adjudications.get('flags', {}).get(f"{p['file']}#{f['n']}", {})}
    for p in papers for f in p['flags']
]
judged = {'real': 0, 'false': 0, 'uncertain': 0, 'pending': 0}
flag_evidence_pending = 0
for flag in flags:
    label = flag.get('judgement', '').strip().lower()
    key = next((k for k in ('real', 'false', 'uncertain') if label.startswith(k)), 'pending')
    judged[key] += 1
    review = flag.get('review', '')
    if not isinstance(review, str) or not re.search(r'https?://\S+', review) or len(review.split()) < 5:
        flag_evidence_pending += 1

field_rows = json.loads((ROOT / 'field_sample.json').read_text(encoding='utf-8'))
field_rows = [
    {**r, **adjudications.get('fields', {}).get(f"{r['file']}#{r['n']}", {})}
    for r in field_rows
]
expected_fields = {p['file']: min(5, p['refs']) for p in papers if p['refs']}
if dict(Counter(r['file'] for r in field_rows)) != expected_fields or len({(r['file'], r['n']) for r in field_rows}) != len(field_rows):
    raise RuntimeError('Field sample size or unique references do not match the registered sample')
field_evidence_pending = sum(not r.get('pdfPage') or not r.get('expected') for r in field_rows)
fields = {}
for key in ('segmentation', 'title', 'authors', 'year', 'venue', 'identifiers'):
    values = [r['correct'].get(key) for r in field_rows]
    good = sum(v is True for v in values)
    bad = sum(v is False for v in values)
    na = sum(isinstance(v, str) and v.lower() in ('na', 'n/a') for v in values) if key != 'segmentation' else 0
    fields[key] = {'correct': good, 'incorrect': bad, 'notApplicable': na, 'pending': len(values) - good - bad - na,
                   'accuracyAmongReviewedApplicable': good / (good + bad) if good + bad else None}

miss_text = (ROOT / 'miss_sample.txt').read_text(encoding='utf-8')
miss_blocks = re.findall(r'^## ([^\r\n]+?) \[(\d+)\].*?^JUDGEMENT:[ \t]*([^\r\n]*)', miss_text, re.M | re.S)
miss_judgements = [
    adjudications.get('misses', {}).get(f'{file}#{n}', embedded.strip())
    for file, n, embedded in miss_blocks
]
expected_misses = {p['file']: min(3, p['counts'].get('verified', 0) + p['counts'].get('verified_minor', 0)) for p in papers}
expected_misses = {k: v for k, v in expected_misses.items() if v}
if dict(Counter(re.findall(r'^## (.+) \[\d+\]', miss_text, re.M))) != expected_misses or len(miss_judgements) != sum(expected_misses.values()):
    raise RuntimeError('Miss sample size does not match the registered verified-reference sample')
miss_pending = sum(not v for v in miss_judgements)
# Explicit labels avoid treating "no error" as a detected error.
missed = sum(v.lower().startswith(('missed error', 'miss:')) for v in miss_judgements)
miss_unclassified = sum(bool(v) and not v.lower().startswith(('correct', 'no error', 'missed error', 'miss:')) for v in miss_judgements)
verified = counts.get('verified', 0) + counts.get('verified_minor', 0)
raw_completeness = sum(min(p['refs'], p['truthRefs']) for p in papers) / truth if truth else None
completeness = raw_completeness
scope_pending = 0
wrong_scope = 0
if ROOT.name in ('blind5', 'blind6', 'blind7', 'blind8'):
    scope_path = ROOT / 'scope_review.json'
    scopes = json.loads(scope_path.read_text(encoding='utf-8')) if scope_path.exists() else {}
    main_entries = 0
    for p in papers:
        review = scopes.get(p['file'], {})
        main = review.get('mainEntries')
        if type(main) is not int or not 0 <= main <= p['refs'] or not review.get('note'):
            scope_pending += 1
            continue
        wrong_scope += p['refs'] - main
        main_entries += min(main, p['truthRefs'])
    completeness = main_entries / truth if truth and scope_pending == 0 else None
review_complete = not (judged['pending'] or flag_evidence_pending or field_evidence_pending or miss_pending or miss_unclassified or scope_pending or any(v['pending'] for v in fields.values()))
false_share = judged['false'] / refs if refs and not judged['pending'] else None
times = [(p['parseMs'] + p['verifyMs']) / 1000 for p in papers]
coverage_target = 782 / 964 if ROOT.name in ('blind4', 'blind5', 'blind6') else None
coverage = verified / refs if refs else None
summary = {
    'freezeCommit': run['commit'], 'startedAt': run['startedAt'], 'finishedAt': run['finishedAt'],
    'selectedPDFs': len(manifest['picked']), 'selectionRejectedRecords': len(manifest['skipped']),
    'extractionSuccesses': sum(p['refs'] > 0 for p in papers),
    'extractionSuccessRate': sum(p['refs'] > 0 for p in papers) / len(papers),
    'extractionFailures': [p['file'] for p in papers if not p['refs']],
    'references': refs, 'mainBibliographyTruthCount': truth, 'cappedCountCompleteness': completeness,
    'excessEntries': sum(max(0, p['refs'] - p['truthRefs']) for p in papers),
    'verified': verified, 'verifiedCoverage': coverage,
    'verifiedCountOverTruthCount': verified / truth if truth else None,
    'unverifiable': counts.get('unverifiable', 0), 'unchecked': counts.get('unchecked', 0),
    'unverifiableShare': counts.get('unverifiable', 0) / refs if refs else None,
    'uncheckedShare': counts.get('unchecked', 0) / refs if refs else None,
    'verdictCounts': counts, 'flags': len(flags), 'flagReview': judged,
    'flagEvidencePending': flag_evidence_pending,
    'flagPrecision': judged['real'] / len(flags) if flags and not judged['pending'] else None,
    'falseAlarmsOverAllReferences': false_share,
    'conditionalFalsePositiveRate': None,  # no independently established all-genuine denominator
    'fieldSampleReferences': len(field_rows), 'fieldEvidencePending': field_evidence_pending, 'fields': fields,
    'missSample': {'selected': len(miss_judgements), 'pending': miss_pending, 'unclassified': miss_unclassified, 'missed': missed},
    'endToEndSeconds': {'median': statistics.median(times), 'min': min(times), 'max': max(times)},
    'parseSeconds': sum(p['parseMs'] for p in papers) / 1000,
    'verifySeconds': sum(p['verifyMs'] for p in papers) / 1000, 'hostStats': run['hostStats'],
    'manualReviewComplete': review_complete,
    'numericTargetsMet': (false_share <= .02 and completeness >= .95 and (coverage_target is None or coverage >= coverage_target)) if review_complete and false_share is not None else None,
    'overallAcceptance': 'pending independent review of coverage and abstention; numeric targets alone are insufficient',
    'coverageComparators': {'blind1': 506 / 635, 'blind2': 362 / 465},
    'caveats': ['Selection requires a >=10-entry .bbl or JATS; source availability limits generality.',
                'Node uses the browser core/settings but does not reproduce browser CORS behavior.',
                'The intended scope is the main bibliography. Count completeness can include entries from the wrong scope.',
                'Uncertain flags remain in precision denominator; no flags means undefined precision.',
                'No sampled misses does not establish zero misses overall.'],
}
if coverage_target is not None:
    summary['coverageComparators']['blind3'] = coverage_target
    summary['overallAcceptance'] = 'passed' if summary['numericTargetsMet'] else 'failed' if review_complete else 'manual review pending'
if ROOT.name in ('blind5', 'blind6', 'blind7', 'blind8'):
    summary['rawCappedCountCompleteness'] = raw_completeness
    summary['scopeEvidencePending'] = scope_pending
    summary['wrongScopeEntries'] = wrong_scope if scope_pending == 0 else None
if ROOT.name in ('blind6', 'blind7', 'blind8'):
    identities = [scopes.get(p['file'], {}).get('separateSourceIdentities') for p in papers]
    if all(type(n) is int and 0 <= n <= min(p['refs'], p['truthRefs']) for p, n in zip(papers, identities)):
        summary['separatelyExtractedSourceIdentities'] = sum(identities)
        summary['identityExtractionRecall'] = sum(identities) / truth if truth else None
if ROOT.name in ('blind7', 'blind8'):
    identity_recall = summary.get('identityExtractionRecall')
    precision = summary['flagPrecision']
    summary['numericTargetsMet'] = None
    if review_complete and None not in (identity_recall, coverage, false_share, precision):
        summary['numericTargetsMet'] = (
            len(papers) == 14 and all(p['refs'] for p in papers)
            and identity_recall >= .98 and coverage >= .9 and false_share <= .02 and precision >= .8
        )
    summary['overallAcceptance'] = (
        'passed' if summary['numericTargetsMet']
        else 'failed' if summary['numericTargetsMet'] is False
        else 'manual review or required evidence pending'
    )
if ROOT.name == 'blind8':
    # Registered tier measures (data/blind8/PROTOCOL.md). Tiers were hidden from the reviewer until judgements were recorded.
    tiers = {}
    for flag in flags:
        t = (flag.get('alert') or {}).get('tier', 'none')
        label = flag.get('judgement', '').strip().lower()
        key = next((k for k in ('real', 'false', 'uncertain') if label.startswith(k)), 'pending')
        tiers.setdefault(t, {'real': 0, 'false': 0, 'uncertain': 0, 'pending': 0})[key] += 1
    conf = tiers.get('confirmed', {'real': 0, 'false': 0, 'uncertain': 0, 'pending': 0})
    n_conf = sum(conf.values())
    summary['tiers'] = tiers
    summary['confirmedTier'] = {
        'flags': n_conf,
        'precision': conf['real'] / n_conf if n_conf and not conf['pending'] else None,
        'falseAlarmsOverAllReferences': conf['false'] / refs if refs else None,
        'shareOfRealErrors': conf['real'] / judged['real'] if judged['real'] else None,
    }
    if summary['numericTargetsMet'] is not None:
        summary['numericTargetsMet'] = summary['numericTargetsMet'] and summary['confirmedTier']['precision'] is not None \
            and summary['confirmedTier']['precision'] >= .8 and summary['confirmedTier']['falseAlarmsOverAllReferences'] <= .01
        summary['overallAcceptance'] = 'passed' if summary['numericTargetsMet'] else 'failed'
(ROOT / 'summary.json').write_text(json.dumps(summary, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
print(json.dumps(summary, indent=2, ensure_ascii=False))

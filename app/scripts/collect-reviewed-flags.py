"""Collect every manually reviewed flag from the frozen PDF audits that kept full per-reference
records (rounds 3-7) into one JSONL file: the stored RefResult plus the human judgement.

Development data only: all of these papers are spent. Output: data/reviewed-flags.jsonl
    python -I app/scripts/collect-reviewed-flags.py
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2] / 'data'


def norm(j: str) -> str:
    j = (j or '').lower()
    if j.startswith('real'):
        return 'real'
    if j.startswith('false'):
        return 'false'
    if j.startswith('uncertain'):
        return 'uncertain'
    return ''


def judgements(name: str) -> dict:
    out = {}
    rev = ROOT / name / 'reviews.json'
    if rev.exists():
        for k, v in json.loads(rev.read_text(encoding='utf-8'))['flags'].items():
            out[k] = (norm(v.get('judgement', '')), v.get('review', ''))
    if name == 'blind5':
        r = json.loads((ROOT / name / 'interrupted-review.json').read_text(encoding='utf-8'))['review']['flags']
        for k, v in r.items():
            out[k] = (norm(v[0]), v[1] if len(v) > 1 else '')
    return out


rows = []
for name in ['blind3', 'blind4', 'blind5', 'blind6', 'blind7']:
    res = json.loads((ROOT / name / 'results.json').read_text(encoding='utf-8'))
    judged = judgements(name)
    for p in res['papers']:
        refs = {r['index'] + 1: r for r in p.get('references') or []}
        for f in p.get('flags', []):
            key = f"{p['file']}#{f['n']}"
            j, why = judged.get(key, (norm(f.get('judgement', '')), ''))
            full = refs.get(f['n'])
            if full is None or full['parsed']['raw'] != f['raw']:
                full = next((r for r in p.get('references') or [] if r['parsed']['raw'] == f['raw']), None)
            rows.append({'set': name, 'key': key, 'verdict': f['verdict'], 'judgement': j, 'review': why, 'result': full})

out = ROOT / 'reviewed-flags.jsonl'
out.write_text('\n'.join(json.dumps(r, ensure_ascii=False) for r in rows) + '\n', encoding='utf-8')
from collections import Counter
print(len(rows), Counter((r['set'], r['judgement']) for r in rows), 'missing full', sum(r['result'] is None for r in rows))

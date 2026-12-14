#!/usr/bin/env bash
# After the eighth audit: run the HALLMARK v1.2.3 test_public one-shot from the frozen blind8 worktree, then
# paper-preflight 1.0.0 on the eighth-audit papers. Each waits for the anonymous OpenAlex gate used by the audits
# (>= 0.09 USD free daily allowance, zero prepaid) and each runs at most once (lock file). No API keys, no email.
set -u
ROOT="/c/Users/c9408/Desktop/SLAY HACKS"
LOG="$ROOT/data/oneshots.log"
HM="$ROOT/data/hallmark-v1.2.3"
PF="$ROOT/data/blind8/preflight"
PFX="$ROOT/.runs/preflight/venv/Scripts/paper-preflight.exe"
say() { echo "$(date -u +%FT%TZ) $*" >> "$LOG"; }

gate() {  # waits until OpenAlex reports enough free allowance and no prepaid balance
  while true; do
    h=$(curl -s -D - -o /dev/null -A "bibwarden-bench/1.0" "https://api.openalex.org/works?per_page=1&select=id")
    usd=$(echo "$h" | tr -d '\r' | awk -F': ' 'tolower($1)=="x-ratelimit-remaining-usd"{print $2}')
    pre=$(echo "$h" | tr -d '\r' | awk -F': ' 'tolower($1)=="x-ratelimit-prepaid-remaining-usd"{print $2}')
    say "gate: remaining-usd=${usd:-?} prepaid=${pre:-?}"
    if [ -n "$usd" ] && [ -n "$pre" ] && awk -v u="$usd" -v p="$pre" 'BEGIN{exit !(u>=0.09 && p==0)}'; then return; fi
    sleep 1200
  done
}

if [ ! -e "$HM/run.lock" ]; then
  gate
  date -u +%FT%TZ > "$HM/run.lock"
  say "HALLMARK v1.2.3 test_public one-shot starting at frozen 6b9e7b2"
  (cd "$ROOT/.runs/blind8/app" && NODE_OPTIONS=--max-old-space-size=4096 npx tsx scripts/bench-hallmark.ts \
     --split test_public --data ../data/hallmark-v1.2.3 --verbose > "$HM/test_public_run.txt" 2> "$HM/test_public_run.err")
  say "HALLMARK exited $?"
fi

if [ ! -e "$PF/run.lock" ]; then
  gate
  mkdir -p "$PF"; date -u +%FT%TZ > "$PF/run.lock"
  say "paper-preflight 1.0.0 starting"
  python -X utf8 -c "
import json; r=json.load(open(r'C:/Users/c9408/Desktop/SLAY HACKS/data/blind8/results.json',encoding='utf-8'))
for p in r['papers']: print(p['file'], p['id'] if p['source']=='arXiv' else '-')" | while read -r file id; do
    base="${file%.pdf}"
    if [ "$id" != "-" ]; then
      "$PFX" check "arxiv:${id}" -f json -o "$PF/$base.arxiv.json" --fail-on never >> "$PF/run.txt" 2>&1
      say "preflight arxiv:$id exited $?"
    fi
    "$PFX" check "$ROOT/data/pdfs/blind8/$file" -f json -o "$PF/$base.pdf.json" --fail-on never >> "$PF/run.txt" 2>&1
    say "preflight $file exited $?"
  done
  say "paper-preflight finished"
fi

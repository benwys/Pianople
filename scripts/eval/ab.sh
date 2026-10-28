#!/usr/bin/env bash
# A/B detektora na zbiorze walidacyjnym MAESTRO: wszystkie części ab.eval.ts równolegle (albo AB_PARTS), wynik w pliku JSON-lines.
#   scripts/eval/ab.sh wynik.jsonl [nazwa]         (TUNE='{…}', POLY, CLIPS itd. przechodzą do ewaluacji)
#   node tests/eval/abReport.ts a.jsonl b.jsonl    (porównanie)
set -euo pipefail
out="${1:?użycie: scripts/eval/ab.sh wynik.jsonl [nazwa]}"
label="${2:-}"
cd "$(dirname "$0")/../.."
rm -f "$out"
parts=("practice:czyste" "practice:szum SNR 20 dB" "practice:telefon+pogłos+szum 20 dB" "free:czyste" "free:szum SNR 20 dB")
# AB_PARTS='free:czyste;free:szum SNR 20 dB' — tylko wybrane części
if [ -n "${AB_PARTS:-}" ]; then IFS=';' read -r -a parts <<< "$AB_PARTS"; fi
pids=()
for p in "${parts[@]}"; do
  AB_OUT="$out" AB_LABEL="${label:-$(git rev-parse --short HEAD)}" AB_PART="$p" \
    npx vitest run --config vitest.eval.config.ts tests/eval/ab >"$out.$(echo "$p" | tr -c 'a-z0-9' '_').log" 2>&1 &
  pids+=($!)
done
fail=0
for pid in "${pids[@]}"; do wait "$pid" || fail=1; done
[ "$fail" = 0 ] || { echo "błąd — logi: $out.*.log" >&2; exit 1; }
rm -f "$out".*.log
node tests/eval/abReport.ts "$out"

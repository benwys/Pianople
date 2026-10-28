#!/usr/bin/env bash
# Wysyła prywatne pakiety utworów na Raspberry Pi do ~/pianople/packs (podmiana w całości) i podpina je pod bieżące
# wydanie. Kolejne wydania z deploy.sh podpinają ~/pianople/packs same. Format pakietów: docs/pakiety.md.
#   npm run deploy:packs -- ~/nuty/pakiety
set -euo pipefail

host="${PIANOPLE_HOST:-bw@rp4}"
dir="${1:-${PIANOPLE_PACKS:-}}"

if [ -z "$dir" ] || [ ! -f "$dir/index.json" ]; then
  echo "Podaj katalog z index.json: npm run deploy:packs -- <katalog>" >&2
  exit 1
fi

tar -C "$dir" -cz . | ssh "$host" "set -e
  rm -rf pianople/packs.tmp
  mkdir -p pianople/packs.tmp
  tar -C pianople/packs.tmp -xz
  rm -rf pianople/packs.old
  [ ! -e pianople/packs ] || mv pianople/packs pianople/packs.old
  mv pianople/packs.tmp pianople/packs
  rm -rf pianople/packs.old
  [ ! -d pianople/current ] || ln -sfn ../../packs pianople/current/packs"

echo "Pakiety z $dir na $host:~/pianople/packs"

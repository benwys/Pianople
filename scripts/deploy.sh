#!/usr/bin/env bash
# Build i publikacja na Raspberry Pi: ~/pianople/releases/<wersja>, a link „current” przełączany atomowo.
# Tailscale Serve podaje ~/pianople/current po HTTPS w tailnecie (jednorazowa konfiguracja w README).
set -euo pipefail

host="${PIANOPLE_HOST:-bw@rp4}"
keep=3

cd "$(dirname "$0")/.."
npm run build

release="$(date +%Y%m%d-%H%M%S)-$(git describe --always --dirty)"
status="$(tar -C dist -cz . | ssh "$host" "set -e
  mkdir -p pianople/releases/$release
  tar -C pianople/releases/$release -xz
  [ ! -d pianople/packs ] || ln -sfn ../../packs pianople/releases/$release/packs
  ln -sfn releases/$release pianople/current.tmp
  mv -T pianople/current.tmp pianople/current
  ls -1d pianople/releases/* | head -n -$keep | xargs -r rm -rf
  tailscale serve status 2>&1 || true")"

echo "Wydanie $release na $host"
echo "$status"
if grep -q "No serve config" <<<"$status"; then
  echo "Tailscale Serve nie jest jeszcze ustawiony. Jednorazowo:"
  echo "  ssh -t $host 'sudo tailscale serve --bg ~/pianople/current'"
fi

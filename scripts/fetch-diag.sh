#!/usr/bin/env bash
# Pobiera nowe nagrania diagnostyczne z Raspberry Pi do ~/data/pianople-diag (te, których jeszcze nie ma lokalnie).
set -euo pipefail

host="${PIANOPLE_HOST:-bw@rp4}"
dest="${PIANOPLE_DIAG_DIR:-$HOME/data/pianople-diag}"
mkdir -p "$dest"
have="$(cd "$dest" && ls -1 *.wav 2>/dev/null | tr '\n' ' ' || true)"
ssh "$host" "cd pianople-diag/inbox && for f in *.wav; do [ -e \"\$f\" ] || continue; case \" $have \" in *\" \$f \"*) ;; *) echo \"\$f\";; esac; done" > "$dest/.new"
if [ ! -s "$dest/.new" ]; then echo "Brak nowych nagrań."; rm -f "$dest/.new"; exit 0; fi
ssh "$host" "cd pianople-diag/inbox && tar -c $(tr '\n' ' ' < "$dest/.new")" | tar -C "$dest" -x
cat "$dest/.new" | sed "s|^|$dest/|"
rm -f "$dest/.new"

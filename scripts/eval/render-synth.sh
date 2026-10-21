#!/bin/bash
# Zestaw „jak aranżacje z sieci”: fragmenty MIDI z części testowej MAESTRO i trzy testy w stylu Rush E
# (rushlike.py) wyrenderowane próbkami fortepianów i zakodowane do MP3 128 kb/s → $PIANOPLE_SYNTH_DIR.
# Wymaga: fetch-maestro.sh, python3 z mido, node z spessasynth_core (npm i --no-save spessasynth_core@4.3.22)
# oraz banków brzmień (wolne licencje, freepats.zenvoid.org): Salamander Grand Piano V3 (CC BY 3.0)
# i Upright Piano KW (CC0) — ścieżki w $GRAND_SF2 i $UPRIGHT_SF2.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
TEST="${PIANOPLE_EVAL_DIR:-$HOME/data/maestro}"
OUT="${PIANOPLE_SYNTH_DIR:-$HOME/data/synthset}"
mkdir -p "$OUT"
for n in scarlatti bach haydn mozart mozart333 schubert chopin liszt-gnomen liszt-te10 rach; do
  python3 "$here/clip-midi.py" "$TEST/$n.midi" "$OUT/$n.mid" 15 40
done
for s in 1 2 3; do python3 "$here/rushlike.py" "$OUT/rushlike$s.mid" "$s" $((140 + 20 * s)); done
for inst in grand upright; do
  sf=$([ "$inst" = grand ] && echo "$GRAND_SF2" || echo "$UPRIGHT_SF2")
  args=()
  for m in "$OUT"/*.mid; do args+=("$m" "${m%.mid}.$inst.wav"); done
  node --max-old-space-size=6000 "$here/render-sf2.mjs" "$sf" "${args[@]}"
done
for w in "$OUT"/*.wav; do ffmpeg -loglevel error -y -i "$w" -ac 1 -b:a 128k "${w%.wav}.mp3" && rm -f -- "$w"; done
( cd "$OUT" && for f in *.mp3; do n="${f%.mp3}"; printf "%s\t%s\t%s\t0\n" "$n" "$f" "${n%.*}.mid"; done > picks.tsv )

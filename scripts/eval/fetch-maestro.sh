#!/bin/bash
# Pobiera fragmenty nagrań MAESTRO v3 (CC BY-NC-SA 4.0 — tylko do lokalnej ewaluacji, nie do repozytorium):
#   10 × 40 s z części testowej  → $PIANOPLE_EVAL_DIR (domyślnie ~/data/maestro)
#   24 × 40 s z części walidacyjnej → $PIANOPLE_VAL_DIR (domyślnie ~/data/maestro-val)
# Wymaga: curl, ffmpeg, python3. Pliki z kopii zbioru na Hugging Face (DreamyWanderer/MAESTRO-v3.0-FLAC).
set -euo pipefail
HF="https://huggingface.co/datasets/DreamyWanderer/MAESTRO-v3.0-FLAC/resolve/main/data"
TEST="${PIANOPLE_EVAL_DIR:-$HOME/data/maestro}"
VAL="${PIANOPLE_VAL_DIR:-$HOME/data/maestro-val}"
mkdir -p "$TEST" "$VAL"
curl -sL -o "$TEST/meta.csv" "$HF/maestro-v3.0.0.csv"
python3 - "$TEST" "$VAL" <<'PY'
import csv, random, sys
test_dir, val_dir = sys.argv[1], sys.argv[2]
rows = list(csv.DictReader(open(f'{test_dir}/meta.csv')))
want = {'Sonata in A Major, K. 208': 'scarlatti', 'Rondo in A Minor,  K. 511': 'mozart', 'Sonata in D Major, Hob. XVI:24': 'haydn',
        'Prelude and Fugue in  F-sharp Major, WTC I , BWV 8': 'bach', 'Moment Musical Op. 94 No. 4, in C-sharp Minor, D78': 'schubert',
        'Rondo in C Minor, Op. 1': 'chopin', 'Concert Etude No. 2, "Gnomenreigen", S. 145/2': 'liszt-gnomen',
        'Transcendental Etude No. 10 in F Minor': 'liszt-te10', 'Etude-Tableau in E-flat Minor, op. 39 No. 5': 'rach',
        'Sonata in B-flat Major, K 333, First Movement': 'mozart333'}
with open(f'{test_dir}/picks.tsv', 'w') as f:
    for r in rows:
        if r['split'] != 'test': continue
        for k, v in list(want.items()):
            if r['canonical_title'].startswith(k[:30]):
                f.write(f"{v}\ttest/{r['audio_filename'].replace('.wav', '.flac')}\ttest/{r['midi_filename']}\t15\n"); want.pop(k); break
val = [r for r in rows if r['split'] == 'validation' and float(r['duration']) > 120]
random.seed(11); random.shuffle(val)
out = []
for r in val:
    key = r['canonical_composer'].split('/')[0].strip()
    if sum(1 for o in out if o[3] == key) >= 3: continue
    out.append((f"v{len(out):02d}-{key.split()[-1].lower()}", r['audio_filename'].replace('.wav', '.flac'), r['midi_filename'], key, random.randint(10, int(float(r['duration'])) - 60)))
    if len(out) >= 24: break
with open(f'{val_dir}/picks.tsv', 'w') as f:
    for o in out: f.write(f"{o[0]}\tvalidation/{o[1]}\tvalidation/{o[2]}\t{o[4]}\n")
PY
for dir in "$TEST" "$VAL"; do
  while IFS=$'\t' read -r name audio midi off; do
    [ -f "$dir/$name.mp3" ] && continue
    curl -sL -o "$dir/$name.midi" "$HF/${midi%.midi}.midi"
    ffmpeg -nostdin -loglevel error -y -ss "$off" -t 40 -i "$HF/$audio" -ac 1 -b:a 128k "$dir/$name.mp3"
    echo "$dir/$name"
  done < "$dir/picks.tsv"
done

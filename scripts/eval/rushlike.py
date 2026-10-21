# Test „w stylu Rush E”: własna, losowa kompozycja o cechach takich aranżacji — tempo do 200 BPM,
# szesnastkowe biegniki prawej ręki, repetycje akordów, skoki oktawowe w basie, klastry 8–12 dźwięków.
import sys, random, mido
random.seed(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
bpm = float(sys.argv[3]) if len(sys.argv) > 3 else 180
out = mido.MidiFile(ticks_per_beat=480); tr = mido.MidiTrack(); out.tracks.append(tr)
tr.append(mido.MetaMessage('set_tempo', tempo=int(60e6 / bpm), time=0))
notes = []  # (start_beat, dur_beat, midi, vel)
scale = [0, 2, 3, 5, 7, 8, 11]  # c-moll harmoniczna
def deg(d, base=60):
    o, i = divmod(d, 7); return base + 12 * o + scale[i]
chords = [[0, 2, 4], [3, 5, 0], [4, 6, 1], [0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1], [4, 6, 1]]
beat = 0.0
for section in range(4):
    for bar in range(8):
        ch = chords[bar % 8]
        root = deg(ch[0], 36)
        # bas: oktawy na ćwierćnutach, czasem skok
        for b in range(4):
            notes.append((beat + b, 0.45, root if b % 2 == 0 else root + 12, 90))
            if section >= 2:
                notes.append((beat + b, 0.45, root + 7 if b % 2 else root + 12, 80))
        if section == 0:
            # repetycje akordu ósemkami
            for e in range(8):
                for d in ch: notes.append((beat + e * 0.5, 0.4, deg(d, 60), 70 + 10 * (e % 2)))
        elif section == 1:
            # szesnastkowy biegnik w górę i w dół
            start = random.randint(0, 6)
            for s16 in range(16):
                d = start + (s16 if s16 < 8 else 16 - s16)
                notes.append((beat + s16 * 0.25, 0.22, deg(d, 72), 75))
        elif section == 2:
            # szybkie repetycje jednego dźwięku + akord na raz
            top = deg(ch[0] + 7, 72)
            for s16 in range(16): notes.append((beat + s16 * 0.25, 0.2, top, 70 + (15 if s16 % 4 == 0 else 0)))
            for d in ch: notes.append((beat, 1.9, deg(d, 60), 85))
        else:
            # klastry obiema rękami
            for b in range(0, 4, 2):
                cl = sorted({deg(ch[i % 3] + 7 * (i // 3), 55) for i in range(random.randint(6, 9))})
                for m in cl: notes.append((beat + b, 1.5, m, 100))
        beat += 4
ev = []
for s, d, m, v in notes:
    ev.append((round(s * 480), 1, m, v)); ev.append((round((s + d) * 480), 0, m, 0))
ev.sort(key=lambda x: (x[0], x[1]))
last = 0
for t, on, m, v in ev:
    tr.append(mido.Message('note_on' if on else 'note_off', note=m, velocity=v, time=t - last)); last = t
out.save(sys.argv[1])

# Przycina MIDI do okna [off, off+dur) s; nuty przesunięte, stan pedału na początku zachowany.
import sys, mido
src, dst, off, dur = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4])
mid = mido.MidiFile(src)
events = []  # (abs_sec, msg)
t = 0.0
for msg in mid:  # czasy w sekundach (mapa tempa)
    t += msg.time
    if not msg.is_meta:
        events.append((t, msg))
out = mido.MidiFile(ticks_per_beat=480)
tr = mido.MidiTrack(); out.tracks.append(tr)
tr.append(mido.MetaMessage('set_tempo', tempo=500000, time=0))
tr.append(mido.Message('program_change', program=0, channel=0, time=0))
sec2tick = lambda s: int(round(s * 960))
pedal = {}
active = {}
outev = []
for t, m in events:
    if m.type == 'control_change' and t < off:
        pedal[(m.channel, m.control)] = m.value
        continue
    if t < off:
        continue
    if t >= off + dur:
        if m.type in ('note_off',) or (m.type == 'note_on' and m.velocity == 0):
            outev.append((min(t, off + dur + 4) - off, m.copy(channel=0)))
        continue
    outev.append((t - off, m.copy(channel=0)))
for (ch, cc), v in pedal.items():
    outev.insert(0, (0.0, mido.Message('control_change', control=cc, value=v, channel=0)))
# nuty zaczęte przed oknem pomijamy (ich note_off bez note_on są nieszkodliwe)
outev.sort(key=lambda x: x[0])
last = 0
for s, m in outev:
    tk = sec2tick(s)
    m.time = tk - last; last = tk
    tr.append(m)
end_tick = sec2tick(dur + 3)
tr.append(mido.MetaMessage('end_of_track', time=max(0, end_tick - last)))
out.save(dst)

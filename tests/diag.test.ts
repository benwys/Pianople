import { describe, expect, it } from 'vitest';
import { decodeDiagWav, DiagRecorder, encodeDiagWav, type DiagCapture, type DiagMark } from '../src/audio/diag';
import { PitchDetector, type DetectorEvent } from '../src/audio/PitchDetector';
import { getSongDef } from '../src/data/songs';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { parseSong } from '../src/music/song';
import { matchEvents, replay } from './helpers/diagReplay';
import { loadWav } from './helpers/wav';

const init = { a4: 440, sensitivity: 0.5, latency: 0.04 };

function capture(n: number, extra: Partial<DiagCapture['meta']> = {}): DiagCapture {
  const rec = new DiagRecorder(48000, 10, init, { midis: [60], strikes: [60] });
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = Math.sin(i / 7) * 0.5;
  rec.push(s, 12.5);
  const { meta, samples } = rec.finish();
  return { meta: { ...meta, marks: [], context: { note: 'zażółć gęślą jaźń' }, ...extra }, samples };
}

describe('plik nagrania diagnostycznego', () => {
  it('round trip: próbki z dokładnością 1/32768 i metadane bez zmian', () => {
    const c = capture(1000);
    const bytes = encodeDiagWav(c);
    const d = decodeDiagWav(bytes);
    expect(d.sampleRate).toBe(48000);
    expect(d.samples.length).toBe(1000);
    for (let i = 0; i < 1000; i++) expect(Math.abs(d.samples[i] - Math.sin(i / 7) * 0.5)).toBeLessThanOrEqual(1 / 32768 + 1e-9);
    expect(d.meta).toEqual(c.meta);
  });

  it('nagłówki RIFF i dopełnienie bloku o nieparzystej długości', () => {
    for (const note of ['a', 'ab']) {
      const c = capture(10, { context: { note } });
      const bytes = encodeDiagWav(c);
      const v = new DataView(bytes.buffer);
      expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe('RIFF');
      expect(v.getUint32(4, true)).toBe(bytes.length - 8);
      expect(bytes.length % 2).toBe(0);
      expect(decodeDiagWav(bytes).meta.context).toEqual({ note });
    }
  });

  it('zwykły WAV bez bloku „pnpl” daje czytelny błąd', () => {
    const c = capture(10);
    const bytes = encodeDiagWav(c);
    // podmiana identyfikatora bloku: odtwarzacz go pominie, dekoder nie znajdzie metadanych
    const i = bytes.findIndex((_, k) => String.fromCharCode(...bytes.subarray(k, k + 4)) === 'pnpl');
    bytes.set([0x6a, 0x75, 0x6e, 0x6b], i);
    expect(() => decodeDiagWav(bytes)).toThrow(/pnpl/);
  });

  it('limit długości kończy nagranie, a zmiany podpowiedzi mają numer próbki', () => {
    const rec = new DiagRecorder(1000, 1, init, { midis: [], strikes: [] });
    expect(rec.push(new Float32Array(600), 0)).toBe(true);
    rec.expected([64], [64]);
    rec.expected([65], [65]);
    expect(rec.push(new Float32Array(600), 0.6)).toBe(false);
    rec.expected([67], [67]);
    const { meta, samples } = rec.finish();
    expect(samples.length).toBe(1000);
    expect(meta.truncated).toBe(true);
    // dwie zmiany przed tą samą paczką — liczy się ostatnia; po końcu nagrania nic nie dochodzi
    expect(meta.expected).toEqual([
      { sample: 0, midis: [], strikes: [] },
      { sample: 600, midis: [65], strikes: [65] },
    ]);
    expect(meta.bases).toEqual([
      { sample: 0, base: 0 },
      { sample: 600, base: 0.6 },
    ]);
  });
});

/**
 * Jak worker i aplikacja: Menuet G (próbki fortepianu) gra „mikrofon”, silnik ćwiczeń podaje podpowiedzi,
 * a nagranie zbiera wszystko po drodze. Odtworzenie offline musi dać dokładnie te same zdarzenia i oceny.
 */
describe('odtworzenie nagrania daje to samo, co działo się na żywo', () => {
  const { sr, data } = loadWav(new URL('./fixtures/menuet-g-salamander.wav', import.meta.url));
  const song = parseSong(getSongDef('menuet-g')!).song;

  it('detektor i silnik ćwiczeń', () => {
    const t0 = 3.2;
    const latency = 0.04;
    const det = new PitchDetector({ sampleRate: sr });
    const rec = new DiagRecorder(sr, 60, { a4: 440, sensitivity: 0.5, latency }, { midis: [], strikes: [] });
    const marks: DiagMark[] = [];
    const engine = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: true });
    engine.start(t0 + 0.1);
    marks.push({
      t: t0 + 0.1,
      wall: 0,
      kind: 'run',
      data: {
        song: song.id, from: 1, to: 99, hands: 'both', mode: 'tempo', tempo: 1, auto: false, start: engine.beatToTime(0), bpm: song.bpm,
        barLength: song.barLength, pickup: song.pickup, pulse: song.pulse, totalBeats: song.totalBeats,
        notes: song.notes.map((n) => [n.id, n.midi, n.start, n.dur, n.hand, n.voice]),
      },
    });
    const liveEvents: DetectorEvent[] = [];
    let lastKey = '';
    let consumed = 0;
    for (let i = 0; i + 512 <= data.length; i += 512) {
      const now = t0 + (i + 512) / sr;
      engine.update(now);
      const exp = engine.expectedAt(now);
      const str = engine.strikesAt(now);
      const key = `${[...exp].sort()}|${[...str].sort()}`;
      if (key !== lastKey) {
        lastKey = key;
        det.setExpected(exp, str);
        rec.expected(exp, str);
      }
      const chunk = data.subarray(i, i + 512);
      rec.push(chunk, t0);
      for (const f of det.process(chunk)) {
        const shift = t0 - latency;
        const events = f.events.map((e) => ({ ...e, time: e.time + shift }));
        rec.frame(f.time + shift, events, f.levelDb);
        for (const e of events) {
          liveEvents.push(e);
          if (e.type === 'on') {
            const fb = engine.noteOn(e.midi, e.time);
            marks.push({ t: now, wall: 0, kind: 'note', data: { midi: e.midi, time: e.time, kind: fb.kind } });
          }
        }
      }
      consumed += 512;
    }
    const { meta, samples } = rec.finish();
    const bytes = encodeDiagWav({ meta: { ...meta, marks, context: {} }, samples });
    const d = decodeDiagWav(bytes);
    expect(consumed).toBe(d.samples.length);

    const faithful = replay(d.meta, d.samples, false);
    const liveOn = liveEvents.filter((e) => e.type === 'on');
    const offOn = faithful.events.filter((e) => e.type === 'on');
    expect(liveOn.length).toBeGreaterThan(80);
    expect(offOn.length).toBe(liveOn.length);
    expect(matchEvents(liveOn, offOn)).toBe(liveOn.length);

    const loop = replay(d.meta, d.samples, true);
    expect(loop.engines).toHaveLength(1);
    const st = loop.engines[0].engine.stats;
    expect(st.hits).toBe(engine.stats.hits);
    expect(st.wrong).toBe(engine.stats.wrong);
  });
});

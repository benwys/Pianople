import { describe, expect, it } from 'vitest';
import { decodeDiagWav, diagWavParts, DiagRecorder, encodeDiagWav, type DiagCapture, type DiagMark } from '../src/audio/diag';
import { DetectorHost } from '../src/audio/detectorHost';
import { resolveTuning, tuningHash, type DetectorEvent } from '../src/audio/PitchDetector';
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

  it('plik do wysyłki z części (nagłówek + próbki bez kopii) jest bajt w bajt taki jak encodeDiagWav', async () => {
    for (const n of [999, 1000]) {
      const c = capture(n, { context: { note: n % 2 ? 'x' : 'xy' } });
      const parts = new Uint8Array(await new Blob(diagWavParts(c)).arrayBuffer());
      expect(parts).toEqual(encodeDiagWav(c));
    }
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

  it('detektor i silnik ćwiczeń (worker z restartem strumienia i własnymi progami)', () => {
    const t0 = 3.2;
    const latency = 0.04;
    const marks: DiagMark[] = [];
    const liveEvents: DetectorEvent[] = [];
    let capture: DiagCapture | null = null;
    const engine = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: true });
    // wątek główny: zdarzenia z ramek workera idą do silnika ćwiczeń, gotowe nagranie wraca wiadomością
    const host = new DetectorHost((m) => {
      if (m.type === 'diag') capture = { meta: { ...m.capture, marks, context: {} }, samples: m.samples };
      if (m.type !== 'frame') return;
      for (const e of m.events) {
        liveEvents.push(e);
        if (e.type === 'on') {
          const fb = engine.noteOn(e.midi, e.time);
          marks.push({ t: m.time, wall: 0, kind: 'note', data: { midi: e.midi, time: e.time, kind: fb.kind } });
        }
      }
    });
    host.handle({ type: 'init', sampleRate: sr, a4: 440, sensitivity: 0.5, latency, tuning: { riseNew: 0.45 } });
    host.handle({ type: 'diag-start', maxSeconds: 60 });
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
        host.handle({ type: 'expected', midis: exp, strikes: str, at: now, timed: true });
      }
      // w połowie: nowy strumień w tym samym nagraniu (jak krok kalibracji)
      if (i === 512 * 900) host.handle({ type: 'reset' });
      host.audio(data.slice(i, i + 512), t0 + i / sr);
      consumed += 512;
    }
    host.handle({ type: 'diag-stop' });
    const bytes = encodeDiagWav(capture!);
    const d = decodeDiagWav(bytes);
    expect(consumed).toBe(d.samples.length);
    expect(d.meta.init.tuning).toEqual({ riseNew: 0.45 });
    expect(d.meta.init.tuningHash).toBe(tuningHash(resolveTuning({ riseNew: 0.45 })));
    expect(d.meta.resets.map((r) => [r.sample, r.kind])).toEqual([[512 * 900, 'reset']]);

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

  it('gra swobodna: tryb z init i jego zmiana w trakcie wracają przy odtworzeniu', () => {
    const t0 = 1.5;
    const live: DetectorEvent[] = [];
    let capture: DiagCapture | null = null;
    const host = new DetectorHost((m) => {
      if (m.type === 'diag') capture = { meta: { ...m.capture, marks: [], context: {} }, samples: m.samples };
      if (m.type === 'frame') live.push(...m.events);
    });
    host.handle({ type: 'init', sampleRate: sr, a4: 440, sensitivity: 0.5, latency: 0.04, freePlay: true });
    host.handle({ type: 'diag-start', maxSeconds: 60 });
    const half = 512 * Math.floor(data.length / 1024);
    for (let i = 0; i + 512 <= data.length; i += 512) {
      if (i === half) host.handle({ type: 'config', freePlay: false });
      host.audio(data.slice(i, i + 512), t0 + i / sr);
    }
    host.handle({ type: 'diag-stop' });
    const d = decodeDiagWav(encodeDiagWav(capture!));
    expect(d.meta.init.freePlay).toBe(true);
    const ons = (events: DetectorEvent[]) => events.filter((e) => e.type === 'on');
    const faithful = ons(replay(d.meta, d.samples, false).events);
    expect(faithful.length).toBe(ons(live).length);
    expect(matchEvents(ons(live), faithful)).toBe(faithful.length);
    // bez trybu z nagrania wynik byłby inny — test sprawdza, że odtworzenie go stosuje
    const plain = ons(replay({ ...d.meta, init: { ...d.meta.init, freePlay: undefined }, resets: [], configs: [] }, d.samples, false).events);
    expect(plain.length).toBeGreaterThan(20);
    expect(matchEvents(ons(live), plain)).toBeLessThan(faithful.length);
  });
});

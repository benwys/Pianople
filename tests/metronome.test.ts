import { describe, expect, it } from 'vitest';
import { PitchDetector, type DetectorEvent } from '../src/audio/PitchDetector';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';
import { addClicks, renderFp10, SR } from './helpers/fp10';
import { render } from './pianoSynth';

/**
 * Metronom aplikacji przez głośnik telefonu: mikrofon słyszy każde kliknięcie (nagrania z iPhone'a 14: 80 ms po
 * zaplanowaniu, w paśmie kliknięcia ok. 36 dB ponad tło). Przed poprawką transjent kliknięcia „zabierał” czas uderzenia
 * niskim dźwiękom (widocznym dopiero w długim oknie): bas zagrany 150 ms przed kliknięciem dostawał czas kliknięcia,
 * a często w ogóle się nie włączał (wzrost alikwotów liczony od kliknięcia), a kliknięcie 1175 Hz — 3. alikwot G4 —
 * włączało G4 nad wybrzmiewającym akordem C na końcu ćwiczenia.
 */
const def: SongDef = {
  id: 't-oktawy',
  title: 't',
  composer: 'x',
  level: 1,
  category: 'ćwiczenie',
  bpm: 80,
  timeSig: [4, 4],
  keySig: 0,
  keyName: 'C',
  R: 'C4q D4q E4q F4q | G4w | G4q F4q E4q D4q | C4w |',
  L: 'C3q D3q E3q F3q | G3w | G3q F3q E3q D3q | C3w |',
};

const DELAY = 0.08;

/**
 * Uczeń gra oktawy `early` s przed kliknięciem, które słyszy; metronom klika od dwóch taktów przed nutami do dwóch po
 * nich. Mikrofon dostaje i kliknięcia, i pianino `DELAY` s później względem zegara aplikacji.
 */
function exercise(early: number, clickGuess: number, informed = true) {
  const song = parseSong(def).song;
  const engine = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
  const lead = 2 * song.barLength * engine.secondsPerBeat;
  engine.start(lead);
  const played: [number, number, number][] = engine.notes.map((n) => [
    n.midi,
    engine.beatToTime(n.start) + DELAY - early,
    n.dur * engine.secondsPerBeat - 0.05,
  ]);
  const clicks: { when: number; accent: boolean }[] = [];
  for (let b = -2 * song.barLength; b < song.totalBeats + 2 * song.barLength; b++) clicks.push({ when: engine.beatToTime(b), accent: b % song.barLength === 0 });
  const end = clicks[clicks.length - 1].when + 1;
  const sig = renderFp10(played, -62, end);
  addClicks(sig, clicks, DELAY);

  // jak worker: kliknięcia trafiają do detektora przy planowaniu (z wyprzedzeniem), podpowiedź z nut — gdy dociera dźwięk
  // zagrany w jej chwili (o kompensację później), zdarzenia — o kompensację wcześniej
  const det = new PitchDetector({ sampleRate: SR, sensitivity: 0.4, clickDelay: clickGuess });
  const events: DetectorEvent[] = [];
  let ci = 0;
  for (let i = 0; i + 512 <= sig.length; i += 512) {
    const now = (i + 512) / SR;
    while (informed && ci < clicks.length && clicks[ci].when - 0.1 <= now) det.addClick(clicks[ci].when, clicks[ci].accent ? 1760 : 1175), ci++;
    engine.update(now);
    det.setExpected(engine.expectedAt(now - DELAY), engine.strikesAt(now - DELAY));
    for (const f of det.process(sig.subarray(i, i + 512))) {
      for (const e of f.events) {
        const ev = { ...e, time: e.time - DELAY };
        events.push(ev);
        if (e.type === 'on') engine.noteOn(ev.midi, ev.time);
      }
    }
  }
  engine.update(end + 1);
  const errors = engine.notes.map((n) => engine.marks.get(n.id)!.error ?? NaN);
  const lastStart = Math.max(...played.map(([, t]) => t)) - DELAY;
  return { engine, errors, latency: det.clickLatency, after: events.filter((e) => e.type === 'on' && e.time > lastStart + 0.3) };
}

describe('metronom słyszany przez mikrofon telefonu', () => {
  it('oktawy zagrane przed kliknięciem: wszystkie trafione, z prawdziwym czasem, bez fałszywych dźwięków', () => {
    const r = exercise(0.15, DELAY);
    expect(r.engine.stats.hits).toBe(r.engine.notes.length);
    expect(r.engine.stats.wrong).toBe(0);
    // czas uderzenia z dźwięku, nie z kliknięcia (dla obu rąk, także basu w długim oknie)
    for (const e of r.errors) expect(Math.abs(e + 0.15)).toBeLessThanOrEqual(0.03);
    // akord C wybrzmiewa pod kliknięciami — 1175 Hz to 3. alikwot G4, ale G4 się nie włącza
    expect(r.after).toEqual([]);
  });

  /** Jak `exercise`, ale bez silnika: podpowiedź z listy nut (brzmiące i najbliższa do uderzenia), kliknięcia `clicks`. */
  function repeats(score: { midi: number; start: number; dur: number }[], played: [number, number, number][], clicks: { when: number; accent: boolean }[]) {
    const sig = renderFp10(played, -62);
    addClicks(sig, clicks, DELAY);
    const det = new PitchDetector({ sampleRate: SR, sensitivity: 0.4, clickDelay: DELAY });
    const ons: DetectorEvent[] = [];
    let next = 0;
    let ci = 0;
    for (let i = 0; i + 512 <= sig.length; i += 512) {
      const t = (i + 512) / SR;
      while (ci < clicks.length && clicks[ci].when - 0.1 <= t) det.addClick(clicks[ci].when, clicks[ci].accent ? 1760 : 1175), ci++;
      while (next < score.length && t > score[next].start + 0.35) next++;
      const n = score[next];
      det.setExpected([...new Set(score.filter((m) => m.start - 0.1 <= t && m.start + m.dur + 0.4 > t).map((m) => m.midi))], n && t >= n.start - 0.06 ? [n.midi] : []);
      for (const f of det.process(sig.subarray(i, i + 512))) {
        for (const e of f.events) {
          if (e.type !== 'on') continue;
          ons.push(e);
          if (n && e.midi === n.midi && e.time >= n.start - 0.06) next++;
        }
      }
    }
    return ons;
  }

  it('kliknięcie nad trzymaną nutą nie jest jej ponownym uderzeniem, choć nuty każą ją powtórzyć', () => {
    // transjent kliknięcia podbija na chwilę alikwoty brzmiącego dźwięku (G4: 1175 Hz to jego 3. alikwot), ale nie ponad
    // jego wybrzmiewanie — a zagrana nuta, którą nuty każą powtórzyć, ma niższe progi ponownego uderzenia
    for (const midi of [48, 60, 67, 72]) {
      for (const gap of [0.35, 0.45, 0.55]) {
        const score = [
          { midi, start: 0.3, dur: gap },
          { midi, start: 0.3 + gap, dur: 0.6 },
        ];
        const clicks = score.map((n, i) => ({ when: n.start - DELAY, accent: i === 0 }));
        const ons = repeats(score, [[midi, 0.3, gap + 0.8]], clicks).filter((e) => e.midi === midi);
        expect(ons.map((e) => e.time.toFixed(2)), `${midi} po ${gap} s`).toHaveLength(1);
      }
    }
  });

  it('powtórzenia zagrane równo z kliknięciami: wszystkie usłyszane, staccato i legato', () => {
    for (const midi of [60, 67, 72]) {
      for (const ioi of [0.5, 0.25, 0.15]) {
        for (const legato of [false, true]) {
          const score = Array.from({ length: 8 }, (_, i) => ({ midi, start: 0.3 + i * ioi, dur: legato ? ioi - 0.01 : ioi / 2 }));
          // uczeń trochę przed albo po kliknięciu
          const clicks = score.map((n, i) => ({ when: n.start - DELAY + (i % 2 ? 0.012 : -0.008), accent: i % 4 === 0 }));
          const ons = repeats(score, score.map((n) => [n.midi, n.start, n.dur]), clicks);
          const hit = score.filter((n) => ons.some((e) => e.midi === midi && e.time >= n.start - 0.06 && e.time <= n.start + 0.2));
          expect(hit.length, `${midi} co ${ioi} s${legato ? ' legato' : ''}`).toBe(8);
        }
      }
    }
  });

  it('słuchawki: kliknięcia zaplanowane, ale niesłyszane — po dwóch nie maskują alikwotów ani transjentów', () => {
    // D6 to 1175 Hz (kliknięcie), A6 — 1760 Hz (akcent): maska zabierała im ton podstawowy przy każdym beacie
    for (const midi of [86, 93]) {
      const truth = Array.from({ length: 8 }, (_, i) => ({ midi, start: 0.5 + i * 0.6, dur: 0.4, vel: 0.6 }));
      const x = render(truth, { noiseDb: -60, seed: 3, sampleRate: SR });
      const run = (metronome: boolean) => {
        const det = new PitchDetector({ sampleRate: SR, clickDelay: DELAY });
        const out: string[] = [];
        let ci = 0;
        for (let i = 0; i + 512 <= x.length; i += 512) {
          const t = (i + 512) / SR;
          while (metronome && ci < truth.length && truth[ci].start - DELAY - 0.1 <= t) det.addClick(truth[ci].start - DELAY, ci % 4 ? 1175 : 1760), ci++;
          const next = truth.find((n) => t >= n.start - 0.06 && t <= n.start + 0.35);
          det.setExpected(truth.filter((n) => n.start - 0.1 <= t && n.start + n.dur + 0.4 > t).map((n) => n.midi), next ? [next.midi] : []);
          for (const f of det.process(x.subarray(i, i + 512))) for (const e of f.events) if (e.type === 'on') out.push(`${e.midi}@${e.time.toFixed(3)}`);
        }
        return out;
      };
      // pierwsze dwa kliknięcia jeszcze maskują (nie wiadomo, czy mikrofon je usłyszy), dalej — jak bez metronomu; stuk
      // młoteczka w oknie kliknięcia bywa wzięty za kliknięcie (A6: maska wraca na chwilę), ale ton podstawowy w masce
      // nie zabiera już dźwięku — najwyżej przesuwa czas o kilka ramek
      const late = (ev: string[]) => ev.filter((e) => Number(e.split('@')[1]) > 1.6).map((e) => Number(e.split('@')[1]));
      const [a, b] = [late(run(true)), late(run(false))];
      expect(b).toHaveLength(6);
      expect(a).toHaveLength(6);
      a.forEach((t, i) => expect(Math.abs(t - b[i]), `${midi}: ${a} / ${b}`).toBeLessThanOrEqual(midi === 86 ? 0.012 : 0.06));
    }
  });

  it('zmiana trasy dźwięku (Bluetooth): po dwóch nieusłyszanych kliknięciach opóźnienie mierzone od nowa', () => {
    const at = Array.from({ length: 24 }, (_, i) => 0.5 + i * 0.5);
    const sig = renderFp10([], -62, 13);
    addClicks(
      sig,
      at.slice(0, 10).map((when, i) => ({ when, accent: i % 4 === 0 })),
      DELAY,
    );
    addClicks(
      sig,
      at.slice(10).map((when, i) => ({ when, accent: i % 4 === 0 })),
      DELAY + 0.09,
    );
    const det = new PitchDetector({ sampleRate: SR, sensitivity: 0.4, clickDelay: DELAY });
    let ci = 0;
    const seen: number[] = [];
    for (let i = 0; i + 512 <= sig.length; i += 512) {
      const t = (i + 512) / SR;
      while (ci < at.length && at[ci] - 0.1 <= t) det.addClick(at[ci], ci % 4 === 0 ? 1760 : 1175), ci++;
      det.process(sig.subarray(i, i + 512));
      if (Math.abs(t - 5.4) < 0.006) seen.push(det.clickLatency!.delay);
    }
    expect(Math.abs(seen[0] - DELAY)).toBeLessThanOrEqual(0.004);
    const end = det.clickLatency!;
    expect(Math.abs(end.delay - (DELAY + 0.09))).toBeLessThanOrEqual(0.004);
    expect(end.spread).toBeLessThanOrEqual(0.004);
  });

  it('detektor sam mierzy opóźnienie głośnik → mikrofon, nawet gdy ustawienie jest złe', () => {
    const r = exercise(0.05, 0.13);
    expect(r.latency).not.toBeNull();
    expect(r.latency!.count).toBeGreaterThanOrEqual(5);
    expect(Math.abs(r.latency!.delay - DELAY)).toBeLessThanOrEqual(0.006);
    expect(r.engine.stats.hits).toBe(r.engine.notes.length);
  });
});

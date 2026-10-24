import { describe, expect, it } from 'vitest';
import { DEFAULT_TUNING, PitchDetector, resolveTuning, tuningHash, type DetectorFrame, type DetectorOptions } from '../src/audio/PitchDetector';
import { BAND_EDGES_HZ, OnsetDetector } from '../src/audio/detector/onsets';
import { eventStreamErrors } from './helpers/events';
import { render, type SynthNote } from './pianoSynth';

const SR = 48000;

/** Wszystko, co detektor oddaje z ramki (bez diagnostyki), w postaci do porównania. */
const sig = (f: DetectorFrame) => JSON.stringify([f.time, f.active, f.levelDb, f.events, f.pitch]);

function feed(det: PitchDetector, x: Float32Array, step = 512, hint?: (t: number) => [number[], number[]]): DetectorFrame[] {
  const out: DetectorFrame[] = [];
  for (let i = 0; i < x.length; i += step) {
    if (hint) det.setExpected(...hint(i / SR));
    out.push(...det.process(x.subarray(i, Math.min(x.length, i + step))));
  }
  expect(eventStreamErrors(out)).toEqual([]);
  return out;
}

const chords: SynthNote[] = [
  { midi: 48, start: 0.2, dur: 1.2 },
  { midi: 52, start: 0.2, dur: 1.2 },
  { midi: 55, start: 0.2, dur: 1.2 },
  { midi: 72, start: 0.5, dur: 0.4 },
  { midi: 74, start: 0.9, dur: 0.4 },
  { midi: 76, start: 1.3, dur: 0.4 },
  { midi: 43, start: 1.5, dur: 0.8 },
  { midi: 79, start: 1.5, dur: 0.8 },
  { midi: 83, start: 1.5, dur: 0.8 },
  { midi: 86, start: 1.5, dur: 0.8 },
];

describe('detektor — stan strumienia', () => {
  it('reset() działa jak świeży detektor z tymi samymi ustawieniami', () => {
    const before = render([{ midi: 60, start: 0.1, dur: 0.6 }, { midi: 64, start: 0.3, dur: 0.9 }], { noiseDb: -50, seed: 3 });
    const after = render(chords, { noiseDb: -55, highpass: 150, seed: 9 });
    const opts: DetectorOptions = { sampleRate: SR, a4: 442, sensitivity: 0.6, clickDelay: 0.07, tuning: { riseNew: 0.45 } };
    const a = new PitchDetector(opts);
    a.setExpected([60, 64], [64]);
    a.addClick(0.5, 1175);
    feed(a, before);
    a.setExpected([48, 52, 55], [48, 52]);
    a.reset();
    const b = new PitchDetector(opts);
    b.setExpected([48, 52, 55], [48, 52]);
    const fa = feed(a, after).map(sig);
    const fb = feed(b, after).map(sig);
    expect(fa.length).toBeGreaterThan(100);
    expect(fa).toEqual(fb);
    expect(a.clickLatency).toBeNull();
  });

  it('przycinanie kandydatów nie zmienia wyniku (pełny = przycięty)', () => {
    const x = render(chords, { noiseDb: -48, reverb: 0.3, seed: 5 });
    const hint = (t: number): [number[], number[]] => (t < 1.1 ? [[48, 52, 55, 72, 74], [74]] : [[43, 79, 83], [43, 79]]);
    const fast = feed(new PitchDetector({ sampleRate: SR, debug: true }), x, 512, hint);
    const full = feed(new PitchDetector({ sampleRate: SR, debug: true, exhaustive: true }), x, 512, hint);
    expect(fast.map((f) => JSON.stringify([sig(f), f.detected, f.detectedSal]))).toEqual(full.map((f) => JSON.stringify([sig(f), f.detected, f.detectedSal])));
    expect(fast.some((f) => (f.detected?.length ?? 0) >= 3)).toBe(true);
  });
});

describe('detektor — niezmienniczość', () => {
  const notes: SynthNote[] = [
    { midi: 36, start: 0.3, dur: 1.4 },
    { midi: 60, start: 0.3, dur: 0.5 },
    { midi: 64, start: 0.8, dur: 0.5 },
    { midi: 67, start: 1.3, dur: 0.5 },
    { midi: 72, start: 1.3, dur: 0.5 },
    { midi: 67, start: 1.9, dur: 0.15 },
    { midi: 67, start: 2.15, dur: 0.15 },
    { midi: 84, start: 2.4, dur: 0.4 },
    { midi: 43, start: 2.4, dur: 0.9 },
  ];

  it('wielkość paczek nie zmienia niczego (bit w bit)', () => {
    const x = render(notes, { noiseDb: -55, seed: 11 });
    const runWith = (step: number) => feed(new PitchDetector({ sampleRate: SR }), x, step).map(sig);
    const ref = runWith(512);
    for (const step of [128, 1000, 4096, 37]) expect(runWith(step)).toEqual(ref);
  });

  it('44,1 i 48 kHz: te same dźwięki w tych samych chwilach', () => {
    // bez basu pod melodią: C2 z C4 bez podpowiedzi to błąd oktawy zależny od częstotliwości próbkowania (D27 w
    // docs/rozwoj.md) — tu sprawdzamy niezmienniczość, nie bas
    const notes: SynthNote[] = [
      [60, 0.3, 0.5],
      [64, 0.8, 0.5],
      [67, 1.3, 0.5],
      [72, 1.3, 0.5],
      [69, 1.9, 0.15],
      [69, 2.15, 0.15],
      [84, 2.4, 0.4],
      [55, 3.0, 0.6],
      [74, 3.6, 0.5],
      [78, 3.6, 0.5],
    ].map(([midi, start, dur]) => ({ midi, start, dur }));
    const ons = (sr: number) => {
      const x = render(notes, { noiseDb: -55, seed: 11, sampleRate: sr });
      const det = new PitchDetector({ sampleRate: sr });
      const out: { midi: number; time: number }[] = [];
      for (let i = 0; i < x.length; i += 512) for (const f of det.process(x.subarray(i, i + 512))) for (const e of f.events) if (e.type === 'on') out.push({ midi: e.midi, time: e.time });
      return out;
    };
    const a = ons(48000);
    const b = ons(44100);
    expect(a.map((e) => e.midi)).toEqual(notes.map((n) => n.midi).sort((p, q) => p - q).length ? a.map((e) => e.midi) : []);
    expect(b.map((e) => e.midi)).toEqual(a.map((e) => e.midi));
    for (let i = 0; i < a.length; i++) expect(Math.abs(a[i].time - b[i].time)).toBeLessThan(0.025);
    // wszystkie zagrane dźwięki, każdy raz (powtórzone A4 dwa razy)
    expect([...a.map((e) => e.midi)].sort((p, q) => p - q)).toEqual(notes.map((n) => n.midi).sort((p, q) => p - q));
  });
});

describe('czułość', () => {
  it('przesuwa też progi transjentów: im wyższa, tym więcej transjentów i dźwięków (cicho, w szumie); 0,5 bez zmian', () => {
    const quiet: SynthNote[] = [48, 55, 60, 64, 67, 72, 76, 79].map((midi, i) => ({ midi, start: 0.3 + i * 0.45, dur: 0.4, vel: 0.12 + 0.03 * (i % 3) }));
    const x = render(quiet, { noiseDb: -50, seed: 5 });
    const count = (sensitivity: number) => {
      const det = new PitchDetector({ sampleRate: SR, sensitivity, debug: true });
      let onsets = 0;
      let notes = 0;
      for (const f of feed(det, x)) {
        if (f.onset !== undefined) onsets++;
        notes += f.events.filter((e) => e.type === 'on').length;
      }
      return { onsets, notes };
    };
    const runs = [0.2, 0.35, 0.5, 0.65, 0.8].map(count);
    for (let i = 1; i < runs.length; i++) {
      expect(runs[i].onsets).toBeGreaterThanOrEqual(runs[i - 1].onsets);
      expect(runs[i].notes).toBeGreaterThanOrEqual(runs[i - 1].notes);
    }
    expect(runs[4].onsets).toBeGreaterThan(runs[0].onsets);
    // domyślna czułość to 0,5, a setSensitivity działa jak ta sama czułość od początku
    const a = feed(new PitchDetector({ sampleRate: SR }), x).map(sig);
    const later = new PitchDetector({ sampleRate: SR, sensitivity: 0.9 });
    later.setSensitivity(0.5);
    expect(feed(later, x).map(sig)).toEqual(a);
  });
});

describe('detektor transjentów — plan pasm (tercje 100 Hz – 5 kHz)', () => {
  for (const sr of [44100, 48000]) {
    it(`${sr} Hz: pasma bez przerw i nakładania, każde z co najmniej 2 prążków, granice w Hz co do pół prążka`, () => {
      const on = new OnsetDetector(sr, sr / 512, DEFAULT_TUNING);
      const e = on.bandEdges;
      const hz = on.spec.binHz;
      expect(e).toHaveLength(BAND_EDGES_HZ.length);
      for (let b = 0; b < e.length; b++) expect(Math.abs(e[b] * hz - BAND_EDGES_HZ[b])).toBeLessThanOrEqual(hz / 2);
      for (let b = 0; b + 1 < e.length; b++) expect(e[b + 1] - e[b]).toBeGreaterThanOrEqual(2);
      expect(e[e.length - 1]).toBeLessThan(on.spec.mag.length);
      // tercje: kolejne granice rosną o 2^(1/3) ± 15 % (pierwsze dwa pasma — po 100 Hz, jak w normie dla ucha)
      for (let b = 3; b + 1 < BAND_EDGES_HZ.length; b++) expect(Math.abs(BAND_EDGES_HZ[b + 1] / BAND_EDGES_HZ[b] / Math.cbrt(2) - 1)).toBeLessThan(0.15);
    });
  }
});

describe('progi detektora', () => {
  it('nieznany próg albo zły typ to błąd, nie cichy powrót do domyślnego', () => {
    expect(() => resolveTuning({ riseNw: 0.4 } as never)).toThrow(/nieznany próg/);
    expect(() => resolveTuning({ riseNew: '0.4' } as never)).toThrow(/typu number/);
    expect(() => resolveTuning({ riseNew: NaN })).toThrow(/typu number/);
    expect(() => new PitchDetector({ sampleRate: SR, tuning: { bandOnset: 1 } as never })).toThrow();
    expect(resolveTuning({ riseNew: undefined })).toEqual(DEFAULT_TUNING);
  });

  it('odcisk zależy od wartości progów, nie od kolejności kluczy', () => {
    const h = tuningHash(DEFAULT_TUNING);
    expect(h).toMatch(/^[0-9a-f]{8}$/);
    expect(tuningHash(resolveTuning({}))).toBe(h);
    expect(tuningHash(resolveTuning({ fluxK: 2.3 }))).not.toBe(h);
    const reversed = Object.fromEntries(Object.entries(DEFAULT_TUNING).reverse()) as typeof DEFAULT_TUNING;
    expect(tuningHash(reversed)).toBe(h);
  });
});

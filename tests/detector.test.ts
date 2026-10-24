import { describe, expect, it } from 'vitest';
import { PitchDetector, type DetectorEvent, type DetectorFrame } from '../src/audio/PitchDetector';
import { RealFFT } from '../src/audio/fft';
import { eventStreamErrors } from './helpers/events';
import { renderFp10 } from './helpers/fp10';
import { render, type RenderOptions, type SynthNote } from './pianoSynth';

const SR = 48000;
let seedVal = 12345;
const rnd = () => (seedVal = (seedVal * 16807) % 2147483647) / 2147483647;

function run(signal: Float32Array, expected?: (t: number) => number[], gain = 1) {
  const det = new PitchDetector({ sampleRate: SR });
  const events: DetectorEvent[] = [];
  const frames: DetectorFrame[] = [];
  const chunk = 128;
  const buf = new Float32Array(chunk);
  for (let i = 0; i + chunk <= signal.length; i += chunk) {
    for (let j = 0; j < chunk; j++) buf[j] = signal[i + j] * gain;
    if (expected) det.setExpected(expected(i / SR));
    for (const f of det.process(buf)) {
      frames.push(f);
      events.push(...f.events);
    }
  }
  expect(eventStreamErrors(frames)).toEqual([]);
  return events;
}

interface Score {
  tp: number;
  fn: number;
  fp: number;
  missed: string[];
  extra: string[];
  timing: number[];
}

function evaluate(truth: SynthNote[], events: DetectorEvent[], tolEarly = 0.06, tolLate = 0.2): Score {
  const ons = events.filter((e) => e.type === 'on').map((e) => ({ ...e, used: false }));
  const s: Score = { tp: 0, fn: 0, fp: 0, missed: [], extra: [], timing: [] };
  for (const n of truth) {
    const hit = ons.find((e) => !e.used && e.midi === n.midi && e.time >= n.start - tolEarly && e.time <= n.start + tolLate);
    if (hit) {
      hit.used = true;
      s.tp++;
      s.timing.push(hit.time - n.start);
    } else {
      s.fn++;
      s.missed.push(`${n.midi}@${n.start.toFixed(2)}`);
    }
  }
  for (const e of ons) {
    if (!e.used) {
      s.fp++;
      s.extra.push(`${e.midi}@${e.time.toFixed(2)}`);
    }
  }
  return s;
}

function seq(midis: number[], step: number, dur = step * 0.9, t0 = 0.3, vel = 0.7): SynthNote[] {
  return midis.map((m, i) => ({ midi: m, start: t0 + i * step, dur, vel }));
}

const report = (name: string, s: Score) => {
  const mean = s.timing.length ? s.timing.reduce((a, b) => a + b, 0) / s.timing.length : 0;
  console.log(
    `${name}: TP=${s.tp} FN=${s.fn} FP=${s.fp} latencja≈${(mean * 1000).toFixed(0)}ms` +
      (s.missed.length ? ` | brak: ${s.missed.slice(0, 8).join(' ')}` : '') +
      (s.extra.length ? ` | nadmiar: ${s.extra.slice(0, 8).join(' ')}` : ''),
  );
};

describe('FFT', () => {
  it('zgadza się z naiwną DFT', () => {
    const n = 64;
    const x = Array.from({ length: n }, (_, i) => Math.sin(i * 0.7) + 0.3 * Math.cos(i * 2.1) + (i % 5) * 0.1);
    const fft = new RealFFT(n);
    const out = new Float64Array(n / 2 + 1);
    fft.magnitude(x, out);
    for (let k = 0; k <= n / 2; k++) {
      let re = 0;
      let im = 0;
      for (let t = 0; t < n; t++) {
        re += x[t] * Math.cos((2 * Math.PI * k * t) / n);
        im -= x[t] * Math.sin((2 * Math.PI * k * t) / n);
      }
      expect(out[k]).toBeCloseTo(Math.hypot(re, im), 6);
    }
  });
});

const ROOM: RenderOptions = { noiseDb: -52, reverb: 0.25, highpass: 120 };

/**
 * Podpowiedź jak z silnika ćwiczeń: brzmiące nuty i najbliższe do uderzenia (od 60 ms przed nimi, do trafienia albo
 * 350 ms). Zwraca wszystkie zdarzenia `on`.
 */
function practice(sig: Float32Array, notes: SynthNote[], sensitivity = 0.5): DetectorEvent[] {
  const det = new PitchDetector({ sampleRate: SR, sensitivity });
  const ons: DetectorEvent[] = [];
  const done = new Set<SynthNote>();
  for (let i = 0; i + 512 <= sig.length; i += 512) {
    const t = (i + 512) / SR;
    const strikes = notes.filter((n) => !done.has(n) && t >= n.start - 0.06 && t <= n.start + 0.35).map((n) => n.midi);
    det.setExpected([...new Set(notes.filter((n) => n.start - 0.1 <= t && n.start + n.dur + 0.4 > t).map((n) => n.midi))], [...new Set(strikes)]);
    for (const f of det.process(sig.subarray(i, i + 512))) {
      for (const e of f.events) {
        if (e.type !== 'on') continue;
        ons.push(e);
        const n = notes.find((m) => !done.has(m) && m.midi === e.midi && e.time >= m.start - 0.06 && e.time <= m.start + 0.35);
        if (n) done.add(n);
      }
    }
  }
  return ons;
}

describe('detektor — pojedyncze dźwięki', () => {
  it('rozpoznaje dźwięki w skali A2–C7 bez podpowiedzi', () => {
    const midis: number[] = [];
    for (let m = 45; m <= 96; m += 1) midis.push(m);
    const truth = seq(midis, 0.5, 0.42);
    const s = evaluate(truth, run(render(truth, ROOM)));
    report('chromatyka A2–C7', s);
    expect(s.tp / truth.length).toBeGreaterThan(0.95);
    expect(s.fp).toBeLessThanOrEqual(3);
  });

  it('głęboki bas C2–G#2 ze stłumionym tonem podstawowym (z nutami)', () => {
    const midis = [36, 37, 38, 39, 40, 41, 42, 43, 44];
    const truth = seq(midis, 0.6, 0.5);
    const sig = render(truth, ROOM);
    const s = evaluate(truth, run(sig, (t) => {
      const i = Math.min(midis.length - 1, Math.max(0, Math.floor((t - 0.3 + 0.1) / 0.6)));
      return [midis[i]];
    }));
    report('bas C2–G#2 (z nutami)', s);
    expect(s.tp / truth.length).toBeGreaterThan(0.85);
    expect(s.fp).toBeLessThanOrEqual(2);
  });

  it('melodia w tempie (ósemki, 120 BPM)', () => {
    const melody = [60, 62, 64, 65, 67, 65, 64, 62, 60, 64, 67, 72, 67, 64, 60, 55];
    const truth = seq(melody, 0.25, 0.23);
    const s = evaluate(truth, run(render(truth, ROOM)));
    report('ósemki 120 BPM', s);
    expect(s.tp / truth.length).toBeGreaterThan(0.9);
    expect(s.fp).toBeLessThanOrEqual(2);
  });

  it('powtórzenia tego samego dźwięku', () => {
    const truth = seq([60, 60, 60, 60, 64, 64, 64, 64], 0.4, 0.3);
    const s = evaluate(truth, run(render(truth, ROOM)));
    report('powtórzenia', s);
    expect(s.tp).toBeGreaterThanOrEqual(7);
    expect(s.fp).toBeLessThanOrEqual(1);
  });

  it('szybkie powtórzenia z nutami: staccato i legato do 10 uderzeń na sekundę (synteza i FP-10 przez telefon)', () => {
    // [odstęp s, najmniej trafień z 8: synteza staccato, synteza legato, FP-10 staccato, FP-10 legato] — pomiar G4 minus 1
    // (legato: struna brzmi dalej, nowe drganie dodaje się z przypadkową fazą — siła prawie nie skacze, zostaje atak)
    const cases: [number, number, number, number, number][] = [
      [0.25, 7, 5, 8, 7],
      [0.2, 7, 4, 7, 7],
      [0.15, 6, 4, 7, 7],
      [0.125, 5, 4, 7, 7],
      [0.1, 5, 4, 6, 6],
    ];
    for (const [ioi, ...min] of cases) {
      const styles = [0.5, 1].map((share) => Array.from({ length: 8 }, (_, i) => ({ midi: 67, start: 0.3 + i * ioi, dur: share < 1 ? ioi * share : ioi - 0.01 })));
      const got = [
        ...styles.map((truth) => evaluate(truth, practice(render(truth, ROOM), truth))),
        ...styles.map((truth) => evaluate(truth, practice(renderFp10(truth.map((n) => [n.midi, n.start, n.dur]), -62), truth, 0.4))),
      ];
      got.forEach((s, j) => {
        expect(s.tp, `${ioi * 1000} ms, przypadek ${j}`).toBeGreaterThanOrEqual(min[j]);
        expect(s.fp, `${ioi * 1000} ms, przypadek ${j}`).toBeLessThanOrEqual(1);
      });
    }
  });

  it('cichy sygnał (−26 dB) i inne strojenie (+25 centów)', () => {
    const truth = seq([48, 52, 55, 60, 64, 67, 72], 0.45, 0.4);
    const sig = render(truth, { ...ROOM, detuneCents: 25 });
    const s = evaluate(truth, run(sig, undefined, 0.05));
    report('cicho + odstrojone', s);
    expect(s.tp / truth.length).toBeGreaterThan(0.85);
  });
});

describe('detektor — współbrzmienia', () => {
  const chords: [string, number[]][] = [
    ['C-dur (C4 E4 G4)', [60, 64, 67]],
    ['bas + melodia (C3 E4)', [48, 64]],
    ['oktawa (C3 C4)', [48, 60]],
    ['akord LH C3 E3 G3', [48, 52, 55]],
    ['G7 (H2 F3 G3)', [47, 53, 55]],
    ['akord + melodia (C3 E3 G3 + E4)', [48, 52, 55, 64]],
  ];

  for (const [name, notes] of chords) {
    it(name, () => {
      const truth: SynthNote[] = [];
      for (let rep = 0; rep < 3; rep++) {
        for (const m of notes) truth.push({ midi: m, start: 0.3 + rep * 1.2 + rnd() * 0.015, dur: 1, vel: 0.6 + rnd() * 0.2 });
      }
      const sig = render(truth, ROOM);
      const blind = evaluate(truth, run(sig));
      report(`${name} (bez podpowiedzi)`, blind);
      const informed = evaluate(truth, run(sig, () => notes));
      report(`${name} (z nutami)`, informed);
      expect(informed.tp / truth.length).toBeGreaterThanOrEqual(0.8);
      expect(informed.fp).toBeLessThanOrEqual(2);
      expect(blind.fp).toBeLessThanOrEqual(3);
    });
  }
});

describe('detektor — różne pianina (nieharmoniczność strun)', () => {
  // jedna funkcja częstotliwości alikwotu (`partialFreq`) z jedną krzywą B; prawdziwe pianina różnią się B kilkakrotnie
  // (fortepian koncertowy ≈ ×0,5, małe pianino ≈ ×2), a syntezator testów ma inne B niż model detektora
  const melody = seq([36, 40, 43, 48, 52, 55, 60, 64, 67, 72, 76, 79, 84, 88, 91, 96], 0.4, 0.35, 0.3, 0.65);
  const chords = [[48, 52, 55], [43, 59, 62, 67], [41, 57, 60, 65], [36, 48, 64, 72]].flatMap((c, i) => c.map((m) => ({ midi: m, start: 0.3 + i, dur: 0.9, vel: 0.6 })));
  for (const scale of [0.5, 1, 2]) {
    it(`B × ${scale}: melodia od C2 do C7 i akordy z nutami`, () => {
      const m = evaluate(melody, practice(render(melody, { ...ROOM, inharmonicity: scale, seed: 5 }), melody));
      const c = evaluate(chords, practice(render(chords, { ...ROOM, inharmonicity: scale, seed: 5 }), chords));
      report(`B × ${scale}: melodia`, m);
      report(`B × ${scale}: akordy`, c);
      expect(m.tp).toBeGreaterThanOrEqual(15);
      expect(c.tp).toBeGreaterThanOrEqual(14);
      expect(m.fp + c.fp).toBeLessThanOrEqual(5);
    });
  }
});

describe('detektor — gra swobodna', () => {
  it('dźwięk na alikwocie przed chwilą puszczonej nuty (E6 po C4) ma wsparcie tylko w trybie gry swobodnej', () => {
    const notes = [
      { midi: 60, start: 0.3, dur: 0.46 },
      { midi: 88, start: 0.9, dur: 1.63 },
      { midi: 60, start: 1.42, dur: 0.94 },
      { midi: 76, start: 1.42, dur: 1.19 },
    ];
    for (const seed of [11, 13]) {
      const x = render(notes, { noiseDb: -55, seed, sampleRate: SR });
      const ons = (free: boolean) => {
        const det = new PitchDetector({ sampleRate: SR });
        det.setFreePlay(free);
        det.reset(); // tryb zostaje po nowym strumieniu
        const out: string[] = [];
        for (let i = 0; i + 512 <= x.length; i += 512) {
          for (const f of det.process(x.subarray(i, i + 512))) for (const e of f.events) if (e.type === 'on') out.push(`${e.midi}@${e.time.toFixed(1)}`);
        }
        return out.sort();
      };
      const plain = ons(false);
      expect(plain).not.toContain('88@0.9');
      expect(ons(true)).toEqual([...plain, '88@0.9'].sort());
    }
  });
});

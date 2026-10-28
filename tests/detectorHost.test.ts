import { describe, expect, it } from 'vitest';
import { DetectorHost } from '../src/audio/detectorHost';
import { DEFAULT_TUNING, tuningHash } from '../src/audio/PitchDetector';
import type { FrameMessage, FromWorker } from '../src/audio/protocol';
import { render } from './pianoSynth';

const SR = 48000;

/** Kliknięcie metronomu jak w PianoSynth: fala prostokątna, narost 2 ms, zanik do −62 dB w 35 ms. */
function addClick(x: Float32Array, at: number, freq: number, amp = 0.06): void {
  const i0 = Math.round(at * SR);
  for (let i = 0; i < 0.05 * SR && i0 + i < x.length; i++) {
    const t = i / SR;
    const env = t < 0.002 ? (amp * t) / 0.002 : amp * Math.exp((-Math.log(amp / 0.0001) * (t - 0.002)) / 0.033);
    x[i0 + i] += env * (Math.sin(2 * Math.PI * freq * t) >= 0 ? 1 : -1);
  }
}

function noise(seconds: number, db = -62, seed = 1): Float32Array {
  const x = new Float32Array(Math.round(seconds * SR));
  let s = seed;
  const a = Math.pow(10, db / 20) * Math.sqrt(3);
  for (let i = 0; i < x.length; i++) {
    s = (s * 16807) % 2147483647;
    x[i] = (s / 2147483647 - 0.5) * 2 * a;
  }
  return x;
}

function newHost(opts: ConstructorParameters<typeof DetectorHost>[1] = {}) {
  const msgs: FromWorker[] = [];
  const host = new DetectorHost((m) => msgs.push(m), opts);
  const frames = () => msgs.filter((m): m is FrameMessage => m.type === 'frame');
  return { host, msgs, frames };
}

function feed(host: DetectorHost, x: Float32Array, t0: number, before?: (t: number, i: number) => void, step = 512): void {
  for (let i = 0; i + step <= x.length; i += step) {
    before?.(t0 + i / SR, i);
    host.audio(x.slice(i, i + step), t0 + i / SR);
  }
}

describe('worker detektora (DetectorHost)', () => {
  it('stosuje opóźnienie zmierzone na kliknięciach, płynnie i także po nowym detektorze', () => {
    const t0 = 5;
    const delay = 0.12;
    const x = noise(10);
    const when: number[] = [];
    for (let k = 0; t0 + 1 + k * 0.5 < t0 + 9; k++) {
      when.push(t0 + 1 + k * 0.5);
      addClick(x, 1 + k * 0.5 + delay, k % 4 ? 1175 : 1760);
    }
    x.set(render([{ midi: 64, start: 0, dur: 0.6, vel: 0.8 }], { seed: 4, tail: 0.1 }).map((v, i) => v + x[Math.round(8.23 * SR) + i]), Math.round(8.23 * SR));
    const { host, msgs, frames } = newHost();
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.04 });
    let ki = 0;
    const applied: number[] = [];
    feed(host, x, t0, (t) => {
      // aplikacja planuje kliknięcia z wyprzedzeniem
      while (ki < when.length && when[ki] <= t + 0.2) host.handle({ type: 'click', when: when[ki], freq: ki % 4 ? 1175 : 1760 }), ki++;
      applied.push(host.appliedLatency);
      if (Math.abs(t - (t0 + 6)) < 0.006) host.handle({ type: 'diag-start', maxSeconds: 30 });
    });
    const heard = msgs.flatMap((m) => (m.type === 'click' && m.delay !== null ? [m.delay] : []));
    expect(heard.length).toBeGreaterThanOrEqual(12);
    for (const d of heard) expect(Math.abs(d - delay)).toBeLessThan(0.012);
    const last = msgs.filter((m) => m.type === 'latency').pop() as Extract<FromWorker, { type: 'latency' }>;
    expect(Math.abs(last.estimate!.latencyMs - 120)).toBeLessThanOrEqual(6);
    expect(Math.abs(host.appliedLatency - last.estimate!.latencyMs / 1000)).toBeLessThan(1e-9);
    // bez skoków: najwyżej 40 ms na sekundę dźwięku
    for (let i = 1; i < applied.length; i++) expect(Math.abs(applied[i] - applied[i - 1])).toBeLessThanOrEqual(0.04 * (512 / SR) + 1e-9);
    // nowy detektor (nagranie diagnostyczne) nie cofa kompensacji do ustawienia
    const at6 = applied[Math.round((6 * SR) / 512) + 1];
    expect(at6).toBeGreaterThan(0.1);
    // dźwięk zagrany w 8,23 s ma czas w zegarze nut przesunięty o zmierzone opóźnienie
    const on = frames().flatMap((f) => f.events).find((e) => e.type === 'on' && e.midi === 64)!;
    expect(Math.abs(on.time - (t0 + 8.23 - host.appliedLatency))).toBeLessThan(0.05);
  });

  it('po nowym zegarze (nowy kontekst audio) i cofnięciu zegara wysyła ramki dalej', () => {
    const { host, frames } = newHost();
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.04 });
    feed(host, noise(1), 100);
    const n1 = frames().length;
    expect(n1).toBeGreaterThan(25);
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.04 });
    feed(host, noise(1, -62, 2), 0.3);
    const n2 = frames().length - n1;
    expect(n2).toBeGreaterThan(25);
    // ten sam strumień, zegar paczek cofa się o 2 s (bez init) — ramki nie znikają
    feed(host, noise(1, -62, 3), -1.7);
    expect(frames().length - n1 - n2).toBeGreaterThan(25);
  });

  it('błąd analizy: zgłoszenie, nowy detektor i dalsza praca; seria błędów prosi o nowy worker', () => {
    let wall = 0;
    const { host, msgs, frames } = newHost({ now: () => wall });
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.04 });
    const x = noise(1);
    feed(host, x, 1, (t) => (wall = t * 1000));
    const first = host.detector!;
    first.process = () => {
      throw new Error('test');
    };
    host.audio(x.slice(0, 512), 2);
    const err = msgs.filter((m) => m.type === 'error');
    expect(err).toHaveLength(1);
    expect(err[0]).not.toHaveProperty('fatal');
    expect(host.detector).not.toBe(first);
    const before = frames().length;
    feed(host, x, 2.1, (t) => (wall = t * 1000));
    expect(frames().length - before).toBeGreaterThan(25);
    for (let i = 0; i < 4; i++) {
      host.detector!.process = () => {
        throw new Error('znowu');
      };
      host.audio(x.slice(0, 512), 3.2 + i * 0.1);
    }
    const last = msgs.filter((m) => m.type === 'error').pop() as Extract<FromWorker, { type: 'error' }>;
    expect(last.fatal).toBe(true);
  });

  it('spóźniona analiza: pomiar w diagnostyce, tryb oszczędny, porzucenie zaległości', () => {
    let wall = 0;
    const { host, msgs } = newHost({ now: () => wall });
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.04 });
    host.handle({ type: 'diag-start', maxSeconds: 30 });
    const x = noise(8);
    let skipped = 0;
    feed(host, x, 10, (t) => {
      const a = t - 10;
      const lag = a < 2 ? 5 : a < 4 ? 400 : a < 5 ? 2500 : 5;
      wall = t * 1000 + lag;
      if (a >= 4 && a < 5) skipped++;
    });
    host.handle({ type: 'diag-stop' });
    const stats = msgs.filter((m) => m.type === 'stats') as Extract<FromWorker, { type: 'stats' }>[];
    expect(stats.some((s) => s.level === 1 && s.lagMs >= 300)).toBe(true);
    expect(stats.at(-1)!.level).toBe(0);
    expect(msgs.some((m) => m.type === 'error' && /spóźniona/.test(m.message))).toBe(true);
    const diag = msgs.find((m) => m.type === 'diag') as Extract<FromWorker, { type: 'diag' }>;
    expect(diag.capture.configs.some((c) => c.load === 1)).toBe(true);
    expect(diag.capture.stats!.length).toBeGreaterThan(5);
    // zaległość porzucona: w nagraniu brakuje pominiętych paczek, a po niej detektor zaczyna od nowa
    expect(diag.samples.length).toBe(x.length - (x.length % 512) - skipped * 512);
    expect(diag.capture.resets.some((r) => r.kind === 'reset')).toBe(true);
  });

  it('gra swobodna: z init i config, zostaje po nowym detektorze i w nagraniu; nowy mikrofon bez niej', () => {
    const { host, msgs } = newHost();
    const free = () => (host.detector as unknown as { freePlay: boolean }).freePlay;
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.04, freePlay: true });
    expect(free()).toBe(true);
    host.handle({ type: 'diag-start', maxSeconds: 5 });
    host.handle({ type: 'reset' });
    expect(free()).toBe(true);
    host.handle({ type: 'config', tuning: { fluxK: 2.4 } });
    expect(free()).toBe(true);
    feed(host, noise(0.2), 1);
    host.handle({ type: 'config', freePlay: false });
    expect(free()).toBe(false);
    host.handle({ type: 'diag-stop' });
    const diag = msgs.find((m) => m.type === 'diag') as Extract<FromWorker, { type: 'diag' }>;
    expect(diag.capture.init.freePlay).toBe(true);
    expect(diag.capture.resets.every((r) => r.init.freePlay === true)).toBe(true);
    expect(diag.capture.configs.filter((c) => c.freePlay !== undefined)).toEqual([{ sample: 18 * 512, freePlay: false }]);
    host.handle({ type: 'config', freePlay: true });
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.04 });
    expect(free()).toBe(false);
  });

  it('progi: błędne odrzucone z komunikatem, dobre zapisane w nagraniu z odciskiem', () => {
    const { host, msgs } = newHost();
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.04, tuning: { riseNw: 1 } as never });
    expect(msgs.some((m) => m.type === 'error' && /nieznany próg/.test(m.message))).toBe(true);
    expect(host.detector!.tuning).toEqual(DEFAULT_TUNING);
    host.handle({ type: 'diag-start', maxSeconds: 5 });
    host.handle({ type: 'config', tuning: { fluxK: 2.4 } });
    expect(host.detector!.tuning.fluxK).toBe(2.4);
    feed(host, noise(0.5), 1);
    host.handle({ type: 'diag-stop' });
    const diag = msgs.find((m) => m.type === 'diag') as Extract<FromWorker, { type: 'diag' }>;
    expect(diag.capture.init.tuningHash).toBe(tuningHash(DEFAULT_TUNING));
    expect(diag.capture.resets[0].init.tuning).toEqual({ fluxK: 2.4 });
    expect(diag.capture.resets[0].kind).toBe('reset');
  });

  it('podpowiedź działa od chwili, w której dociera dźwięk zagrany w czasie jej znacznika (z kompensacją opóźnienia)', () => {
    const { host } = newHost();
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.08 });
    const det = () => host.detector as unknown as { strikes: Set<number>; strikeSince: Map<number, number> };
    const seen: [number, boolean][] = [];
    feed(host, noise(1), 10, (t, i) => {
      if (i === 512 * 20) host.handle({ type: 'expected', midis: [60], strikes: [60], at: 10.5, timed: true });
      seen.push([t - 10, det().strikes.has(60)]);
    });
    // 10,5 s zegara AudioContext + 0,08 s opóźnienia = 0,58 s od pierwszej próbki strumienia (10 s)
    for (const [t, on] of seen) expect(on, `${t.toFixed(3)} s`).toBe(t > 0.58);
    expect(det().strikeSince.get(60)).toBeCloseTo(0.58, 9);
  });

  it('dwie podpowiedzi w jednej paczce: każda od swojej próbki (pozycja względem początku paczki)', () => {
    const { host, msgs } = newHost();
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0 });
    const det = () => host.detector as unknown as { strikes: Set<number>; strikeSince: Map<number, number> };
    host.handle({ type: 'diag-start', maxSeconds: 5 });
    feed(host, noise(0.5), 10);
    // paczka 4096 próbek od 10,5 s: zmiany w 0,02 s i 0,06 s jej trwania
    host.handle({ type: 'expected', midis: [60], strikes: [60], at: 10.52, timed: true });
    host.handle({ type: 'expected', midis: [60, 64], strikes: [64], at: 10.56, timed: true });
    feed(host, noise(4096 / SR), 10.5, undefined, 4096);
    host.handle({ type: 'diag-stop' });
    expect([...det().strikes]).toEqual([64]);
    expect(det().strikeSince.get(64)).toBeCloseTo(0.56, 9);
    const diag = msgs.find((m) => m.type === 'diag') as Extract<FromWorker, { type: 'diag' }>;
    expect(diag.capture.expected.slice(1).map((x) => [x.sample, x.strikes])).toEqual([
      [Math.ceil(0.52 * SR), [60]],
      [Math.ceil(0.56 * SR), [64]],
    ]);
  });

  it('podpowiedź bez chwili z nut obowiązuje od razu i unieważnia oczekujące', () => {
    const { host } = newHost();
    host.handle({ type: 'init', sampleRate: SR, a4: 440, sensitivity: 0.5, latency: 0.08 });
    const det = () => host.detector as unknown as { strikes: Set<number> };
    feed(host, noise(0.2), 10);
    host.handle({ type: 'expected', midis: [60], strikes: [60], at: 10.3, timed: true });
    host.handle({ type: 'expected', midis: [], strikes: [] });
    feed(host, noise(0.5), 10.2);
    expect(det().strikes.size).toBe(0);
  });
});

/** Odtwarzanie nagrania diagnostycznego (src/audio/diag.ts) przez detektor i silnik ćwiczeń — jak worker i aplikacja. */
import type { DiagMark, DiagMeta } from '../../src/audio/diag';
import { DetectorHost } from '../../src/audio/detectorHost';
import type { DetectorEvent, DetectorFrame, DetectorOptions, Tuning } from '../../src/audio/PitchDetector';
import { ExerciseEngine, type PlayMode } from '../../src/engine/ExerciseEngine';
import type { HandSelection, NoteEvent, Song } from '../../src/music/types';

export interface Run {
  mark: DiagMark;
  end: number;
  pauses: { t: number; kind: 'pause' | 'resume' }[];
}

/** Ćwiczenia z dziennika (od „run” do następnego „run”/„end” albo końca nagrania). */
export function runs(meta: DiagMeta, endT: number): Run[] {
  const out: Run[] = [];
  for (const m of meta.marks) {
    if (m.kind === 'run') out.push({ mark: m, end: endT, pauses: [] });
    else if (out.length && (m.kind === 'pause' || m.kind === 'resume')) out[out.length - 1].pauses.push({ t: m.t, kind: m.kind });
    else if (out.length && m.kind === 'end' && out[out.length - 1].end === endT) out[out.length - 1].end = m.t + 0.05;
  }
  for (let i = 0; i + 1 < out.length; i++) out[i].end = Math.min(out[i].end, out[i + 1].mark.t);
  return out;
}

export function songOf(d: Record<string, unknown>): Song {
  const notes = (d.notes as [number, number, number, number, 'R' | 'L', number][]).map(
    ([id, midi, start, dur, hand, voice]): NoteEvent => ({ id, midi, start, dur, hand, voice, spelling: { letter: 0, acc: 0 } }),
  );
  return {
    id: String(d.song),
    title: String(d.song),
    composer: '',
    level: 1,
    category: 'ćwiczenie',
    bpm: Number(d.bpm),
    timeSig: [4, 4],
    keySig: 0,
    keyName: '',
    notes,
    totalBeats: Number(d.totalBeats),
    barLength: Number(d.barLength),
    pickup: Number(d.pickup),
    pulse: Number(d.pulse),
    hands: [...new Set(notes.map((n) => n.hand))],
    range: [Math.min(...notes.map((n) => n.midi)), Math.max(...notes.map((n) => n.midi))],
    stats: { noteCount: notes.length, seconds: 0, notesPerSecond: 0, maxChord: 1, blackKeys: 0, span: 0, complexity: 0 },
  };
}

export function engineFor(run: Run): ExerciseEngine {
  const d = run.mark.data!;
  const e = new ExerciseEngine(songOf(d), { hands: d.hands as HandSelection, mode: d.mode as PlayMode, tempo: Number(d.tempo), countIn: true });
  e.start(run.mark.t);
  // ten sam zegar nut co na żywo (start liczony w aplikacji z chwili kliknięcia)
  (e as unknown as { startTime: number }).startTime = Number(d.start);
  return e;
}

export interface Replay {
  events: (DetectorEvent & { frame: number })[];
  frames: { t: number; f: DetectorFrame }[];
  engines: { run: Run; engine: ExerciseEngine; wrong: { midi: number; time: number; why?: string }[] }[];
  /** Kliknięcia metronomu zmierzone przez detektor: zaplanowany czas (zegar AudioContext) i opóźnienie (s). */
  clicks: { when: number; delay: number | null }[];
}

export interface ReplayOptions {
  /** Progi zamiast zapisanych w nagraniu. */
  tuning?: Partial<Tuning>;
  /** Bez kliknięć metronomu. */
  noClicks?: boolean;
  /** Ustawiona kompensacja opóźnienia zamiast zapisanej (s). */
  latency?: number;
  /** W pętli: podpowiedź ze znacznikiem czasu z wątku głównego (jak aplikacja); false — bez (czas ostatniej ramki). */
  stamp?: boolean;
  /** Dodatkowe ustawienia detektora (np. polifonia z `POLY`). */
  detector?: Partial<DetectorOptions>;
}

/**
 * Przepuszcza próbki przez `DetectorHost` (ten sam kod co worker) paczkami po 512, z wiadomościami w kolejności
 * z nagrania. `loop` — podpowiedzi z silnika ćwiczeń (jak aplikacja), inaczej dokładnie te zapisane na żywo.
 * Kliknięcia metronomu dostaje jak w aplikacji. Progi — zapisane w nagraniu, chyba że podane.
 */
export function replay(meta: DiagMeta, samples: Float32Array, loop: boolean, tuningOrOpts?: Partial<Tuning> | ReplayOptions, noClicks = false): Replay {
  const opts: ReplayOptions =
    tuningOrOpts && ['tuning', 'noClicks', 'latency', 'stamp', 'detector'].some((k) => k in tuningOrOpts)
      ? (tuningOrOpts as ReplayOptions)
      : { tuning: tuningOrOpts as Partial<Tuning> | undefined, noClicks };
  const sr = meta.sampleRate;
  const out: Replay = { events: [], frames: [], engines: [], clicks: [] };
  const allRuns = runs(meta, Infinity);
  let active: Replay['engines'][number] | null = null;
  const host = new DetectorHost(
    (m) => {
      if (m.type === 'click') out.clicks.push({ when: m.when, delay: m.delay });
    },
    {
      debug: true,
      // nagrania sprzed stosowania zmierzonego opóźnienia w workerze (bez odcisku progów) przesuwały czasy o ustawienie
      followLatency: loop || meta.init.tuningHash !== undefined,
      detector: opts.detector,
      onFrame: (t, f, events) => {
        out.frames.push({ t, f });
        for (const e of events) {
          out.events.push({ ...e, frame: t });
          if (loop && active && e.type === 'on' && !active.engine.done) {
            const fb = active.engine.noteOn(e.midi, e.time);
            if (fb.kind === 'wrong') active.wrong.push({ midi: e.midi, time: e.time, why: e.why });
          }
        }
      },
    },
  );
  const resets = [{ sample: 0, init: meta.init, kind: 'init' as const }, ...(meta.resets ?? [])];
  let ri = 0;
  let ei = 0;
  let ci = 0;
  let bi = 0;
  let base = meta.bases[0]?.base ?? 0;
  let segStart = 0;
  let runIdx = 0;
  let pauseIdx = 0;
  // kliknięcia metronomu trafiają do workera w chwili zaplanowania (wpis z wątku głównego)
  const clicks = meta.marks.filter((m) => m.kind === 'synth' && m.data?.kind === 'click');
  let ki = 0;
  const step = 512;
  for (let s = 0; s < samples.length; s += step) {
    while (ri < resets.length && resets[ri].sample <= s) {
      const r = resets[ri++];
      const init = r.init;
      const tuning = opts.tuning ?? init.tuning ?? {};
      const freePlay = init.freePlay ?? false;
      if (r.kind === 'reset') {
        host.handle({ type: 'config', a4: init.a4, sensitivity: init.sensitivity, tuning, freePlay });
        host.handle({ type: 'reset' });
      } else host.handle({ type: 'init', sampleRate: sr, a4: init.a4, sensitivity: init.sensitivity, latency: opts.latency ?? init.latency, tuning, freePlay });
      segStart = r.sample;
    }
    while (ci < meta.configs.length && meta.configs[ci].sample <= s) {
      const c = meta.configs[ci++];
      const latency = opts.latency === undefined ? c.latency : undefined;
      if (c.a4 !== undefined || c.sensitivity !== undefined || latency !== undefined) host.handle({ type: 'config', a4: c.a4, sensitivity: c.sensitivity, latency });
      if (c.load !== undefined) host.setLoad(c.load);
      if (c.freePlay !== undefined) host.handle({ type: 'config', freePlay: c.freePlay });
    }
    while (bi < meta.bases.length && meta.bases[bi].sample <= s) base = meta.bases[bi++].base;
    const time = base + (s - segStart) / sr;
    const now = time + step / sr;
    while (ki < clicks.length && clicks[ki].t <= now) {
      const d = clicks[ki++].data!;
      if (!opts.noClicks) host.handle({ type: 'click', when: Number(d.when), freq: Number(d.freq ?? (d.accent ? 1760 : 1175)) });
    }
    if (loop) {
      while (runIdx < allRuns.length && allRuns[runIdx].mark.t <= now) {
        const run = allRuns[runIdx++];
        active = { run, engine: engineFor(run), wrong: [] };
        pauseIdx = 0;
        out.engines.push(active);
      }
      if (active && now > active.run.end) active = null;
      const at = opts.stamp === false ? undefined : now;
      if (active) {
        const p = active.run.pauses;
        while (pauseIdx < p.length && p[pauseIdx].t <= now) {
          const x = p[pauseIdx++];
          if (x.kind === 'pause') active.engine.pause(x.t);
          else active.engine.resume(x.t);
        }
        active.engine.update(now);
        if (!active.engine.paused) host.handle({ type: 'expected', midis: active.engine.expectedAt(now), strikes: active.engine.strikesAt(now), at, timed: active.run.mark.data?.mode === 'tempo' });
        else host.handle({ type: 'expected', midis: [], strikes: [], at });
      } else host.handle({ type: 'expected', midis: [], strikes: [], at });
    } else {
      // podpowiedź z nagrania obowiązuje od swojej próbki — także w środku paczki (worker stosuje ją w chwili, w której
      // dociera dźwięk zagrany w czasie podpowiedzi)
      const end = Math.min(samples.length, s + step);
      let from = s;
      while (ei < meta.expected.length && meta.expected[ei].sample < end) {
        const x = meta.expected[ei++];
        if (x.sample > from) {
          host.audio(samples.slice(from, x.sample), time + (from - s) / sr);
          from = x.sample;
        }
        host.handle({ type: 'expected', midis: x.midis, strikes: x.strikes });
      }
      if (from < end) host.audio(samples.slice(from, end), time + (from - s) / sr);
      continue;
    }
    host.audio(samples.slice(s, Math.min(samples.length, s + step)), time);
  }
  return out;
}

export function matchEvents(a: DetectorEvent[], b: DetectorEvent[]): number {
  const used = new Set<number>();
  let n = 0;
  for (const e of a) {
    const j = b.findIndex((x, i) => !used.has(i) && x.type === e.type && x.midi === e.midi && Math.abs(x.time - e.time) <= 0.03);
    if (j >= 0) {
      used.add(j);
      n++;
    }
  }
  return n;
}


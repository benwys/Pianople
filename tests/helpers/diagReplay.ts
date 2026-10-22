/** Odtwarzanie nagrania diagnostycznego (src/audio/diag.ts) przez detektor i silnik ćwiczeń — jak worker i aplikacja. */
import type { DiagMark, DiagMeta } from '../../src/audio/diag';
import { PitchDetector, type DetectorEvent, type DetectorFrame, type Tuning } from '../../src/audio/PitchDetector';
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

/**
 * Przepuszcza próbki przez detektor paczkami jak worker. `loop` — podpowiedzi z silnika ćwiczeń (jak aplikacja),
 * inaczej dokładnie te zapisane na żywo. Kliknięcia metronomu dostaje jak w aplikacji (`noClicks` — bez nich).
 */
export function replay(meta: DiagMeta, samples: Float32Array, loop: boolean, tuning?: Partial<Tuning>, noClicks = false): Replay {
  const sr = meta.sampleRate;
  const out: Replay = { events: [], frames: [], engines: [], clicks: [] };
  const allRuns = runs(meta, Infinity);
  let det: PitchDetector | null = null;
  let latency = meta.init.latency;
  const resets = [{ sample: 0, init: meta.init }, ...(meta.resets ?? [])];
  let ri = 0;
  let ei = 0;
  let ci = 0;
  let bi = 0;
  let base = meta.bases[0]?.base ?? 0;
  let active: Replay['engines'][number] | null = null;
  let runIdx = 0;
  let pauseIdx = 0;
  // kliknięcia metronomu trafiają do workera w chwili zaplanowania (wpis z wątku głównego)
  const clicks = meta.marks.filter((m) => m.kind === 'synth' && m.data?.kind === 'click');
  let ki = 0;
  const step = 512;
  for (let s = 0; s < samples.length; s += step) {
    while (ri < resets.length && resets[ri].sample <= s) {
      const init = resets[ri++].init;
      det = new PitchDetector({ sampleRate: sr, a4: init.a4, sensitivity: init.sensitivity, debug: true, tuning, clickDelay: init.latency });
      latency = init.latency;
    }
    while (ci < meta.configs.length && meta.configs[ci].sample <= s) {
      const c = meta.configs[ci++];
      if (c.a4 !== undefined) det!.setA4(c.a4);
      if (c.sensitivity !== undefined) det!.setSensitivity(c.sensitivity);
      if (c.latency !== undefined) {
        latency = c.latency;
        det!.setClickDelay(c.latency);
      }
    }
    while (bi < meta.bases.length && meta.bases[bi].sample <= s) base = meta.bases[bi++].base;
    const now = base + (s + step) / sr;
    while (ki < clicks.length && clicks[ki].t <= now) {
      const d = clicks[ki++].data!;
      if (!noClicks) det!.addClick(Number(d.when) - base, Number(d.freq ?? (d.accent ? 1760 : 1175)));
    }
    if (loop) {
      while (runIdx < allRuns.length && allRuns[runIdx].mark.t <= now) {
        const run = allRuns[runIdx++];
        active = { run, engine: engineFor(run), wrong: [] };
        pauseIdx = 0;
        out.engines.push(active);
      }
      if (active && now > active.run.end) active = null;
      if (active) {
        const p = active.run.pauses;
        while (pauseIdx < p.length && p[pauseIdx].t <= now) {
          const x = p[pauseIdx++];
          if (x.kind === 'pause') active.engine.pause(x.t);
          else active.engine.resume(x.t);
        }
        active.engine.update(now);
        if (!active.engine.paused) det!.setExpected(active.engine.expectedAt(now), active.engine.strikesAt(now));
        else det!.setExpected([], []);
      } else det!.setExpected([], []);
    } else {
      while (ei < meta.expected.length && meta.expected[ei].sample <= s) {
        const x = meta.expected[ei++];
        det!.setExpected(x.midis, x.strikes);
      }
    }
    const frames = det!.process(samples.subarray(s, Math.min(samples.length, s + step)));
    for (const c of det!.takeClicks()) out.clicks.push({ when: c.at + base, delay: c.delay });
    const shift = base - latency;
    for (const f of frames) {
      const t = f.time + shift;
      out.frames.push({ t, f });
      for (const e of f.events) {
        const ev = { ...e, time: e.time + shift, frame: t };
        out.events.push(ev);
        if (loop && active && e.type === 'on' && !active.engine.done) {
          const fb = active.engine.noteOn(ev.midi, ev.time);
          if (fb.kind === 'wrong') active.wrong.push({ midi: ev.midi, time: ev.time, why: ev.why });
        }
      }
    }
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


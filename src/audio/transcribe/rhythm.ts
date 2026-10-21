import type { ParsedMidi } from '../../music/midifile';
import { assignHands } from './hands';
import type { TranscribedNote } from './notes';

/**
 * Nuty z nagrania (sekundy) → „wirtualny plik MIDI” dla istniejącej kwantyzacji (midiToSong): śledzenie
 * uderzeń metrum (programowanie dynamiczne jak u Ellisa, 2007), ticki rozłożone równo między wykrytymi
 * uderzeniami — dzięki temu zwolnienia i przyspieszenia wykonawcy nie psują siatki — tonacja z profili
 * Krumhansla i metrum 3/4 albo 4/4 z akcentów basu.
 */

const FPS = 100;
export const PPQ = 480;

export interface BeatGrid {
  /** Czasy uderzeń (s). */
  beats: number[];
  /** Tempo (ćwierćnuty na minutę) z mediany odstępów. */
  bpm: number;
  /** Uderzeń w takcie (3 albo 4). */
  beatsPerBar: 3 | 4;
  /** Indeks uderzenia, od którego zaczyna się pierwszy pełny takt. */
  downbeat: number;
}

/** Obwiednia „siły początków”: suma głośności uderzeń w ramkach 10 ms, rozmyta o ±20 ms. */
function onsetEnvelope(notes: TranscribedNote[], len: number, bassWeight = 1): Float64Array {
  const env = new Float64Array(len);
  for (const n of notes) {
    const i = Math.round(n.start * FPS);
    const w = n.velocity * (n.midi < 55 ? bassWeight : 1);
    for (let d = -2; d <= 2; d++) if (i + d >= 0 && i + d < len) env[i + d] += w * Math.exp(-(d * d) / 2);
  }
  return env;
}

/** Okres uderzenia (w ramkach) z autokorelacji obwiedni, z preferencją tempa ok. 100 BPM. */
function beatPeriod(env: Float64Array, bpmHint?: number): number {
  const lo = Math.round((60 / 220) * FPS);
  const hi = Math.round((60 / 40) * FPS);
  let mean = 0;
  for (const v of env) mean += v;
  mean /= env.length;
  const x = env.map((v) => v - mean);
  let best = Math.round((60 / (bpmHint ?? 100)) * FPS);
  if (bpmHint) return best;
  const ac = new Float64Array(hi + 2);
  for (let lag = Math.floor(lo / 2); lag <= hi + 1; lag++) {
    let sum = 0;
    for (let i = 0; i + lag < x.length; i++) sum += x[i] * x[i + lag];
    ac[lag] = sum / Math.max(1, x.length - lag);
  }
  // lokalne maksimum ±1 ramka — okres nie musi wypaść dokładnie na ramce
  const peak = (lag: number) => Math.max(ac[lag - 1] ?? 0, ac[lag], ac[lag + 1] ?? 0);
  let bestScore = -Infinity;
  for (let lag = lo; lag <= hi; lag++) {
    const bpm = (60 * FPS) / lag;
    const prior = Math.exp(-0.5 * Math.pow(Math.log2(bpm / 100) / 0.9, 2));
    const score = ac[lag] * prior;
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  // takt albo pół taktu zamiast ćwierćnuty: powtórzenia fraz wzmacniają długie okresy — gdy połowa okresu
  // też jest wyraźna, a tempo wyszło wolne, wybieramy szybsze
  while ((60 * FPS) / best < 80 && peak(Math.round(best / 2)) >= 0.35 * peak(best)) best = Math.round(best / 2);
  return best;
}

/** Uderzenia metrum: DP maksymalizujące siłę początków na uderzeniach przy możliwie stałym okresie. */
export function trackBeats(notes: TranscribedNote[], opts: { bpm?: number; beatsPerBar?: 3 | 4 } = {}): BeatGrid {
  if (!notes.length) return { beats: [0], bpm: opts.bpm ?? 100, beatsPerBar: opts.beatsPerBar ?? 4, downbeat: 0 };
  const end = Math.max(...notes.map((n) => n.start)) + 1;
  const len = Math.ceil(end * FPS) + 1;
  const env = onsetEnvelope(notes, len);
  let period = beatPeriod(env, opts.bpm);
  // szybkie utwory: przy połowie tempa szesnastki byłyby trzydziestodwójkami, których siatka nie zapisze
  if (!opts.bpm) {
    const starts = [...new Set(notes.map((n) => Math.round(n.start * 40)))].sort((a, b) => a - b);
    const ioi = starts.slice(1).map((t, i) => (t - starts[i]) / 40).filter((d) => d > 0.04);
    const short = ioi.filter((d) => d < (period / FPS / 4) * 0.8).length;
    while (ioi.length && short / ioi.length > 0.15 && (60 * FPS) / period < 120) period = Math.round(period / 2);
  }
  const tight = 6;
  const score = new Float64Array(len);
  const back = new Int32Array(len).fill(-1);
  for (let t = 0; t < len; t++) {
    let best = 0;
    let arg = -1;
    for (let p = t - 2 * period; p <= t - Math.round(period / 2); p++) {
      if (p < 0) continue;
      const v = score[p] - tight * Math.pow(Math.log((t - p) / period), 2);
      if (arg < 0 || v > best) {
        best = v;
        arg = p;
      }
    }
    score[t] = env[t] + (arg >= 0 ? Math.max(0, best) : 0);
    back[t] = arg >= 0 && best > 0 ? arg : -1;
  }
  // koniec: najlepszy wynik w ostatnim okresie
  let t = len - 1;
  for (let i = Math.max(0, len - period); i < len; i++) if (score[i] > score[t]) t = i;
  const frames: number[] = [];
  while (t >= 0) {
    frames.push(t);
    t = back[t];
  }
  frames.reverse();
  // przed pierwszym i po ostatnim wykrytym uderzeniu — dokładamy uderzenia w tym samym okresie
  const first = notes.reduce((a, n) => Math.min(a, n.start), Infinity);
  const beats = frames.map((f) => f / FPS);
  const p = period / FPS;
  while (beats[0] - p > first - p * 0.5) beats.unshift(beats[0] - p);
  while (beats[beats.length - 1] < end) beats.push(beats[beats.length - 1] + p);

  const diffs = beats.slice(1).map((b, i) => b - beats[i]).sort((a, b) => a - b);
  const bpm = 60 / diffs[diffs.length >> 1];
  const { beatsPerBar, downbeat } = meterOf(notes, beats, opts.beatsPerBar);
  return { beats, bpm, beatsPerBar, downbeat };
}

/** Metrum i pierwsze mocne uderzenie: gdzie najczęściej wypadają basy i mocne akcenty. */
function meterOf(notes: TranscribedNote[], beats: number[], forced?: 3 | 4): { beatsPerBar: 3 | 4; downbeat: number } {
  const strength = beats.map(() => 0);
  for (const n of notes) {
    const i = nearestBeat(beats, n.start);
    if (Math.abs(beats[i] - n.start) > 0.07) continue;
    strength[i] += n.velocity * (n.midi < 55 ? 2 : 1) * Math.min(2, n.end - n.start);
  }
  let best: { beatsPerBar: 3 | 4; downbeat: number; score: number } = { beatsPerBar: forced ?? 4, downbeat: 0, score: -Infinity };
  for (const k of forced ? [forced] : ([4, 3] as const)) {
    for (let phase = 0; phase < k; phase++) {
      let on = 0;
      let off = 0;
      let nOn = 0;
      let nOff = 0;
      strength.forEach((s, i) => {
        if ((i - phase) % k === 0) {
          on += s;
          nOn++;
        } else {
          off += s;
          nOff++;
        }
      });
      // 3/4 musi wygrać wyraźnie — 4/4 jest częstsze, a akcenty co 2 uderzenia pasują do obu
      const score = (on / Math.max(1, nOn)) / (off / Math.max(1, nOff) + 1e-9) * (k === 3 ? 0.9 : 1);
      if (score > best.score) best = { beatsPerBar: k, downbeat: phase, score };
    }
  }
  return { beatsPerBar: best.beatsPerBar, downbeat: best.downbeat };
}

function nearestBeat(beats: number[], t: number): number {
  let a = 0;
  let b = beats.length - 1;
  while (b - a > 1) {
    const m = (a + b) >> 1;
    if (beats[m] <= t) a = m;
    else b = m;
  }
  return Math.abs(beats[a] - t) <= Math.abs(beats[b] - t) ? a : b;
}

/** Czas (s) → ticki: liniowo między sąsiednimi uderzeniami; tick 0 = mocne uderzenie przed pierwszą nutą. */
function timeToTicks(grid: BeatGrid, firstNote: number): (t: number) => number {
  const { beats, beatsPerBar, downbeat } = grid;
  let zero = downbeat % beatsPerBar;
  // przedtakt: pierwsza nuta przed pierwszym mocnym uderzeniem → takt wcześniej (z pauzami na początku)
  if (beats[zero] > firstNote + 0.07) zero -= beatsPerBar;
  const period = beats.length > 1 ? beats[1] - beats[0] : 0.6;
  return (t: number) => {
    if (t <= beats[0]) return Math.round((-zero + (t - beats[0]) / period) * PPQ);
    let i = 0;
    while (i + 1 < beats.length && beats[i + 1] <= t) i++;
    const next = i + 1 < beats.length ? beats[i + 1] : beats[i] + period;
    return Math.round((i - zero + (t - beats[i]) / (next - beats[i])) * PPQ);
  };
}

const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Tonacja (liczba znaków −7…+7, moll) z histogramu klas wysokości ważonego długością. */
export function estimateKey(notes: TranscribedNote[]): { keySig: number; minor: boolean } {
  const h = new Array(12).fill(0);
  for (const n of notes) h[n.midi % 12] += Math.min(2, n.end - n.start) * n.velocity;
  const corr = (prof: number[], tonic: number) => {
    const x = h.map((_, i) => h[(i + tonic) % 12]);
    const mx = x.reduce((a, b) => a + b, 0) / 12;
    const mp = prof.reduce((a, b) => a + b, 0) / 12;
    let num = 0;
    let dx = 0;
    let dp = 0;
    for (let i = 0; i < 12; i++) {
      num += (x[i] - mx) * (prof[i] - mp);
      dx += (x[i] - mx) ** 2;
      dp += (prof[i] - mp) ** 2;
    }
    return num / Math.sqrt(dx * dp + 1e-12);
  };
  let best = { keySig: 0, minor: false, r: -Infinity };
  for (let tonic = 0; tonic < 12; tonic++) {
    for (const minor of [false, true]) {
      const r = corr(minor ? MINOR : MAJOR, tonic);
      if (r <= best.r) continue;
      // liczba znaków: koło kwint od C (dur) albo od a (moll); enharmonicznie wybieramy mniej znaków
      const major = minor ? (tonic + 3) % 12 : tonic;
      let sf = (major * 7) % 12;
      if (sf > 6) sf -= 12;
      best = { keySig: sf, minor, r };
    }
  }
  return { keySig: best.keySig, minor: best.minor };
}

export interface ToMidiOptions {
  bpm?: number;
  beatsPerBar?: 3 | 4;
}

/** Nuty z nagrania → struktura pliku MIDI (ścieżki prawej i lewej ręki, tempo z uderzeń, metrum i tonacja). */
export function notesToParsedMidi(notes: TranscribedNote[], opts: ToMidiOptions = {}): { midi: ParsedMidi; grid: BeatGrid } {
  const grid = trackBeats(notes, opts);
  const toTick = timeToTicks(grid, notes.length ? Math.min(...notes.map((n) => n.start)) : 0);
  const { keySig, minor } = estimateKey(notes);
  const bpm = Math.round(grid.bpm);
  const hands = assignHands(notes);
  // dwie ścieżki: prawa i lewa ręka (podział dynamiczny, zob. hands.ts)
  const tracks = (['R', 'L'] as const).map((hand) => ({
    name: hand === 'R' ? 'Prawa ręka' : 'Lewa ręka',
    notes: notes
      .filter((_, i) => hands[i] === hand)
      .map((n) => {
        const start = Math.max(0, toTick(n.start));
        return { midi: n.midi, start, end: Math.max(start + 1, toTick(n.end)), velocity: Math.round(n.velocity * 127), channel: 0 };
      })
      .sort((a, b) => a.start - b.start || a.midi - b.midi),
  }));
  return {
    grid,
    midi: {
      format: 0,
      ppq: PPQ,
      tracks,
      tempos: [{ tick: 0, bpm, usPerQuarter: Math.round(60e6 / bpm) }],
      timeSigs: [{ tick: 0, numerator: grid.beatsPerBar, denominator: 4 }],
      keySigs: [{ tick: 0, sf: keySig, minor }],
      bpm,
      timeSig: [grid.beatsPerBar, 4],
      keySig,
      minor,
    },
  };
}

/**
 * Posteriorgram → nuty. Sieć (Basic Pitch) daje dla każdej ramki i każdego z 88 klawiszy prawdopodobieństwo
 * początku nuty (`onsets`) i jej brzmienia (`frames`). Sieć jest ogólna (nie tylko fortepian), więc myli się
 * głównie na alikwotach: oktawa albo duodecyma brzmiącego basu wygląda jak nowa nuta. Dlatego każdy pik
 * początku dostaje cechy (siła, brzmienie przed i po, aktywność dźwięków o oktawę/duodecymę/dwie oktawy niżej,
 * sąsiednie półtony, rejestr, gęstość) i ocenę z regresji logistycznej wytrenowanej na nagraniach fortepianu
 * (tests/eval/notes.eval.ts). Długość nuty: brzmienie powyżej progu do następnego uderzenia tego klawisza.
 */

export const PITCHES = 88;
export const MIDI_OFFSET = 21;

export interface Posteriorgram {
  /** Liczba ramek. */
  T: number;
  /** Czas jednej ramki (s). */
  frameSec: number;
  /** Dokładny czas każdej ramki (s); sieć liczy w oknach, więc ramki nie leżą idealnie równo. */
  times: Float64Array;
  /** [T × 88] prawdopodobieństwo brzmienia. */
  frames: Float32Array;
  /** [T × 88] prawdopodobieństwo początku. */
  onsets: Float32Array;
}

export interface TranscribedNote {
  midi: number;
  /** Sekundy od początku nagrania. */
  start: number;
  end: number;
  /** 0..1 */
  velocity: number;
}

export interface NoteParams {
  /** Minimalna wartość piku początku (kandydaci). */
  onset: number;
  /** Próg brzmienia przy śledzeniu długości. */
  frame: number;
  /** Ile ramek poniżej progu wolno „przeskoczyć” w środku nuty. */
  gap: number;
  /** Minimalna długość nuty (ramki). */
  minFrames: number;
  /** Przesunięcie czasu (s) — opóźnienie sieci względem uderzenia. */
  shift: number;
  /** Wagi klasyfikatora kandydatów (kolejność jak w FEATURES, ostatnia = wyraz wolny); brak = wszyscy kandydaci. */
  weights?: readonly number[];
  /** Próg prawdopodobieństwa klasyfikatora. */
  keep: number;
  /**
   * Ponowny początek tego samego klawisza bliżej niż tyle sekund to podwójne wykrycie jednego uderzenia
   * (sieć daje dwa piki na narastaniu dźwięku) — zostaje pierwszy, z siłą silniejszego; 0 = bez scalania.
   */
  repeat?: number;
}

export const DEFAULT_NOTE_PARAMS: NoteParams = { onset: 0.5, frame: 0.3, gap: 11, minFrames: 5, shift: 0, keep: 0.5 };

export const FEATURES = [
  'onset',
  'onset²',
  'frameAfter',
  'frameBefore',
  'lowerOnset',
  'lowerFrame',
  'onset−lowerOnset',
  'upperOnset',
  'neighbourOnset',
  'pitch',
  'density',
  'relToStrongest',
  'onset×lowerFrame',
  'lowerOnsetSame',
  'lowerBefore',
  'frameLong',
  'onsetPrev',
  'onsetNext',
  'pitch²',
] as const;

const LOWER = [12, 19, 24, 28];

export interface Candidate {
  t: number;
  k: number;
  s: number;
  x: number[];
}

/** Piki początków z cechami do klasyfikacji. */
export function candidates(post: Posteriorgram, minOnset: number): Candidate[] {
  const { T, frames, onsets } = post;
  const at = (a: Float32Array, t: number, k: number) => (t < 0 || t >= T || k < 0 || k >= PITCHES ? 0 : a[t * PITCHES + k]);
  const maxIn = (a: Float32Array, k: number, t0: number, t1: number) => {
    let m = 0;
    for (let t = t0; t <= t1; t++) m = Math.max(m, at(a, t, k));
    return m;
  };
  const peaks: { t: number; k: number; s: number }[] = [];
  for (let k = 0; k < PITCHES; k++) {
    for (let t = 1; t < T - 1; t++) {
      const v = at(onsets, t, k);
      if (v < minOnset || v < at(onsets, t - 1, k) || v < at(onsets, t + 1, k)) continue;
      const last = peaks.length ? peaks[peaks.length - 1] : null;
      if (last && last.k === k && t - last.t <= 2) {
        if (v > last.s) peaks[peaks.length - 1] = { t, k, s: v };
        continue;
      }
      peaks.push({ t, k, s: v });
    }
  }
  // gęstość i najsilniejszy początek w otoczeniu ±2 ramek
  const strongest = new Float32Array(T);
  const count = new Float32Array(T);
  for (const pk of peaks) {
    for (let d = -2; d <= 2; d++) {
      const t = pk.t + d;
      if (t < 0 || t >= T) continue;
      strongest[t] = Math.max(strongest[t], pk.s);
      count[t]++;
    }
  }
  return peaks.map(({ t, k, s }) => {
    let lowerOnset = 0;
    let lowerFrame = 0;
    let lowerSame = 0;
    let lowerBefore = 0;
    for (const d of LOWER) {
      lowerOnset = Math.max(lowerOnset, maxIn(onsets, k - d, t - 3, t + 2));
      lowerFrame = Math.max(lowerFrame, maxIn(frames, k - d, t, t + 4));
      lowerSame = Math.max(lowerSame, maxIn(onsets, k - d, t - 1, t + 1));
      lowerBefore = Math.max(lowerBefore, maxIn(frames, k - d, t - 6, t - 2));
    }
    let long = 0;
    for (let d = 6; d < 16; d++) long += at(frames, t + d, k) / 10;
    const upperOnset = maxIn(onsets, k + 12, t - 2, t + 2);
    const neighbourOnset = Math.max(maxIn(onsets, k - 1, t - 2, t + 2), maxIn(onsets, k + 1, t - 2, t + 2));
    let after = 0;
    for (let d = 0; d < 6; d++) after = Math.max(after, at(frames, t + d, k));
    let before = 0;
    for (let d = 3; d <= 8; d++) before += at(frames, t - d, k) / 6;
    const x = [
      s,
      s * s,
      after,
      before,
      lowerOnset,
      lowerFrame,
      s - lowerOnset,
      upperOnset,
      neighbourOnset,
      k / PITCHES,
      count[t] / 10,
      s / Math.max(1e-6, strongest[t]),
      s * lowerFrame,
      lowerSame,
      lowerBefore,
      long,
      at(onsets, t - 1, k),
      at(onsets, t + 1, k),
      (k / PITCHES) ** 2,
    ];
    return { t, k, s, x };
  });
}

/**
 * Prawdopodobieństwo, że kandydat jest prawdziwą nutą. Wagi: regresja logistyczna [w₁…wₙ, b] albo
 * sieć z jedną warstwą ukrytą (tanh) [W₁ (h×n), b₁ (h), w₂ (h), b₂] — rozpoznawana po długości.
 */
export function keepProbability(x: number[], w: readonly number[]): number {
  const n = x.length;
  let z: number;
  if (w.length === n + 1) {
    z = w[n];
    for (let i = 0; i < n; i++) z += w[i] * x[i];
  } else {
    const h = (w.length - 1) / (n + 2);
    z = w[w.length - 1];
    for (let j = 0; j < h; j++) {
      let a = w[h * n + j];
      for (let i = 0; i < n; i++) a += w[j * n + i] * x[i];
      z += w[h * n + h + j] * Math.tanh(a);
    }
  }
  return 1 / (1 + Math.exp(-z));
}

export function posteriorToNotes(post: Posteriorgram, params: Partial<NoteParams> = {}): TranscribedNote[] {
  const p = { ...DEFAULT_NOTE_PARAMS, ...params };
  const { T, frames, times } = post;
  const at = (a: Float32Array, t: number, k: number) => a[t * PITCHES + k];
  const kept = candidates(post, p.onset).filter((c) => !p.weights || keepProbability(c.x, p.weights) >= p.keep);

  // długość: brzmienie powyżej progu (z przerwami ≤ gap), najdalej do następnego uderzenia tego klawisza
  const sorted: Candidate[] = [];
  for (const c of kept.slice().sort((a, b) => a.k - b.k || a.t - b.t)) {
    const prev = sorted[sorted.length - 1];
    if (p.repeat && prev && prev.k === c.k && times[c.t] - times[prev.t] < p.repeat) {
      if (c.s > prev.s) sorted[sorted.length - 1] = { ...prev, s: c.s };
      continue;
    }
    sorted.push(c);
  }
  const notes: TranscribedNote[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const pk = sorted[i];
    const nx = sorted[i + 1];
    const limit = nx && nx.k === pk.k ? nx.t : T;
    let end = pk.t + 1;
    let below = 0;
    for (let t = pk.t + 1; t < limit; t++) {
      if (at(frames, t, pk.k) >= p.frame) {
        end = t + 1;
        below = 0;
      } else if (++below > p.gap) break;
    }
    if (end - pk.t < p.minFrames) end = Math.min(limit, pk.t + p.minFrames);
    let amp = 0;
    for (let t = pk.t; t < end; t++) amp = Math.max(amp, at(frames, t, pk.k));
    notes.push({
      midi: pk.k + MIDI_OFFSET,
      start: Math.max(0, times[pk.t] + p.shift),
      end: (end < T ? times[end] : times[T - 1] + post.frameSec) + p.shift,
      velocity: Math.max(0.05, Math.min(1, (pk.s + amp) / 2)),
    });
  }
  return notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
}

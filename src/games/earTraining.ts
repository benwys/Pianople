/** Czysta logika treningu słuchu: generowanie pytań, ocena odpowiedzi i wyniki. */

export type Exercise = 'note' | 'interval' | 'melody' | 'triad';
export type Level = 1 | 2 | 3;
export type Rng = () => number;

export const SESSION_LENGTH = 10;

export const EXERCISE_TITLES: Record<Exercise, string> = {
  note: 'Powtórz dźwięk',
  interval: 'Interwały',
  melody: 'Echo melodii',
  triad: 'Dur czy moll?',
};

/** Nazwy interwałów po polsku, indeks = liczba półtonów (0–12). */
export const INTERVAL_NAMES = [
  'pryma',
  'sekunda mała',
  'sekunda wielka',
  'tercja mała',
  'tercja wielka',
  'kwarta czysta',
  'tryton',
  'kwinta czysta',
  'seksta mała',
  'seksta wielka',
  'septyma mała',
  'septyma wielka',
  'oktawa',
] as const;

export function intervalName(semitones: number): string {
  return INTERVAL_NAMES[semitones] ?? '';
}

/** Zbiory interwałów dostępne na poszczególnych poziomach. */
export const INTERVAL_SETS: Record<Level, readonly number[]> = {
  1: [4, 7, 12],
  2: [1, 2, 3, 4, 5, 7, 12],
  3: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
};

export type TriadQuality = 'major' | 'minor' | 'diminished' | 'augmented';
export type TriadAnswer = TriadQuality | 'unknown';
/** 0 — postać zasadnicza, 1/2 — pierwszy/drugi przewrót. */
export type TriadInversion = 0 | 1 | 2;

/** Etykiety przycisków i zarazem nazwy odpowiedzi. */
export const TRIAD_LABELS: Record<TriadQuality, string> = {
  major: 'dur',
  minor: 'moll',
  diminished: 'zmniejszony',
  augmented: 'zwiększony',
};

export const TRIAD_INTERVALS: Record<TriadQuality, readonly number[]> = {
  major: [0, 4, 7],
  minor: [0, 3, 7],
  diminished: [0, 3, 6],
  augmented: [0, 4, 8],
};

/** Dźwięki trójdźwięku od najniższego w danym przewrocie (pryma przenoszona oktawę w górę). */
export function rotateTriad(intervals: readonly number[], inversion: TriadInversion): number[] {
  const out = intervals.map((step, i) => (i < inversion ? step + 12 : step));
  return [...out.slice(inversion), ...intervals.slice(0, inversion).map((step) => step + 12)];
}

export const TRIAD_SETS: Record<Level, readonly TriadQuality[]> = {
  1: ['major', 'minor'],
  2: ['major', 'minor'],
  3: ['major', 'minor', 'diminished', 'augmented'],
};

export interface EarNote {
  midi: number;
  /** Czas od początku odtwarzania (s). */
  at: number;
  /** Długość dźwięku (s). */
  dur: number;
  velocity: number;
}

export interface EarQuestion {
  exercise: Exercise;
  level: Level;
  /** Dźwięki do odtworzenia — kolejność i czasy są już ustalone. */
  play: EarNote[];
  /** Oczekiwana sekwencja dla odpowiedzi granej (puste, gdy odpowiedź jest przyciskiem). */
  expected: number[];
  /** Etykiety przycisków odpowiedzi (puste dla gier granych). */
  choices: string[];
  /** Poprawna etykieta wyboru (puste dla gier granych). */
  answer: string;
  /** Dźwięki do pokazania na klawiaturze po odpowiedzi. */
  reveal: number[];
  /** Pierwszy dźwięk melodii — pokazywany jako podpowiedź. */
  start?: number;
  /** Dźwięk odniesienia w „Powtórz dźwięk”. */
  reference?: number;
  /** Interwał w półtonach (tylko „Interwały”). */
  interval?: number;
  /** Czy interwał zagrano jednocześnie (tylko „Interwały”, poziom 3). */
  harmonic?: boolean;
  /** Jakość trójdźwięku (tylko „Dur czy moll?”). */
  quality?: TriadQuality;
  /** Przewrót trójdźwięku (poziom 2 „Dur czy moll?”). */
  inversion?: TriadInversion;
  /** Limit prób w „Powtórz dźwięk”. */
  maxAttempts?: number;
}

const clampRng = (rng: Rng): number => Math.min(0.999999, Math.max(0, rng()));

function randomInt(rng: Rng, lo: number, hi: number): number {
  return lo + Math.floor(clampRng(rng) * (hi - lo + 1));
}

function pick<T>(rng: Rng, list: readonly T[]): T {
  return list[Math.min(list.length - 1, Math.floor(clampRng(rng) * list.length))];
}

function noteQuestion(level: Level, rng: Rng): EarQuestion {
  // Poziomy 1–2 to białe klawisze C-dur; czarne dochodzą dopiero na poziomie 3.
  const pool = level === 1 ? [60, 62, 64, 65, 67] : level === 2 ? [60, 62, 64, 65, 67, 69, 71, 72] : null;
  const target = pool ? pick(rng, pool) : randomInt(rng, 55, 79);
  const reference = 60;
  return {
    exercise: 'note',
    level,
    play: [
      { midi: reference, at: 0, dur: 0.65, velocity: 0.6 },
      { midi: target, at: 0.95, dur: 0.85, velocity: 0.8 },
    ],
    expected: [target],
    choices: [],
    answer: '',
    reveal: [target],
    reference,
    maxAttempts: 3,
  };
}

function intervalQuestion(level: Level, rng: Rng): EarQuestion {
  const semitones = pick(rng, INTERVAL_SETS[level]);
  const root = randomInt(rng, 55, Math.min(72, 84 - semitones));
  const top = root + semitones;
  const harmonic = level === 3 && semitones > 0 && rng() < 0.34;
  const descending = level >= 2 && !harmonic && semitones > 0 && rng() < 0.45;

  let play: EarNote[];
  if (semitones === 0) {
    play = [{ midi: root, at: 0, dur: 1.05, velocity: 0.75 }];
  } else if (harmonic) {
    play = [
      { midi: root, at: 0, dur: 1.15, velocity: 0.7 },
      { midi: top, at: 0, dur: 1.15, velocity: 0.7 },
    ];
  } else if (descending) {
    play = [
      { midi: top, at: 0, dur: 0.75, velocity: 0.75 },
      { midi: root, at: 0.85, dur: 0.85, velocity: 0.75 },
    ];
  } else {
    play = [
      { midi: root, at: 0, dur: 0.75, velocity: 0.75 },
      { midi: top, at: 0.85, dur: 0.85, velocity: 0.75 },
    ];
  }

  return {
    exercise: 'interval',
    level,
    play,
    expected: [],
    choices: INTERVAL_SETS[level].map(intervalName),
    answer: intervalName(semitones),
    reveal: [root, top],
    interval: semitones,
    harmonic,
  };
}

function melodyQuestion(level: Level, rng: Rng): EarQuestion {
  const count = level === 1 ? 3 : level === 2 ? 4 : rng() < 0.5 ? 5 : 6;
  const pool = level === 3 ? [60, 62, 64, 65, 67, 69, 71, 72] : [60, 62, 64, 65, 67];
  const notes = Array.from({ length: count }, () => pick(rng, pool));
  return {
    exercise: 'melody',
    level,
    play: notes.map((midi, i) => ({ midi, at: i * 0.62, dur: 0.52, velocity: i === 0 ? 0.8 : 0.72 })),
    expected: notes,
    choices: [],
    answer: '',
    reveal: notes,
    start: notes[0],
  };
}

function triadQuestion(level: Level, rng: Rng): EarQuestion {
  const quality = pick(rng, TRIAD_SETS[level]);
  const root = randomInt(rng, 48, 72);
  // Poziom 2 to przewroty: ta sama jakość, ale najniższym dźwiękiem nie jest już pryma.
  const inversion: TriadInversion = level === 2 ? (rng() < 0.5 ? 1 : 2) : 0;
  const midis = rotateTriad(TRIAD_INTERVALS[quality], inversion).map((step) => root + step);
  const broken = rng() < 0.5;
  const play = broken
    ? midis.map((midi, i) => ({ midi, at: i * 0.28, dur: 0.75, velocity: 0.7 }))
    : midis.map((midi) => ({ midi, at: 0, dur: 1.15, velocity: 0.7 }));
  return {
    exercise: 'triad',
    level,
    play,
    expected: [],
    choices: TRIAD_SETS[level].map((q) => TRIAD_LABELS[q]),
    answer: TRIAD_LABELS[quality],
    reveal: midis,
    quality,
    inversion,
  };
}

export function generateQuestion(exercise: Exercise, level: Level, rng: Rng = Math.random): EarQuestion {
  if (exercise === 'note') return noteQuestion(level, rng);
  if (exercise === 'interval') return intervalQuestion(level, rng);
  if (exercise === 'melody') return melodyQuestion(level, rng);
  return triadQuestion(level, rng);
}

export type EarSource = 'mic' | 'midi' | 'keyboard' | 'touch';

/** Poniżej C3 telefon najczęściej myli oktawę — tylko tam wybaczamy błąd oktawowy. */
export const MIC_OCTAVE_FLOOR = 48;

/** Minimalny odstęp między atakami z wejścia; akord i powtórna detekcja mikrofonu nie zjadają prób. */
export const ONSET_GAP_MS = 150;

/** Czy przyjąć atak: pierwszy zawsze, kolejny dopiero po `gapMs` od poprzedniego. */
export function acceptOnset(previousMs: number | null, timeMs: number, gapMs = ONSET_GAP_MS): boolean {
  return previousMs === null || Math.abs(timeMs - previousMs) >= gapMs;
}

export interface NoteCheck {
  correct: boolean;
  octaveForgiven: boolean;
}

/**
 * Ocena pojedynczego dźwięku. Wybaczanie oktawy dotyczy wyłącznie mikrofonu
 * i ćwiczenia „Powtórz dźwięk”, gdy zgłoszony dźwięk leży poniżej C3.
 */
export function checkNoteAnswer(
  expected: number,
  played: number,
  opts: { source: EarSource; exercise: Exercise; octaveFloor?: number },
): NoteCheck {
  if (played === expected) return { correct: true, octaveForgiven: false };
  const floor = opts.octaveFloor ?? MIC_OCTAVE_FLOOR;
  if (opts.exercise === 'note' && opts.source === 'mic' && played < floor && Math.abs(played - expected) === 12) {
    return { correct: true, octaveForgiven: true };
  }
  return { correct: false, octaveForgiven: false };
}

export interface EchoScore {
  matched: number;
  total: number;
  extras: number;
  ratio: number;
  perfect: boolean;
}

/**
 * Ocena echa melodii: liczy najdłuższy wspólny podciąg, więc poprawna nuta po
 * pomyłce nadal się liczy, a dodatkowe dźwięki nie przesuwają reszty wyniku.
 */
export function scoreEcho(expected: readonly number[], played: readonly number[]): EchoScore {
  const n = expected.length;
  const m = played.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      dp[i][j] = expected[i - 1] === played[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  const matched = dp[n][m];
  return {
    matched,
    total: n,
    extras: Math.max(0, m - matched),
    ratio: n > 0 ? matched / n : 0,
    perfect: n > 0 && matched === n && m === n,
  };
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

/** Jedna podpowiedź („Odtwórz”) obniża punktację o 20%, ale nie bardziej niż do zera. */
export function hintAdjusted(score: number, hints: number): number {
  return hints > 0 ? clamp01(score) * 0.8 : clamp01(score);
}

export function scoreChoice(correct: boolean, hints = 0): number {
  return correct ? hintAdjusted(1, hints) : 0;
}

/** Pierwsza próba jest pełnowartościowa, kolejne dają 70% i 40%. */
export function scoreNoteAttempt(attempt: number, hints = 0): number {
  const base = attempt <= 1 ? 1 : attempt === 2 ? 0.7 : 0.4;
  return hintAdjusted(base, hints);
}

export function scoreMelody(matched: number, total: number, hints = 0): number {
  return hintAdjusted(total > 0 ? matched / total : 0, hints);
}

/** Ocena jakości trójdźwięku w dowolnym przewrocie (od najniższego dźwięku). */
export function classifyTriad(midis: readonly number[]): TriadAnswer {
  if (midis.length !== 3) return 'unknown';
  const sorted = [...midis].sort((a, b) => a - b);
  const intervals = [0, sorted[1] - sorted[0], sorted[2] - sorted[0]];
  for (const quality of Object.keys(TRIAD_INTERVALS) as TriadQuality[]) {
    const pattern = TRIAD_INTERVALS[quality];
    for (const inversion of [0, 1, 2] as TriadInversion[]) {
      const rotated = rotateTriad(pattern, inversion);
      const relative = rotated.map((step) => step - rotated[0]);
      if (relative.every((step, i) => step === intervals[i])) return quality;
    }
  }
  return 'unknown';
}

export interface QuestionOutcome {
  score: number;
  correct: boolean;
  hints: number;
  /** Zaliczona bez podpowiedzi i bez dodatkowych prób. */
  firstTry?: boolean;
}

export interface SessionSummary {
  /** Punkty w skali 0–10 (częściowe odpowiedzi też się liczą). */
  points: number;
  /** Skuteczność 0–1. */
  accuracy: number;
  correct: number;
  /** Ile pytań zaliczono za pierwszym podejściem (bez podpowiedzi). */
  firstTry: number;
  total: number;
  hinted: number;
}

export function summarizeSession(outcomes: readonly QuestionOutcome[]): SessionSummary {
  const total = outcomes.length;
  const sum = outcomes.reduce((acc, o) => acc + clamp01(o.score), 0);
  const accuracy = total > 0 ? sum / total : 0;
  return {
    points: Math.round(accuracy * 10 * 10) / 10,
    accuracy,
    correct: outcomes.filter((o) => o.correct).length,
    firstTry: outcomes.filter((o) => o.firstTry).length,
    total,
    hinted: outcomes.filter((o) => o.hints > 0).length,
  };
}

export type BestScores = Record<string, number>;

export function bestKey(exercise: Exercise, level: Level): string {
  return `${exercise}:${level}`;
}

export interface BestUpdate {
  best: BestScores;
  percent: number;
  previous: number;
  record: boolean;
}

export function updateBest(best: BestScores, exercise: Exercise, level: Level, accuracy: number): BestUpdate {
  const key = bestKey(exercise, level);
  const percent = Math.round(clamp01(accuracy) * 100);
  const previous = best[key] ?? 0;
  const record = percent > previous;
  return { best: record ? { ...best, [key]: percent } : best, percent, previous, record };
}

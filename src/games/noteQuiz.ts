import {
  isBlack,
  noteName,
  octaveOf,
  pitchClass,
  spellingToMidi,
  type NamingSystem,
  type Spelling,
} from '../music/theory';
import type { Level } from '../music/types';

export type QuizClef = 'treble' | 'bass';
export type ClefSetting = QuizClef | 'both';
export type QuizMode = 'training' | 'timed';
export type AnswerMode = 'instrument' | 'name';

export interface QuizConfig {
  clef: ClefSetting;
  level: Level;
  mode: QuizMode;
  answer: AnswerMode;
}

/** Jedna nuta na pięciolinii — spelling decyduje o położeniu i nazwie, midi o brzmieniu. */
export interface QuizNote {
  clef: QuizClef;
  midi: number;
  spelling: Spelling;
  /** Numer stopnia diatonicznego: litera + 7·oktawa (C4 = 28). */
  step: number;
}

export interface LevelDef {
  level: Level;
  clef: QuizClef;
  lo: number;
  hi: number;
  accidentals: boolean;
}

export interface LevelRange {
  treble: readonly [number, number];
  bass: readonly [number, number];
}

/**
 * Zakresy nut dla kolejnych poziomów. Poziom 1 to pięć dźwięków wokół pięciolinii,
 * poziom 2 — oktawa od środkowego C, 3 — cała pięciolinia z liniami dodanymi,
 * 4 — rozszerzenie o dalsze linie dodane, 5 — to samo co 4 plus znaki chromatyczne.
 */
export const LEVEL_RANGES: Record<Level, LevelRange> = {
  1: { treble: [60, 67], bass: [53, 60] }, // C4–G4 / F3–C4
  2: { treble: [60, 72], bass: [48, 60] }, // C4–C5 / C3–C4
  3: { treble: [57, 84], bass: [40, 60] }, // A3–C6 / E2–C4
  4: { treble: [53, 88], bass: [36, 64] }, // F3–E6 / C2–E4
  5: { treble: [53, 88], bass: [36, 64] }, // jak 4 + krzyżyki/bemole
};

export const TIMED_SECONDS = 60;
export const FAST_ANSWER_SECONDS = 2.5;
export const SLOW_ANSWER_SECONDS = 6;

export const MIN_WEIGHT = 0.2;
export const MAX_WEIGHT = 8;

/** Wagi startowe: nuty z znakiem chromatycznym losujemy rzadziej niż naturalne. */
const ACCIDENTAL_BASE_WEIGHT = 0.55;

const NATURAL_PCS = new Set([0, 2, 4, 5, 7, 9, 11]);
const LETTER_BY_PC: Record<number, number> = { 0: 0, 2: 1, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 };

export function levelDef(level: Level, clef: QuizClef): LevelDef {
  const [lo, hi] = LEVEL_RANGES[level][clef];
  return { level, clef, lo, hi, accidentals: level === 5 };
}

export function levelRange(level: Level, clef: QuizClef): [number, number] {
  const [lo, hi] = LEVEL_RANGES[level][clef];
  return [lo, hi];
}

/** Nuta z zapisu (litera + alteracja + oktawa); step liczony z oktawy zapisu. */
export function quizNote(clef: QuizClef, spelling: Spelling, octave: number): QuizNote {
  return {
    clef,
    midi: spellingToMidi(spelling, octave),
    spelling,
    step: spelling.letter + 7 * octave,
  };
}

/** Klucz do zapamiętywania wag i statystyk błędów — rozróżnia enharmoniczne zapisy. */
export function noteKey(note: QuizNote): string {
  return `${note.clef}:${note.step}:${note.spelling.acc}`;
}

/** Wszystkie nuty danego poziomu. Na poziomie 5 dochodzą krzyżyki i bemole (bez E#, B#, Cb, Fb). */
export function notesForLevel(def: LevelDef): QuizNote[] {
  const out: QuizNote[] = [];
  for (let midi = def.lo; midi <= def.hi; midi++) {
    const pc = pitchClass(midi);
    if (!NATURAL_PCS.has(pc)) continue;
    const letter = LETTER_BY_PC[pc];
    const octave = octaveOf(midi);
    out.push(quizNote(def.clef, { letter, acc: 0 }, octave));
    if (!def.accidentals) continue;
    const sharpOk = letter !== 2 && letter !== 6; // E# i B# rzadko spotykane
    const flatOk = letter !== 0 && letter !== 3; // Cb i Fb rzadko spotykane
    if (sharpOk && midi + 1 <= def.hi) out.push(quizNote(def.clef, { letter, acc: 1 }, octave));
    if (flatOk && midi - 1 >= def.lo) out.push(quizNote(def.clef, { letter, acc: -1 }, octave));
  }
  return out;
}

function clampWeight(w: number): number {
  return Math.round(Math.min(MAX_WEIGHT, Math.max(MIN_WEIGHT, w)) * 1000) / 1000;
}

export function weightOf(weights: Readonly<Record<string, number>>, note: QuizNote): number {
  return weights[noteKey(note)] ?? 1;
}

/**
 * Losuje nutę z wagami adaptacyjnymi. `prev` jest wykluczone (także przy zmianie
 * klucza), żeby ten sam dźwięk nie pojawił się dwa razy z rzędu. `rng` zwraca liczbę z [0, 1).
 */
export function pickNote(
  def: LevelDef,
  weights: Readonly<Record<string, number>>,
  prev: QuizNote | null,
  rng: () => number,
): QuizNote {
  const all = notesForLevel(def);
  const pool = prev ? all.filter((n) => n.midi !== prev.midi) : all;
  const candidates = pool.length > 0 ? pool : all;
  let total = 0;
  const weighted = candidates.map((note) => {
    const base = note.spelling.acc === 0 ? 1 : ACCIDENTAL_BASE_WEIGHT;
    const w = base * clampWeight(weightOf(weights, note));
    total += w;
    return { note, w };
  });
  let r = rng() * total;
  for (const item of weighted) {
    r -= item.w;
    if (r <= 0) return item.note;
  }
  return weighted[weighted.length - 1].note;
}

/** Zwiększa wagę po błędzie/wolnej odpowiedzi, zmniejsza po szybkiej poprawnej. */
export function updateWeights(
  weights: Readonly<Record<string, number>>,
  note: QuizNote,
  correct: boolean,
  responseSec: number,
): Record<string, number> {
  const key = noteKey(note);
  const prev = clampWeight(weightOf(weights, note));
  let next: number;
  if (!correct) next = prev * 2;
  else if (responseSec <= FAST_ANSWER_SECONDS) next = prev * 0.7;
  else if (responseSec >= SLOW_ANSWER_SECONDS) next = prev * 1.25;
  else next = prev * 0.95;
  return { ...weights, [key]: clampWeight(next) };
}

/** Odpowiedź zagrana na instrumencie. Przy `anyOctave` liczy się sama klasa wysokości. */
export function checkAnswer(target: QuizNote, answerMidi: number, anyOctave: boolean): boolean {
  return anyOctave ? pitchClass(target.midi) === pitchClass(answerMidi) : target.midi === answerMidi;
}

/** Odpowiedź nazwą — porównujemy zapis (literę i alterację), a nie brzmienie. */
export function checkNameAnswer(target: QuizNote, letter: number, acc: number): boolean {
  return target.spelling.letter === letter && target.spelling.acc === acc;
}

/** Etykieta litery (z wybraną alteracją) w systemie nazewnictwa użytkownika. */
export function answerLetterLabel(letter: number, acc: number, naming: NamingSystem): string {
  const spelling: Spelling = { letter, acc };
  return noteName(spellingToMidi(spelling, 4), { system: naming, spelling });
}

/** Pełna nazwa nuty z oktawą, np. „Cis4” albo „B4” (po polsku B = B♭). */
export function noteLabel(note: QuizNote, naming: NamingSystem, octave = true): string {
  return noteName(note.midi, { system: naming, spelling: note.spelling, octave });
}

export interface QuizStats {
  score: number;
  correct: number;
  wrong: number;
  streak: number;
  bestStreak: number;
  totalTime: number;
  mistakes: Record<string, { count: number; note: QuizNote }>;
}

export interface MistakeSummary {
  key: string;
  note: QuizNote;
  count: number;
}

export interface QuizSummary {
  score: number;
  correct: number;
  wrong: number;
  answered: number;
  accuracy: number;
  averageTime: number;
  bestStreak: number;
  mistakes: MistakeSummary[];
}

export function emptyStats(): QuizStats {
  return { score: 0, correct: 0, wrong: 0, streak: 0, bestStreak: 0, totalTime: 0, mistakes: {} };
}

export function answered(stats: QuizStats): number {
  return stats.correct + stats.wrong;
}

export function accuracy(stats: QuizStats): number {
  const n = answered(stats);
  return n > 0 ? stats.correct / n : 0;
}

export function averageResponse(stats: QuizStats): number {
  const n = answered(stats);
  return n > 0 ? stats.totalTime / n : 0;
}

/** Punkty za odpowiedź: baza, bonus za serię i za szybkość. Błędna odpowiedź nie odejmuje punktów. */
export function scoreForAnswer(correct: boolean, responseSec: number, streak: number): number {
  if (!correct) return 0;
  const speed = responseSec <= FAST_ANSWER_SECONDS ? 5 : responseSec <= 5 ? 2 : 0;
  return 10 + Math.min(5, streak) + speed;
}

export function applyAnswer(stats: QuizStats, note: QuizNote, correct: boolean, responseSec: number): QuizStats {
  const streak = correct ? stats.streak + 1 : 0;
  const points = scoreForAnswer(correct, responseSec, streak);
  let mistakes = stats.mistakes;
  if (!correct) {
    const key = noteKey(note);
    const prev = mistakes[key];
    mistakes = { ...mistakes, [key]: { count: (prev?.count ?? 0) + 1, note } };
  }
  return {
    score: stats.score + points,
    correct: stats.correct + (correct ? 1 : 0),
    wrong: stats.wrong + (correct ? 0 : 1),
    streak,
    bestStreak: Math.max(stats.bestStreak, streak),
    totalTime: stats.totalTime + Math.max(0, responseSec),
    mistakes,
  };
}

export function summarize(stats: QuizStats): QuizSummary {
  const mistakes = Object.entries(stats.mistakes)
    .map(([key, m]) => ({ key, note: m.note, count: m.count }))
    .sort((a, b) => b.count - a.count || a.note.step - b.note.step || a.note.spelling.acc - b.note.spelling.acc);
  return {
    score: stats.score,
    correct: stats.correct,
    wrong: stats.wrong,
    answered: answered(stats),
    accuracy: accuracy(stats),
    averageTime: averageResponse(stats),
    bestStreak: stats.bestStreak,
    mistakes,
  };
}

/**
 * Klucz rekordu: klucz ustawiony przez użytkownika + poziom + tryb + sposób odpowiedzi.
 * Dawny klucz bez ostatnich pól zostaje w pamięci, ale nie jest już odczytywany.
 */
export function bestKey(
  clef: ClefSetting,
  level: Level,
  mode: QuizMode,
  answer: AnswerMode,
  anyOctave: boolean,
): string {
  const octave = answer === 'instrument' && anyOctave ? 'any' : 'exact';
  return `${clef}|${level}|${mode}|${answer}|${octave}`;
}

/** Klucz wag adaptacyjnych: faktyczny klucz pojedynczej nuty + poziom. */
export function weightsKey(clef: QuizClef, level: Level): string {
  return `${clef}|${level}`;
}

/** Klawiatura ekranowa: zakres poziomu plus kilka klawiszy zapasu, docięty do białych klawiszy. */
export function keyboardRange(def: LevelDef, pad = 2): [number, number] {
  let lo = Math.max(0, def.lo - pad);
  let hi = Math.min(127, def.hi + pad);
  while (lo > 0 && isBlack(lo)) lo--;
  while (hi < 127 && isBlack(hi)) hi++;
  return [lo, hi];
}

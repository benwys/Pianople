import type { InputSource } from '../input/InputHub';
import type { Level } from '../music/types';
import { bestKey, weightsKey, type ClefSetting, type QuizClef, type QuizMode } from './noteQuiz';
import { persistentStore } from '../store/store';

export interface NoteQuizBest {
  score: number;
  plays: number;
  last: number;
}

export interface NoteQuizState {
  /** `${clef}|${level}` → `${clef}:${step}:${acc}` → waga adaptacyjna. */
  weights: Record<string, Record<string, number>>;
  /** `${clef}|${level}|${mode}` → najlepszy wynik. */
  best: Record<string, NoteQuizBest>;
  /** Ostatnie źródło odpowiedzi — domyślnie „Dowolna oktawa” dla mikrofonu. */
  lastSource: InputSource;
}

export const noteQuizStore = persistentStore<NoteQuizState>('pianople.notequiz.v1', {
  weights: {},
  best: {},
  lastSource: 'touch',
});

export function weightsFor(clef: QuizClef, level: Level): Record<string, number> {
  return noteQuizStore.get().weights[weightsKey(clef, level)] ?? {};
}

export function saveWeights(clef: QuizClef, level: Level, weights: Record<string, number>): void {
  const key = weightsKey(clef, level);
  noteQuizStore.set((s) => ({ weights: { ...s.weights, [key]: weights } }));
}

export function bestFor(clef: ClefSetting, level: Level, mode: QuizMode): number {
  return noteQuizStore.get().best[bestKey(clef, level, mode)]?.score ?? 0;
}

export function recordBest(clef: ClefSetting, level: Level, mode: QuizMode, score: number): { best: number; isRecord: boolean } {
  const key = bestKey(clef, level, mode);
  const prev = noteQuizStore.get().best[key];
  const previous = prev?.score ?? 0;
  const best = Math.max(previous, score);
  const isRecord = score > previous && score > 0;
  noteQuizStore.set((s) => ({
    best: {
      ...s.best,
      [key]: { score: best, plays: (prev?.plays ?? 0) + 1, last: Date.now() },
    },
  }));
  return { best, isRecord };
}

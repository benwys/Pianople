import { persistentStore } from '../store/store';
import { bestKey, updateBest, type BestScores, type Exercise, type Level } from './earTraining';

export interface EarTrainingProgress {
  /** Najlepsza skuteczność (0–100) dla klucza `ćwiczenie:poziom`. */
  best: BestScores;
  /** Liczba ukończonych sesji dla klucza `ćwiczenie:poziom`. */
  plays: Record<string, number>;
}

const DEFAULT: EarTrainingProgress = { best: {}, plays: {} };

export const earTrainingStore = persistentStore<EarTrainingProgress>('pianople.ear.v1', DEFAULT);

export interface SavedResult {
  percent: number;
  previous: number;
  record: boolean;
}

/** Zapisuje wynik sesji i zwraca informację o ewentualnym nowym rekordzie. */
export function saveSessionResult(exercise: Exercise, level: Level, accuracy: number): SavedResult {
  const update = updateBest(earTrainingStore.get().best, exercise, level, accuracy);
  const key = bestKey(exercise, level);
  earTrainingStore.set((p) => ({
    best: update.best,
    plays: { ...p.plays, [key]: (p.plays[key] ?? 0) + 1 },
  }));
  return { percent: update.percent, previous: update.previous, record: update.record };
}

export function bestOf(exercise: Exercise, level: Level): number {
  return earTrainingStore.get().best[bestKey(exercise, level)] ?? 0;
}

export function playsOf(exercise: Exercise, level: Level): number {
  return earTrainingStore.get().plays[bestKey(exercise, level)] ?? 0;
}

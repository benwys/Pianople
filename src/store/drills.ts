import type { DrillFamily } from '../data/drills';
import type { EngineResult } from '../engine/ExerciseEngine';
import { recordPractice } from './progress';
import { persistentStore } from './store';

export interface DrillBest {
  best: number;
  stars: number;
  plays: number;
  last: number;
}

export interface DrillsState {
  /** Wyniki ćwiczeń technicznych: identyfikator → najlepszy wynik. */
  tech: Record<string, DrillBest>;
  /** A vista i rytm: `${rodzina}|${poziom}` → liczba zagranych, suma dokładności, ostatnie ziarno. */
  levels: Record<string, { plays: number; sum: number; best: number; seed: number }>;
}

export const drillsStore = persistentStore<DrillsState>('pianople.drills.v1', { tech: {}, levels: {} });

export const levelKey = (family: Exclude<DrillFamily, 'technika'>, level: number) => `${family}|${level}`;

/** Ziarno kolejnego ćwiczenia danego poziomu — numeracja rośnie, więc „nowe” znaczy naprawdę nowe. */
export function nextSeed(family: Exclude<DrillFamily, 'technika'>, level: number): number {
  return (drillsStore.get().levels[levelKey(family, level)]?.seed ?? 0) + 1;
}

/** Zapisuje wynik ćwiczenia generowanego i dolicza czas do dziennych minut. */
export function recordDrill(id: string, family: DrillFamily, level: number, seed: number, r: EngineResult): void {
  drillsStore.set((s) => {
    if (family === 'technika') {
      const prev = s.tech[id];
      return {
        tech: {
          ...s.tech,
          [id]: { best: Math.max(prev?.best ?? 0, r.accuracy), stars: Math.max(prev?.stars ?? 0, r.stars), plays: (prev?.plays ?? 0) + 1, last: Date.now() },
        },
      };
    }
    const key = levelKey(family, level);
    const prev = s.levels[key];
    return {
      levels: {
        ...s.levels,
        [key]: {
          plays: (prev?.plays ?? 0) + 1,
          sum: (prev?.sum ?? 0) + r.accuracy,
          best: Math.max(prev?.best ?? 0, r.accuracy),
          seed: Math.max(prev?.seed ?? 0, seed),
        },
      },
    };
  });
  if (r.seconds >= 5) recordPractice(Math.round(r.seconds));
}

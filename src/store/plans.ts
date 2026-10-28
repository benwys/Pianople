import type { EngineResult } from '../engine/ExerciseEngine';
import { STEP_PASS_STARS, type StepPlan } from '../music/stepPlan';
import type { StoreSchema } from './schema';
import { persistentStore } from './store';

/** Najlepszy wynik jednego kroku planu. */
export interface StepRecord {
  best: number;
  stars: number;
  plays: number;
  last: number;
}

export interface Plans {
  songs: Record<string, Record<string, StepRecord>>;
}

/** Postęp kroków „Krok po kroku” — osobno dla każdego utworu i kroku (id kroku jest stabilne). */
export const plansSchema: StoreSchema<Plans> = {
  key: 'pianople.plans.v1',
  version: 1,
  initial: { songs: {} },
};

export const plansStore = persistentStore(plansSchema);

export function recordStep(songId: string, stepId: string, r: EngineResult): void {
  if (!songId || !stepId) return;
  plansStore.set((p) => {
    const prev = p.songs[songId]?.[stepId];
    const entry: StepRecord = {
      best: Math.max(prev?.best ?? 0, r.accuracy),
      stars: Math.max(prev?.stars ?? 0, r.stars),
      plays: (prev?.plays ?? 0) + 1,
      last: Date.now(),
    };
    return { songs: { ...p.songs, [songId]: { ...(p.songs[songId] ?? {}), [stepId]: entry } } };
  });
}

/** Ile kroków zaliczono (od 2 gwiazdek) i który krok jest bieżący (przy wszystkich — długość planu). */
export function planProgress(songId: string, plan: StepPlan): { done: number; total: number; current: number } {
  const records = plansStore.get().songs[songId] ?? {};
  const total = plan.steps.length;
  let done = 0;
  let current = total;
  plan.steps.forEach((s, i) => {
    if ((records[s.id]?.stars ?? 0) >= STEP_PASS_STARS) done += 1;
    else if (current === total) current = i;
  });
  return { done, total, current };
}

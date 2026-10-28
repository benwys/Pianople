import { buildDailyPicks, dailyPlanFor, type DailyPicks } from '../data/dailyPlan';
import { localDate, progressStore, type Progress } from './progress';
import type { StoreSchema } from './schema';
import { settingsStore } from './settings';
import { persistentStore } from './store';

/** Plany dni: data YYYY-MM-DD → wybrane pozycje. Trzymamy dwa tygodnie. */
export type DailyMap = Record<string, DailyPicks>;

export const DAILY_KEEP_DAYS = 14;

export const dailySchema: StoreSchema<DailyMap> = {
  key: 'pianople.daily.v1',
  version: 1,
  initial: {},
};

export const dailyStore = persistentStore(dailySchema);

/** Zostawia najnowsze `keep` dni (klucze są datami, więc porządek leksykalny = chronologiczny). */
export function pruneDaily(map: DailyMap, keep: number = DAILY_KEEP_DAYS): DailyMap {
  const keys = Object.keys(map).sort();
  if (keys.length <= keep) return map;
  const out: DailyMap = {};
  for (const key of keys.slice(-keep)) out[key] = map[key];
  return out;
}

/**
 * Plan na dziś: zapisuje go przy pierwszym wyliczeniu dnia i od tej chwili zwraca bez zmian.
 * Wywoływane ze Startu; stan „zrobione” nie jest tu przechowywany.
 */
export function ensureDailyPlan(p: Progress, now: Date = new Date()): DailyPicks {
  const map = dailyStore.get();
  const date = localDate(now);
  const saved = map[date];
  if (saved) {
    const pruned = pruneDaily(map);
    if (pruned !== map) dailyStore.replace(pruned);
    return saved;
  }
  const picks = buildDailyPicks(p, now, settingsStore.get().dailyGoalMin);
  dailyStore.replace(pruneDaily({ ...map, [date]: picks }));
  return picks;
}

/** Plan na dziś bez zapisywania (np. do pierwszego renderu, zanim efekt zdąży zapisać). */
export function dailyPlanNow(p: Progress, now: Date = new Date()): DailyPicks {
  return dailyPlanFor(p, now, dailyStore.get(), settingsStore.get().dailyGoalMin);
}

/**
 * Plan nowego dnia zamraża się zaraz po północy i po każdym powrocie do aplikacji — zanim pierwsze ćwiczenie zmieni
 * postępy. Bez tego aplikacja otwarta przez noc ułożyłaby plan dopiero po ćwiczeniu i nie zaliczyłaby go.
 */
export function watchDayRollover(): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const freeze = () => {
    ensureDailyPlan(progressStore.get());
    schedule();
  };
  const schedule = () => {
    clearTimeout(timer);
    const now = new Date();
    const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    timer = setTimeout(freeze, next.getTime() - now.getTime());
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') freeze();
  };
  document.addEventListener('visibilitychange', onVisible);
  schedule();
  return () => {
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

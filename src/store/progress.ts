import { STAGES } from '../data/curriculum';
import type { EngineResult } from '../engine/ExerciseEngine';
import { persistentStore } from './store';
import { settingsStore } from './settings';

export interface Record_ {
  stars: number;
  best: number;
  plays: number;
  last: number;
}

export interface Progress {
  lessons: Record<string, Record_>;
  songs: Record<string, Record_>;
  practiceSeconds: number;
  days: string[];
}

export const progressStore = persistentStore<Progress>('pianople.progress.v1', {
  lessons: {},
  songs: {},
  practiceSeconds: 0,
  days: [],
});

const today = () => new Date().toISOString().slice(0, 10);

function merge(prev: Record_ | undefined, r: EngineResult): Record_ {
  return {
    stars: Math.max(prev?.stars ?? 0, r.stars),
    best: Math.max(prev?.best ?? 0, r.accuracy),
    plays: (prev?.plays ?? 0) + 1,
    last: Date.now(),
  };
}

function touchDay(p: Progress, seconds: number): Partial<Progress> {
  const d = today();
  return {
    practiceSeconds: p.practiceSeconds + seconds,
    days: p.days.includes(d) ? p.days : [...p.days, d].slice(-400),
  };
}

export function recordLesson(id: string, r: EngineResult): void {
  progressStore.set((p) => ({ lessons: { ...p.lessons, [id]: merge(p.lessons[id], r) }, ...touchDay(p, r.seconds) }));
}

export function songKey(id: string, hands: string): string {
  return `${id}|${hands}`;
}

export function recordSong(id: string, hands: string, r: EngineResult): void {
  const key = songKey(id, hands);
  progressStore.set((p) => ({ songs: { ...p.songs, [key]: merge(p.songs[key], r) }, ...touchDay(p, r.seconds) }));
}

export function songStars(p: Progress, id: string): number {
  let best = 0;
  for (const [k, v] of Object.entries(p.songs)) if (k.startsWith(id + '|')) best = Math.max(best, v.stars);
  return best;
}

/** Dni z rzędu (licząc dziś albo wczoraj jako ostatni dzień ćwiczeń). */
export function streak(p: Progress): number {
  const set = new Set(p.days);
  let n = 0;
  const d = new Date();
  if (!set.has(today())) d.setDate(d.getDate() - 1);
  for (;;) {
    const key = d.toISOString().slice(0, 10);
    if (!set.has(key)) break;
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export function isLessonUnlocked(p: Progress, lessonId: string): boolean {
  if (settingsStore.get().unlockAll) return true;
  const flat = STAGES.flatMap((s) => s.lessons);
  const i = flat.findIndex((l) => l.id === lessonId);
  if (i <= 0) return true;
  return (p.lessons[flat[i - 1].id]?.stars ?? 0) >= 1;
}

export function stageProgress(p: Progress, stageIndex: number): { stars: number; max: number; done: number } {
  const st = STAGES[stageIndex];
  let stars = 0;
  let done = 0;
  for (const l of st.lessons) {
    const s = p.lessons[l.id]?.stars ?? 0;
    stars += s;
    if (s > 0) done++;
  }
  return { stars, max: st.lessons.length * 3, done };
}

/** Pierwsza lekcja bez gwiazdki — tam „Kontynuuj”. */
export function nextLessonId(p: Progress): string {
  for (const st of STAGES) for (const l of st.lessons) if (!(p.lessons[l.id]?.stars)) return l.id;
  return STAGES[STAGES.length - 1].lessons.at(-1)!.id;
}

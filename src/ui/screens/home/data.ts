import { useEffect, useState } from 'react';
import { buildDailyPicks, dailyStatus, type DailyPicks, type DailyStatus } from '../../../data/dailyPlan';
import { findLesson, STAGES, TRACKS, trackOfStage } from '../../../data/curriculum';
import { go } from '../../../router';
import { dailyStore, ensureDailyPlan } from '../../../store/daily';
import {
  dailySeries,
  isLessonUnlocked,
  localDate,
  nextLessonId,
  progressStore,
  recordDailyPlan,
  stageProgress,
  streak,
} from '../../../store/progress';
import { settingsStore } from '../../../store/settings';
import { useStore } from '../../../store/store';
import type { IconName } from '../../Icons';
import type { Mood } from '../../kit';

export function hello(hour: number): string {
  if (hour >= 23 || hour < 5) return 'Dobranoc';
  if (hour < 11) return 'Dzień dobry';
  if (hour >= 18) return 'Dobry wieczór';
  return 'Cześć';
}

function pinoSays(hour: number, todayMin: number, goal: number, days: number, started: boolean): { text: string; mood: Mood } {
  if (!started) return { text: 'Cześć! Jestem Pino. Zaczniemy od pierwszej lekcji?', mood: 'wave' };
  if (todayMin >= goal) return { text: 'Dzisiejszy cel zaliczony! Możesz grać dla przyjemności.', mood: 'happy' };
  if (hour >= 23 || hour < 5) return { text: 'Późno już… Może krótka gama na dobranoc?', mood: 'sleep' };
  if (todayMin > 0) return { text: `Jeszcze ${Math.max(1, Math.ceil(goal - todayMin))} min do celu.`, mood: 'idle' };
  if (days >= 2) return { text: `Seria ${days} dni — nie przerywajmy jej.`, mood: 'wave' };
  return { text: `${goal} minut dziennie wystarczy, żeby robić postępy.`, mood: 'wave' };
}

export function formatTotal(seconds: number): string {
  const min = Math.floor(seconds / 60);
  if (min < 60) return `${min} min`;
  return `${Math.floor(min / 60)} h ${min % 60} min`;
}

export interface PlanEntry {
  key: string;
  icon: IconName;
  label: string;
  title: string;
  minutes: number;
  done: boolean;
  open: () => void;
}

export interface StageLesson {
  id: string;
  title: string;
  stars: number;
  cur: boolean;
  locked: boolean;
  piece: boolean;
}

/** Pozycje widoczne na liście planu — cztery, razem z lekcją pokazywaną też na kasecie. */
export function planItems(plan: DailyPicks, status: DailyStatus): PlanEntry[] {
  return [
    {
      key: 'warmup',
      icon: 'hand',
      label: 'Rozgrzewka',
      title: plan.warmup.title,
      minutes: plan.warmup.minutes,
      done: status.warmup,
      open: () => go(plan.warmup.path),
    },
    {
      key: 'lesson',
      icon: 'play',
      label: 'Lekcja',
      title: plan.lesson.title,
      minutes: plan.lesson.minutes,
      done: status.lesson,
      open: () => go(plan.lesson.path),
    },
    {
      key: 'review',
      icon: 'loop',
      label: 'Powtórka',
      title: plan.review.title,
      minutes: plan.review.minutes,
      done: status.review,
      open: () => go(plan.review.path),
    },
    {
      key: 'game',
      icon: 'gamepad',
      label: 'Gra',
      title: `${plan.game.title} · poz. ${plan.game.level}`,
      minutes: plan.game.minutes,
      done: status.game,
      open: () => go(plan.game.path),
    },
  ];
}

/** Wszystko, co pokazuje Start. */
export function useHomeData() {
  const p = useStore(progressStore);
  const s = useStore(settingsStore);
  const daily = useStore(dailyStore);
  const [waved, setWaved] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setWaved(true), 2600);
    return () => clearTimeout(t);
  }, []);

  const now = new Date();
  const today = localDate(now);
  const goal = Math.max(1, s.dailyGoalMin);
  const plan = daily[today] ?? buildDailyPicks(p, now, goal);
  const status = dailyStatus(p, plan, now);
  const plannedToday = p.dailyPlans?.includes(plan.date) ?? false;

  // Pierwsze wejście w dniu zapisuje plan; kolejne wejścia go nie zmieniają.
  useEffect(() => {
    ensureDailyPlan(p, new Date());
  }, [p]);

  // Cały plan zaliczony — data do postępów (i odznaki) oraz jeden komunikat Pino na dzień.
  useEffect(() => {
    if (!status.complete || plannedToday) return;
    recordDailyPlan(plan.date);
  }, [status.complete, plannedToday, plan.date]);

  const nextId = plan.lesson.id;
  const next = findLesson(nextId) ?? findLesson(nextLessonId(p));
  const stageIndex = next ? Math.max(0, STAGES.indexOf(next.stage)) : 0;
  const stage = STAGES[stageIndex];
  const track = trackOfStage(stage);
  const sp = stageProgress(p, stageIndex);
  const started = Object.keys(p.lessons).length > 0 || p.practiceSeconds > 0;
  const totalStars = Object.values(p.lessons).reduce((a, r) => a + r.stars, 0);
  const maxStars = STAGES.reduce((a, st) => a + st.lessons.length * 3, 0);
  const todayMin = ((p.daySeconds ?? {})[today] ?? 0) / 60;
  const days = streak(p);
  const hour = now.getHours();
  const pino = pinoSays(hour, todayMin, goal, days, started);
  const lessons: StageLesson[] = stage.lessons.map((l) => ({
    id: l.id,
    title: l.title,
    stars: p.lessons[l.id]?.stars ?? 0,
    cur: l.id === nextId,
    locked: !isLessonUnlocked(p, l.id),
    piece: l.kind === 'piece',
  }));
  const items = planItems(plan, status);

  return {
    p,
    hour,
    date: now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }),
    started,
    days,
    totalStars,
    maxStars,
    practiceSeconds: p.practiceSeconds,
    todayMin,
    goal,
    pino,
    mood: (pino.mood === 'wave' && waved ? 'idle' : pino.mood) as Mood,
    lesson: { id: nextId, title: plan.lesson.title, intro: next?.lesson.intro, done: status.lesson },
    stage,
    stageWhere: `${track === TRACKS[0] ? '' : `Tor ${track.roman} · `}Etap ${stage.n}/${track.stages.at(-1)!.n}`,
    stageDone: sp.done,
    lessons,
    items,
    // Licznik planu liczy dokładnie te pozycje, które widać na liście (4, w tym lekcja na kasecie).
    planDone: items.filter((it) => it.done).length,
    planTotal: items.length,
    planComplete: status.complete,
    week: dailySeries(7, p),
    today,
    openLesson: () => go(`/lekcja/${nextId}`),
  };
}

export type HomeData = ReturnType<typeof useHomeData>;

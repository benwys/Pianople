import { findLesson, resolveSongDef, type LessonDef } from './curriculum';
import { getSongDef } from './songs';
import { KEYS, keyById, type KeyId } from '../music/gen/keys';
import { SIGHT_LEVELS } from '../music/gen/sightReading';
import { techId, techKind, type TechHands, type TechKind } from '../music/gen/technique';
import { localDate, nextLessonId, trackOfLesson, type Progress, type SessionEntry } from '../store/progress';

/** Gry z planu dnia — identyfikator zapisywany w historii sesji (`recordPractice(s, id)`). */
export type GameId = 'gra:nuty' | 'gra:sluch' | 'gra:a-vista';

export interface WarmupPick {
  id: string;
  title: string;
  key: string;
  hands: TechHands;
  minutes: number;
  path: string;
}

export interface LessonPick {
  id: string;
  title: string;
  minutes: number;
  path: string;
}

export interface ReviewPick {
  kind: 'lesson' | 'song' | 'picker';
  id: string;
  title: string;
  stars: number;
  minutes: number;
  path: string;
}

export interface GamePick {
  id: GameId;
  title: string;
  level: number;
  minutes: number;
  path: string;
}

/** Plan wybrany raz na dany dzień; stan „zrobione” liczymy już z bieżącej historii. */
export interface DailyPicks {
  date: string;
  warmup: WarmupPick;
  lesson: LessonPick;
  review: ReviewPick;
  game: GamePick;
}

export interface DailyStatus {
  warmup: boolean;
  lesson: boolean;
  review: boolean;
  game: boolean;
  done: number;
  total: number;
  complete: boolean;
}

export interface ReviewCandidate {
  kind: 'lesson' | 'song';
  id: string;
  title: string;
  stars: number;
  /** Odstęp do następnej powtórki: 1 / 3 / 7 dni razy 2 po każdym wpisie po zaliczeniu. */
  intervalDays: number;
  due: number;
  overdueDays: number;
}

export const DAY_MS = 86_400_000;

const GAMES: readonly { id: GameId; title: string; path: string }[] = [
  { id: 'gra:nuty', title: 'Czytanie nut', path: '/trening/nuty' },
  { id: 'gra:sluch', title: 'Trening słuchu', path: '/trening/sluch' },
  { id: 'gra:a-vista', title: 'A vista', path: '/trening/a-vista' },
];

const WARMUP_MINUTES: Partial<Record<TechKind, number>> = {
  kroki: 2,
  tercje: 2,
  sekwencje: 2,
  gama: 2,
  gama2: 3,
  kadencja: 2,
  pasaz: 2,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Numer lokalnego dnia (UTC, żeby zmiana czasu nie przestawiała rotacji). */
export function dayOrdinal(d: Date): number {
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY_MS);
}

/** Tonacja utworu z lekcji; „G-dur (pozycja)” traktujemy jak G-dur, a nieznaną nazwę jak C-dur. */
export function keyOfLesson(lesson: LessonDef | undefined): KeyId {
  if (!lesson) return 'c-dur';
  let name = 'C-dur';
  try {
    name = resolveSongDef(lesson).keyName;
  } catch {
    return 'c-dur';
  }
  const clean = name.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
  return KEYS.find((k) => k.name.toLowerCase() === clean || k.id === clean)?.id ?? 'c-dur';
}

/** Poziom gry polecany dla etapu — a vista ma własne progi `fromStage`, pozostałe gry skalują się łagodniej. */
export function recommendedGameLevel(game: GameId, stage: number): number {
  if (game === 'gra:nuty') return clamp(Math.ceil(stage / 2), 1, 5);
  if (game === 'gra:sluch') return clamp(Math.ceil(stage / 4), 1, 3);
  const sight = [...SIGHT_LEVELS].reverse().find((l) => l.fromStage <= stage);
  return sight?.level ?? 1;
}

/**
 * Rozgrzewka: pozycja pięciopalcowa do etapu 5, potem gama (tor I) albo rotacja
 * gama na dwie oktawy / kadencja / pasaż (tory II–IV). Ręce: od etapu 4 obie.
 */
export function warmupFor(p: Progress, now: Date, lessonId: string = nextLessonId(p), stage?: number): WarmupPick {
  const found = findLesson(lessonId);
  const n = stage ?? found?.stage.n ?? 1;
  const track = trackOfLesson(lessonId);
  let kind: TechKind;
  if (n <= 5) kind = 'kroki';
  else if (track.roman !== 'I') kind = (['gama2', 'kadencja', 'pasaz'] as const)[mod(dayOrdinal(now), 3)];
  else kind = 'gama';

  const info = techKind(kind)!;
  const lessonKey = keyOfLesson(found?.lesson);
  const keyId = info.keys.includes(lessonKey) ? lessonKey : 'c-dur';
  const key = keyById(keyId)!;
  const hands: TechHands = n >= 4 ? 'obie' : 'p';
  const id = techId({ kind, key: keyId, hands });
  return {
    id,
    title: `${info.title} · ${key.name}`,
    key: key.name,
    hands,
    minutes: WARMUP_MINUTES[kind] ?? 3,
    path: `/cwiczenie/${id}`,
  };
}

/** Wpisy historii danego elementu, od najstarszego. */
function entriesFor(p: Progress, kind: 'lesson' | 'song', id: string): SessionEntry[] {
  return (p.history ?? []).filter((e) => e.kind === kind && e.id === id).sort((a, b) => a.t - b.t);
}

function reviewCandidate(
  p: Progress,
  now: Date,
  kind: 'lesson' | 'song',
  id: string,
  title: string,
  stars: number,
  fallbackLast: number,
): ReviewCandidate {
  const entries = entriesFor(p, kind, id);
  const firstPass = entries.findIndex((e) => (e.stars ?? 0) >= 1);
  // Każdy wpis po pierwszym zaliczeniu to kolejna powtórka — odstęp rośnie dwukrotnie.
  const reps = firstPass >= 0 ? entries.length - firstPass - 1 : 0;
  const base = stars >= 3 ? 7 : stars === 2 ? 3 : 1;
  const intervalDays = base * 2 ** Math.min(reps, 20);
  const anchor = entries.length > 0 ? entries[entries.length - 1].t : fallbackLast;
  const due = anchor + intervalDays * DAY_MS;
  return { kind, id, title, stars, intervalDays, due, overdueDays: (now.getTime() - due) / DAY_MS };
}

/** Zaliczone lekcje i utwory z terminem następnej powtórki; bieżąca lekcja nie jest kandydatem. */
export function reviewCandidates(p: Progress, now: Date, currentLessonId: string = nextLessonId(p)): ReviewCandidate[] {
  const out: ReviewCandidate[] = [];
  for (const [id, r] of Object.entries(p.lessons)) {
    if (id === currentLessonId || (r.stars ?? 0) < 1) continue;
    out.push(reviewCandidate(p, now, 'lesson', id, findLesson(id)?.lesson.title ?? id, r.stars, r.last));
  }

  // Utwór bieżącej lekcji już jest na płycie „Kontynuuj” — nie powtarzamy go w planie.
  const current = findLesson(currentLessonId)?.lesson;
  let currentSongId: string | undefined;
  try {
    currentSongId = current ? resolveSongDef(current).id : undefined;
  } catch {
    currentSongId = undefined;
  }

  const songs = new Map<string, { stars: number; last: number }>();
  for (const [key, r] of Object.entries(p.songs)) {
    if ((r.stars ?? 0) < 1) continue;
    const cut = key.lastIndexOf('|');
    const id = cut >= 0 ? key.slice(0, cut) : key;
    if (id === currentSongId) continue;
    const prev = songs.get(id);
    songs.set(id, { stars: Math.max(prev?.stars ?? 0, r.stars), last: Math.max(prev?.last ?? 0, r.last) });
  }
  for (const [id, r] of songs) out.push(reviewCandidate(p, now, 'song', id, getSongDef(id)?.title ?? id, r.stars, r.last));
  return out;
}

/** Powtórka: element najbardziej po terminie, a u nowego użytkownika — wybór utworu z biblioteki. */
export function pickReview(p: Progress, now: Date, currentLessonId: string = nextLessonId(p)): ReviewPick {
  const best = reviewCandidates(p, now, currentLessonId).sort(
    (a, b) => b.overdueDays - a.overdueDays || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id),
  )[0];
  if (!best) {
    return { kind: 'picker', id: '', title: 'Wybierz utwór', stars: 0, minutes: 2, path: '/biblioteka' };
  }
  return {
    kind: best.kind,
    id: best.id,
    title: best.title,
    stars: best.stars,
    minutes: 3,
    path: best.kind === 'lesson' ? `/lekcja/${best.id}` : `/utwor/${best.id}`,
  };
}

/** Gra dnia: czytanie nut / słuch / a vista na zmianę, na poziomie polecanym dla etapu. */
export function gameForDay(now: Date, stage: number): GamePick {
  const game = GAMES[mod(dayOrdinal(now), GAMES.length)];
  return {
    id: game.id,
    title: game.title,
    level: recommendedGameLevel(game.id, stage),
    minutes: 3,
    path: game.path,
  };
}

/** Plan wyliczony od zera — stabilny w ciągu dnia, dopóki nie zmieni się sam postęp. */
export function buildDailyPicks(p: Progress, now: Date): DailyPicks {
  const date = localDate(now);
  const lessonId = nextLessonId(p);
  const found = findLesson(lessonId);
  const stage = found?.stage.n ?? 1;
  return {
    date,
    warmup: warmupFor(p, now, lessonId, stage),
    lesson: { id: lessonId, title: found?.lesson.title ?? lessonId, minutes: 10, path: `/lekcja/${lessonId}` },
    review: pickReview(p, now, lessonId),
    game: gameForDay(now, stage),
  };
}

/** Zapisany plan dnia ma pierwszeństwo — dzięki temu ukończenie lekcji nie zmienia pozostałych pozycji. */
export function dailyPlanFor(p: Progress, now: Date, stored: Record<string, DailyPicks> = {}): DailyPicks {
  const date = localDate(now);
  const saved = stored[date];
  return saved && saved.date === date ? saved : buildDailyPicks(p, now);
}

/** Stan pozycji liczony z historii z dzisiejszą datą i pasującym `id`. */
export function dailyStatus(p: Progress, picks: DailyPicks, now: Date): DailyStatus {
  const today = localDate(now);
  const entries = (p.history ?? []).filter((e) => localDate(new Date(e.t)) === today);
  const has = (pred: (e: SessionEntry) => boolean) => entries.some(pred);
  const warmup = has((e) => e.kind === 'practice' && e.id === picks.warmup.id);
  const lesson = has((e) => e.kind === 'lesson' && e.id === picks.lesson.id && (e.stars ?? 0) >= 1);
  const game = has((e) => e.kind === 'practice' && e.id === picks.game.id);
  // Nowy użytkownik nie ma jeszcze konkretnego utworu — zalicza powtórkę pierwszym zagranym utworem.
  const review =
    picks.review.kind === 'picker'
      ? has((e) => e.kind === 'song')
      : has((e) => e.kind === picks.review.kind && e.id === picks.review.id);
  const done = [warmup, lesson, review, game].filter(Boolean).length;
  return { warmup, lesson, review, game, done, total: 4, complete: done === 4 };
}

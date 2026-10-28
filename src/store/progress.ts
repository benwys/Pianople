import { STAGES, TRACKS, type TrackDef } from '../data/curriculum';
import type { EngineResult } from '../engine/ExerciseEngine';
import { toast } from '../ui/toast';
import { pendingAchievements } from './achievements';
import { isPlainObject, type StoreSchema } from './schema';
import { persistentStore } from './store';
import { settingsStore } from './settings';

export interface Record_ {
  stars: number;
  best: number;
  plays: number;
  last: number;
}

export type SessionKind = 'lesson' | 'song' | 'practice';

/** Jedna sesja ćwiczeń — lekcja, utwór albo czas poza nimi (gry, fragment w pętli). */
export interface SessionEntry {
  t: number;
  kind: SessionKind;
  id?: string;
  hands?: string;
  mode?: 'wait' | 'tempo';
  accuracy?: number;
  stars?: number;
  seconds: number;
  bestStreak?: number;
}

export interface Progress {
  lessons: Record<string, Record_>;
  songs: Record<string, Record_>;
  practiceSeconds: number;
  days: string[];
  /** Ostatnie 1000 sesji (najstarsze wypadają). */
  history: SessionEntry[];
  /** Sekundy ćwiczeń wg lokalnej daty YYYY-MM-DD — ostatnie 400 dni. */
  daySeconds: Record<string, number>;
  /** Odblokowane odznaki: id → czas odblokowania (epoch ms). */
  achievements: Record<string, number>;
  /** Daty YYYY-MM-DD, w których cały plan dnia został zrobiony. */
  dailyPlans?: string[];
}

export const HISTORY_LIMIT = 1000;
export const DAYS_LIMIT = 400;

export const progressSchema: StoreSchema<Progress> = {
  key: 'pianople.progress.v1',
  version: 1,
  initial: {
    lessons: {},
    songs: {},
    practiceSeconds: 0,
    days: [],
    history: [],
    daySeconds: {},
    achievements: {},
  },
  // Opcjonalne pole spoza `initial` — scalanie z wzorcem go nie widzi, więc pilnuje go dopiero `check`.
  check: (v): v is Progress => isPlainObject(v) && (v.dailyPlans === undefined || Array.isArray(v.dailyPlans)),
};

export const progressStore = persistentStore(progressSchema);

const pad2 = (n: number) => String(n).padStart(2, '0');

/** Lokalna data YYYY-MM-DD. `toISOString()` daje datę UTC, która w Polsce o północy jest o dzień w tył. */
export function localDate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

const today = () => localDate();
const WEEKDAYS = ['nd', 'pn', 'wt', 'śr', 'cz', 'pt', 'sb'];

function merge(prev: Record_ | undefined, r: EngineResult): Record_ {
  return {
    stars: Math.max(prev?.stars ?? 0, r.stars),
    best: Math.max(prev?.best ?? 0, r.accuracy),
    plays: (prev?.plays ?? 0) + 1,
    last: Date.now(),
  };
}

function trimDaySeconds(map: Record<string, number>): Record<string, number> {
  const keys = Object.keys(map).sort();
  if (keys.length <= DAYS_LIMIT) return map;
  const out: Record<string, number> = {};
  for (const k of keys.slice(-DAYS_LIMIT)) out[k] = map[k];
  return out;
}

function touchDay(p: Progress, seconds: number): Partial<Progress> {
  const d = today();
  const daySeconds = { ...(p.daySeconds ?? {}), [d]: ((p.daySeconds ?? {})[d] ?? 0) + seconds };
  return {
    practiceSeconds: p.practiceSeconds + seconds,
    days: p.days.includes(d) ? p.days : [...p.days, d].slice(-DAYS_LIMIT),
    daySeconds: trimDaySeconds(daySeconds),
  };
}

/** Dopisuje sesję i od razu ocenia odznaki (nowe pokazują się jednym toastem). */
function afterRecord(p: Progress, patch: Partial<Progress>, entry: SessionEntry): Partial<Progress> {
  const history = [...(p.history ?? []), entry].slice(-HISTORY_LIMIT);
  const merged = { ...p, ...patch, history };
  const unlocked = pendingAchievements(merged);
  const achievements = { ...(p.achievements ?? {}) };
  for (const a of unlocked) achievements[a.id] = entry.t;
  if (unlocked.length === 1) toast(`Nowa odznaka: ${unlocked[0].title}`, 4200, 'happy');
  else if (unlocked.length > 1) toast(`Nowe odznaki: ${unlocked.length}`, 4200, 'happy');
  return { ...patch, history, achievements };
}

export function recordLesson(id: string, r: EngineResult): void {
  progressStore.set((p) => {
    const lessons = { ...p.lessons, [id]: merge(p.lessons[id], r) };
    const patch = { lessons, ...touchDay(p, r.seconds) };
    return afterRecord(p, patch, {
      t: Date.now(),
      kind: 'lesson',
      id,
      mode: r.mode,
      accuracy: r.accuracy,
      stars: r.stars,
      seconds: r.seconds,
      bestStreak: r.bestStreak,
    });
  });
}

/**
 * Czas ćwiczeń poza zaliczaną lekcją lub utworem (gry, ćwiczenie fragmentu w pętli).
 * `id` mówi, co ćwiczono (np. `gra:nuty`, `krok:<utwór>`, id ćwiczenia technicznego) — z niego korzysta plan dnia.
 */
export function recordPractice(seconds: number, id?: string): void {
  if (!(seconds > 0)) return;
  progressStore.set((p) => afterRecord(p, touchDay(p, seconds), { t: Date.now(), kind: 'practice', seconds, ...(id ? { id } : {}) }));
}

/**
 * Zapisuje ukończony plan dnia i od razu ocenia odznaki planów.
 * Zwraca `false`, gdy data była już zapisana (jeden komunikat na dzień).
 */
export function recordDailyPlan(date: string = today()): boolean {
  let added = false;
  progressStore.set((p) => {
    if (p.dailyPlans?.includes(date)) return {};
    added = true;
    const dailyPlans = [...(p.dailyPlans ?? []), date].slice(-DAYS_LIMIT);
    const unlocked = pendingAchievements({ ...p, dailyPlans });
    const achievements = { ...(p.achievements ?? {}) };
    for (const a of unlocked) achievements[a.id] = Date.now();
    if (unlocked.length === 1) toast(`Nowa odznaka: ${unlocked[0].title}`, 4200, 'happy');
    else if (unlocked.length > 1) toast(`Nowe odznaki: ${unlocked.length}`, 4200, 'happy');
    return { dailyPlans, achievements };
  });
  // Plan dnia jest ważniejszy od komunikatu o odznace — pokazujemy go po nim.
  if (added) toast('Plan dnia zrobiony!', 6000, 'happy');
  return added;
}

export function songKey(id: string, hands: string): string {
  return `${id}|${hands}`;
}

export function recordSong(id: string, hands: string, r: EngineResult): void {
  const key = songKey(id, hands);
  progressStore.set((p) => {
    const songs = { ...p.songs, [key]: merge(p.songs[key], r) };
    const patch = { songs, ...touchDay(p, r.seconds) };
    return afterRecord(p, patch, {
      t: Date.now(),
      kind: 'song',
      id,
      hands,
      mode: r.mode,
      accuracy: r.accuracy,
      stars: r.stars,
      seconds: r.seconds,
      bestStreak: r.bestStreak,
    });
  });
}

/** Czyści wszystkie postępy, łącznie z historią, dniami i odznakami. */
export function resetProgress(): void {
  // replace, nie set: pola opcjonalne (np. dailyPlans) też znikają, inaczej odznaki planu wróciłyby od razu
  progressStore.replace({ lessons: {}, songs: {}, practiceSeconds: 0, days: [], history: [], daySeconds: {}, achievements: {} });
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
  if (!set.has(localDate(d))) d.setDate(d.getDate() - 1);
  for (;;) {
    const key = localDate(d);
    if (!set.has(key)) break;
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/** Minuty ćwiczeń od poniedziałku do dziś (lokalne daty). */
export function weeklyMinutes(p: Progress, now: Date = new Date()): number {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const sinceMonday = (d.getDay() + 6) % 7;
  let seconds = 0;
  for (let i = 0; i <= sinceMonday; i++) {
    const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() - i);
    seconds += (p.daySeconds ?? {})[localDate(day)] ?? 0;
  }
  return seconds / 60;
}

export interface DayPoint {
  date: string;
  /** Polska dwuliterowa nazwa dnia: pn, wt, śr… */
  label: string;
  minutes: number;
}

/** Minuty ćwiczeń dzień po dniu, od najstarszego do dzisiejszego (do wykresu). */
export function dailySeries(days: number, p: Progress = progressStore.get(), now: Date = new Date()): DayPoint[] {
  const count = Math.max(0, Math.floor(days));
  const out: DayPoint[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const date = localDate(d);
    const seconds = (p.daySeconds ?? {})[date] ?? 0;
    out.push({ date, label: WEEKDAYS[d.getDay()], minutes: Math.round((seconds / 60) * 10) / 10 });
  }
  return out;
}

/** Tor, do którego należy lekcja (pierwszy, gdy takiej lekcji nie ma). */
export function trackOfLesson(lessonId: string): TrackDef {
  return TRACKS.find((t) => t.stages.some((s) => s.lessons.some((l) => l.id === lessonId))) ?? TRACKS[0];
}

/** Lekcje odblokowują się po kolei w obrębie toru; pierwsza lekcja każdego toru jest otwarta. */
export function isLessonUnlocked(p: Progress, lessonId: string): boolean {
  if (settingsStore.get().unlockAll) return true;
  const flat = trackOfLesson(lessonId).stages.flatMap((s) => s.lessons);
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

/** Pierwsza lekcja toru bez gwiazdki albo undefined, gdy tor jest ukończony. */
export function nextLessonInTrack(p: Progress, track: TrackDef): string | undefined {
  for (const st of track.stages) for (const l of st.lessons) if (!p.lessons[l.id]?.stars) return l.id;
  return undefined;
}

/**
 * Tor, w którym ostatnio zaliczono lekcję (≥ 1 gwiazdka). Sama próba z 0 gwiazdkami —
 * np. pierwsze otwarcie preludium Chopina — nie przestawia „Kontynuuj” na inny tor.
 * Czas zaliczenia bierzemy z historii; `Record_.last` to tylko zapas dla starych/uciętych danych.
 */
export function activeTrack(p: Progress): TrackDef {
  const lastPass = new Map<string, number>();
  for (const e of p.history ?? []) {
    if (e.kind !== 'lesson' || !e.id || (e.stars ?? 0) < 1) continue;
    lastPass.set(e.id, Math.max(lastPass.get(e.id) ?? 0, e.t));
  }

  let track = TRACKS[0];
  let last = -1;
  for (const t of TRACKS)
    for (const st of t.stages)
      for (const l of st.lessons) {
        const r = p.lessons[l.id];
        if (!r || (r.stars ?? 0) < 1) continue;
        const at = lastPass.get(l.id) ?? r.last;
        if (at > last) {
          last = at;
          track = t;
        }
      }
  return track;
}

/** „Kontynuuj”: pierwsza lekcja bez gwiazdki w ostatnio używanym torze; po ukończeniu toru — w kolejnym. */
export function nextLessonId(p: Progress): string {
  const start = TRACKS.indexOf(activeTrack(p));
  for (let k = 0; k < TRACKS.length; k++) {
    const id = nextLessonInTrack(p, TRACKS[(start + k) % TRACKS.length]);
    if (id) return id;
  }
  return STAGES[STAGES.length - 1].lessons.at(-1)!.id;
}

/* ───────── kopia zapasowa ───────── */

export const PROGRESS_BACKUP_VERSION = 1;

export interface ProgressBackup {
  app: 'pianople';
  version: number;
  exportedAt: string;
  progress: Progress;
}

export type ParseProgressResult = { ok: true; progress: Progress } | { ok: false; error: string };

/** Serializuje postępy do pliku JSON (kopia zapasowa). */
export function exportProgress(p: Progress = progressStore.get(), now: Date = new Date()): string {
  const backup: ProgressBackup = { app: 'pianople', version: PROGRESS_BACKUP_VERSION, exportedAt: now.toISOString(), progress: p };
  return JSON.stringify(backup, null, 2);
}

class InvalidBackup extends Error {}

function asObject(v: unknown, error: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new InvalidBackup(error);
  return v as Record<string, unknown>;
}

function asString(v: unknown, error: string): string {
  if (typeof v !== 'string' || v.length === 0) throw new InvalidBackup(error);
  return v;
}

function asNumber(v: unknown, error: string, min = -Infinity, max = Infinity): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max) throw new InvalidBackup(error);
  return v;
}

function asInt(v: unknown, error: string, min: number, max: number): number {
  const n = asNumber(v, error, min, max);
  if (!Number.isInteger(n)) throw new InvalidBackup(error);
  return n;
}

const DATE_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

function isDateKey(s: string): boolean {
  const m = DATE_KEY.exec(s);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}
/** Największy poprawny znacznik czasu dla `Date`. */
const MAX_TIMESTAMP = 8.64e15;

function parseRecords(v: unknown, field: string): Record<string, Record_> {
  const obj = asObject(v, `Pole „${field}” musi być obiektem.`);
  const out: Record<string, Record_> = {};
  for (const [id, raw] of Object.entries(obj)) {
    if (!id || id.length > 200) throw new InvalidBackup(`Nieprawidłowy identyfikator w polu „${field}”.`);
    const r = asObject(raw, `Wpis „${id}” w polu „${field}” jest nieprawidłowy.`);
    out[id] = {
      stars: asInt(r.stars, `Pole „${field}.${id}.stars” musi być liczbą całkowitą 0–3.`, 0, 3),
      best: asNumber(r.best, `Pole „${field}.${id}.best” musi być liczbą 0–1.`, 0, 1),
      plays: asInt(r.plays, `Pole „${field}.${id}.plays” musi być liczbą całkowitą ≥ 0.`, 0, Number.MAX_SAFE_INTEGER),
      last: asNumber(r.last, `Pole „${field}.${id}.last” musi być prawidłowym znacznikiem czasu.`, 0, MAX_TIMESTAMP),
    };
  }
  return out;
}

function parseDays(v: unknown): string[] {
  if (!Array.isArray(v)) throw new InvalidBackup('Pole „days” musi być listą.');
  return v.map((d, i) => {
    const s = asString(d, `Nieprawidłowa data w polu „days” (${i + 1}).`);
    if (!isDateKey(s)) throw new InvalidBackup(`Nieprawidłowa data „${s}” w polu „days”.`);
    return s;
  });
}

function parseHistory(v: unknown): SessionEntry[] {
  if (!Array.isArray(v)) throw new InvalidBackup('Pole „history” musi być listą.');
  return v.map((raw, i) => {
    const where = `Sesja ${i + 1}`;
    const e = asObject(raw, `${where} jest nieprawidłowa.`);
    if (e.kind !== 'lesson' && e.kind !== 'song' && e.kind !== 'practice') throw new InvalidBackup(`${where} ma nieprawidłowy typ.`);
    const entry: SessionEntry = {
      t: asNumber(e.t, `${where}: nieprawidłowy czas.`, 0, MAX_TIMESTAMP),
      kind: e.kind,
      seconds: asNumber(e.seconds, `${where}: nieprawidłowy czas trwania.`, 0),
    };
    if (e.id !== undefined) entry.id = asString(e.id, `${where}: nieprawidłowy identyfikator.`);
    if (e.hands !== undefined) entry.hands = asString(e.hands, `${where}: nieprawidłowy wybór rąk.`);
    if (e.mode !== undefined) {
      if (e.mode !== 'wait' && e.mode !== 'tempo') throw new InvalidBackup(`${where}: nieprawidłowy tryb.`);
      entry.mode = e.mode;
    }
    if (e.accuracy !== undefined) entry.accuracy = asNumber(e.accuracy, `${where}: nieprawidłowa dokładność.`, 0, 1);
    if (e.stars !== undefined) entry.stars = asInt(e.stars, `${where}: nieprawidłowa liczba gwiazdek.`, 0, 3);
    if (e.bestStreak !== undefined) entry.bestStreak = asInt(e.bestStreak, `${where}: nieprawidłowa seria.`, 0, Number.MAX_SAFE_INTEGER);
    return entry;
  });
}

function parseDaySeconds(v: unknown): Record<string, number> {
  const obj = asObject(v, 'Pole „daySeconds” musi być obiektem.');
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!isDateKey(key)) throw new InvalidBackup(`Nieprawidłowa data „${key}” w polu „daySeconds”.`);
    out[key] = asNumber(value, `Nieprawidłowa liczba sekund dla „${key}”.`, 0);
  }
  return out;
}

function parseAchievements(v: unknown): Record<string, number> {
  const obj = asObject(v, 'Pole „achievements” musi być obiektem.');
  const out: Record<string, number> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (!key || key.length > 100) throw new InvalidBackup('Nieprawidłowy identyfikator odznaki.');
    out[key] = asNumber(value, `Nieprawidłowy czas odblokowania odznaki „${key}”.`, 0, MAX_TIMESTAMP);
  }
  return out;
}

function parseDailyPlans(v: unknown): string[] {
  if (!Array.isArray(v)) throw new InvalidBackup('Pole „dailyPlans” musi być listą.');
  if (v.length > DAYS_LIMIT) throw new InvalidBackup(`Pole „dailyPlans” może mieć najwyżej ${DAYS_LIMIT} dat.`);
  return v.map((d, i) => {
    const s = asString(d, `Nieprawidłowa data w polu „dailyPlans” (${i + 1}).`);
    if (!isDateKey(s)) throw new InvalidBackup(`Nieprawidłowa data „${s}” w polu „dailyPlans”.`);
    return s;
  });
}

/** Ścisła walidacja pliku kopii zapasowej. Zwraca gotowy do zapisania obiekt postępów. */
export function parseProgressBackup(json: string): ParseProgressResult {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { ok: false, error: 'Plik nie jest poprawnym JSON-em.' };
  }
  try {
    const root = asObject(raw, 'Kopia zapasowa musi być obiektem.');
    if (root.app !== 'pianople') throw new InvalidBackup('To nie jest kopia zapasowa Pianople.');
    if (root.version !== PROGRESS_BACKUP_VERSION) throw new InvalidBackup('Nieobsługiwana wersja kopii zapasowej.');
    if (typeof root.exportedAt !== 'string' || !Number.isFinite(Date.parse(root.exportedAt))) throw new InvalidBackup('Brak prawidłowej daty eksportu.');
    const p = asObject(root.progress, 'Kopia zapasowa nie zawiera postępów.');
    return {
      ok: true,
      progress: {
        lessons: parseRecords(p.lessons, 'lessons'),
        songs: parseRecords(p.songs, 'songs'),
        practiceSeconds: asNumber(p.practiceSeconds, 'Pole „practiceSeconds” musi być liczbą ≥ 0.', 0),
        days: parseDays(p.days),
        history: parseHistory(p.history),
        daySeconds: parseDaySeconds(p.daySeconds),
        achievements: parseAchievements(p.achievements),
        ...(p.dailyPlans !== undefined ? { dailyPlans: parseDailyPlans(p.dailyPlans) } : {}),
      },
    };
  } catch (e) {
    return { ok: false, error: e instanceof InvalidBackup ? e.message : 'Nieprawidłowy format kopii zapasowej.' };
  }
}

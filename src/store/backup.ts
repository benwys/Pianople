import { userSongsStore } from '../data/userSongs';
import { TECH_KINDS } from '../music/gen/technique';
import { parseSong } from '../music/song';
import type { SongDef } from '../music/types';
import { plural } from '../ui/format';
import { parseProgressBackup, progressStore } from './progress';
import { DEFAULT_SETTINGS, settingsStore, type Settings } from './settings';

/** Pamięć przeglądarki — wstrzykiwana w testach, domyślnie `localStorage`. */
export interface BackupStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}


export type BackupPart = 'progress' | 'songs' | 'games' | 'settings' | 'calibration';

export interface PartSummary {
  part: BackupPart;
  label: string;
  detail: string;
  defaultOn: boolean;
}

export type ParsedBackup =
  | {
      ok: true;
      version: 1 | 2;
      exportedAt: number | null;
      stores: Record<string, unknown>;
      parts: PartSummary[];
      skippedSongs: number;
    }
  | { ok: false; error: string };

export const BACKUP_VERSION = 2;
export const BACKUP_NOTICE_KEY = 'pianople.backup.notice';

const PROGRESS_KEY = 'pianople.progress.v1';
const DAILY_KEY = 'pianople.daily.v1';
const USERSONGS_KEY = 'pianople.usersongs.v1';
const PRACTICE_KEY = 'pianople.practice.v1';
const PLANS_KEY = 'pianople.plans.v1';
const SETTINGS_KEY = 'pianople.settings.v1';

/** Kalibracja jest częścią ustawień — przy imporcie podmienia tylko te trzy pola. */
const CALIBRATION_FIELDS = ['a4', 'sensitivity', 'latencyMs'] as const;

/**
 * Rejestr części kopii: etykiety, klucze w pamięci i domyślny wybór przy imporcie.
 * Plan dnia (`pianople.daily.v1`) nie jest w kopii: wynika z postępów i po imporcie układa się od nowa.
 */
export const BACKUP_PARTS: readonly { part: BackupPart; label: string; keys: readonly string[]; defaultOn: boolean }[] = [
  { part: 'progress', label: 'Postępy i odznaki', keys: [PROGRESS_KEY], defaultOn: true },
  { part: 'songs', label: 'Moje utwory', keys: [USERSONGS_KEY, PRACTICE_KEY, PLANS_KEY], defaultOn: true },
  {
    part: 'games',
    label: 'Gry i ćwiczenia',
    keys: ['pianople.notequiz.v1', 'pianople.ear.v1', 'pianople.drills.v1', 'pianople.technique.v1', 'pianople.sight.v1'],
    defaultOn: true,
  },
  { part: 'settings', label: 'Ustawienia', keys: [SETTINGS_KEY], defaultOn: true },
  { part: 'calibration', label: 'Kalibracja mikrofonu', keys: [SETTINGS_KEY], defaultOn: false },
];

/**
 * Kształt sklepu przenoszonego z kopii bez osobnych reguł. Zły wpis mapy wypada, zły typ pola rekordu odrzuca rekord,
 * a w sklepie (`partial`) zostawia pole domyślne — uszkodzony albo ręcznie zmieniony plik nie może wywrócić aplikacji
 * po przeładowaniu.
 */
type Shape =
  | 'string'
  | 'number'
  | 'boolean'
  | { readonly oneOf: readonly string[] }
  | { readonly mapOf: Shape }
  | { readonly fields: Readonly<Record<string, Shape>>; readonly partial?: boolean };

const BEST_RECORD: Shape = { fields: { best: 'number', stars: 'number', plays: 'number', last: 'number' } };

const STORE_SHAPES: Readonly<Record<string, Shape>> = {
  [PRACTICE_KEY]: { fields: { songs: { mapOf: { fields: { from: 'number', to: 'number', loop: 'boolean', accel: 'boolean' } } } }, partial: true },
  [PLANS_KEY]: { fields: { songs: { mapOf: { mapOf: BEST_RECORD } } }, partial: true },
  'pianople.notequiz.v1': {
    fields: {
      weights: { mapOf: { mapOf: 'number' } },
      best: { mapOf: { fields: { score: 'number', plays: 'number', last: 'number' } } },
      lastSource: 'string',
    },
    partial: true,
  },
  'pianople.ear.v1': { fields: { best: { mapOf: 'number' }, plays: { mapOf: 'number' } }, partial: true },
  'pianople.drills.v1': {
    fields: { tech: { mapOf: BEST_RECORD }, levels: { mapOf: { fields: { plays: 'number', sum: 'number', best: 'number', seed: 'number' } } } },
    partial: true,
  },
  'pianople.technique.v1': { fields: { kind: { oneOf: TECH_KINDS.map((k) => k.id) }, key: 'string', hands: 'string' }, partial: true },
  'pianople.sight.v1': { fields: { mode: { oneOf: ['a-vista', 'rytm'] }, level: 'number' }, partial: true },
};

const BAD = Symbol('bad');

function sanitize(v: unknown, shape: Shape): unknown {
  if (shape === 'number') return isNumber(v) ? v : BAD;
  if (shape === 'string' || shape === 'boolean') return typeof v === shape ? v : BAD;
  if ('oneOf' in shape) return typeof v === 'string' && shape.oneOf.includes(v) ? v : BAD;
  if (!isPlainObject(v)) return BAD;
  const out: Record<string, unknown> = {};
  if ('mapOf' in shape) {
    for (const [key, value] of Object.entries(v)) {
      const clean = sanitize(value, shape.mapOf);
      if (clean !== BAD) out[key] = clean;
    }
    return out;
  }
  for (const [key, field] of Object.entries(shape.fields)) {
    const clean = key in v ? sanitize(v[key], field) : BAD;
    if (clean !== BAD) out[key] = clean;
    else if (!shape.partial) return BAD;
  }
  return out;
}

const GAME_DETAILS: Record<string, string> = {
  'pianople.notequiz.v1': 'czytanie nut',
  'pianople.ear.v1': 'słuch',
  'pianople.drills.v1': 'ćwiczenia',
  'pianople.technique.v1': 'technika',
  'pianople.sight.v1': 'a vista',
};

function resolveStorage(storage?: BackupStorage): BackupStorage {
  if (storage) return storage;
  const ls = (globalThis as { localStorage?: BackupStorage }).localStorage;
  if (!ls) throw new Error('Brak pamięci przeglądarki.');
  return ls;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

/** Surowy stan sklepu z pamięci przeglądarki; brak i niepoprawny JSON dają `undefined`. */
function readStore(storage: BackupStorage, key: string): unknown {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return undefined;
  }
  if (raw === null) return undefined;
  try {
    const value: unknown = JSON.parse(raw);
    return isPlainObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

/** Serializuje pełną kopię (format 2). Sklepy z pamięci w kodzie mają pierwszeństwo nad localStorage. */
export function exportBackup(opts: { storage?: BackupStorage; now?: Date } = {}): string {
  const storage = resolveStorage(opts.storage);
  const now = opts.now ?? new Date();
  const stores: Record<string, unknown> = {};
  const done = new Set<string>();

  for (const def of BACKUP_PARTS) {
    if (def.part === 'calibration') continue; // te same pola co ustawienia — eksportujemy je raz
    for (const key of def.keys) {
      if (done.has(key)) continue;
      done.add(key);
      if (key === PROGRESS_KEY) stores[key] = progressStore.get();
      else if (key === USERSONGS_KEY) stores[key] = userSongsStore.get();
      else if (key === SETTINGS_KEY) stores[key] = settingsStore.get();
      else {
        const value = readStore(storage, key);
        if (value !== undefined) stores[key] = value;
      }
    }
  }

  return JSON.stringify({ app: 'pianople', version: BACKUP_VERSION, exportedAt: now.toISOString(), stores }, null, 2);
}

/** Kształt utworu użytkownika; samo parsowanie nut sprawdzamy osobno, bo może się wywrócić. */
function asPlayableSong(v: unknown): SongDef | null {
  if (!isPlainObject(v)) return null;
  if (!isNonEmptyString(v.id) || !v.id.startsWith('user-')) return null;
  if (!isNonEmptyString(v.title) || !isNonEmptyString(v.composer) || !isNonEmptyString(v.keyName)) return null;
  if (!isNumber(v.level) || !Number.isInteger(v.level) || v.level < 1 || v.level > 5) return null;
  if (!isNonEmptyString(v.category)) return null;
  if (!isNumber(v.bpm) || v.bpm <= 0) return null;
  if (!Array.isArray(v.timeSig) || v.timeSig.length !== 2 || !v.timeSig.every((n) => isNumber(n) && n > 0)) return null;
  if (!isNumber(v.keySig)) return null;
  for (const hand of ['R', 'L'] as const) {
    const src = v[hand];
    if (src === undefined) continue;
    if (typeof src === 'string') continue;
    if (Array.isArray(src) && src.every((s) => typeof s === 'string')) continue;
    return null;
  }
  const def = v as unknown as SongDef;
  try {
    return parseSong(def).errors.length === 0 ? def : null;
  } catch {
    return null;
  }
}

function countEntries(v: unknown): number {
  return isPlainObject(v) ? Object.keys(v).length : 0;
}

function detailProgress(progress: unknown): string {
  const p = isPlainObject(progress) ? progress : {};
  const lessons = countEntries(p.lessons);
  const songs = countEntries(p.songs);
  const achievements = countEntries(p.achievements);
  return `${lessons} ${plural(lessons, 'lekcja', 'lekcje', 'lekcji')}, ${songs} ${plural(songs, 'utwór', 'utwory', 'utworów')}, ${achievements} ${plural(
    achievements,
    'odznaka',
    'odznaki',
    'odznak',
  )}`;
}

function detailSongs(store: unknown, skipped: number): string {
  const songs = isPlainObject(store) && Array.isArray(store.songs) ? store.songs.length : 0;
  let text = `${songs} ${plural(songs, 'utwór', 'utwory', 'utworów')}`;
  if (skipped > 0) text += ` (${skipped} ${plural(skipped, 'pominięty', 'pominięte', 'pominiętych')} — błędny zapis)`;
  return text;
}

function detailGames(stores: Record<string, unknown>): string {
  const labels: string[] = [];
  for (const [key, label] of Object.entries(GAME_DETAILS)) if (key in stores) labels.push(label);
  return labels.join(', ');
}

function detailCalibration(settings: Record<string, unknown>): string {
  const bits: string[] = [];
  if (isNumber(settings.sensitivity)) bits.push(`czułość ${Math.round(settings.sensitivity * 100)}`);
  if (isNumber(settings.latencyMs)) bits.push(`opóźnienie ${Math.round(settings.latencyMs)} ms`);
  if (isNumber(settings.a4)) bits.push(`A4 ${Math.round(settings.a4)} Hz`);
  return bits.join(', ');
}

function summary(part: BackupPart, detail: string): PartSummary {
  const def = BACKUP_PARTS.find((p) => p.part === part)!;
  return { part, label: def.label, detail, defaultOn: def.defaultOn };
}

/** Czyta kopię w wersji 1 albo 2; zwraca tylko znane sklepy i podsumowanie części do wyboru. */
export function parseBackup(text: string): ParsedBackup {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Plik nie jest poprawnym JSON-em.' };
  }
  if (!isPlainObject(raw)) return { ok: false, error: 'Kopia zapasowa musi być obiektem.' };
  if (raw.app !== 'pianople') return { ok: false, error: 'To nie jest kopia zapasowa Pianople.' };
  if (raw.version === 1) {
    const res = parseProgressBackup(text);
    if (!res.ok) return res;
    const exportedAt = typeof raw.exportedAt === 'string' ? Date.parse(raw.exportedAt) : NaN;
    return {
      ok: true,
      version: 1,
      exportedAt: Number.isFinite(exportedAt) ? exportedAt : null,
      stores: { [PROGRESS_KEY]: res.progress },
      parts: [summary('progress', detailProgress(res.progress))],
      skippedSongs: 0,
    };
  }
  if (raw.version !== BACKUP_VERSION) return { ok: false, error: 'Nieobsługiwana wersja kopii zapasowej.' };
  if (typeof raw.exportedAt !== 'string' || !Number.isFinite(Date.parse(raw.exportedAt))) {
    return { ok: false, error: 'Brak prawidłowej daty eksportu.' };
  }
  if (!isPlainObject(raw.stores)) return { ok: false, error: 'Kopia zapasowa nie zawiera danych.' };

  const inStores = raw.stores;
  const stores: Record<string, unknown> = {};
  let skippedSongs = 0;

  if (inStores[PROGRESS_KEY] !== undefined) {
    // Te same reguły co dla wersji 1 — budujemy z postępów plik w starym formacie.
    const legacy = JSON.stringify({
      app: 'pianople',
      version: 1,
      exportedAt: raw.exportedAt,
      progress: inStores[PROGRESS_KEY],
    });
    const res = parseProgressBackup(legacy);
    if (!res.ok) return res;
    stores[PROGRESS_KEY] = res.progress;
  }

  if (inStores[USERSONGS_KEY] !== undefined) {
    const rawSongs = inStores[USERSONGS_KEY];
    if (isPlainObject(rawSongs) && Array.isArray(rawSongs.songs)) {
      const songs: SongDef[] = [];
      for (const rawSong of rawSongs.songs) {
        const song = asPlayableSong(rawSong);
        if (song) songs.push(song);
        else skippedSongs++;
      }
      stores[USERSONGS_KEY] = { ...rawSongs, songs };
    }
  }

  for (const [key, shape] of Object.entries(STORE_SHAPES)) {
    if (inStores[key] === undefined) continue;
    const clean = sanitize(inStores[key], shape);
    if (clean !== BAD) stores[key] = clean;
  }

  const settings = inStores[SETTINGS_KEY];
  if (isPlainObject(settings)) stores[SETTINGS_KEY] = settings;

  const parts: PartSummary[] = [];
  if (PROGRESS_KEY in stores) parts.push(summary('progress', detailProgress(stores[PROGRESS_KEY])));
  if ([USERSONGS_KEY, PRACTICE_KEY, PLANS_KEY].some((key) => key in stores)) {
    parts.push(summary('songs', detailSongs(stores[USERSONGS_KEY], skippedSongs)));
  }
  if (Object.keys(GAME_DETAILS).some((key) => key in stores)) parts.push(summary('games', detailGames(stores)));
  if (SETTINGS_KEY in stores) {
    parts.push(summary('settings', 'widok, nazwy dźwięków, cel dnia'));
    const settingsDetail = detailCalibration(stores[SETTINGS_KEY] as Record<string, unknown>);
    if (settingsDetail) parts.push(summary('calibration', settingsDetail));
  }

  const exportedAt = Date.parse(raw.exportedAt);
  return { ok: true, version: 2, exportedAt: Number.isFinite(exportedAt) ? exportedAt : null, stores, parts, skippedSongs };
}

/**
 * Zapisuje wybrane części do pamięci przeglądarki — wszystkie albo żadną: gdy zapis się nie uda (brak miejsca),
 * przywraca poprzednie wartości i rzuca błąd dalej. Strona przeładowuje się dopiero u wywołującego.
 */
export function applyBackup(parsed: ParsedBackup, parts: Set<BackupPart>, storage?: BackupStorage): void {
  if (!parsed.ok) return;
  const target = resolveStorage(storage);
  const writes = new Map<string, string>();
  for (const part of ['progress', 'songs', 'games'] as const) {
    if (!parts.has(part)) continue;
    const def = BACKUP_PARTS.find((p) => p.part === part)!;
    for (const key of def.keys) if (key in parsed.stores) writes.set(key, JSON.stringify(parsed.stores[key]));
  }
  // plan dnia wybrany na podstawie starych postępów układa się od nowa z wczytanych
  if (writes.has(PROGRESS_KEY)) writes.set(DAILY_KEY, '{}');
  const settings = importedSettings(parsed.stores[SETTINGS_KEY], parts);
  if (settings) writes.set(SETTINGS_KEY, JSON.stringify(settings));

  const before = new Map<string, string | null>();
  try {
    for (const [key, value] of writes) {
      before.set(key, target.getItem(key));
      target.setItem(key, value);
    }
  } catch (e) {
    for (const [key, value] of before) {
      try {
        if (value === null) target.removeItem?.(key);
        else target.setItem(key, value);
      } catch {
        // przywracamy, co się da — mniejsze wartości zwykle się mieszczą
      }
    }
    throw e;
  }
}

/** Ustawienia po imporcie wybranych części albo `null`, gdy żadna ich nie dotyczy. */
function importedSettings(rawSettings: unknown, parts: Set<BackupPart>): Settings | null {
  if (!isPlainObject(rawSettings) || (!parts.has('settings') && !parts.has('calibration'))) return null;

  const current = settingsStore.get();
  let merged: Settings = { ...current };
  if (parts.has('settings')) {
    // tylko znane pola o tym samym typie co domyślne — plik z innej wersji albo ręcznie zmieniony nie zepsuje ustawień;
    // data kopii zostaje tutejsza (inaczej „Ostatnia kopia” pokazałaby kopię z innego urządzenia)
    const known: Partial<Settings> = {};
    for (const [key, value] of Object.entries(rawSettings)) {
      const base = (DEFAULT_SETTINGS as unknown as Record<string, unknown>)[key];
      if (key === 'lastBackupAt' || base === undefined || typeof value !== typeof base) continue;
      (known as Record<string, unknown>)[key] = value;
    }
    merged = { ...current, ...known, onboarded: current.onboarded };
    if (current.seenVersion === undefined) delete merged.seenVersion;
    else merged.seenVersion = current.seenVersion;
    // Bez wybranej kalibracji zostaje obecna — nawet gdy plik ma inne albo błędne wartości.
    for (const field of CALIBRATION_FIELDS) merged[field] = current[field];
  }
  if (parts.has('calibration')) {
    for (const field of CALIBRATION_FIELDS) {
      const value = rawSettings[field];
      if (isNumber(value)) merged[field] = value;
    }
  }
  return merged;
}

/** Komunikat po imporcie — przeładowanie strony go nie gubi. */
export function rememberBackupNotice(text: string): void {
  try {
    (globalThis as { sessionStorage?: BackupStorage }).sessionStorage?.setItem(BACKUP_NOTICE_KEY, text);
  } catch {
    // brak sesji (tryb prywatny) — komunikat po prostu się nie pokaże
  }
}

export function consumeBackupNotice(): string | null {
  try {
    const session = (globalThis as { sessionStorage?: BackupStorage }).sessionStorage;
    if (!session) return null;
    const text = session.getItem(BACKUP_NOTICE_KEY);
    if (text !== null) session.removeItem?.(BACKUP_NOTICE_KEY);
    return text;
  } catch {
    return null;
  }
}

const pad2 = (n: number) => String(n).padStart(2, '0');

/** „Ostatnia kopia: dziś / wczoraj / 3 dni temu / 21.10.2026” albo zachęta, gdy kopii nie ma. */
export function lastBackupLabel(lastBackupAt: number | undefined, now: Date = new Date()): string {
  if (lastBackupAt === undefined || !Number.isFinite(lastBackupAt)) return 'Nie masz jeszcze kopii';
  const then = new Date(lastBackupAt);
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOfDay(now) - startOfDay(then)) / 86_400_000);
  if (days <= 0) return 'Ostatnia kopia: dziś';
  if (days === 1) return 'Ostatnia kopia: wczoraj';
  if (days < 7) return `Ostatnia kopia: ${days} dni temu`;
  return `Ostatnia kopia: ${pad2(then.getDate())}.${pad2(then.getMonth() + 1)}.${then.getFullYear()}`;
}

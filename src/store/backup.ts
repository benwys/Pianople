import { userSongsSchema, userSongsStore } from '../data/userSongs';
import { earTrainingSchema } from '../games/earTrainingStore';
import { noteQuizSchema } from '../games/noteQuizStore';
import { TECH_KINDS } from '../music/gen/technique';
import { parseSong } from '../music/song';
import type { SongDef } from '../music/types';
import { plural } from '../ui/format';
import { dailySchema } from './daily';
import { drillsSchema } from './drills';
import { plansSchema } from './plans';
import { practiceSchema } from './practice';
import { libraryPrefsSchema, sightChoiceSchema, techniqueChoiceSchema } from './prefs';
import { parseProgressBackup, progressSchema, progressStore } from './progress';
import { BACKUP_PARTS, storeSchemaFor, type BackupPart } from './registry';
import {
  isPlainObject,
  migrateValue,
  readVersion,
  stamp,
  type KeyValueStorage,
  type LoadStatus,
} from './schema';
import { DEFAULT_SETTINGS, settingsSchema, settingsStore, type Settings } from './settings';

export type { BackupPart };
export { BACKUP_PARTS };

/** Pamięć przeglądarki — wstrzykiwana w testach, domyślnie `localStorage`. */
export type BackupStorage = KeyValueStorage;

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

const PROGRESS_KEY = progressSchema.key;
const DAILY_KEY = dailySchema.key;
const USERSONGS_KEY = userSongsSchema.key;
const PRACTICE_KEY = practiceSchema.key;
const PLANS_KEY = plansSchema.key;
const LIBRARY_KEY = libraryPrefsSchema.key;
const SETTINGS_KEY = settingsSchema.key;
const NOTEQUIZ_KEY = noteQuizSchema.key;
const EAR_KEY = earTrainingSchema.key;
const DRILLS_KEY = drillsSchema.key;
const TECHNIQUE_KEY = techniqueChoiceSchema.key;
const SIGHT_KEY = sightChoiceSchema.key;

/** Kalibracja jest częścią ustawień — przy imporcie podmienia tylko te trzy pola. */
const CALIBRATION_FIELDS = ['a4', 'sensitivity', 'latencyMs'] as const;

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
  [NOTEQUIZ_KEY]: {
    fields: {
      weights: { mapOf: { mapOf: 'number' } },
      best: { mapOf: { fields: { score: 'number', plays: 'number', last: 'number' } } },
      lastSource: 'string',
    },
    partial: true,
  },
  [EAR_KEY]: { fields: { best: { mapOf: 'number' }, plays: { mapOf: 'number' } }, partial: true },
  [DRILLS_KEY]: {
    fields: { tech: { mapOf: BEST_RECORD }, levels: { mapOf: { fields: { plays: 'number', sum: 'number', best: 'number', seed: 'number' } } } },
    partial: true,
  },
  [TECHNIQUE_KEY]: { fields: { kind: { oneOf: TECH_KINDS.map((k) => k.id) }, key: 'string', hands: 'string' }, partial: true },
  [SIGHT_KEY]: { fields: { mode: { oneOf: ['a-vista', 'rytm'] }, level: 'number' }, partial: true },
  [LIBRARY_KEY]: {
    fields: { view: { oneOf: ['list', 'grid'] }, sort: { oneOf: ['difficulty', 'title', 'composer', 'recent'] } },
    partial: true,
  },
};

/** Klucze sklepów z ogólnym walidatorem kształtu — test rejestru pilnuje pokrycia wszystkich części kopii. */
export const SHAPED_STORE_KEYS: ReadonlySet<string> = new Set(Object.keys(STORE_SHAPES));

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
  [NOTEQUIZ_KEY]: 'czytanie nut',
  [EAR_KEY]: 'słuch',
  [DRILLS_KEY]: 'ćwiczenia',
  [TECHNIQUE_KEY]: 'technika',
  [SIGHT_KEY]: 'a vista',
};

function resolveStorage(storage?: BackupStorage): BackupStorage {
  if (storage) return storage;
  const ls = (globalThis as { localStorage?: BackupStorage }).localStorage;
  if (!ls) throw new Error('Brak pamięci przeglądarki.');
  return ls;
}

function isNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.length > 0;
}

/** Surowy stan sklepu z pamięci przeglądarki; brak i niepoprawny JSON dają `undefined`. */
function readStore(storage: BackupStorage, key: string): Record<string, unknown> | undefined {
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
  const problems: { key: string; status: LoadStatus }[] = [];
  const done = new Set<string>();

  const noteHealth = (key: string, health: { status: LoadStatus; blocked: boolean }): boolean => {
    if (health.status === 'blocked' || health.status === 'repaired') problems.push({ key, status: health.status });
    return health.blocked;
  };

  for (const def of BACKUP_PARTS) {
    if (def.part === 'calibration') continue; // te same pola co ustawienia — eksportujemy je raz
    for (const key of def.keys) {
      if (done.has(key)) continue;
      done.add(key);
      if (key === PROGRESS_KEY) {
        if (noteHealth(key, progressStore.health)) continue;
        stores[key] = stamp(progressStore.get(), progressSchema.version);
      } else if (key === USERSONGS_KEY) {
        if (noteHealth(key, userSongsStore.health)) continue;
        stores[key] = stamp(userSongsStore.get(), userSongsSchema.version);
      } else if (key === SETTINGS_KEY) {
        if (noteHealth(key, settingsStore.health)) continue;
        stores[key] = stamp(settingsStore.get(), settingsSchema.version);
      } else {
        const value = readStore(storage, key);
        if (value === undefined) continue;
        const meta = storeSchemaFor(key);
        const version = readVersion(value);
        if (meta && version > meta.version) {
          // Nowszy kształt niż zna ta wersja aplikacji — nie kopiujemy danych, których nie rozumiemy.
          problems.push({ key, status: 'blocked' });
          continue;
        }
        stores[key] = stamp(value, version);
      }
    }
  }

  const file: Record<string, unknown> = { app: 'pianople', version: BACKUP_VERSION, exportedAt: now.toISOString(), stores };
  if (problems.length > 0) file.problems = problems;
  return JSON.stringify(file, null, 2);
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

/**
 * Migruje payload sklepu do bieżącego kształtu, zanim zobaczą go walidatory (`sanitize`, `parseProgressBackup`).
 * `$v` z pliku jest zdejmowane — zapis przy imporcie i tak stempluje bieżącą wersję.
 */
function preparePayload(key: string, value: unknown): { ok: true; value: unknown } | { ok: false; error: string } {
  if (!isPlainObject(value)) return { ok: true, value };
  const meta = storeSchemaFor(key);
  if (!meta) return { ok: true, value };
  if (readVersion(value) > meta.version) return { ok: false, error: 'Kopia z nowszej wersji aplikacji.' };
  const migrated = migrateValue(meta, value);
  if (!migrated.ok) return { ok: false, error: `Nie mogę wczytać kopii: ${migrated.error}` };
  return { ok: true, value: migrated.value };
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
    // Plik v1 ma pojedyncze `progress` bez `$v` — traktujemy je jako wersję 1 i migrujemy przed walidacją.
    const prepared = preparePayload(PROGRESS_KEY, raw.progress);
    if (!prepared.ok) return prepared;
    const legacy = JSON.stringify({ app: 'pianople', version: 1, exportedAt: raw.exportedAt, progress: prepared.value });
    const res = parseProgressBackup(legacy);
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
    const prepared = preparePayload(PROGRESS_KEY, inStores[PROGRESS_KEY]);
    if (!prepared.ok) return prepared;
    const legacy = JSON.stringify({
      app: 'pianople',
      version: 1,
      exportedAt: raw.exportedAt,
      progress: prepared.value,
    });
    const res = parseProgressBackup(legacy);
    if (!res.ok) return res;
    stores[PROGRESS_KEY] = res.progress;
  }

  if (inStores[USERSONGS_KEY] !== undefined) {
    const prepared = preparePayload(USERSONGS_KEY, inStores[USERSONGS_KEY]);
    if (!prepared.ok) return prepared;
    const rawSongs = prepared.value;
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
    const prepared = preparePayload(key, inStores[key]);
    if (!prepared.ok) return prepared;
    const clean = sanitize(prepared.value, shape);
    if (clean !== BAD) stores[key] = clean;
  }

  if (inStores[SETTINGS_KEY] !== undefined) {
    const prepared = preparePayload(SETTINGS_KEY, inStores[SETTINGS_KEY]);
    if (!prepared.ok) return prepared;
    if (isPlainObject(prepared.value)) stores[SETTINGS_KEY] = prepared.value;
  }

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

  const encode = (key: string, value: unknown): string | null => {
    const meta = storeSchemaFor(key);
    return meta && isPlainObject(value) ? JSON.stringify(stamp(value, meta.version)) : null;
  };

  for (const part of ['progress', 'songs', 'games'] as const) {
    if (!parts.has(part)) continue;
    const def = BACKUP_PARTS.find((p) => p.part === part)!;
    for (const key of def.keys) {
      if (!(key in parsed.stores)) continue;
      const encoded = encode(key, parsed.stores[key]);
      if (encoded) writes.set(key, encoded);
    }
  }
  // plan dnia wybrany na podstawie starych postępów układa się od nowa z wczytanych
  if (writes.has(PROGRESS_KEY)) writes.set(DAILY_KEY, JSON.stringify(stamp({}, dailySchema.version)));
  const settings = importedSettings(parsed.stores[SETTINGS_KEY], parts);
  if (settings) writes.set(SETTINGS_KEY, JSON.stringify(stamp(settings, settingsSchema.version)));

  // Część „Ustawienia” obejmuje też drobne preferencje (np. widok biblioteki) — każda ze swoim `$v`.
  if (parts.has('settings')) {
    const def = BACKUP_PARTS.find((p) => p.part === 'settings')!;
    for (const key of def.keys) {
      if (key === SETTINGS_KEY) continue;
      const encoded = encode(key, parsed.stores[key]);
      if (encoded) writes.set(key, encoded);
    }
  }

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

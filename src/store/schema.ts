/**
 * Wersja schematu sklepu i migracje: `$v` w zapisanych danych, stałe klucze `pianople.<nazwa>.v1`.
 * Klucz nigdy nie dostaje numeru wersji schematu — sufiks `.v1` jest częścią nazwy sklepu.
 */

export const SCHEMA_FIELD = '$v';

/** Kopia surowych danych sprzed migracji/naprawy; nigdy nie trafia do kopii zapasowej. */
export const RESCUE_SUFFIX = '.rescue';

/** Pamięć przeglądarki — wstrzykiwana w testach, domyślnie `localStorage`. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/** Jedno przejście między wersjami schematu. Czysta funkcja: ten sam JSON → ten sam wynik. */
export interface Migration {
  /** Dane z tej wersji przechodzą na `from + 1`. */
  readonly from: number;
  /** Po polsku — do testów i komunikatów diagnostycznych. */
  readonly note: string;
  readonly run: (old: Record<string, unknown>) => Record<string, unknown>;
}

export interface StoreMeta {
  readonly key: string;
  /** 1 = kształt z 0.2.0 (dane bez `$v`). */
  readonly version: number;
  readonly migrations?: readonly Migration[];
}

export interface StoreSchema<T extends object> extends StoreMeta {
  readonly initial: T;
  /** Niezmienniki, których nie widzi scalanie z `initial` (np. opcjonalne pola). */
  readonly check?: (value: unknown) => value is T;
}

export type LoadStatus = 'new' | 'ok' | 'migrated' | 'repaired' | 'blocked';

export type StoreProblem =
  | { kind: 'unreadable'; key: string; detail: string; rescued: boolean }
  | { kind: 'migration-failed'; key: string; from: number; to: number; detail: string; rescued: boolean }
  | { kind: 'repaired'; key: string; fields: readonly string[] }
  | { kind: 'newer-schema'; key: string; stored: number; current: number }
  | { kind: 'rescue-failed'; key: string; detail: string };

export interface LoadedStore<T extends object> {
  data: T;
  status: LoadStatus;
  storedVersion?: number;
  /** true — nie wolno nic zapisywać pod `key` (nowsza wersja albo brak miejsca na ratunek). */
  writeBlocked: boolean;
  /** true — `data` powstało z migracji/naprawy i trzeba je od razu zapisać. */
  needsWrite: boolean;
}

const problemListeners = new Set<(problem: StoreProblem) => void>();
const pendingProblems: StoreProblem[] = [];

function safeCall(fn: () => void): void {
  try {
    fn();
  } catch (e) {
    // Błąd jednego subskrybenta nie może przerwać pozostałych ani wywrócić startu aplikacji.
    console.error('Błąd subskrybenta sklepu:', e);
  }
}

/** Zdarzenia z importu modułów trafiają do kolejki — nowy subskrybent dostaje je przy rejestracji. */
function reportProblem(problem: StoreProblem): void {
  if (problemListeners.size === 0) {
    pendingProblems.push(problem);
    return;
  }
  for (const listener of problemListeners) safeCall(() => listener(problem));
}

export function onStoreProblem(listener: (problem: StoreProblem) => void): () => void {
  problemListeners.add(listener);
  for (const problem of pendingProblems.splice(0)) safeCall(() => listener(problem));
  return () => problemListeners.delete(listener);
}

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function resolveStorage(): KeyValueStorage | undefined {
  try {
    return (globalThis as unknown as { localStorage?: KeyValueStorage }).localStorage ?? undefined;
  } catch {
    return undefined;
  }
}

/** Brak `$v`, wartość niecałkowita lub mniejsza od 1 znaczą kształt z 0.2.0, czyli wersję 1. */
export function readVersion(value: unknown): number {
  if (!isPlainObject(value)) return 1;
  const version = value[SCHEMA_FIELD];
  return typeof version === 'number' && Number.isInteger(version) && version >= 1 ? version : 1;
}

export function stamp<T extends object>(value: T, version: number): Record<string, unknown> {
  return { ...value, [SCHEMA_FIELD]: version };
}

/** Zdejmuje `$v`, żeby wersja nie mieszała się z polami stanu w pamięci. */
function withoutVersion(value: Record<string, unknown>): Record<string, unknown> {
  if (!(SCHEMA_FIELD in value)) return { ...value };
  const { [SCHEMA_FIELD]: _version, ...rest } = value;
  return rest;
}

/**
 * Przepuszcza wartość przez kolejne migracje od zapisanej wersji do bieżącej.
 * Nie rzuca — brak ogniwa albo wyjątek migracji zwraca jako `ok: false`.
 */
export function migrateValue(
  meta: StoreMeta,
  value: Record<string, unknown>,
): { ok: true; value: Record<string, unknown>; from: number } | { ok: false; error: string; from: number } {
  const from = readVersion(value);
  if (from > meta.version) return { ok: false, error: `Dane z nowszej wersji schematu (${from} > ${meta.version}).`, from };

  let current = withoutVersion(value);
  for (let version = from; version < meta.version; version++) {
    const migration = meta.migrations?.find((m) => m.from === version);
    if (!migration) return { ok: false, error: `Brak migracji ${version} → ${version + 1}.`, from };
    try {
      const next = migration.run(current);
      if (!isPlainObject(next)) {
        return { ok: false, error: `Migracja ${version} → ${version + 1} zwróciła nie-obiekt.`, from };
      }
      current = withoutVersion(next);
    } catch (e) {
      const detail = e instanceof Error ? e.message : String(e);
      return { ok: false, error: `Migracja ${version} → ${version + 1} nie powiodła się: ${detail}`, from };
    }
  }
  return { ok: true, value: current, from };
}

function matchesInitial(expected: unknown, value: unknown): boolean {
  if (Array.isArray(expected)) return Array.isArray(value);
  if (isPlainObject(expected)) return isPlainObject(value);
  if (typeof expected === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (typeof expected === 'string' || typeof expected === 'boolean') return typeof value === typeof expected;
  if (expected === null) return value === null;
  if (expected === undefined) return value === undefined;
  return typeof value === typeof expected;
}

/** `initial` jest wzorcem: brakujące pole dostaje wartość domyślną, pole złego typu — też (i trafia do `fields`). */
function mergeWithInitial<T extends object>(
  initial: T,
  value: Record<string, unknown>,
): { data: Record<string, unknown>; fields: string[] } {
  const source = initial as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const fields: string[] = [];

  for (const key of Object.keys(source)) {
    if (!(key in value)) {
      out[key] = source[key];
    } else if (matchesInitial(source[key], value[key])) {
      out[key] = value[key];
    } else {
      out[key] = source[key];
      fields.push(key);
    }
  }
  for (const [key, field] of Object.entries(value)) {
    if (key !== SCHEMA_FIELD && !(key in source)) out[key] = field;
  }
  return { data: out, fields };
}

function checkPasses<T extends object>(check: ((value: unknown) => value is T) | undefined, value: unknown): boolean {
  if (!check) return true;
  try {
    return check(value);
  } catch {
    return false;
  }
}

/**
 * `check` widzi tylko niezmienniki. Gdy zawiedzie, usuwamy pola spoza `initial` (np. opcjonalne `dailyPlans`
 * złego typu) i sprawdzamy ponownie; dopiero potem wracamy do całego `initial`.
 */
function repairCheck<T extends object>(
  schema: StoreSchema<T>,
  data: Record<string, unknown>,
): { data: Record<string, unknown>; fields: string[] } {
  if (checkPasses(schema.check, data)) return { data, fields: [] };

  const known = new Set(Object.keys(schema.initial));
  const removed: string[] = [];
  for (const key of Object.keys(data)) {
    if (!known.has(key)) {
      delete data[key];
      removed.push(key);
    }
  }
  if (checkPasses(schema.check, data)) return { data, fields: removed };
  return { data: { ...(schema.initial as Record<string, unknown>) }, fields: Object.keys(schema.initial) };
}

function newStore<T extends object>(schema: StoreSchema<T>): LoadedStore<T> {
  return { data: { ...schema.initial }, status: 'new', writeBlocked: false, needsWrite: false };
}

function saveRescue(storage: KeyValueStorage, key: string, raw: string): { ok: boolean; detail?: string } {
  try {
    storage.setItem(key + RESCUE_SUFFIX, raw);
    return { ok: true };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Odczyt sklepu: parsowanie → wersja → migracje → scalanie z `initial` → naprawa typów → `check` → rescue.
 * Nigdy nie rzuca — sklepy są importowane przed pierwszym renderem.
 */
export function loadStore<T extends object>(
  schema: StoreSchema<T>,
  storage: KeyValueStorage | undefined = resolveStorage(),
): LoadedStore<T> {
  if (!storage) return newStore(schema);

  let raw: string | null;
  try {
    raw = storage.getItem(schema.key);
  } catch {
    return newStore(schema);
  }
  if (raw === null) return newStore(schema);

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return rescueAndReset(schema, storage, raw, undefined, { kind: 'unreadable', detail: 'Niepoprawny JSON.' });
  }
  if (!isPlainObject(parsed)) {
    return rescueAndReset(schema, storage, raw, undefined, { kind: 'unreadable', detail: 'Zapis nie jest obiektem.' });
  }

  const storedVersion = readVersion(parsed);
  if (storedVersion > schema.version) {
    reportProblem({ kind: 'newer-schema', key: schema.key, stored: storedVersion, current: schema.version });
    return { data: { ...schema.initial }, status: 'blocked', storedVersion, writeBlocked: true, needsWrite: false };
  }

  let value = parsed;
  let migrated = false;
  if (storedVersion < schema.version) {
    const result = migrateValue(schema, parsed);
    if (!result.ok) {
      return rescueAndReset(schema, storage, raw, storedVersion, {
        kind: 'migration-failed',
        from: storedVersion,
        to: schema.version,
        detail: result.error,
      });
    }
    value = result.value;
    migrated = true;
  } else {
    value = withoutVersion(parsed);
  }

  const merged = mergeWithInitial(schema.initial, value);
  const repaired = repairCheck(schema, merged.data);
  const fields = [...new Set([...merged.fields, ...repaired.fields])];
  const status: LoadStatus = fields.length > 0 ? 'repaired' : migrated ? 'migrated' : 'ok';
  const data = repaired.data as T;

  if (status === 'migrated' || status === 'repaired') {
    const rescue = saveRescue(storage, schema.key, raw);
    if (!rescue.ok) {
      if (status === 'repaired') reportProblem({ kind: 'repaired', key: schema.key, fields });
      reportProblem({ kind: 'rescue-failed', key: schema.key, detail: rescue.detail ?? 'Nie udało się zapisać kopii ratunkowej.' });
      return { data: { ...schema.initial }, status: 'blocked', storedVersion, writeBlocked: true, needsWrite: false };
    }
  }

  if (status === 'repaired') reportProblem({ kind: 'repaired', key: schema.key, fields });
  return { data, status, storedVersion, writeBlocked: false, needsWrite: status !== 'ok' };
}

/** Wspólna ścieżka dla nieczytelnego zapisu i nieudanej migracji: rescue, problem, czysty `initial`. */
function rescueAndReset<T extends object>(
  schema: StoreSchema<T>,
  storage: KeyValueStorage,
  raw: string,
  storedVersion: number | undefined,
  problem:
    | { kind: 'unreadable'; detail: string }
    | { kind: 'migration-failed'; from: number; to: number; detail: string },
): LoadedStore<T> {
  const rescue = saveRescue(storage, schema.key, raw);
  const rescued = rescue.ok;
  if (problem.kind === 'unreadable') {
    reportProblem({ kind: 'unreadable', key: schema.key, detail: problem.detail, rescued });
  } else {
    reportProblem({ kind: 'migration-failed', key: schema.key, from: problem.from, to: problem.to, detail: problem.detail, rescued });
  }
  if (!rescued) {
    reportProblem({ kind: 'rescue-failed', key: schema.key, detail: rescue.detail ?? 'Nie udało się zapisać kopii ratunkowej.' });
    return { data: { ...schema.initial }, status: 'blocked', ...(storedVersion === undefined ? {} : { storedVersion }), writeBlocked: true, needsWrite: false };
  }
  return { data: { ...schema.initial }, status: 'repaired', ...(storedVersion === undefined ? {} : { storedVersion }), writeBlocked: false, needsWrite: true };
}

/** Sprawdza, czy schemat da się bezpiecznie wczytać: ciągłość migracji, poprawna wersja, brak `$v` w `initial`. */
export function validateSchema(schema: StoreMeta & { readonly initial: object }): string[] {
  const errors: string[] = [];
  if (!schema.key) errors.push('Klucz sklepu jest pusty.');
  if (!Number.isInteger(schema.version) || schema.version < 1) errors.push(`Wersja schematu „${schema.key}” musi być liczbą całkowitą ≥ 1.`);
  if (SCHEMA_FIELD in schema.initial) errors.push(`Pole „${SCHEMA_FIELD}” nie może być częścią initial sklepu „${schema.key}”.`);

  const migrations = schema.migrations ?? [];
  for (let from = 1; from < schema.version; from++) {
    const count = migrations.filter((m) => m.from === from).length;
    if (count === 0) errors.push(`Brak migracji ${from} → ${from + 1} w sklepie „${schema.key}”.`);
    if (count > 1) errors.push(`Więcej niż jedna migracja ${from} → ${from + 1} w sklepie „${schema.key}”.`);
  }
  for (const migration of migrations) {
    if (!Number.isInteger(migration.from) || migration.from < 1 || migration.from >= schema.version) {
      errors.push(`Migracja „${migration.note}” w sklepie „${schema.key}” ma nieprawidłowe „from”.`);
    }
    if (!migration.note.trim()) errors.push(`Migracja ${migration.from} → ${migration.from + 1} w sklepie „${schema.key}” nie ma opisu.`);
  }
  return errors;
}

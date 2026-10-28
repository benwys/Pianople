import type { KeyValueStorage } from '../../src/store/schema';

export interface MemoryStorage extends KeyValueStorage {
  /** Wartość pod kluczem po `JSON.parse`; `undefined`, gdy klucza nie ma. */
  read(key: string): unknown;
  has(key: string): boolean;
  keys(): string[];
  /** Klucze, pod które próbowano zapisać (także nieudane) — do testów „zero zapisów”. */
  attempts: string[];
}

/**
 * Pamięć przeglądarki w Node — bez DOM i bez prawdziwego localStorage.
 * `full` — klucz, którego zapis się nie mieści (rzuca `QuotaExceededError`).
 * Wartości tekstowe w `initial` są traktowane jako surowy zapis (do testów uszkodzonego JSON-a).
 */
export function memoryStorage(initial: Record<string, unknown> = {}, full?: string): MemoryStorage {
  const data = new Map<string, string>();
  for (const [key, value] of Object.entries(initial)) {
    data.set(key, typeof value === 'string' ? value : JSON.stringify(value));
  }
  const attempts: string[] = [];
  return {
    attempts,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      attempts.push(key);
      if (key === full) throw new Error('QuotaExceededError');
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
    read: (key) => {
      const raw = data.get(key);
      return raw === undefined ? undefined : JSON.parse(raw);
    },
    has: (key) => data.has(key),
    keys: () => [...data.keys()],
  };
}

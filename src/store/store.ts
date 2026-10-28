import { useSyncExternalStore } from 'react';
import { loadStore, resolveStorage, stamp, type KeyValueStorage, type LoadStatus, type StoreSchema } from './schema';

export interface StoreHealth {
  status: LoadStatus;
  storedVersion?: number;
  blocked: boolean;
}

export interface Store<T> {
  readonly key: string;
  readonly version: number;
  readonly health: StoreHealth;
  get(): T;
  /** Płytkie scalenie: pola spoza `patch` zostają. */
  set(patch: Partial<T> | ((s: T) => Partial<T>)): void;
  /** Cały stan od nowa — jedyny sposób, żeby usunąć klucze (np. stare dni z mapy). */
  replace(next: T): void;
  subscribe(l: () => void): () => void;
}

type PersistErrorListener = (key: string, error: unknown) => void;
const persistErrorListeners = new Set<PersistErrorListener>();

function reportPersistError(key: string, error: unknown): void {
  for (const listener of persistErrorListeners) {
    try {
      listener(key, error);
    } catch (e) {
      console.error('Błąd subskrybenta zapisu sklepu:', e);
    }
  }
}

/** Powiadomienie, gdy zapis do pamięci przeglądarki się nie udał (brak miejsca, tryb prywatny) — stan żyje wtedy tylko do odświeżenia. */
export function onPersistError(l: PersistErrorListener): () => void {
  persistErrorListeners.add(l);
  return () => persistErrorListeners.delete(l);
}

/**
 * Sklep trwały: stan z `loadStore` (wersja, migracje, rescue), a każdy zapis stempluje `$v` bieżącą wersją schematu.
 * W trybie `blocked` (dane z nowszej wersji albo nieudany rescue) `set`/`replace` zmieniają tylko pamięć.
 */
export function persistentStore<T extends object>(schema: StoreSchema<T>, storage?: KeyValueStorage): Store<T> {
  const explicit = storage;
  const initialTarget = explicit ?? resolveStorage();
  const loaded = loadStore(schema, initialTarget);
  let state = loaded.data;
  const blocked = loaded.writeBlocked;
  const listeners = new Set<() => void>();
  const health: StoreHealth =
    loaded.storedVersion === undefined
      ? { status: loaded.status, blocked }
      : { status: loaded.status, storedVersion: loaded.storedVersion, blocked };

  const target = () => explicit ?? resolveStorage();

  // Po migracji/naprawie od razu zapisujemy oczyszczoną wersję — oryginał jest już w `<klucz>.rescue`.
  if (loaded.needsWrite && !blocked) {
    const store = target();
    if (store) {
      try {
        store.setItem(schema.key, JSON.stringify(stamp(state, schema.version)));
      } catch (e) {
        reportPersistError(schema.key, e);
      }
    }
  }

  const commit = (next: T) => {
    state = next;
    if (!blocked) {
      const store = target();
      if (store) {
        try {
          store.setItem(schema.key, JSON.stringify(stamp(next, schema.version)));
        } catch (e) {
          reportPersistError(schema.key, e);
        }
      } else {
        reportPersistError(schema.key, new Error('Brak pamięci przeglądarki.'));
      }
    }
    // Każdy subskrybent we własnym try/catch: wyjątek jednego nie może zatrzymać reszty ani zapisu.
    for (const listener of listeners) {
      try {
        listener();
      } catch (e) {
        console.error('Błąd subskrybenta sklepu:', e);
      }
    }
  };

  return {
    key: schema.key,
    version: schema.version,
    health,
    get: () => state,
    set(patch) {
      const p = typeof patch === 'function' ? patch(state) : patch;
      commit({ ...state, ...p });
    },
    replace(next) {
      commit({ ...next });
    },
    subscribe(l) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

export function useStore<T>(store: Pick<Store<T>, 'get' | 'subscribe'>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

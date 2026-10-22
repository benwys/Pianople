import { useSyncExternalStore } from 'react';

export interface Store<T> {
  get(): T;
  /** Płytkie scalenie: pola spoza `patch` zostają. */
  set(patch: Partial<T> | ((s: T) => Partial<T>)): void;
  /** Cały stan od nowa — jedyny sposób, żeby usunąć klucze (np. stare dni z mapy). */
  replace(next: T): void;
  subscribe(l: () => void): () => void;
}

function safeLoad<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

type PersistErrorListener = (key: string, error: unknown) => void;
const persistErrorListeners = new Set<PersistErrorListener>();

/** Powiadomienie, gdy zapis do pamięci przeglądarki się nie udał (brak miejsca, tryb prywatny) — stan żyje wtedy tylko do odświeżenia. */
export function onPersistError(l: PersistErrorListener): () => void {
  persistErrorListeners.add(l);
  return () => persistErrorListeners.delete(l);
}

export function persistentStore<T extends object>(key: string, initial: T): Store<T> {
  let state: T = { ...initial, ...(safeLoad<Partial<T>>(key) ?? {}) };
  const listeners = new Set<() => void>();
  const commit = (next: T) => {
    state = next;
    try {
      localStorage.setItem(key, JSON.stringify(state));
    } catch (e) {
      for (const l of persistErrorListeners) l(key, e);
    }
    for (const l of listeners) l();
  };
  return {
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

export function useStore<T>(store: Store<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

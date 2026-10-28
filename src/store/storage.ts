/** Pamięć przeglądarki: czy jest trwała (Storage API) i ile zajmują dane Pianople. */

import { RESCUE_SUFFIX } from './schema';

export interface StorageInfo {
  /** true — przeglądarka nie usunie danych sama; null — brak Storage API. */
  persisted: boolean | null;
  /** Bajty zajęte przez dane Pianople w localStorage (UTF-16), bez kopii ratunkowych. */
  appBytes: number;
  /** Bajty kopii ratunkowych `<klucz>.rescue` (surowy zapis sprzed migracji/naprawy). */
  rescueBytes: number;
}

const PREFIX = 'pianople.';

interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
}

function browserStorage(): StorageLike | null {
  try {
    return (globalThis as unknown as { localStorage?: StorageLike }).localStorage ?? null;
  } catch {
    return null;
  }
}

function bytesOf(storage: StorageLike | null, rescue: boolean): number {
  if (!storage) return 0;
  let bytes = 0;
  try {
    for (let i = 0; i < storage.length; i++) {
      const key = storage.key(i);
      if (!key?.startsWith(PREFIX)) continue;
      if (key.endsWith(RESCUE_SUFFIX) !== rescue) continue;
      bytes += (key.length + (storage.getItem(key)?.length ?? 0)) * 2;
    }
  } catch {
    /* brak dostępu do localStorage */
  }
  return bytes;
}

/** Aktywne dane aplikacji — kopie `.rescue` liczymy osobno, żeby nie zawyżały „Dane Pianople”. */
export function appStorageBytes(storage: StorageLike | null = browserStorage()): number {
  return bytesOf(storage, false);
}

export function rescueStorageBytes(storage: StorageLike | null = browserStorage()): number {
  return bytesOf(storage, true);
}

export async function storageInfo(): Promise<StorageInfo> {
  let persisted: boolean | null = null;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) persisted = await navigator.storage.persisted();
  } catch {
    persisted = null;
  }
  const storage = browserStorage();
  return { persisted, appBytes: appStorageBytes(storage), rescueBytes: rescueStorageBytes(storage) };
}

let asked: Promise<boolean | null> | null = null;

/**
 * Prosi o trwałą pamięć — raz na uruchomienie, gdy są już postępy do ochrony. Chrome i Safari decydują bez okna
 * (zgadzają się zwykle dla aplikacji z ekranu głównego), Firefox pyta użytkownika.
 */
export function requestPersistence(): Promise<boolean | null> {
  asked ??= (async () => {
    try {
      const st = typeof navigator !== 'undefined' ? navigator.storage : undefined;
      if (!st?.persist) return null;
      if (await st.persisted?.()) return true;
      return await st.persist();
    } catch {
      return null;
    }
  })();
  return asked;
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} kB`;
  return `${(n / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

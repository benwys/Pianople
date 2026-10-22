/** Pamięć przeglądarki: czy jest trwała (Storage API) i ile zajmują dane Pianople. */

export interface StorageInfo {
  /** true — przeglądarka nie usunie danych sama; null — brak Storage API. */
  persisted: boolean | null;
  /** Bajty zajęte przez dane Pianople w localStorage (UTF-16). */
  appBytes: number;
}

const PREFIX = 'pianople.';

export function appStorageBytes(): number {
  let bytes = 0;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) bytes += (key.length + (localStorage.getItem(key)?.length ?? 0)) * 2;
    }
  } catch {
    /* brak dostępu do localStorage */
  }
  return bytes;
}

export async function storageInfo(): Promise<StorageInfo> {
  let persisted: boolean | null = null;
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persisted) persisted = await navigator.storage.persisted();
  } catch {
    persisted = null;
  }
  return { persisted, appBytes: appStorageBytes() };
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

// Wykrywanie nowej wersji w otwartej aplikacji. Service worker startuje z cache od razu, więc nowy build trafia
// do przeglądarki dopiero przy następnym uruchomieniu; tu sprawdzamy `version.json` przy powrocie do aplikacji
// (najwyżej raz na kilka minut) i proponujemy odświeżenie — nigdy w trakcie ćwiczenia.
import { toast } from '../ui/toast';

export interface VersionInfo {
  version: string;
  /** Pliki z `<head>` HTML, np. `./assets/index-abc.js` — po nich poznajemy, że shell się zmienił. */
  assets: string[];
}

export type RefreshResult = 'updated' | 'unsupported' | 'failed';

/** Jak często sprawdzamy wersję przy `visibilitychange`/`focus`. */
export const CHECK_EVERY_MS = 3 * 60_000;
/** Po starcie dajemy SW chwilę na rewalidację w tle, potem sprawdzamy wersję same. */
const START_CHECK_MS = 5000;

const VERSION_URL = './version.json';

export function parseVersionInfo(value: unknown): VersionInfo | null {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  if (typeof data.version !== 'string' || !Array.isArray(data.assets)) return null;
  const assets = data.assets.filter((asset): asset is string => typeof asset === 'string');
  if (!assets.length) return null;
  return { version: data.version, assets };
}

/** Bezwzględne adresy plików builda, niezależnie od tego, czy przyszły z DOM, czy z `version.json`. */
function normalizeAssets(refs: Iterable<string>, base: string): string[] {
  let baseUrl: URL;
  try {
    baseUrl = new URL(base);
  } catch {
    return [];
  }
  const assets = new Set<string>();
  for (const ref of refs) {
    try {
      const url = new URL(ref, baseUrl);
      if (url.origin !== baseUrl.origin || !url.pathname.includes('/assets/')) continue;
      assets.add(url.origin + url.pathname);
    } catch {
      // niepoprawny adres — pomijamy
    }
  }
  return [...assets].sort();
}

/** Assety shella w działającej stronie (skrypty i arkusze z `<head>`). */
export function documentAssets(doc: Document): string[] {
  const refs: string[] = [];
  for (const el of doc.querySelectorAll('head script[src], head link[href]')) {
    const ref = el.getAttribute('src') ?? el.getAttribute('href');
    if (ref) refs.push(ref);
  }
  return normalizeAssets(refs, doc.baseURI);
}

/** Czy działająca strona jest starsza niż opublikowana wersja. */
export function isUpdateAvailable(
  current: { version: string; assets: string[] },
  remote: VersionInfo,
  base: string,
): boolean {
  if (current.version !== remote.version) return true;
  const now = normalizeAssets(current.assets, base);
  const next = normalizeAssets(remote.assets, base);
  if (!now.length || !next.length) return false;
  return now.length !== next.length || now.some((asset, i) => asset !== next[i]);
}

/**
 * Czy można teraz pokazać monit o aktualizacji? Tylko na ekranach „menu” (te same, które mają szynę nawigacji);
 * w lekcji, utworze, grze i kalibracji toast poczeka na wyjście.
 */
export function allowsUpdatePrompt(hash: string): boolean {
  const parts = hash.replace(/^#/, '').split('/').filter(Boolean);
  if (!parts.length) return true;
  if (parts[0] === 'trening') return parts.length === 1;
  return parts[0] === 'sciezka' || parts[0] === 'biblioteka' || parts[0] === 'statystyki' || parts[0] === 'ustawienia';
}

export function shouldCheck(now: number, last: number, everyMs = CHECK_EVERY_MS): boolean {
  return now - last >= everyMs;
}

export interface WatchDeps {
  /** Wersja wbudowana w działającą stronę (`__APP_VERSION__`). */
  version: string;
  /** Baza do rozwiązania ścieżek z `version.json` (zwykle `document.baseURI`). */
  base: string;
  assets(): string[];
  canPrompt(): boolean;
  visible(): boolean;
  info(): Promise<VersionInfo | null>;
  now(): number;
  prompt(action: () => void): void;
  notice(text: string, ms?: number): void;
  refresh(): Promise<RefreshResult>;
  reload(): void;
}

export interface UpdateWatch {
  check(): Promise<void>;
  /** Po zmianie trasy pokazuje monit, jeśli wcześniej wypadł w ćwiczeniu. */
  routeChanged(): void;
  refresh(): Promise<void>;
}

export function createUpdateWatch(deps: WatchDeps, everyMs = CHECK_EVERY_MS): UpdateWatch {
  let last = 0;
  let pending = false;
  let running = false;

  const show = () => {
    if (!pending || !deps.canPrompt()) return;
    pending = false;
    deps.prompt(() => void watch.refresh());
  };

  const failed = () => {
    if (!deps.canPrompt()) {
      pending = true;
      return;
    }
    deps.notice('Nie udało się pobrać nowej wersji — spróbuję później.', 8000);
  };

  const refresh = async (): Promise<void> => {
    if (running) return;
    // trasę sprawdzamy ponownie: toast mógł zostać na ekranie, a użytkownik wszedł w ćwiczenie
    if (!deps.canPrompt()) {
      pending = true;
      return;
    }
    running = true;
    deps.notice('Pobieram nową wersję…', 30000);
    try {
      const result = await deps.refresh();
      if (result === 'updated' || result === 'unsupported') {
        // pobieranie mogło potrwać — jeśli w tym czasie wszedł ćwiczenie, przeładowanie poczeka
        if (!deps.canPrompt()) {
          pending = true;
          return;
        }
        deps.reload();
      } else failed();
    } catch {
      failed();
    } finally {
      running = false;
    }
  };

  const check = async (): Promise<void> => {
    if (!deps.visible() || running) return;
    if (pending) {
      show();
      return;
    }
    const at = deps.now();
    if (!shouldCheck(at, last, everyMs)) return;
    last = at;
    let info: VersionInfo | null;
    try {
      info = await deps.info();
    } catch {
      return;
    }
    if (!info) return;
    const current = { version: deps.version, assets: deps.assets() };
    if (!isUpdateAvailable(current, info, deps.base)) return;
    pending = true;
    show();
  };

  const watch: UpdateWatch = { check, routeChanged: show, refresh };
  return watch;
}

async function fetchVersionInfo(): Promise<VersionInfo | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    // znacznik czasu omija HTTP cache i cache starego SW (nowy SW w ogóle nie przechwytuje version.json)
    const url = new URL(VERSION_URL, document.baseURI);
    url.searchParams.set('t', String(Date.now()));
    const res = await fetch(url.href, { cache: 'no-store', signal: controller.signal });
    if (!res.ok) return null;
    return parseVersionInfo(await res.json());
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pyta service workera o świeży shell (pobiera assety i podmienia cache atomowo). Stary SW nie zna tego
 * komunikatu — wtedy po 2 s wracamy do zwykłego przeładowania (jego nawigacja idzie do sieci).
 */
export async function refreshServiceWorker(): Promise<RefreshResult> {
  if (!('serviceWorker' in navigator)) return 'unsupported';
  let reg: ServiceWorkerRegistration | undefined;
  try {
    reg = await navigator.serviceWorker.getRegistration();
  } catch {
    return 'unsupported';
  }
  const worker = navigator.serviceWorker.controller ?? reg?.active;
  if (!worker) return 'unsupported';
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    let settled = false;
    const finish = (result: RefreshResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(acceptTimer);
      clearTimeout(doneTimer);
      resolve(result);
    };
    const acceptTimer = setTimeout(() => finish('unsupported'), 2000);
    const doneTimer = setTimeout(() => finish('failed'), 60_000);
    channel.port1.onmessage = (event: MessageEvent) => {
      const data = event.data as { accepted?: boolean; ok?: boolean } | null;
      if (data?.accepted) clearTimeout(acceptTimer);
      if (typeof data?.ok === 'boolean') finish(data.ok ? 'updated' : 'failed');
    };
    worker.postMessage({ type: 'pianople-refresh' }, [channel.port2]);
  });
}

/** Rejestruje nasłuch powrotu do aplikacji; zwraca funkcję zdejmującą nasłuch (przydatną w testach). */
export function startUpdateWatch(currentVersion: string, canPrompt: () => boolean): () => void {
  // snapshot przy starcie: leniwe arkusze (np. diagnostyka) dopisują się później do <head> i nie są częścią shella
  const assets = documentAssets(document);
  const watch = createUpdateWatch({
    version: currentVersion,
    base: document.baseURI,
    assets: () => assets,
    canPrompt,
    visible: () => document.visibilityState === 'visible',
    info: fetchVersionInfo,
    now: () => Date.now(),
    prompt: (action) => toast('Nowa wersja — dotknij, by odświeżyć', 12000, undefined, action),
    notice: (text, ms) => toast(text, ms),
    refresh: refreshServiceWorker,
    reload: () => location.reload(),
  });
  const onVisible = () => {
    if (document.visibilityState === 'visible') void watch.check();
  };
  const onRoute = () => watch.routeChanged();
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('focus', onVisible);
  window.addEventListener('hashchange', onRoute);
  // świeżo otwarta PWA nie dostaje ani `focus`, ani `visibilitychange` — bez tego start po wdrożeniu zostałby
  // na starej wersji do pierwszego przełączenia aplikacji
  const start = setTimeout(() => void watch.check(), START_CHECK_MS);
  return () => {
    clearTimeout(start);
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', onVisible);
    window.removeEventListener('hashchange', onRoute);
  };
}

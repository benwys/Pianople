// Service worker: aplikacja działa offline. Pliki builda (precache.json: `eager` od razu, `lazy` przy użyciu)
// zapisuje przy instalacji i po każdej aktualizacji. Nawigacja oddaje shell z cache od razu (start nie czeka
// na sieć), a nową wersję pobiera w tle i podmienia ją dopiero wtedy, gdy wszystkie jej pliki są już w cache.
const CACHE = 'pianople-v6';
const SHELL = './';
const CORE = ['./manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon.svg'];

const abs = (file) => new URL(file, self.registration.scope).href;
const shellUrl = () => abs(SHELL);

/**
 * Adresy plików, do których odwołuje się `<head>` HTML — to one muszą być w cache, zanim podmienimy shell.
 * Ten sam wzorzec co shellAssets() w vite.config.ts (version.json).
 */
function shellAssets(html) {
  const end = html.indexOf('</head>');
  const head = end < 0 ? html : html.slice(0, end);
  const assets = new Set();
  for (const match of head.matchAll(/(?:src|href)=["']((?:\.{0,2}\/|\/)?assets\/[^"']+)["']/g)) assets.add(abs(match[1]));
  return [...assets];
}

async function manifest() {
  const res = await fetch(abs('precache.json'), { cache: 'no-store' });
  if (!res.ok) throw new Error('precache.json');
  const data = await res.json();
  const files = (value) => (Array.isArray(value) ? value.filter((file) => typeof file === 'string') : []);
  const eager = files(data && data.eager);
  const lazy = files(data && data.lazy);
  if (!eager.length) throw new Error('precache.json');
  return { eager: eager.map(abs), lazy: lazy.map(abs) };
}

async function prune(cache, keep) {
  for (const req of await cache.keys()) {
    if (req.url.includes('/assets/') && !keep.has(req.url)) await cache.delete(req);
  }
}

/**
 * Pobiera wszystkie pliki nowego shella i sprawdza, że są w cache, a dopiero potem podmienia HTML. Przerwana
 * aktualizacja zostawia więc starą wersję: nowy HTML nie trafi do cache, dopóki nie ma pod nim wszystkich assetów.
 */
async function applyShell(shellRes) {
  if (!shellRes.ok || shellRes.redirected) throw new Error('shell');
  const copy = shellRes.clone();
  const html = await shellRes.text();
  const required = shellAssets(html);
  if (!required.length) throw new Error('shell');
  const list = await manifest();
  const cache = await caches.open(CACHE);
  const urls = [...new Set([...list.eager, ...required])];
  const missing = [];
  for (const url of urls) if (!(await cache.match(url))) missing.push(url);
  await cache.addAll(missing);
  for (const url of urls) if (!(await cache.match(url))) throw new Error('asset');
  await cache.put(shellUrl(), copy);
  // stare assety usuwamy dopiero po udanej podmianie shella
  await prune(cache, new Set([...urls, ...list.lazy])).catch(() => undefined);
  return true;
}

// aktualizacje chodzą pojedynczo — nawigacja i komunikat z okna nie mogą się nawzajem prune'ować
let queue = Promise.resolve();
function update(shellRes) {
  const copy = shellRes.clone();
  const run = queue.then(
    () => applyShell(copy),
    () => applyShell(copy),
  );
  queue = run.catch(() => undefined);
  return run;
}

async function cachedShell() {
  const cache = await caches.open(CACHE);
  return cache.match(shellUrl());
}

/** Porównuje nowy HTML z cache i w razie różnicy podmienia wersję w tle; błąd zostawia starą. */
async function revalidate(req) {
  const net = await fetch(req.url, { cache: 'no-store', credentials: 'same-origin' });
  if (!net.ok || net.redirected) return false;
  const cached = await cachedShell();
  if (cached && (await cached.text()) === (await net.clone().text())) return false;
  return update(net);
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(CORE.map(abs)).catch(() => undefined);
      // shell zapisujemy przez update(), czyli po pobraniu i sprawdzeniu assetów
      await update(await fetch(shellUrl(), { cache: 'no-store' }));
    })(),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('message', (event) => {
  if (!event.data || event.data.type !== 'pianople-refresh') return;
  const port = event.ports && event.ports[0];
  const reply = (msg) => {
    if (port) port.postMessage(msg);
  };
  // od razu potwierdzamy, że nowy SW obsługuje odświeżenie (stary nie odpowie wcale)
  reply({ accepted: true });
  event.waitUntil(
    (async () => {
      try {
        await update(await fetch(shellUrl(), { cache: 'no-store', credentials: 'same-origin' }));
        reply({ ok: true });
      } catch {
        reply({ ok: false });
      }
    })(),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  // wersję sprawdzamy zawsze w sieci — SW nie może zapisać starego version.json w cache
  if (new URL(req.url).pathname.endsWith('/version.json')) return;
  // prywatne pakiety utworów: najpierw sieć (zmiany widać od razu), cache tylko bez połączenia; usunięty z serwera
  // pakiet (404) znika też z cache
  if (new URL(req.url).pathname.includes('/packs/')) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) caches.open(CACHE).then((c) => c.put(req, copy));
          else if (res.status === 404) caches.open(CACHE).then((c) => c.delete(req));
          return res;
        })
        .catch(() => caches.match(req).then((cached) => cached || Response.error())),
    );
    return;
  }
  if (req.mode === 'navigate') {
    // cache-first: start z pamięci od razu, sieć tylko rewaliduje w tle (nowa wersja od następnego uruchomienia)
    const cached = cachedShell().catch(() => undefined);
    const network = cached.then((res) => (res ? null : fetch(req)));
    e.respondWith(cached.then((res) => res || network));
    e.waitUntil(
      Promise.all([
        cached.then((res) => (res ? revalidate(req) : undefined)),
        network.then((res) => (res && res.ok && !res.redirected ? update(res) : undefined)),
      ]).catch(() => undefined),
    );
    return;
  }
  e.respondWith(
    caches.match(req).then((cached) => {
      const net = fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || net;
    }),
  );
});

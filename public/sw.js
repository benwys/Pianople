// Service worker: aplikacja działa offline. Pliki builda (precache.json: `eager` od razu, `lazy` przy użyciu)
// zapisuje przy instalacji i po każdej aktualizacji, a pliki starych wersji usuwa. Nawigacja idzie najpierw do sieci,
// ale gdy serwer (Raspberry Pi przez Tailscale) nie odpowie w NAV_TIMEOUT_MS, aplikacja startuje z pamięci.
const CACHE = 'pianople-v5';
const SHELL = './';
const CORE = [SHELL, './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon.svg'];
const NAV_TIMEOUT_MS = 3500;

async function precache() {
  const c = await caches.open(CACHE);
  const res = await fetch('./precache.json', { cache: 'no-cache' });
  if (!res.ok) return;
  const { eager = [], lazy = [] } = await res.json();
  const url = (f) => new URL(f, self.registration.scope).href;
  const keep = new Set([...eager, ...lazy].map(url));
  for (const req of await c.keys()) if (req.url.includes('/assets/') && !keep.has(req.url)) await c.delete(req);
  const missing = [];
  for (const u of eager.map(url)) if (!(await c.match(u))) missing.push(u);
  await c.addAll(missing);
}

self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(CORE))
      .then(precache)
      .catch(() => undefined),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    let saved = Promise.resolve();
    const net = fetch(req).then((res) => {
      // odpowiedź po przekierowaniu nie może potem obsłużyć nawigacji z pamięci
      if (res.ok && !res.redirected) {
        const copy = res.clone();
        saved = caches
          .open(CACHE)
          .then((c) => c.put(SHELL, copy))
          .then(precache);
      }
      return res;
    });
    e.waitUntil(net.then(() => saved).catch(() => undefined));
    const timeout = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS));
    e.respondWith(
      Promise.race([net, timeout])
        .catch(() => undefined)
        .then((res) => res || caches.match(SHELL))
        .then((res) => res || net),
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

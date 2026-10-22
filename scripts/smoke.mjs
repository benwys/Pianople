// Test „bez przewijania”: otwiera każdą trasę w Chrome (DevTools Protocol) w trzech rozmiarach okna
// i zgłasza błędy konsoli, wyjątki oraz elementy wychodzące poza okno albo ucięte przez overflow.
// Użycie: npm run build && npm run smoke
//         npm run smoke -- --only '#/trening' --size 844x390
// Wymaga Node ≥ 22 (wbudowane `fetch` i `WebSocket`) oraz Chrome/Chromium (zmienna CHROME albo PATH).
import { spawn } from 'node:child_process';
import { constants as fsConstants } from 'node:fs';
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { homedir, tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const ORIGIN = 'http://localhost:4180';
const PREVIEW_PORT = 4180;
const ARTIFACTS = join(ROOT, 'smoke-artifacts');
/** Tyle czekamy po wczytaniu ekranu, zanim zmierzymy układ (animacje `.enter` trwają maks. ~1 s). */
const SETTLE_MS = 1200;
const MAX_PROBLEMS = 300;

/** Trasy do sprawdzenia — jedno miejsce, łatwe do rozszerzenia. */
const ROUTES = [
  '/',
  '/sciezka',
  '/biblioteka',
  '/trening',
  '/trening/nuty',
  '/trening/sluch',
  '/trening/technika',
  '/trening/a-vista',
  '/trening/slowniczek',
  '/wolna-gra',
  '/statystyki',
  '/ustawienia',
  '/kalibracja',
  '/lekcja/s1-1', // pierwsza lekcja: src/data/curriculum.ts
  '/utwor/menuet-g',
  '/plan/menuet-g',
  '/cwiczenie/t-kroki-c-dur-obie', // pierwsze ćwiczenie techniczne: src/music/gen/technique.ts
];

const SIZES = [
  { id: '667x375', width: 667, height: 375, mobile: true, dpr: 3, insets: false },
  { id: '844x390', width: 844, height: 390, mobile: true, dpr: 3, insets: true },
  { id: '1745x950', width: 1745, height: 950, mobile: false, dpr: 1.1, insets: false },
];

/* ───────── argumenty ───────── */

function usage(message) {
  if (message) console.error(`Błąd: ${message}\n`);
  console.error(`Użycie: npm run smoke -- [--only <trasa>] [--size <WxH>]

  --only '#/trening'   tylko jedna trasa (można też bez # i bez początkowego /)
  --size 844x390       tylko jeden rozmiar okna
`);
  process.exit(message ? 2 : 0);
}

function parseArgs(argv) {
  const opts = { only: null, size: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const eq = arg.indexOf('=');
    const name = eq >= 0 ? arg.slice(0, eq) : arg;
    const inline = eq >= 0 ? arg.slice(eq + 1) : null;
    if (name === '--help' || name === '-h') usage(null);
    if (name !== '--only' && name !== '--size') usage(`nieznany argument „${arg}”`);
    const value = inline ?? argv[++i];
    if (!value) usage(`brak wartości dla ${name}`);
    opts[name.slice(2)] = value;
  }
  return opts;
}

function normalizeRoute(value) {
  let route = value.trim();
  if (route.startsWith('#')) route = route.slice(1);
  if (!route.startsWith('/')) route = `/${route}`;
  if (route.length > 1) route = route.replace(/\/+$/, '');
  return route;
}

/* ───────── dane startowe ───────── */

function localDay(offset) {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Postęp z treścią: lekcje, utwory, historia sesji, dni i odznaki (kształt `Progress`). */
function seedProgress() {
  const now = Date.now();
  const day = 86_400_000;
  const record = (stars, best, plays, age) => ({ stars, best, plays, last: now - age });
  const days = [0, 1, 2, 3, 4, 5].map(localDay);
  const daySeconds = {};
  for (const [i, key] of days.entries()) daySeconds[key] = [780, 640, 420, 900, 300, 540][i];
  const lessons = {
    's1-1': record(3, 1, 6, day * 5),
    's1-2': record(3, 0.95, 4, day * 4),
    's1-3': record(2, 0.88, 3, day * 3),
    's1-4': record(2, 0.82, 2, day * 2),
    's1-5': record(1, 0.74, 1, day),
    's1-6': record(2, 0.9, 2, day),
    's1-final': record(3, 0.97, 5, day * 2),
    's2-1': record(2, 0.85, 2, day),
    's2-2': record(1, 0.7, 1, day * 3),
    's2-3': record(1, 0.76, 1, day * 2),
    's2-4': record(3, 0.93, 3, day),
    's2-final': record(2, 0.89, 2, day * 4),
  };
  const songs = {
    'menuet-g|both': record(2, 0.78, 3, day),
    'gorace-buleczki|R': record(3, 1, 5, day * 2),
    'oda-do-radosci|both': record(2, 0.84, 2, day * 3),
    'wlazl-kotek|R': record(1, 0.69, 1, day * 4),
    'cicha-noc|both': record(2, 0.91, 2, day * 5),
    'preludium-c|both': record(1, 0.66, 1, day * 6),
  };
  const history = [
    { t: now - 40 * 60_000, kind: 'lesson', id: 's2-4', mode: 'tempo', accuracy: 0.93, stars: 3, seconds: 142, bestStreak: 21 },
    { t: now - 55 * 60_000, kind: 'song', id: 'menuet-g', hands: 'both', mode: 'wait', accuracy: 0.78, stars: 2, seconds: 236, bestStreak: 16 },
    { t: now - 70 * 60_000, kind: 'practice', id: 'gra:nuty', seconds: 180 },
    { t: now - day - 20 * 60_000, kind: 'lesson', id: 's2-1', mode: 'tempo', accuracy: 0.85, stars: 2, seconds: 97, bestStreak: 12 },
    { t: now - day - 45 * 60_000, kind: 'song', id: 'cicha-noc', hands: 'both', mode: 'tempo', accuracy: 0.91, stars: 2, seconds: 201, bestStreak: 19 },
    { t: now - 2 * day, kind: 'lesson', id: 's1-final', mode: 'wait', accuracy: 0.97, stars: 3, seconds: 168, bestStreak: 28 },
    { t: now - 3 * day, kind: 'practice', id: 't-kroki-c-dur-obie', seconds: 240 },
    { t: now - 5 * day, kind: 'song', id: 'gorace-buleczki', hands: 'R', mode: 'tempo', accuracy: 1, stars: 3, seconds: 64, bestStreak: 32 },
  ];
  const achievements = {
    'pierwsza-gwiazdka': now - 5 * day,
    'pierwszy-etap': now - 2 * day,
    'dni-3': now - 3 * day,
    'dni-7': now - 6 * day,
    'utwory-5': now - 2 * day,
    'sto-procent-tempo': now - 40 * 60_000,
  };
  return {
    lessons,
    songs,
    practiceSeconds: 3720,
    days,
    history,
    daySeconds,
    achievements,
  };
}

function seedScript() {
  const settings = { onboarded: true, micWanted: false, seenVersion: '9.9.9' };
  const progress = seedProgress();
  // Bez animacji: wejście kart (`.enter`) z opóźnieniem do kilku sekund przesuwa je w trakcie pomiaru, a transformacja
  // powiększa obszar przewijania — test mierzyłby stan przejściowy zamiast końcowego układu.
  const css = '*,*::before,*::after{animation-duration:0s !important;animation-delay:0s !important;transition-duration:0s !important;transition-delay:0s !important}';
  return `(() => {
  try {
    localStorage.setItem('pianople.settings.v1', ${JSON.stringify(JSON.stringify(settings))});
    localStorage.setItem('pianople.progress.v1', ${JSON.stringify(JSON.stringify(progress))});
  } catch {}
  const add = () => {
    const style = document.createElement('style');
    style.textContent = ${JSON.stringify(css)};
    (document.head || document.documentElement).appendChild(style);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add, { once: true });
  else add();
})();`;
}

/* ───────── narzędzia procesów ───────── */

async function isExecutable(path) {
  try {
    await access(path, fsConstants.X_OK);
    return true;
  } catch {
    return false;
  }
}

async function which(name) {
  for (const dir of (process.env.PATH ?? '').split(delimiter)) {
    if (!dir) continue;
    const path = join(dir, name);
    if (await isExecutable(path)) return path;
  }
  return null;
}

/**
 * Krótki katalog na profil Chrome. Długi TMPDIR przekracza limit gniazda singletonu Chrome
 * („Socket path too long”), więc wybieramy pierwszą krótką, zapisywalną lokalizację.
 */
async function tempBase() {
  for (const base of [process.env.SMOKE_TMP, tmpdir(), '/dev/shm', join(homedir(), '.cache')]) {
    if (!base || base.length > 40) continue;
    try {
      await access(base, fsConstants.W_OK);
      return base;
    } catch {}
  }
  return tmpdir();
}

async function findChrome() {
  const fromEnv = process.env.CHROME?.trim();
  if (fromEnv) {
    const path = fromEnv.includes('/') ? fromEnv : await which(fromEnv);
    if (path && (await isExecutable(path))) return path;
    throw new Error(`CHROME=${fromEnv} nie wskazuje uruchamialnego Chrome/Chromium.`);
  }
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    const path = await which(name);
    if (path) return path;
  }
  for (const path of ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium']) {
    if (await isExecutable(path)) return path;
  }
  throw new Error('Nie znaleziono Chrome/Chromium. Ustaw CHROME=/ścieżka/do/chrome.');
}

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function killTree(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32') child.kill();
    else process.kill(-child.pid, 'SIGTERM');
  } catch {
    try {
      child.kill('SIGTERM');
    } catch {}
  }
}

async function waitForHttp(url, timeoutMs, alive) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (!alive()) throw new Error(`proces zakończył się, zanim odpowiedział ${url}`);
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (res.ok) return;
    } catch {}
    await sleep(250);
  }
  throw new Error(`brak odpowiedzi ${url} po ${Math.round(timeoutMs / 1000)} s`);
}

async function pageTarget(debugPort, timeoutMs) {
  const start = Date.now();
  let created = false;
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page;
      }
      if (!created && Date.now() - start > 2500) {
        created = true;
        await fetch(`http://127.0.0.1:${debugPort}/json/new?${encodeURIComponent('about:blank')}`, { method: 'PUT' }).catch(() => undefined);
      }
    } catch {}
    await sleep(200);
  }
  throw new Error(`Chrome nie wystawił strony na porcie ${debugPort}.`);
}

/* ───────── DevTools Protocol ───────── */

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    ws.addEventListener('message', (event) => {
      let msg;
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : Buffer.from(event.data).toString());
      } catch {
        return;
      }
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(`${p.method}: ${msg.error.message}`));
        else p.resolve(msg.result);
        return;
      }
      if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params ?? {});
      }
    });
    ws.addEventListener('close', () => {
      for (const p of this.pending.values()) p.reject(new Error('połączenie z Chrome zostało zamknięte'));
      this.pending.clear();
    });
  }

  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener('open', resolve, { once: true });
      ws.addEventListener('error', () => reject(new Error('nie udało się połączyć z DevTools Protocol')), { once: true });
    });
    return new Cdp(ws);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { method, resolve, reject });
      try {
        this.ws.send(JSON.stringify({ id, method, params }));
      } catch (e) {
        this.pending.delete(id);
        reject(e);
      }
    });
  }

  on(method, fn) {
    const set = this.listeners.get(method) ?? new Set();
    set.add(fn);
    this.listeners.set(method, set);
    return () => set.delete(fn);
  }

  waitFor(method, timeoutMs) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        off();
        reject(new Error(`brak zdarzenia ${method} po ${Math.round(timeoutMs / 1000)} s`));
      }, timeoutMs);
      const off = this.on(method, (params) => {
        clearTimeout(timer);
        off();
        resolve(params);
      });
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

/* ───────── pomiar strony (wykonywany w przeglądarce) ───────── */

function inspectPage() {
  const TOL = 1;
  const MAX = 300;
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = document.documentElement.clientHeight || window.innerHeight;
  const problems = [];
  const round = (n) => Math.round(n * 10) / 10;

  const segment = (node) => {
    let s = node.tagName.toLowerCase();
    if (node.id) return `${s}#${CSS.escape(node.id)}`;
    const classes = [...node.classList].filter((c) => c && !c.startsWith('vt-')).slice(0, 3);
    if (classes.length) s += `.${classes.map((c) => CSS.escape(c)).join('.')}`;
    const parent = node.parentElement;
    if (parent) {
      const same = [...parent.children].filter((c) => c.tagName === node.tagName);
      if (same.length > 1) s += `:nth-of-type(${same.indexOf(node) + 1})`;
    }
    return s;
  };
  const selectorOf = (el) => {
    const parts = [];
    let node = el;
    while (node && node.nodeType === 1 && parts.length < 3) {
      parts.unshift(segment(node));
      if (node.id) break;
      node = node.parentElement;
    }
    return parts.join(' > ');
  };

  const SKIP_TAGS = new Set(['CANVAS', 'SCRIPT', 'STYLE', 'LINK', 'META', 'TITLE', 'HEAD', 'TEMPLATE', 'NOSCRIPT']);
  const CONTROLS = new Set(['INPUT', 'TEXTAREA', 'SELECT', 'OPTION']);
  const intentional = (el) => el.closest('[data-fit="clip"], .clamp-2, .clamp-3, .clamp-4, .ellipsis') !== null;
  const push = (problem) => {
    if (problems.length < MAX) problems.push(problem);
  };
  /** Element całkowicie schowany przez `overflow` przodka nie jest widoczny (np. nieaktywne strony Pagera). */
  const fullyClipped = (el, rect) => {
    for (let node = el.parentElement; node; node = node.parentElement) {
      const cs = getComputedStyle(node);
      const clipX = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
      const clipY = cs.overflowY === 'hidden' || cs.overflowY === 'clip';
      if (!clipX && !clipY) continue;
      const box = node.getBoundingClientRect();
      if (
        (clipX && (rect.right <= box.left + 0.5 || rect.left >= box.right - 0.5)) ||
        (clipY && (rect.bottom <= box.top + 0.5 || rect.top >= box.bottom - 0.5))
      ) {
        return true;
      }
    }
    return false;
  };

  // 1. Sam dokument nie może się przewijać.
  for (const [name, el] of [['document.scrollingElement', document.scrollingElement], ['body', document.body]]) {
    if (!el) continue;
    const x = el.scrollWidth - el.clientWidth;
    const y = el.scrollHeight - el.clientHeight;
    if (x > TOL || y > TOL) {
      problems.push({ kind: 'page-scroll', target: name, x: Math.max(0, round(x)), y: Math.max(0, round(y)) });
    }
  }

  // 2. Każdy widoczny element musi mieścić się w oknie i nie może ucinać własnej treści.
  for (const el of document.body.querySelectorAll('*')) {
    if (SKIP_TAGS.has(el.tagName)) continue;
    if (el.ownerSVGElement) continue; // dzieci SVG są przycinane przez sam <svg>
    if (el.closest('[aria-hidden="true"]')) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') continue;
    // `.sr-only` i podobne techniki chowania wizualnego (clip / clip-path) — element jest niewidoczny.
    if ((cs.clip && cs.clip !== 'auto') || (cs.clipPath && cs.clipPath !== 'none')) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 0.5 || rect.height < 0.5) continue;
    if (fullyClipped(el, rect)) continue;

    const out = {};
    if (rect.left < -TOL) out.left = round(-rect.left);
    if (rect.top < -TOL) out.top = round(-rect.top);
    if (rect.right > vw + TOL) out.right = round(rect.right - vw);
    if (rect.bottom > vh + TOL) out.bottom = round(rect.bottom - vh);
    if (Object.keys(out).length) {
      push({ kind: 'out-of-bounds', target: selectorOf(el), ...out });
    }

    if (CONTROLS.has(el.tagName)) continue;
    if (!(el instanceof HTMLElement) || el === document.body || el === document.documentElement) continue;
    if (intentional(el)) continue;
    // `line-clamp` bez klasy też jest celowym ucinaniem tekstu (np. `.game-text`).
    if (cs.getPropertyValue('-webkit-line-clamp') !== 'none') continue;
    // Wielokropek (`text-overflow: ellipsis`) to ten sam zamysł co klasa `.ellipsis`.
    if (cs.textOverflow === 'ellipsis') continue;
    const clippedX = (cs.overflowX === 'hidden' || cs.overflowX === 'clip') && el.scrollWidth > el.clientWidth + TOL;
    const clippedY = (cs.overflowY === 'hidden' || cs.overflowY === 'clip') && el.scrollHeight > el.clientHeight + TOL;
    if (clippedX || clippedY) {
      push({
        kind: 'clipped',
        target: selectorOf(el),
        ...(clippedX ? { x: round(el.scrollWidth - el.clientWidth) } : {}),
        ...(clippedY ? { y: round(el.scrollHeight - el.clientHeight) } : {}),
        box: `${el.clientWidth}×${el.clientHeight}`,
        content: `${el.scrollWidth}×${el.scrollHeight}`,
      });
    }
  }

  return { viewport: { width: vw, height: vh }, total: problems.length, problems };
}

/* ───────── pojedyncza trasa ───────── */

function formatException(params) {
  const details = params.exceptionDetails ?? {};
  const ex = details.exception ?? {};
  const text = ex.description || ex.value || details.text || 'wyjątek';
  const where = details.url ? ` (${details.url}:${(details.lineNumber ?? 0) + 1})` : '';
  return `${String(text).split('\n')[0]}${where}`;
}

function formatConsole(params) {
  const text = (params.args ?? [])
    .map((arg) => {
      if ('value' in arg) return typeof arg.value === 'string' ? arg.value : JSON.stringify(arg.value);
      return arg.description || arg.unserializableValue || arg.type;
    })
    .join(' ');
  const frame = params.stackTrace?.callFrames?.[0];
  const where = frame ? ` (${frame.url}:${frame.lineNumber + 1})` : '';
  return `${text}${where}`;
}

async function evaluate(cdp, expression, awaitPromise = false) {
  const result = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise });
  if (result.exceptionDetails) {
    throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || 'błąd w stronie');
  }
  return result.result?.value;
}

const READY_SCRIPT = `new Promise((resolve) => {
  const start = performance.now();
  const tick = () => {
    if (document.querySelector('.app') && document.querySelector('.screen, .player')) return resolve(true);
    if (performance.now() - start > 8000) return resolve(false);
    requestAnimationFrame(tick);
  };
  tick();
})`;

const FONTS_SCRIPT = `Promise.race([
  (document.fonts?.ready ?? Promise.resolve()).then(() => true),
  new Promise((resolve) => setTimeout(() => resolve(false), 2000)),
])`;

const ENTER_SCRIPT = `new Promise((resolve) => {
  const start = performance.now();
  const done = () => [...document.querySelectorAll('.enter')].every((el) => el.getAnimations().every((a) => a.playState !== 'running'));
  const tick = () => {
    if (done() || performance.now() - start > 3000) return resolve(done());
    setTimeout(tick, 50);
  };
  tick();
})`;

function slug(route) {
  const clean = route.replace(/^#?\/?/, '').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return clean || 'start';
}

async function checkRoute(cdp, errors, route, size, run) {
  const label = `#${route}`;
  errors.length = 0;
  const url = `${ORIGIN}/?smoke=${run}-${size.id}-${slug(route)}#${route}`;
  const loaded = cdp.waitFor('Page.loadEventFired', 20_000);
  const nav = await cdp.send('Page.navigate', { url });
  if (nav.errorText) throw new Error(`${label}: ${nav.errorText}`);
  await loaded;
  const ready = await evaluate(cdp, READY_SCRIPT, true);
  if (!ready) throw new Error(`${label}: ekran nie pojawił się w ciągu 8 s`);
  if (size.insets) {
    const safe = await evaluate(
      cdp,
      `(() => { const s = getComputedStyle(document.documentElement); return [s.getPropertyValue('--safe-l'), s.getPropertyValue('--safe-r'), s.getPropertyValue('--safe-b')].map((v) => v.trim()).join('/'); })()`,
    );
    if (safe !== '47px/47px/21px') throw new Error(`${label}: wcięcia nie zostały podstawione (${safe})`);
  }
  await evaluate(cdp, FONTS_SCRIPT, true);
  await sleep(SETTLE_MS);
  await evaluate(cdp, ENTER_SCRIPT, true);
  const measured = await evaluate(cdp, `(${inspectPage.toString()})()`);
  const problems = measured.problems ?? [];
  const result = { route, label, size: size.id, problems, errors: [...errors] };
  if (problems.length || errors.length) {
    try {
      const shot = await cdp.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
      await mkdir(ARTIFACTS, { recursive: true });
      const file = join(ARTIFACTS, `${size.id}-${slug(route)}.png`);
      await writeFile(file, Buffer.from(shot.data, 'base64'));
      result.screenshot = file;
    } catch (e) {
      result.screenshotError = String(e?.message ?? e);
    }
  }
  return result;
}

function describeProblem(p) {
  if (p.kind === 'page-scroll') {
    const parts = [];
    if (p.x) parts.push(`w poziomie ${p.x} px`);
    if (p.y) parts.push(`w pionie ${p.y} px`);
    return `przewija się ${p.target} (${parts.join(', ')})`;
  }
  if (p.kind === 'out-of-bounds') {
    const parts = [];
    if (p.left) parts.push(`lewo ${p.left} px`);
    if (p.top) parts.push(`góra ${p.top} px`);
    if (p.right) parts.push(`prawo ${p.right} px`);
    if (p.bottom) parts.push(`dół ${p.bottom} px`);
    return `poza oknem: ${p.target} (${parts.join(', ')})`;
  }
  if (p.kind === 'clipped') {
    const parts = [];
    if (p.x) parts.push(`w poziomie ${p.x} px`);
    if (p.y) parts.push(`w pionie ${p.y} px`);
    return `ucięta treść: ${p.target} (${parts.join(', ')}; pudełko ${p.box}, treść ${p.content})`;
  }
  return JSON.stringify(p);
}

function cell(value, width) {
  return String(value).padEnd(width);
}

function printTable(results, sizes, routes) {
  const routeWidth = Math.max(5, ...routes.map((r) => `#${r}`.length));
  const byKey = new Map(results.map((r) => [`${r.size}|${r.route}`, r]));
  console.log(`\n${cell('Trasa', routeWidth)}  ${sizes.map((s) => cell(s.id, 10)).join('')}`);
  console.log(`${'-'.repeat(routeWidth)}  ${sizes.map(() => '-'.repeat(10)).join('')}`);
  for (const route of routes) {
    const cells = sizes.map((size) => {
      const r = byKey.get(`${size.id}|${route}`);
      if (!r) return cell('—', 10);
      if (!r.problems.length && !r.errors.length) return cell('OK', 10);
      return cell(`BŁĄD (${r.problems.length + r.errors.length})`, 10);
    });
    console.log(`${cell(`#${route}`, routeWidth)}  ${cells.join('')}`);
  }
}

function printDetails(results) {
  const failed = results.filter((r) => r.problems.length || r.errors.length);
  if (!failed.length) return;
  console.log('\nSzczegóły:');
  for (const r of failed) {
    console.log(`\n${r.size}  ${r.label}`);
    for (const error of r.errors) console.log(`  [konsola] ${error}`);
    for (const problem of r.problems) console.log(`  [${problem.kind}] ${describeProblem(problem)}`);
    if (r.screenshot) console.log(`  zrzut: ${r.screenshot.slice(ROOT.length).replace(/^\/+/, '')}`);
  }
}

/* ───────── główny przebieg ───────── */

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  let routes = ROUTES;
  if (opts.only) {
    const only = normalizeRoute(opts.only);
    if (!ROUTES.includes(only)) usage(`nie ma trasy „${opts.only}” (dostępne: ${ROUTES.map((r) => `#${r}`).join(', ')})`);
    routes = [only];
  }
  let sizes = SIZES;
  if (opts.size) {
    const id = opts.size.toLowerCase().replace('×', 'x').replace(/\s+/g, '');
    const found = SIZES.find((s) => s.id === id);
    if (!found) usage(`nie ma rozmiaru „${opts.size}” (dostępne: ${SIZES.map((s) => s.id).join(', ')})`);
    sizes = [found];
  }

  try {
    await readFile(join(ROOT, 'dist/index.html'));
  } catch {
    throw new Error('brak dist/index.html — najpierw zbuduj aplikację: npm run build');
  }

  let serverLog = '';
  const server = spawn('npx', ['vite', 'preview', '--port', String(PREVIEW_PORT), '--strictPort'], {
    cwd: ROOT,
    detached: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, NO_COLOR: '1' },
  });
  server.stdout.on('data', (d) => {
    serverLog = (serverLog + d.toString()).slice(-6000);
  });
  server.stderr.on('data', (d) => {
    serverLog = (serverLog + d.toString()).slice(-6000);
  });

  let chrome;
  let chromeLog = '';
  let profile;
  let cdp;
  try {
    await waitForHttp(`${ORIGIN}/`, 30_000, () => server.exitCode === null && server.signalCode === null);
    console.log(`Podgląd: ${ORIGIN} (dist/)\n`);

    const chromePath = await findChrome();
    const debugPort = await freePort();
    profile = await mkdtemp(join(await tempBase(), 'pianople-smoke-'));
    chrome = spawn(
      chromePath,
      [
        '--headless=new',
        `--remote-debugging-port=${debugPort}`,
        `--user-data-dir=${profile}`,
        '--remote-allow-origins=*',
        '--no-first-run',
        '--no-default-browser-check',
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-extensions',
        '--disable-breakpad',
        '--disable-crash-reporter',
        '--mute-audio',
        '--autoplay-policy=no-user-gesture-required',
        'about:blank',
      ],
      {
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
        // Chrome trzyma gniazdo singletonu w TMPDIR — musi być krótkie, inaczej pada „Socket path too long”.
        env: { ...process.env, TMPDIR: dirname(profile), XDG_CONFIG_HOME: join(profile, 'config'), XDG_CACHE_HOME: join(profile, 'cache') },
      },
    );
    chrome.stdout.on('data', (d) => {
      chromeLog = (chromeLog + d.toString()).slice(-3000);
    });
    chrome.stderr.on('data', (d) => {
      chromeLog = (chromeLog + d.toString()).slice(-6000);
    });

    const target = await pageTarget(debugPort, 25_000);
    cdp = await Cdp.connect(target.webSocketDebuggerUrl);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: seedScript() });

    const errors = [];
    cdp.on('Runtime.exceptionThrown', (params) => errors.push(formatException(params)));
    cdp.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') errors.push(formatConsole(params));
    });

    console.log(`Chrome: ${chromePath}\n`);
    const results = [];
    const run = Date.now().toString(36);
    for (const size of sizes) {
      console.log(`Rozmiar ${size.id} (${size.width}×${size.height}, DPR ${size.dpr}${size.mobile ? ', dotyk' : ''}${size.insets ? ', wcięcia' : ''})`);
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: size.width,
        height: size.height,
        deviceScaleFactor: size.dpr,
        mobile: size.mobile,
      });
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: size.mobile, maxTouchPoints: size.mobile ? 5 : 1 });
      let insetScript = null;
      if (size.insets) {
        // Aplikacja bierze wcięcia z env(safe-area-inset-*) — w Chrome trzeba je podstawić.
        const source = `(() => {
  const css = ':root{--safe-l:47px !important;--safe-r:47px !important;--safe-b:21px !important}';
  const add = () => {
    const style = document.createElement('style');
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add, { once: true });
  else add();
})();`;
        insetScript = (await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source })).identifier;
      }
      for (const route of routes) {
        const result = await checkRoute(cdp, errors, route, size, run);
        results.push(result);
        if (result.problems.length || result.errors.length) {
          process.stdout.write('x');
        } else {
          process.stdout.write('.');
        }
      }
      process.stdout.write('\n');
      if (insetScript) await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier: insetScript });
    }

    printTable(results, sizes, routes);
    printDetails(results);
    const failed = results.filter((r) => r.problems.length || r.errors.length);
    const checks = results.length;
    console.log(`\nWynik: ${checks - failed.length}/${checks} OK, ${failed.length} z błędami.`);
    if (failed.length) console.log('Zrzuty ekranu: smoke-artifacts/');
    return failed.length ? 1 : 0;
  } catch (e) {
    if (serverLog.trim()) console.error(`\nLog podglądu:\n${serverLog.trim()}`);
    if (chrome?.exitCode !== null && chrome?.exitCode !== undefined) {
      console.error(`\nChrome zakończył się kodem ${chrome.exitCode}.`);
      if (chromeLog.trim()) console.error(chromeLog.trim());
    }
    throw e;
  } finally {
    cdp?.close();
    if (chrome) {
      killTree(chrome);
      await sleep(300);
    }
    killTree(server);
    if (profile) await rm(profile, { recursive: true, force: true }).catch(() => undefined);
  }
}

main()
  .then((code) => process.exit(code))
  .catch((e) => {
    console.error(`\nSmoke nie powiódł się: ${e?.message ?? e}`);
    process.exit(1);
  });

import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';
import { describe, expect, it } from 'vitest';

const SW = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
const BASE = 'https://pianople.test/app/';
const CACHE = /const CACHE = '([^']+)'/.exec(SW)?.[1] ?? '';
const OLD_HTML = '<!doctype html><html><head><script type="module" src="./assets/old.js"></script></head><body>stara</body></html>';
const NEW_HTML = '<!doctype html><html><head><script type="module" src="./assets/new.js"></script><link rel="stylesheet" href="./assets/new.css"></head><body>nowa</body></html>';

interface Init {
  status?: number;
  redirected?: boolean;
}

class MockResponse {
  readonly status: number;
  readonly ok: boolean;
  readonly redirected: boolean;
  private used = false;
  constructor(
    private readonly body: string,
    init: Init = {},
  ) {
    this.status = init.status ?? 200;
    this.ok = this.status >= 200 && this.status < 300;
    this.redirected = init.redirected ?? false;
  }
  clone(): MockResponse {
    return new MockResponse(this.body, { status: this.status, redirected: this.redirected });
  }
  async text(): Promise<string> {
    if (this.used) throw new Error('body already used');
    this.used = true;
    return this.body;
  }
  async json(): Promise<unknown> {
    return JSON.parse(await this.text());
  }
}

type Input = string | { url: string };

function url(input: Input): string {
  return new URL(typeof input === 'string' ? input : input.url, BASE).href;
}

type Fetch = (input: Input) => Promise<MockResponse>;

class MockCache {
  readonly entries = new Map<string, MockResponse>();
  constructor(private readonly fetcher: Fetch) {}
  async match(req: Input): Promise<MockResponse | undefined> {
    return this.entries.get(url(req))?.clone();
  }
  async put(req: Input, res: MockResponse): Promise<void> {
    this.entries.set(url(req), res.clone());
  }
  async addAll(urls: string[]): Promise<void> {
    const fetched: [string, MockResponse][] = [];
    for (const u of urls) fetched.push([url(u), await this.fetcher(url(u))]);
    for (const [, res] of fetched) if (!res.ok) throw new Error(`HTTP ${res.status}`);
    for (const [u, res] of fetched) this.entries.set(u, res.clone());
  }
  async delete(req: Input): Promise<boolean> {
    return this.entries.delete(url(req));
  }
  async keys(): Promise<{ url: string }[]> {
    return [...this.entries.keys()].map((u) => ({ url: u }));
  }
}

class MockCaches {
  readonly stores = new Map<string, MockCache>();
  constructor(private readonly fetcher: Fetch) {}
  async open(name: string): Promise<MockCache> {
    let cache = this.stores.get(name);
    if (!cache) {
      cache = new MockCache(this.fetcher);
      this.stores.set(name, cache);
    }
    return cache;
  }
  async keys(): Promise<string[]> {
    return [...this.stores.keys()];
  }
  async delete(name: string): Promise<boolean> {
    return this.stores.delete(name);
  }
  async match(req: Input): Promise<MockResponse | undefined> {
    for (const cache of this.stores.values()) {
      const res = await cache.match(req);
      if (res) return res;
    }
    return undefined;
  }
}

/** Serwer: trasy po ścieżce, brak trasy = 404. Trasa może czekać na `release`. */
class Site {
  private readonly routes = new Map<string, MockResponse | (() => Promise<MockResponse>)>();
  set(path: string, body: string | MockResponse): void {
    this.routes.set(url(path), typeof body === 'string' ? new MockResponse(body) : body);
  }
  later(path: string, gate: Promise<void>, body: string): void {
    this.routes.set(url(path), async () => {
      await gate;
      return new MockResponse(body);
    });
  }
  readonly fetch: Fetch = async (input) => {
    const route = this.routes.get(url(input));
    if (!route) return new MockResponse('', { status: 404 });
    return typeof route === 'function' ? route() : route.clone();
  };
}

interface Harness {
  caches: MockCaches;
  fire(type: string, event: Record<string, unknown>): void;
}

function harness(site: Site): Harness {
  const listeners = new Map<string, (event: Record<string, unknown>) => void>();
  const caches = new MockCaches(site.fetch);
  const self = {
    registration: { scope: BASE },
    location: { origin: new URL(BASE).origin },
    addEventListener(type: string, fn: (event: Record<string, unknown>) => void) {
      listeners.set(type, fn);
    },
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  const context = createContext({ self, caches, fetch: site.fetch, URL, setTimeout, clearTimeout });
  runInContext(SW, context);
  return {
    caches,
    fire(type, event) {
      const listener = listeners.get(type);
      if (!listener) throw new Error(`SW nie nasłuchuje ${type}`);
      listener(event);
    },
  };
}

async function seed(h: Harness, html: string, assets: Record<string, string>) {
  const cache = await h.caches.open(CACHE);
  await cache.put(BASE, new MockResponse(html));
  for (const [path, body] of Object.entries(assets)) await cache.put(new URL(path, BASE).href, new MockResponse(body));
  return cache;
}

function core(site: Site) {
  site.set('manifest.webmanifest', '{}');
  site.set('icons/icon-192.png', 'png');
  site.set('icons/icon-512.png', 'png');
  site.set('icons/icon.svg', '<svg/>');
}

async function refresh(h: Harness): Promise<unknown[]> {
  const replies: unknown[] = [];
  const waits: Promise<unknown>[] = [];
  h.fire('message', {
    data: { type: 'pianople-refresh' },
    ports: [{ postMessage: (msg: unknown) => replies.push(msg) }],
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  });
  await Promise.all(waits);
  return replies;
}

async function navigate(h: Harness): Promise<{ response: Promise<MockResponse | undefined>; waits: Promise<unknown>[] }> {
  let response: Promise<MockResponse | undefined> | undefined;
  const waits: Promise<unknown>[] = [];
  h.fire('fetch', {
    request: { url: BASE, method: 'GET', mode: 'navigate' },
    respondWith: (p: Promise<MockResponse | undefined>) => {
      response = p;
    },
    waitUntil: (p: Promise<unknown>) => waits.push(p),
  });
  if (!response) throw new Error('brak respondWith');
  return { response, waits };
}

describe('service worker — atomowa aktualizacja', () => {
  it('podmienia shell dopiero po pobraniu nowych assetów i kasuje stare na końcu', async () => {
    const site = new Site();
    site.set(BASE, NEW_HTML);
    site.set('precache.json', JSON.stringify({ eager: ['assets/new.js', 'assets/new.css'], lazy: [] }));
    site.set('assets/new.js', 'new-js');
    site.set('assets/new.css', 'new-css');
    const h = harness(site);
    const cache = await seed(h, OLD_HTML, { 'assets/old.js': 'old-js' });

    const replies = await refresh(h);

    expect(replies).toEqual([{ accepted: true }, { ok: true }]);
    expect(await (await cache.match(BASE))!.text()).toBe(NEW_HTML);
    expect(await cache.match(new URL('assets/new.js', BASE).href)).toBeDefined();
    expect(await cache.match(new URL('assets/new.css', BASE).href)).toBeDefined();
    expect(await cache.match(new URL('assets/old.js', BASE).href)).toBeUndefined();
  });

  it('przy brakującym pliku nowej wersji zostawia stary shell i stare assety', async () => {
    const html = '<html><head><script src="./assets/missing.js"></script></head></html>';
    const site = new Site();
    site.set(BASE, html);
    site.set('precache.json', JSON.stringify({ eager: ['assets/missing.js'], lazy: [] }));
    const h = harness(site);
    const cache = await seed(h, OLD_HTML, { 'assets/old.js': 'old-js' });

    const replies = await refresh(h);

    expect(replies).toEqual([{ accepted: true }, { ok: false }]);
    expect(await (await cache.match(BASE))!.text()).toBe(OLD_HTML);
    expect(await cache.match(new URL('assets/old.js', BASE).href)).toBeDefined();
    expect(await cache.match(new URL('assets/missing.js', BASE).href)).toBeUndefined();
  });

  it('nawigacja oddaje shell z cache od razu, a nową wersję pobiera w tle', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const site = new Site();
    site.later(BASE, gate, NEW_HTML);
    site.set('precache.json', JSON.stringify({ eager: ['assets/new.js', 'assets/new.css'], lazy: [] }));
    site.set('assets/new.js', 'new-js');
    site.set('assets/new.css', 'new-css');
    const h = harness(site);
    const cache = await seed(h, OLD_HTML, { 'assets/old.js': 'old-js' });

    const { response, waits } = await navigate(h);
    const fast = await Promise.race([
      response,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 200)),
    ]);
    expect(fast).not.toBeNull();
    expect(await fast!.text()).toBe(OLD_HTML);

    release();
    await Promise.all(waits);
    expect(await (await cache.match(BASE))!.text()).toBe(NEW_HTML);
  });

  it('błąd 5xx sieci nie psuje startu z cache', async () => {
    const site = new Site();
    site.set(BASE, new MockResponse('serwer padł', { status: 500 }));
    const h = harness(site);
    const cache = await seed(h, OLD_HTML, { 'assets/old.js': 'old-js' });

    const { response, waits } = await navigate(h);
    expect(await (await response)!.text()).toBe(OLD_HTML);
    await Promise.all(waits);
    expect(await (await cache.match(BASE))!.text()).toBe(OLD_HTML);
  });

  it('install zapisuje shell i assety, ale nie aktywuje wersji z brakującym plikiem', async () => {
    const site = new Site();
    core(site);
    site.set(BASE, NEW_HTML);
    site.set('precache.json', JSON.stringify({ eager: ['assets/new.js', 'assets/new.css'], lazy: [] }));
    site.set('assets/new.js', 'new-js');
    site.set('assets/new.css', 'new-css');
    const h = harness(site);

    const waits: Promise<unknown>[] = [];
    h.fire('install', { waitUntil: (p: Promise<unknown>) => waits.push(p) });
    await Promise.all(waits);
    const cache = await h.caches.open(CACHE);
    expect(await (await cache.match(BASE))!.text()).toBe(NEW_HTML);
    expect(await cache.match(new URL('assets/new.js', BASE).href)).toBeDefined();

    const broken = new Site();
    core(broken);
    broken.set(BASE, '<html><head><script src="./assets/missing.js"></script></head></html>');
    broken.set('precache.json', JSON.stringify({ eager: ['assets/missing.js'], lazy: [] }));
    const h2 = harness(broken);
    const failed: Promise<unknown>[] = [];
    h2.fire('install', { waitUntil: (p: Promise<unknown>) => failed.push(p) });
    await expect(Promise.all(failed)).rejects.toThrow();
    const cache2 = await h2.caches.open(CACHE);
    expect(await cache2.match(BASE)).toBeUndefined();
  });

  it('version.json nie jest przechwytywany ani zapisywany przez SW', async () => {
    const site = new Site();
    site.set('version.json', '{"version":"0.3.0","assets":["./assets/new.js"]}');
    const h = harness(site);
    let responded = false;
    h.fire('fetch', {
      request: { url: new URL('version.json', BASE).href, method: 'GET', mode: 'cors' },
      respondWith: () => {
        responded = true;
      },
      waitUntil: () => undefined,
    });
    expect(responded).toBe(false);
    const cache = await h.caches.open(CACHE);
    expect(await cache.match(new URL('version.json', BASE).href)).toBeUndefined();
  });
});

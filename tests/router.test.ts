import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Router = typeof import('../src/router');

let router: Router;

const saved = ['location', 'history', 'window', 'HashChangeEvent'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const);

const define = (k: string, v: unknown) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });

beforeEach(async () => {
  vi.resetModules();
  router = await import('../src/router');
});

afterEach(() => {
  for (const [k, d] of saved) {
    if (d) Object.defineProperty(globalThis, k, d);
    else delete (globalThis as Record<string, unknown>)[k];
  }
});

/** Atrapa `location`/`history`/`window` do testów `go` i `goUp` bez DOM. */
function navigation(hash: string) {
  const replaceState = vi.fn();
  const pushState = vi.fn();
  const dispatchEvent = vi.fn();
  const location = { hash };
  define('location', location);
  define('history', { replaceState, pushState });
  define('window', { dispatchEvent });
  class HashChangeEvent {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  }
  define('HashChangeEvent', HashChangeEvent);
  return { location, replaceState, pushState, dispatchEvent };
}

describe('router — czyste funkcje', () => {
  it('decodePath: zły procent zostaje dosłowny zamiast rzucać', () => {
    expect(router.decodePath('/utwor/%')).toEqual(['utwor', '%']);
    expect(router.decodePath('/lekcja/s1%2F1')).toEqual(['lekcja', 's1/1']);
    expect(() => router.decodePath('/%E0%A4%A')).not.toThrow();
    expect(router.decodePath('/%E0%A4%A')).toEqual(['%E0%A4%A']);
  });

  it('direction: głębiej forward, płycej back, kolejność sekcji', () => {
    expect(router.direction('/', '/sciezka')).toBe('forward');
    expect(router.direction('/sciezka', '/')).toBe('back');
    expect(router.direction('/plan/x', '/plan/x/1')).toBe('forward');
    expect(router.direction('/plan/x/1', '/plan/x')).toBe('back');
    // rodzeństwo w tej samej sekcji: dziś decyduje tylko pierwszy segment (obie strony „w prawo”)
    expect(router.direction('/trening/nuty', '/trening/sluch')).toBe('forward');
    expect(router.direction('/trening/sluch', '/trening/nuty')).toBe('forward');
  });
});

describe('router — nawigacja', () => {
  it('goUp używa replaceState i wysyła jedno zdarzenie, bez pushState', () => {
    const { replaceState, pushState, dispatchEvent } = navigation('#/lekcja/s1-1');
    router.goUp('/sciezka');
    expect(replaceState).toHaveBeenCalledTimes(1);
    expect(replaceState).toHaveBeenCalledWith(null, '', '#/sciezka');
    expect(pushState).not.toHaveBeenCalled();
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect(dispatchEvent.mock.calls[0][0]).toMatchObject({ type: 'hashchange' });
  });

  it('goUp na ten sam ekran nie rusza historii', () => {
    const { replaceState, dispatchEvent } = navigation('#/sciezka');
    router.goUp('/sciezka');
    expect(replaceState).not.toHaveBeenCalled();
    expect(dispatchEvent).not.toHaveBeenCalled();
  });

  it('go bez replace zmienia hash (bez pushState i bez ręcznego zdarzenia)', () => {
    const { location, pushState, dispatchEvent } = navigation('#/');
    router.go('/trening');
    expect(location.hash).toBe('#/trening');
    expect(pushState).not.toHaveBeenCalled();
    expect(dispatchEvent).not.toHaveBeenCalled();
  });
});

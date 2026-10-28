import { describe, expect, it, vi } from 'vitest';
import {
  allowsUpdatePrompt,
  createUpdateWatch,
  documentAssets,
  isUpdateAvailable,
  parseVersionInfo,
  shouldCheck,
  type RefreshResult,
  type VersionInfo,
  type WatchDeps,
} from '../src/pwa/update';

const BASE = 'https://pianople.test/app/';

function element(attrs: Record<string, string>) {
  return { getAttribute: (name: string) => attrs[name] ?? null };
}

describe('wersja w otwartej aplikacji', () => {
  it('parsuje version.json i odrzuca niepełne dane', () => {
    expect(parseVersionInfo({ version: '0.2.0', assets: ['./assets/a.js'] })).toEqual({
      version: '0.2.0',
      assets: ['./assets/a.js'],
    });
    expect(parseVersionInfo({ version: '0.2.0', assets: [] })).toBeNull();
    expect(parseVersionInfo({ version: 2, assets: ['./assets/a.js'] })).toBeNull();
    expect(parseVersionInfo({ assets: ['./assets/a.js'] })).toBeNull();
    expect(parseVersionInfo('0.2.0')).toBeNull();
    expect(parseVersionInfo(null)).toBeNull();
  });

  it('bierze assety tylko z <head> strony i tylko z /assets/', () => {
    const doc = {
      baseURI: BASE,
      querySelectorAll: () => [
        element({ src: './assets/index-abc.js' }),
        element({ href: './assets/index-abc.css' }),
        element({ href: './icons/icon.svg' }),
        element({ href: 'https://cdn.example/assets/font.woff2' }),
      ],
    } as unknown as Document;
    expect(documentAssets(doc)).toEqual([
      'https://pianople.test/app/assets/index-abc.css',
      'https://pianople.test/app/assets/index-abc.js',
    ]);
  });

  it('poznaje nową wersję po numerze i po zmienionych assetach', () => {
    const current = { version: '0.2.0', assets: [`${BASE}assets/index-abc.js`, `${BASE}assets/index-abc.css`] };
    const same: VersionInfo = { version: '0.2.0', assets: ['./assets/index-abc.js', './assets/index-abc.css'] };
    const version: VersionInfo = { ...same, version: '0.2.1' };
    const asset: VersionInfo = { version: '0.2.0', assets: ['./assets/index-def.js', './assets/index-abc.css'] };
    expect(isUpdateAvailable(current, same, BASE)).toBe(false);
    expect(isUpdateAvailable(current, version, BASE)).toBe(true);
    expect(isUpdateAvailable(current, asset, BASE)).toBe(true);
    // document.baseURI z trasą hashową nie może dawać fałszywego alarmu
    expect(isUpdateAvailable(current, same, `${BASE}#/trening`)).toBe(false);
    // brak assetów po jednej stronie — nie da się porównać, nie straszymy użytkownika
    expect(isUpdateAvailable({ version: '0.2.0', assets: [] }, same, BASE)).toBe(false);
  });

  it('pokazuje monit tylko poza ćwiczeniem', () => {
    for (const hash of ['', '#/', '#/sciezka', '#/biblioteka', '#/trening', '#/statystyki', '#/ustawienia']) {
      expect(allowsUpdatePrompt(hash)).toBe(true);
    }
    for (const hash of ['#/lekcja/s1-1', '#/utwor/gorace', '#/plan/plan-1/2', '#/cwiczenie/d1', '#/wolna-gra', '#/kalibracja', '#/trening/nuty', '#/trening/sluch']) {
      expect(allowsUpdatePrompt(hash)).toBe(false);
    }
  });

  it('sprawdza wersję najwyżej raz na interwał', () => {
    expect(shouldCheck(1000, 0, 500)).toBe(true);
    expect(shouldCheck(499, 0, 500)).toBe(false);
    expect(shouldCheck(500, 0, 500)).toBe(true);
    expect(shouldCheck(1000, 900, 500)).toBe(false);
  });
});

interface Harness {
  deps: WatchDeps;
  prompts: (() => void)[];
  notices: string[];
  reloads: number;
  infoCalls: number;
  allowed: boolean;
  visible: boolean;
  clock: number;
  refreshResult: RefreshResult;
  refreshCalls: number;
}

function harness(overrides: Partial<WatchDeps> = {}): Harness {
  const state: Harness = {
    deps: undefined as unknown as WatchDeps,
    prompts: [],
    notices: [],
    reloads: 0,
    infoCalls: 0,
    allowed: true,
    visible: true,
    clock: 1_000_000,
    refreshResult: 'updated',
    refreshCalls: 0,
  };
  state.deps = {
    version: '0.2.0',
    base: BASE,
    assets: () => [`${BASE}assets/index-old.js`],
    canPrompt: () => state.allowed,
    visible: () => state.visible,
    info: async () => {
      state.infoCalls += 1;
      return { version: '0.2.0', assets: ['./assets/index-new.js'] };
    },
    now: () => state.clock,
    prompt: (action) => state.prompts.push(action),
    notice: (text) => state.notices.push(text),
    refresh: async () => {
      state.refreshCalls += 1;
      return state.refreshResult;
    },
    reload: () => {
      state.reloads += 1;
    },
    ...overrides,
  };
  return state;
}

describe('nasłuch nowej wersji', () => {
  it('przy powrocie wykrywa wersję i po dotknięciu odświeża', async () => {
    const h = harness();
    const watch = createUpdateWatch(h.deps);
    await watch.check();
    expect(h.infoCalls).toBe(1);
    expect(h.prompts).toHaveLength(1);
    h.prompts[0]();
    await vi.waitFor(() => expect(h.reloads).toBe(1));
    expect(h.refreshCalls).toBe(1);
    expect(h.notices[0]).toContain('Pobieram');
  });

  it('w ćwiczeniu odkłada monit do wyjścia na ekran z szyną', async () => {
    const h = harness();
    const watch = createUpdateWatch(h.deps);
    h.allowed = false;
    await watch.check();
    expect(h.prompts).toHaveLength(0);
    watch.routeChanged();
    expect(h.prompts).toHaveLength(0);
    h.allowed = true;
    watch.routeChanged();
    expect(h.prompts).toHaveLength(1);
  });

  it('nie przeładowuje, gdy użytkownik wszedł w ćwiczenie przed dotknięciem toastu', async () => {
    const h = harness();
    const watch = createUpdateWatch(h.deps);
    await watch.check();
    expect(h.prompts).toHaveLength(1);
    h.allowed = false;
    h.prompts[0]();
    await vi.waitFor(() => expect(h.notices).toHaveLength(0));
    expect(h.refreshCalls).toBe(0);
    expect(h.reloads).toBe(0);
    h.allowed = true;
    watch.routeChanged();
    expect(h.prompts).toHaveLength(2);
  });

  it('nie przeładowuje, gdy użytkownik wszedł w ćwiczenie w czasie pobierania', async () => {
    const h = harness();
    let release!: () => void;
    let finished = false;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    h.deps.refresh = async () => {
      h.refreshCalls += 1;
      await gate;
      finished = true;
      return 'updated';
    };
    const watch = createUpdateWatch(h.deps);
    await watch.check();
    h.prompts[0]();
    h.allowed = false;
    release();
    await vi.waitFor(() => expect(finished).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(h.reloads).toBe(0);
    h.allowed = true;
    watch.routeChanged();
    expect(h.prompts).toHaveLength(2);
  });

  it('nie sprawdza w tle, gdy aplikacja jest ukryta', async () => {
    const h = harness();
    h.visible = false;
    const watch = createUpdateWatch(h.deps);
    await watch.check();
    expect(h.infoCalls).toBe(0);
    expect(h.prompts).toHaveLength(0);
  });

  it('nie pyta częściej niż co interwał', async () => {
    const h = harness();
    const watch = createUpdateWatch(h.deps, 500);
    await watch.check();
    await watch.check();
    expect(h.infoCalls).toBe(1);
    h.clock += 500;
    await watch.check();
    expect(h.infoCalls).toBe(2);
  });

  it('błąd pobierania nie blokuje kolejnego sprawdzenia po interwale', async () => {
    const h = harness();
    let fail = true;
    h.deps.info = async () => {
      h.infoCalls += 1;
      return fail ? null : { version: '0.3.0', assets: ['./assets/index-new.js'] };
    };
    const watch = createUpdateWatch(h.deps, 500);
    await watch.check();
    expect(h.infoCalls).toBe(1);
    expect(h.prompts).toHaveLength(0);
    fail = false;
    h.clock += 500;
    await watch.check();
    expect(h.prompts).toHaveLength(1);
  });

  it('nieudane pobranie zostawia starą wersję i pokazuje komunikat', async () => {
    const h = harness();
    h.refreshResult = 'failed';
    const watch = createUpdateWatch(h.deps);
    await watch.check();
    h.prompts[0]();
    await vi.waitFor(() => expect(h.notices.some((n) => n.includes('Nie udało'))).toBe(true));
    expect(h.reloads).toBe(0);
  });
});

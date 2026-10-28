import { afterEach, describe, expect, it } from 'vitest';
import { getPackSongDef, loadPacks, setPacks } from '../src/data/packs';
import { difficultyOf, getSongDef, SONG_MAP } from '../src/data/songs';
import type { SongDef } from '../src/music/types';

const BASE = 'https://rp4.example/';
const reserved = new Set(SONG_MAP.keys());

type Body = unknown | { raw: string | Uint8Array; type?: string; status?: number };

function fakeFetch(files: Record<string, Body>) {
  const calls: string[] = [];
  const fn = async (url: string): Promise<Response> => {
    calls.push(url);
    const path = url.slice(BASE.length);
    if (!(path in files)) return new Response('nie ma', { status: 404 });
    const body = files[path];
    if (body && typeof body === 'object' && 'raw' in body) {
      const b = body as { raw: string | Uint8Array; type?: string; status?: number };
      return new Response(b.raw as BodyInit, { status: b.status ?? 200, headers: { 'content-type': b.type ?? 'application/octet-stream' } });
    }
    return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
  };
  return { fn, calls };
}

const song = (over: Record<string, unknown> = {}) => ({
  id: 'walc',
  title: 'Walc',
  level: 3,
  bpm: 96,
  timeSig: [3, 4],
  keyName: 'C-dur',
  R: 'C4q D4q E4q | G4h. |',
  ...over,
});

/** Jedna ścieżka MIDI: C4–E4–G4 ćwierćnutami, 120 BPM, 4/4. */
function midiBytes(): Uint8Array {
  const be32 = (n: number) => [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
  const ascii = (s: string) => [...new TextEncoder().encode(s)];
  const body: number[] = [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20];
  for (const m of [60, 64, 67]) body.push(0, 0x90, m, 100, 0x83, 0x60, 0x80, m, 0);
  body.push(0, 0xff, 0x2f, 0);
  return new Uint8Array([...ascii('MThd'), ...be32(6), 0, 0, 0, 1, 0x01, 0xe0, ...ascii('MTrk'), ...be32(body.length), ...body]);
}

afterEach(() => setPacks({ status: 'loading', songs: [], packs: [] }));

describe('pakiety utworów', () => {
  it('bez packs/index.json (404 albo index.html z serwera SPA) nic nie wczytuje i nie ostrzega', async () => {
    expect(await loadPacks(BASE, reserved, fakeFetch({}).fn)).toEqual({ songs: [], packs: [], warnings: [] });
    const spa = fakeFetch({ 'packs/index.json': { raw: '<!doctype html>', type: 'text/html' } });
    expect(await loadPacks(BASE, reserved, spa.fn)).toEqual({ songs: [], packs: [], warnings: [] });
  });

  it('błąd sieci (offline bez cache) też kończy się pustą listą', async () => {
    const r = await loadPacks(BASE, reserved, () => Promise.reject(new TypeError('offline')));
    expect(r).toEqual({ songs: [], packs: [], warnings: [] });
  });

  it('wczytuje pakiet z notacją: kategoria „prywatne”, wartości domyślne, poprawne nuty', async () => {
    const { fn, calls } = fakeFetch({
      'packs/index.json': { packs: ['moje.json'] },
      'packs/moje.json': { id: 'moje', name: 'Moje nuty', songs: [song({ composer: 'Ktoś', skills: ['walc', 3] })] },
    });
    const r = await loadPacks(BASE, reserved, fn);
    expect(calls).toEqual([`${BASE}packs/index.json`, `${BASE}packs/moje.json`]);
    expect(r.warnings).toEqual([]);
    expect(r.packs).toEqual([{ id: 'moje', name: 'Moje nuty', count: 1 }]);
    expect(r.songs[0]).toMatchObject({ id: 'walc', composer: 'Ktoś', category: 'prywatne', keySig: 0, skills: ['walc'] });
  });

  it('pomija złe wpisy z ostrzeżeniem, a dobre zostawia', async () => {
    const { fn } = fakeFetch({
      'packs/index.json': { packs: ['a.json', 'brak.json', 'zly.json'] },
      'packs/a.json': {
        songs: [
          song(),
          song({ id: 'Duże litery' }),
          song({ id: 'bez-nut', R: undefined }),
          song({ id: 'zly-poziom', level: 7 }),
          song({ id: 'zla-notacja', R: 'X9q |' }),
          song({ id: 'preludium-c' }),
          song({ id: 'walc', title: 'Duplikat' }),
        ],
      },
      'packs/zly.json': { raw: '{ nie json', type: 'application/json' },
    });
    const r = await loadPacks(BASE, reserved, fn);
    expect(r.songs.map((s) => s.id)).toEqual(['walc']);
    expect(r.packs).toEqual([{ id: 'a', name: 'a', count: 1 }]);
    expect(r.warnings).toHaveLength(8);
    expect(r.warnings.join('\n')).toMatch(/Duże litery/);
    expect(r.warnings.join('\n')).toMatch(/preludium-c — identyfikator już zajęty/);
    expect(r.warnings.join('\n')).toMatch(/brak\.json: HTTP 404/);
    expect(r.warnings.join('\n')).toMatch(/zly\.json: to nie jest poprawny JSON/);
  });

  it('zły index.json daje ostrzeżenie', async () => {
    const r = await loadPacks(BASE, reserved, fakeFetch({ 'packs/index.json': { lista: [] } }).fn);
    expect(r.warnings).toEqual(['packs/index.json: oczekiwano { "packs": [...] }']);
  });

  it('wpis z MIDI: plik względem pakietu, konwersja i nadpisane pola', async () => {
    const { fn, calls } = fakeFetch({
      'packs/index.json': { packs: ['sub/p.json'] },
      'packs/sub/p.json': { songs: [{ id: 'z-midi', midi: 'midi/t.mid', title: 'Z pliku', level: 2, composer: 'Ktoś' }] },
      'packs/sub/midi/t.mid': { raw: midiBytes() },
    });
    const r = await loadPacks(BASE, reserved, fn);
    expect(r.warnings).toEqual([]);
    expect(calls).toContain(`${BASE}packs/sub/midi/t.mid`);
    expect(r.songs[0]).toMatchObject({ id: 'z-midi', title: 'Z pliku', level: 2, composer: 'Ktoś', category: 'prywatne', bpm: 120 });
    expect(r.songs[0].R).toMatch(/C4q E4q G4q/);
  });

  it('utwory z pakietów są widoczne przez getSongDef i difficultyOf', () => {
    const def: SongDef = { ...(song() as unknown as SongDef), category: 'prywatne' };
    expect(getSongDef('walc')).toBeUndefined();
    setPacks({ status: 'ready', songs: [def], packs: [] });
    expect(getPackSongDef('walc')).toBe(def);
    expect(getSongDef('walc')).toBe(def);
    expect(difficultyOf('walc')).toBeGreaterThan(40);
    expect(difficultyOf('walc')).toBeLessThanOrEqual(60);
  });
});

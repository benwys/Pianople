import { parseMidi } from '../music/midifile';
import { midiToSongDef } from '../music/midiToSong';
import { parseSong } from '../music/song';
import type { Level, SongDef } from '../music/types';

/**
 * Prywatne pakiety utworów: pliki JSON na serwerze obok aplikacji (`packs/index.json` i pakiety), poza repozytorium
 * i buildem. Brak `packs/index.json` (404) to zwykła wersja bez pakietów. Format i wdrożenie: docs/pakiety.md.
 */

export interface PackInfo {
  id: string;
  name: string;
  count: number;
}

export interface PacksState {
  /** `loading` do końca pierwszego wczytania — ekran utworu nie pokazuje wtedy „Nie znaleziono”. */
  status: 'loading' | 'ready';
  songs: SongDef[];
  packs: PackInfo[];
}

export interface PacksResult {
  songs: SongDef[];
  packs: PackInfo[];
  warnings: string[];
}

type Fetch = (url: string) => Promise<Response>;

const ID = /^[a-z0-9][a-z0-9-]*$/;

let state: PacksState = { status: 'loading', songs: [], packs: [] };
let byId = new Map<string, SongDef>();
const listeners = new Set<() => void>();

export const packsStore = {
  get: (): PacksState => state,
  subscribe(l: () => void): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

export function setPacks(next: PacksState): void {
  state = next;
  byId = new Map(next.songs.map((s) => [s.id, s]));
  for (const l of listeners) l();
}

export function getPackSongDef(id: string): SongDef | undefined {
  return byId.get(id);
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const isInt = (v: unknown, lo: number, hi: number): v is number => Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi;
const isVoices = (v: unknown): v is string | string[] => typeof v === 'string' || (Array.isArray(v) && v.length > 0 && v.every((x) => typeof x === 'string'));
const isTimeSig = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && isInt(v[0], 1, 32) && [1, 2, 4, 8, 16].includes(v[1] as number);

/** Pola opisowe wspólne dla wpisów z notacją i z MIDI; nadpisują wartości z konwersji. */
function applyMeta(def: SongDef, raw: Record<string, unknown>): string | null {
  if (raw.level !== undefined) {
    if (!isInt(raw.level, 1, 5)) return 'level musi być liczbą 1–5';
    def.level = raw.level as Level;
  }
  if (raw.bpm !== undefined) {
    if (typeof raw.bpm !== 'number' || raw.bpm < 20 || raw.bpm > 300) return 'bpm musi być liczbą 20–300';
    def.bpm = raw.bpm;
  }
  if (isStr(raw.title)) def.title = raw.title.trim();
  if (isStr(raw.composer)) def.composer = raw.composer.trim();
  if (isStr(raw.original)) def.original = raw.original.trim();
  if (isStr(raw.description)) def.description = raw.description.trim();
  if (Array.isArray(raw.skills)) def.skills = raw.skills.filter(isStr);
  return null;
}

async function songFromEntry(raw: unknown, packUrl: URL, fetchFn: Fetch): Promise<SongDef | string> {
  if (!isObj(raw)) return 'wpis nie jest obiektem';
  if (typeof raw.id !== 'string' || !ID.test(raw.id)) return `id ${JSON.stringify(raw.id)}: tylko małe litery, cyfry i „-”`;
  const id = raw.id;
  let def: SongDef;

  if (raw.midi !== undefined) {
    if (!isStr(raw.midi)) return `${id}: midi musi być ścieżką pliku`;
    const url = new URL(raw.midi, packUrl);
    let bytes: Uint8Array;
    try {
      const res = await fetchFn(url.href);
      if (!res.ok) return `${id}: ${raw.midi} — HTTP ${res.status}`;
      bytes = new Uint8Array(await res.arrayBuffer());
    } catch {
      return `${id}: nie udało się pobrać ${raw.midi}`;
    }
    const tracks = raw.tracks;
    if (tracks !== undefined && !(Array.isArray(tracks) && tracks.every((t) => isInt(t, 0, 255)))) return `${id}: tracks musi być listą numerów ścieżek`;
    if (raw.split !== undefined && !isInt(raw.split, 21, 108)) return `${id}: split musi być numerem MIDI 21–108`;
    try {
      const converted = midiToSongDef(parseMidi(bytes), {
        id,
        fileName: raw.midi,
        trackIndices: tracks as number[] | undefined,
        splitMidi: raw.split as number | undefined,
      });
      def = { ...converted.def, composer: 'Autor nieznany', description: undefined };
    } catch (e) {
      return `${id}: ${e instanceof Error ? e.message : 'zły plik MIDI'}`;
    }
  } else {
    if (!isStr(raw.title)) return `${id}: brak title`;
    if (!isInt(raw.level, 1, 5)) return `${id}: level musi być liczbą 1–5`;
    if (typeof raw.bpm !== 'number') return `${id}: brak bpm`;
    if (!isTimeSig(raw.timeSig)) return `${id}: timeSig musi mieć postać [licznik, mianownik]`;
    if (!isStr(raw.keyName)) return `${id}: brak keyName`;
    if (raw.keySig !== undefined && !isInt(raw.keySig, -7, 7)) return `${id}: keySig musi być liczbą −7…7`;
    if (raw.R === undefined && raw.L === undefined) return `${id}: brak nut (R albo L)`;
    if ((raw.R !== undefined && !isVoices(raw.R)) || (raw.L !== undefined && !isVoices(raw.L))) return `${id}: R i L muszą być tekstem albo listą tekstów`;
    if (raw.barOffset !== undefined && !isInt(raw.barOffset, 0, 9999)) return `${id}: barOffset musi być liczbą ≥ 0`;
    def = {
      id,
      title: raw.title,
      composer: 'Autor nieznany',
      level: raw.level as Level,
      category: 'prywatne',
      bpm: raw.bpm,
      timeSig: raw.timeSig,
      keySig: (raw.keySig as number | undefined) ?? 0,
      keyName: raw.keyName.trim(),
    };
    if (raw.R !== undefined) def.R = raw.R as string | string[];
    if (raw.L !== undefined) def.L = raw.L as string | string[];
    if (raw.barOffset !== undefined) def.barOffset = raw.barOffset as number;
  }

  const metaError = applyMeta(def, raw);
  if (metaError) return `${id}: ${metaError}`;
  def.category = 'prywatne';
  if (!def.description) delete def.description;
  const { song, errors } = parseSong(def);
  if (errors.length) return `${id}: ${errors[0]}`;
  if (song.notes.length === 0) return `${id}: brak nut`;
  return def;
}

/** `status: 404` także dla odpowiedzi HTML — serwer deweloperski Vite i serwery SPA oddają index.html zamiast 404. */
async function fetchJson(url: string, fetchFn: Fetch): Promise<{ status: number; data?: unknown; invalid?: boolean }> {
  const res = await fetchFn(url);
  if (!res.ok) return { status: res.status };
  if (res.headers.get('content-type')?.includes('text/html')) return { status: 404 };
  try {
    return { status: res.status, data: await res.json() };
  } catch {
    return { status: res.status, invalid: true };
  }
}

/**
 * Wczytuje `packs/index.json` (`{ "packs": ["plik.json", …] }`) i wymienione pakiety. Złe wpisy pomija z ostrzeżeniem;
 * identyfikatory zajęte przez bibliotekę wbudowaną (`reserved`) albo wcześniejszy pakiet też.
 */
export async function loadPacks(base: string, reserved: ReadonlySet<string>, fetchFn: Fetch): Promise<PacksResult> {
  const out: PacksResult = { songs: [], packs: [], warnings: [] };
  const indexUrl = new URL('packs/index.json', base);
  let index: Awaited<ReturnType<typeof fetchJson>>;
  try {
    index = await fetchJson(indexUrl.href, fetchFn);
  } catch {
    // bez sieci i bez kopii w cache — działamy na samej bibliotece wbudowanej
    return out;
  }
  if (index.status === 404) return out;
  if (!isObj(index.data) || !Array.isArray(index.data.packs)) {
    const why = index.invalid ? 'to nie jest poprawny JSON' : index.data === undefined ? `HTTP ${index.status}` : 'oczekiwano { "packs": [...] }';
    out.warnings.push(`packs/index.json: ${why}`);
    return out;
  }

  const files = index.data.packs.filter((f): f is string => isStr(f));
  const loaded = await Promise.all(
    files.map(async (file) => {
      const url = new URL(file, indexUrl);
      try {
        const res = await fetchJson(url.href, fetchFn);
        if (res.invalid) return { file, url, error: 'to nie jest poprawny JSON' };
        if (res.data === undefined) return { file, url, error: `HTTP ${res.status}` };
        return { file, url, data: res.data };
      } catch {
        return { file, url, error: 'nie udało się pobrać' };
      }
    }),
  );

  const taken = new Set(reserved);
  for (const pack of loaded) {
    if (pack.error !== undefined) {
      out.warnings.push(`${pack.file}: ${pack.error}`);
      continue;
    }
    const data = pack.data;
    if (!isObj(data) || !Array.isArray(data.songs)) {
      out.warnings.push(`${pack.file}: oczekiwano { "id", "name", "songs": [...] }`);
      continue;
    }
    const packId = isStr(data.id) ? data.id : pack.file.replace(/\.json$/i, '');
    const name = isStr(data.name) ? data.name : packId;
    const results = await Promise.all(data.songs.map((raw) => songFromEntry(raw, pack.url, fetchFn)));
    let count = 0;
    for (const r of results) {
      if (typeof r === 'string') {
        out.warnings.push(`${pack.file}: ${r}`);
      } else if (taken.has(r.id)) {
        out.warnings.push(`${pack.file}: ${r.id} — identyfikator już zajęty`);
      } else {
        taken.add(r.id);
        out.songs.push(r);
        count++;
      }
    }
    out.packs.push({ id: packId, name, count });
  }
  return out;
}

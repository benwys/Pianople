import type { Level, Song, SongCategory } from '../music/types';
import type { Progress } from '../store/progress';

/** Wyszukiwanie, filtry i sortowanie biblioteki — bez Reacta, żeby dało się to testować i liczyć dla setek utworów. */

export type LibSort = 'difficulty' | 'title' | 'composer' | 'recent';
export type LibStatus = 'all' | 'new' | 'learning' | 'mastered';
export type LibCategory = SongCategory | 'wszystkie';

export interface LibFilters {
  query: string;
  level: Level | 0;
  category: LibCategory;
  status: LibStatus;
}

export const NO_FILTERS: LibFilters = { query: '', level: 0, category: 'wszystkie', status: 'all' };

export interface LibEntry {
  song: Song;
  user: boolean;
  difficulty: number;
  stars: number;
  plays: number;
  /** Ostatnie granie (epoch ms), 0 — jeszcze nie grany. */
  last: number;
  /** Słowa do wyszukiwania, znormalizowane, każde poprzedzone spacją. */
  haystack: string;
  composerKey: string;
}

/** Małe litery bez polskich znaków i akcentów: „Łódź” → „lodz”. */
export function fold(s: string): string {
  return s
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/** Słowa z łącznikiem zostają całe („g-dur”), żeby tonacja nie rozpadała się na „g” i „dur”. */
function words(s: string): string[] {
  return fold(s)
    .split(/[^a-z0-9#-]+/)
    .map((w) => w.replace(/^-+|-+$/g, ''))
    .filter(Boolean);
}

/** Słowa utworu do wyszukiwania; złożone („c-dur”) także w częściach, żeby „dur” też trafiało. */
function haystackOf(text: string): string {
  const out = words(text);
  for (const w of out.slice()) if (w.includes('-')) out.push(...w.split('-').filter(Boolean));
  return ` ${out.join(' ')}`;
}

const ANONYMOUS = /^(melodia|kolęda|autor nieznany|tradycyjn)/i;

/**
 * Klucz sortowania po kompozytorze: nazwisko („Ludwig van Beethoven” → „beethoven ludwig van”).
 * Melodie ludowe, kolędy i utwory anonimowe trafiają na koniec, zebrane razem.
 */
export function composerKey(composer: string): string {
  const name = composer.replace(/\(.*?\)/g, '').split(',')[0].trim();
  if (!name || ANONYMOUS.test(name)) return `~${fold(name)}`;
  const parts = name.split(/\s+/);
  const last = parts.pop() ?? '';
  return fold([last, ...parts].join(' '));
}

/** Nazwisko do podpisu strony („Beethoven”) albo „Tradycyjne”. */
export function composerLabel(composer: string): string {
  const key = composerKey(composer);
  if (key.startsWith('~')) return 'Tradycyjne';
  const name = composer.replace(/\(.*?\)/g, '').split(',')[0].trim();
  return name.split(/\s+/).pop() ?? name;
}

/** Najlepszy wynik i ostatnie granie utworu ze wszystkich wariantów rąk (`id|hands`). */
export function songRecords(p: Progress): Map<string, { stars: number; plays: number; last: number }> {
  const out = new Map<string, { stars: number; plays: number; last: number }>();
  for (const [key, r] of Object.entries(p.songs)) {
    const id = key.slice(0, key.lastIndexOf('|'));
    const prev = out.get(id);
    out.set(id, {
      stars: Math.max(prev?.stars ?? 0, r.stars),
      plays: (prev?.plays ?? 0) + r.plays,
      last: Math.max(prev?.last ?? 0, r.last),
    });
  }
  return out;
}

export function makeEntry(song: Song, user: boolean, difficulty: number, rec?: { stars: number; plays: number; last: number }): LibEntry {
  return {
    song,
    user,
    difficulty,
    stars: rec?.stars ?? 0,
    plays: rec?.plays ?? 0,
    last: rec?.last ?? 0,
    haystack: haystackOf([song.title, song.original ?? '', song.composer, song.keyName, song.category].join(' ')),
    composerKey: composerKey(song.composer),
  };
}

export function statusOf(e: LibEntry): Exclude<LibStatus, 'all'> {
  if (e.plays === 0 && e.stars === 0) return 'new';
  return e.stars >= 3 ? 'mastered' : 'learning';
}

/** Każde słowo zapytania musi być początkiem któregoś słowa utworu: „lodz” znajdzie „Łódź”, ale nie „młodzież”. */
export function matchesQuery(e: LibEntry, query: string): boolean {
  return words(query).every((w) => e.haystack.includes(` ${w}`));
}

/** Czy wpis przechodzi przez filtry; `skip` pomija jeden filtr — do liczników przy opcjach. */
export function matches(e: LibEntry, f: LibFilters, skip?: keyof LibFilters): boolean {
  if (skip !== 'level' && f.level !== 0 && e.song.level !== f.level) return false;
  if (skip !== 'category' && f.category !== 'wszystkie' && e.song.category !== f.category) return false;
  if (skip !== 'status' && f.status !== 'all' && statusOf(e) !== f.status) return false;
  if (skip !== 'query' && f.query.trim() && !matchesQuery(e, f.query)) return false;
  return true;
}

const collator = new Intl.Collator('pl', { sensitivity: 'base', numeric: true });

const COMPARE: Record<LibSort, (a: LibEntry, b: LibEntry) => number> = {
  difficulty: (a, b) => Number(b.user) - Number(a.user) || a.difficulty - b.difficulty || collator.compare(a.song.title, b.song.title),
  title: (a, b) => collator.compare(a.song.title, b.song.title),
  composer: (a, b) =>
    Number(a.composerKey.startsWith('~')) - Number(b.composerKey.startsWith('~')) ||
    collator.compare(a.composerKey, b.composerKey) ||
    a.difficulty - b.difficulty ||
    collator.compare(a.song.title, b.song.title),
  recent: (a, b) => b.last - a.last || a.difficulty - b.difficulty,
};

export function filterAndSort(entries: LibEntry[], f: LibFilters, sort: LibSort): LibEntry[] {
  return entries.filter((e) => matches(e, f)).sort(COMPARE[sort]);
}

/** Ile wpisów zostaje dla każdej wartości jednego filtra, przy pozostałych filtrach bez zmian. */
export function facetCounts<K extends 'level' | 'category' | 'status'>(entries: LibEntry[], f: LibFilters, key: K): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of entries) {
    if (!matches(e, f, key)) continue;
    const v = key === 'level' ? String(e.song.level) : key === 'category' ? e.song.category : statusOf(e);
    out.set(v, (out.get(v) ?? 0) + 1);
  }
  return out;
}

/** Podpis jednego wpisu, z którego składa się zakres strony („A–D”, „Bach – Chopin”, „poziom 2”). */
function sortLabel(e: LibEntry, sort: LibSort): string | null {
  switch (sort) {
    case 'title':
      return e.song.title.trim().charAt(0).toLocaleUpperCase('pl');
    case 'composer':
      return composerLabel(e.song.composer);
    case 'difficulty':
      return e.user ? 'własne' : `poz. ${e.song.level}`;
    case 'recent':
      return null;
  }
}

/** Zakres strony do podpisu przy stronicowaniu, np. „A–D”. */
export function pageRange(page: LibEntry[], sort: LibSort): string {
  if (!page.length) return '';
  const a = sortLabel(page[0], sort);
  const b = sortLabel(page[page.length - 1], sort);
  if (!a || !b) return '';
  return a === b ? a : `${a} – ${b}`;
}

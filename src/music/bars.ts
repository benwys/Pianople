import type { Song } from './types';

/**
 * Numeracja taktów jak w nutach: przedtakt to takt 0, pierwszy pełny takt to 1.
 * Bez przedtaktu utwór zaczyna się od taktu 1. `barOffset` przesuwa numerację fragmentów
 * (wycinek taktów 9–16 ma offset 8) — funkcje zwracają numery z całości, a `barStart`/`barEnd`
 * odejmują offset, żeby przeliczyć numer na pozycję w nutach.
 */
type BarInfo = Pick<Song, 'pickup' | 'barLength' | 'totalBeats'> & { barOffset?: number };

const EPS = 1e-6;

const offsetOf = (song: BarInfo) => song.barOffset ?? 0;

/** Numer taktu, w którym leży dana pozycja (w ćwierćnutach od początku utworu). */
export function barOfBeat(song: BarInfo, beat: number): number {
  const offset = offsetOf(song);
  if (song.pickup > 0 && beat < song.pickup - EPS) return offset;
  return Math.floor((beat - song.pickup) / song.barLength + EPS) + 1 + offset;
}

/** Początek taktu w ćwierćnutach. */
export function barStart(song: BarInfo, bar: number): number {
  const local = bar - offsetOf(song);
  if (local <= 0) return 0;
  return song.pickup + (local - 1) * song.barLength;
}

/** Koniec taktu (początek następnego), przycięty do długości utworu. */
export function barEnd(song: BarInfo, bar: number): number {
  const local = bar - offsetOf(song);
  const end = local <= 0 ? song.pickup : song.pickup + local * song.barLength;
  return Math.min(end, song.totalBeats);
}

/** Pierwszy i ostatni numer taktu w utworze. */
export function barRange(song: BarInfo): { first: number; last: number } {
  const offset = offsetOf(song);
  return { first: (song.pickup > 0 ? 0 : 1) + offset, last: barOfBeat(song, Math.max(0, song.totalBeats - 1e-3)) };
}

/** Numer taktu do wyświetlenia: lokalny indeks taktu plus przesunięcie fragmentu. */
export function displayBarNumber(index: number, offset: number): number {
  return index + offset;
}

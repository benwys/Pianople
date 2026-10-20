import type { Song } from './types';

/**
 * Numeracja taktów jak w nutach: przedtakt to takt 0, pierwszy pełny takt to 1.
 * Bez przedtaktu utwór zaczyna się od taktu 1.
 */
type BarInfo = Pick<Song, 'pickup' | 'barLength' | 'totalBeats'>;

const EPS = 1e-6;

/** Numer taktu, w którym leży dana pozycja (w ćwierćnutach od początku utworu). */
export function barOfBeat(song: BarInfo, beat: number): number {
  if (song.pickup > 0 && beat < song.pickup - EPS) return 0;
  return Math.floor((beat - song.pickup) / song.barLength + EPS) + 1;
}

/** Początek taktu w ćwierćnutach. */
export function barStart(song: BarInfo, bar: number): number {
  if (bar <= 0) return 0;
  return song.pickup + (bar - 1) * song.barLength;
}

/** Koniec taktu (początek następnego), przycięty do długości utworu. */
export function barEnd(song: BarInfo, bar: number): number {
  const end = bar <= 0 ? song.pickup : song.pickup + bar * song.barLength;
  return Math.min(end, song.totalBeats);
}

/** Pierwszy i ostatni numer taktu w utworze. */
export function barRange(song: BarInfo): { first: number; last: number } {
  return { first: song.pickup > 0 ? 0 : 1, last: barOfBeat(song, Math.max(0, song.totalBeats - 1e-3)) };
}

import { barEnd, barRange, barStart } from './bars';
import { computeStats } from './song';
import type { Hand, Song } from './types';

const EPS = 1e-9;

/** Przycina numery taktów do zakresu utworu i porządkuje je (od ≤ do). */
export function normalizeBarRange(song: Pick<Song, 'pickup' | 'barLength' | 'totalBeats'>, fromBar: number, toBar: number): { from: number; to: number } {
  const { first, last } = barRange(song);
  const clamp = (v: number, fallback: number) => (Number.isFinite(v) ? Math.max(first, Math.min(last, Math.round(v))) : fallback);
  let from = clamp(fromBar, first);
  let to = clamp(toBar, last);
  if (from > to) [from, to] = [to, from];
  return { from, to };
}

/** Utwór złożony tylko z taktów `fromBar`–`toBar` (numeracja jak w `bars.ts`). */
export function sliceSong(song: Song, fromBar: number, toBar: number): Song {
  const { from, to } = normalizeBarRange(song, fromBar, toBar);
  const { first, last } = barRange(song);
  if (from === first && to === last) return song;

  const lo = barStart(song, from);
  const hi = barEnd(song, to);
  const notes = song.notes.filter((n) => n.start >= lo - EPS && n.start < hi - EPS);
  const hands = (['R', 'L'] as Hand[]).filter((h) => notes.some((n) => n.hand === h));
  const range: [number, number] = notes.length ? [Math.min(...notes.map((n) => n.midi)), Math.max(...notes.map((n) => n.midi))] : [60, 72];
  const sliced: Song = {
    ...song,
    notes,
    totalBeats: hi,
    hands,
    range,
    stats: { noteCount: 0, seconds: 0, notesPerSecond: 0, maxChord: 0, blackKeys: 0, span: 0, complexity: 0 },
  };
  sliced.stats = computeStats(sliced);
  return sliced;
}

import { barEnd, barRange, barStart } from './bars';
import type { DynamicMark, Hairpin, PedalMark } from './marks';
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

/** Znaczniki z wycinka: nuty zachowują bezwzględne czasy, więc znaki też. */
function sliceMarks(song: Song, lo: number, hi: number, hands: Hand[]) {
  const inside = (beat: number) => beat >= lo - EPS && beat < hi - EPS;
  const pedal: PedalMark[] = [];
  if (song.pedal?.length) {
    let pressed = false;
    for (const m of song.pedal) if (m.beat < lo - EPS) pressed = m.kind !== 'up';
    const atLo = song.pedal.filter((m) => Math.abs(m.beat - lo) < EPS);
    const startsPressed = atLo.length
      ? atLo[atLo.length - 1].kind !== 'up'
      : pressed;
    if (startsPressed && !atLo.some((m) => m.kind === 'down')) pedal.push({ beat: lo, kind: 'down' });
    for (const m of song.pedal) if (inside(m.beat)) pedal.push({ beat: m.beat, kind: m.kind });
  }

  const dynamics: DynamicMark[] = [];
  for (const hand of hands) {
    const atLo = (song.dynamics ?? []).some((m) => m.hand === hand && Math.abs(m.beat - lo) < EPS);
    if (atLo) continue;
    const before = (song.dynamics ?? [])
      .filter((m) => m.hand === hand && m.beat < lo - EPS)
      .sort((a, b) => a.beat - b.beat)
      .pop();
    if (before) dynamics.push({ beat: lo, level: before.level, hand });
  }
  for (const m of song.dynamics ?? []) if (inside(m.beat) && hands.includes(m.hand)) dynamics.push({ ...m });
  dynamics.sort((a, b) => a.beat - b.beat || a.hand.localeCompare(b.hand));

  const hairpins: Hairpin[] = [];
  for (const h of song.hairpins ?? []) {
    const start = Math.max(h.start, lo);
    const end = Math.min(h.end, hi);
    if (end > start + EPS && hands.includes(h.hand)) hairpins.push({ ...h, start, end });
  }
  return { pedal, dynamics, hairpins };
}

/** Utwór złożony tylko z taktów `fromBar`–`toBar` (numeracja i `barOffset` jak w `bars.ts`). */
export function sliceSong(song: Song, fromBar: number, toBar: number): Song {
  const { from, to } = normalizeBarRange(song, fromBar, toBar);
  const { first, last } = barRange(song);
  if (from === first && to === last) return song;

  const lo = barStart(song, from);
  const hi = barEnd(song, to);
  const notes = song.notes.filter((n) => n.start >= lo - EPS && n.start < hi - EPS);
  const hands = (['R', 'L'] as Hand[]).filter((h) => notes.some((n) => n.hand === h));
  const range: [number, number] = notes.length ? [Math.min(...notes.map((n) => n.midi)), Math.max(...notes.map((n) => n.midi))] : [60, 72];
  const marks = sliceMarks(song, lo, hi, hands);
  const sliced: Song = {
    ...song,
    notes,
    totalBeats: hi,
    hands,
    range,
    stats: { noteCount: 0, seconds: 0, notesPerSecond: 0, maxChord: 0, blackKeys: 0, span: 0, complexity: 0 },
  };
  delete sliced.pedal;
  delete sliced.dynamics;
  delete sliced.hairpins;
  if (marks.pedal.length) sliced.pedal = marks.pedal;
  if (marks.dynamics.length) sliced.dynamics = marks.dynamics;
  if (marks.hairpins.length) sliced.hairpins = marks.hairpins;
  sliced.stats = computeStats(sliced);
  return sliced;
}

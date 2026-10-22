import type { DynamicLevel, DynamicMark, Hairpin, PedalMark } from './marks';
import type { Hand, NoteEvent, Song } from './types';

/**
 * Odsłuch utworu: nuty z czasem w ćwierćnutach i siłą 0–1.
 * Pedał wydłuża dźwięki (do puszczenia/zmiany, najwyżej 6 s), dynamika i widełki
 * ustawiają głośność osobno dla każdej ręki.
 */
export interface PlaybackNote {
  midi: number;
  start: number;
  dur: number;
  vel: number;
}

/** Odcinek wciśniętego pedału; `change` na końcu oznacza zmianę (pedał wciśnięty od razu od nowa). */
export interface PedalSpan {
  start: number;
  end: number;
  change?: boolean;
}

const EPS = 1e-9;
const MAX_PEDAL_SECONDS = 6;

const DEFAULT_VELOCITY = 0.7;

const LEVELS: DynamicLevel[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];
const LEVEL_VELOCITY: Record<DynamicLevel, number> = {
  pp: 0.35,
  p: 0.5,
  mp: 0.6,
  mf: 0.7,
  f: 0.85,
  ff: 1,
};

/** Odcinki, w których pedał jest wciśnięty. Zmiana zamyka poprzedni odcinek i otwiera następny. */
export function pedalSpans(pedal: PedalMark[] | undefined, totalBeats: number): PedalSpan[] {
  if (!pedal?.length) return [];
  const end = Number.isFinite(totalBeats) ? Math.max(0, totalBeats) : totalBeats;
  const marks = [...pedal].sort((a, b) => a.beat - b.beat);
  const spans: PedalSpan[] = [];
  let open: number | null = null;
  const close = (at: number, change = false) => {
    if (open === null) return;
    const stop = Math.max(open, at);
    if (stop > open + EPS) spans.push(change ? { start: open, end: stop, change: true } : { start: open, end: stop });
    open = null;
  };
  for (const mark of marks) {
    if (mark.kind === 'down') {
      close(mark.beat);
      open = Math.max(0, mark.beat);
    } else if (mark.kind === 'up') {
      close(mark.beat);
    } else {
      close(mark.beat, true);
      open = Math.max(0, mark.beat);
    }
  }
  close(end);
  return spans;
}

/** Czy pedał jest wciśnięty w danym momencie (kreska na spadających nutach i lampka). */
export function pedalPressedAt(pedal: PedalMark[] | undefined, beat: number): boolean {
  if (!pedal?.length) return false;
  return pedalSpans(pedal, Infinity).some((s) => beat >= s.start - EPS && beat < s.end - EPS);
}

interface HandCurve {
  marks: DynamicMark[];
  hairpins: Hairpin[];
}

function curveFor(song: Song, hand: Hand): HandCurve {
  return {
    marks: (song.dynamics ?? []).filter((m) => m.hand === hand).sort((a, b) => a.beat - b.beat),
    hairpins: (song.hairpins ?? []).filter((h) => h.hand === hand).sort((a, b) => a.start - b.start),
  };
}

function lastMark(curve: HandCurve, beat: number): DynamicMark | null {
  let found: DynamicMark | null = null;
  for (const mark of curve.marks) {
    if (mark.beat > beat + EPS) break;
    found = mark;
  }
  return found;
}

function nearestLevel(value: number): number {
  let best = 0;
  for (let i = 1; i < LEVELS.length; i++) {
    if (Math.abs(LEVEL_VELOCITY[LEVELS[i]] - value) < Math.abs(LEVEL_VELOCITY[LEVELS[best]] - value)) best = i;
  }
  return best;
}

/** Cel widełek: następna dynamika albo jeden stopień w stronę crescendo/diminuendo. */
function hairpinTarget(curve: HandCurve, hairpin: Hairpin, from: number): number {
  const next = curve.marks.find((m) => m.beat > hairpin.start + EPS);
  if (next) return LEVEL_VELOCITY[next.level];
  const step = hairpin.kind === 'cresc' ? 1 : -1;
  const index = Math.max(0, Math.min(LEVELS.length - 1, nearestLevel(from) + step));
  return LEVEL_VELOCITY[LEVELS[index]];
}

/**
 * Siła w chwili `beat` dla jednej ręki. Widełki interpolują od dynamiki na początku
 * do następnej dynamiki (albo o stopień), a osiągnięty poziom trzyma się do kolejnej dynamiki.
 * `before`: liczą się tylko widełki zaczęte wcześniej — poziom na początku widełek nie zależy od nich samych
 * ani od innych zaczętych w tej samej chwili (dwa głosy jednej ręki), więc rekurencja zawsze się kończy.
 */
function velocityAt(curve: HandCurve, beat: number, before = Infinity): number {
  const mark = lastMark(curve, beat);
  const markBeat = mark?.beat ?? -Infinity;

  // widełki aktywne w tej chwili — ostatnie rozpoczęte mają pierwszeństwo
  let active: Hairpin | null = null;
  for (const hp of curve.hairpins) {
    if (hp.start >= before - EPS || hp.end <= hp.start + EPS) continue;
    if (beat < hp.start - EPS || beat >= hp.end - EPS) continue;
    if (!active || hp.start > active.start + EPS) active = hp;
  }
  if (active) {
    const from = velocityAt(curve, active.start, active.start);
    const to = hairpinTarget(curve, active, from);
    const progress = Math.max(0, Math.min(1, (beat - active.start) / (active.end - active.start)));
    return from + (to - from) * progress;
  }

  // widełki już zakończone: ich cel obowiązuje do następnego znaku dynamiki
  let held: Hairpin | null = null;
  for (const hp of curve.hairpins) {
    if (hp.start >= before - EPS || hp.end > beat + EPS) continue;
    if (hp.start < markBeat - EPS) continue;
    if (!held || hp.end > held.end + EPS) held = hp;
  }
  if (held) {
    const from = velocityAt(curve, held.start, held.start);
    return hairpinTarget(curve, held, from);
  }

  return mark ? LEVEL_VELOCITY[mark.level] : DEFAULT_VELOCITY;
}

/**
 * Nuty do syntezatora (`start`/`dur` w ćwierćnutach). `notes` pozwala podać
 * wybraną rękę albo fragment — pedał i dynamika liczą się z całego utworu.
 */
export function playbackNotes(song: Song, notes: NoteEvent[] = song.notes): PlaybackNote[] {
  const spans = pedalSpans(song.pedal, song.totalBeats);
  // 6 s w tempie utworu: bpm to ćwierćnuty na minutę
  const maxBeats = Math.max(0, (song.bpm * MAX_PEDAL_SECONDS) / 60);
  const curves: Record<Hand, HandCurve> = { R: curveFor(song, 'R'), L: curveFor(song, 'L') };

  return notes.map((note) => {
    const vel = velocityAt(curves[note.hand], note.start);
    const span = spans.find((s) => note.start >= s.start - EPS && note.start < s.end - EPS);
    if (!span) return { midi: note.midi, start: note.start, dur: note.dur, vel };
    const stop = Math.min(span.end, note.start + maxBeats);
    // pedał przedłuża wybrzmiewanie, ale nie skraca nuty trzymanej palcem dłużej niż on
    return { midi: note.midi, start: note.start, dur: Math.max(note.dur, stop - note.start), vel };
  });
}

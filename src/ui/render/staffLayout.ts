import type { Hand, HandSelection, NoteEvent } from '../../music/types';

/**
 * Czysta logika układu pięciolinii: takty, dzielenie nut na symbole, belki,
 * pauzy, kierunki laseczek, sekundy w akordach i grupy triol.
 * Moduł nie zna canvasu, dzięki czemu jest testowany w Vitest.
 */

export const LAYOUT_EPS = 1e-6;

export interface BarSpan {
  /** Numer taktu: przedtakt to 0, pierwszy pełny takt to 1. */
  index: number;
  start: number;
  end: number;
}

/** Podział utworu na takty (łącznie z przyciętym przedtaktem i ostatnim taktem). */
export function barSpans(pickup: number, barLength: number, totalBeats: number): BarSpan[] {
  if (!(barLength > LAYOUT_EPS) || !(totalBeats > LAYOUT_EPS)) return [];
  const spans: BarSpan[] = [];
  let bar = 1;
  if (pickup > LAYOUT_EPS) {
    spans.push({ index: 0, start: 0, end: Math.min(pickup, totalBeats) });
  }
  let t = pickup > LAYOUT_EPS ? pickup : 0;
  while (t < totalBeats - LAYOUT_EPS) {
    spans.push({ index: bar++, start: t, end: Math.min(t + barLength, totalBeats) });
    t += barLength;
  }
  return spans;
}

/** Długość grupy wiązania i jednostki metrycznej w ćwierćnutach. */
export function beatGroupLength(timeSig: [number, number]): number {
  const [num, den] = timeSig;
  if (den === 8 && num % 3 === 0) return 1.5;
  return 4 / den;
}

export function barLengthOf(timeSig: [number, number]): number {
  return (timeSig[0] * 4) / timeSig[1];
}

function barStartAt(beat: number, pickup: number, barLength: number): number {
  if (pickup > LAYOUT_EPS && beat < pickup - LAYOUT_EPS) return 0;
  return pickup + Math.floor((beat - pickup) / barLength + LAYOUT_EPS) * barLength;
}

export interface RhythmSymbol {
  start: number;
  dur: number;
  /** Wartość nominalna: 4 = cała, 2 = półnuta, 1 = ćwierćnuta, 0.5 = ósemka, 0.25 = szesnastka. */
  base: number;
  dots: 0 | 1 | 2;
  /** Triola: nominalna wartość jest mnożona przez 2/3. */
  triplet: boolean;
}

export interface SplitOptions {
  /** Najdłuższa wartość, która może dostać kropkę (domyślnie bez ograniczenia). */
  maxDottedValue?: number;
}

interface Value {
  dur: number;
  base: number;
  dots: 2 | 1 | 0;
}

// Tylko pojedyncze kropki — zgodnie z notacją źródłową. Wartości z dwiema
// kropkami rozbijamy na symbole połączone łukiem.
const VALUES: Value[] = [
  { dur: 4, base: 4, dots: 0 },
  { dur: 3, base: 2, dots: 1 },
  { dur: 2, base: 2, dots: 0 },
  { dur: 1.5, base: 1, dots: 1 },
  { dur: 1, base: 1, dots: 0 },
  { dur: 0.75, base: 0.5, dots: 1 },
  { dur: 0.5, base: 0.5, dots: 0 },
  { dur: 0.375, base: 0.25, dots: 1 },
  { dur: 0.25, base: 0.25, dots: 0 },
];

export function tripletValue(dur: number): Value | null {
  for (const base of [4, 2, 1, 0.5, 0.25]) {
    if (Math.abs(dur - (base * 2) / 3) < 1e-3) return { dur: (base * 2) / 3, base, dots: 0 };
  }
  return null;
}

export function isTripletDuration(dur: number): boolean {
  return tripletValue(dur) !== null;
}

/**
 * Dzieli nutę (start i długość w ćwierćnutach) na symbole notacyjne.
 * Cięcia wypadają na liniach taktowych oraz — dla nut zaczynających się poza
 * pulsem — na granicy najbliższej grupy metrycznej. Dzięki temu ćwierćnuta
 * rozpoczęta na „i” nie jest zapisywana jako synkopa przez cały takt.
 */
export function splitIntoSymbols(start: number, dur: number, barStarts: number[], beatGroup: number): RhythmSymbol[];
export function splitIntoSymbols(
  start: number,
  dur: number,
  barStarts: number[],
  beatGroup: number,
  opts: SplitOptions,
): RhythmSymbol[];
export function splitIntoSymbols(
  start: number,
  dur: number,
  barStarts: number[],
  beatGroup: number,
  opts: SplitOptions = {},
): RhythmSymbol[] {
  if (!(dur > LAYOUT_EPS)) return [];
  const group = beatGroup > LAYOUT_EPS ? beatGroup : 1;
  const maxDotted = opts.maxDottedValue ?? Infinity;
  const end = start + dur;
  const starts = [...new Set(barStarts)].filter((b) => Number.isFinite(b)).sort((a, b) => a - b);

  // Triola jest pojedynczym symbolem (o ile nie przecina linii taktowej).
  const triplet = tripletValue(dur);
  if (triplet && !starts.some((b) => b > start + LAYOUT_EPS && b < end - LAYOUT_EPS)) {
    return [{ start, dur, base: triplet.base, dots: 0, triplet: true }];
  }

  const out: RhythmSymbol[] = [];
  const cuts = starts.filter((b) => b > start + LAYOUT_EPS && b < end - LAYOUT_EPS);
  const emitChunk = (chunkStart: number, chunkEnd: number) => {
    let pos = chunkStart;
    while (pos < chunkEnd - LAYOUT_EPS) {
      const remaining = chunkEnd - pos;
      let barStart = 0;
      for (const b of starts) {
        if (b <= pos + LAYOUT_EPS) barStart = b;
        else break;
      }
      const groupStart = barStart + Math.floor((pos - barStart) / group + 1e-9) * group;
      const onGroup = Math.abs(pos - groupStart) < 1e-5;
      const limit = onGroup ? remaining : Math.min(remaining, groupStart + group - pos);
      let value: Value | null = null;
      for (const candidate of VALUES) {
        if (candidate.dur > limit + LAYOUT_EPS) continue;
        if (candidate.dots > 0 && candidate.dur > maxDotted + LAYOUT_EPS) continue;
        value = candidate;
        break;
      }
      if (!value) {
        // Awaryjnie: najkrótszy obsługiwany symbol (np. reszta z dokładnością do 1e-6).
        value = { dur: Math.min(remaining, 0.25), base: 0.25, dots: 0 };
      }
      out.push({ start: pos, dur: value.dur, base: value.base, dots: value.dots, triplet: false });
      pos += value.dur;
    }
  };

  let fromBar = start;
  for (const cut of cuts) {
    emitChunk(fromBar, cut);
    fromBar = cut;
  }
  emitChunk(fromBar, end);
  return out;
}

export interface BeamNoteLike {
  start: number;
  dur: number;
  voice: number;
  /** Wartość nominalna (bez wpływu trioli). */
  base?: number;
  rest?: boolean;
}

function baseOfDuration(dur: number): number {
  const triplet = tripletValue(dur);
  if (triplet) return triplet.base;
  for (const v of VALUES) if (Math.abs(v.dur - dur) < 1e-3) return v.base;
  return dur <= 0.25 + LAYOUT_EPS ? 0.25 : dur <= 0.5 + LAYOUT_EPS ? 0.5 : dur <= 1 + LAYOUT_EPS ? 1 : 2;
}

/**
 * Grupuje kolejne ósemki/szesnastki (także z kropką i triole) w belki.
 * Grupa nie przekracza pulsu metrycznego, głosu ani taktu; pauza lub przerwa
 * w brzmieniu głosu zamyka grupę. Zwracane są tylko grupy co najmniej 2 nut.
 */
export function beamGroups<T extends BeamNoteLike>(events: T[], timeSig: [number, number], pickup: number): T[][] {
  const barLength = barLengthOf(timeSig);
  const group = beatGroupLength(timeSig);
  const byVoice = new Map<number, T[]>();
  for (const e of events) {
    const list = byVoice.get(e.voice);
    if (list) list.push(e);
    else byVoice.set(e.voice, [e]);
  }
  const out: T[][] = [];
  for (const list of byVoice.values()) {
    list.sort((a, b) => a.start - b.start || b.dur - a.dur);
    let current: T[] = [];
    let previousStart = -Infinity;
    let previousEnd = -Infinity;
    let key = '';
    const flush = () => {
      if (current.length >= 2) out.push(current);
      current = [];
      previousStart = -Infinity;
      previousEnd = -Infinity;
      key = '';
    };
    for (const e of list) {
      if (e.rest) {
        flush();
        continue;
      }
      const base = e.base ?? baseOfDuration(e.dur);
      if (base > 0.5 + LAYOUT_EPS) {
        flush();
        continue;
      }
      const barStart = barStartAt(e.start, pickup, barLength);
      const groupIndex = Math.floor((e.start - barStart) / group + LAYOUT_EPS);
      const nextKey = `${barStart.toFixed(4)}:${groupIndex}`;
      if (current.length && (nextKey !== key || e.start > previousEnd + LAYOUT_EPS)) flush();
      // Ten sam moment w akordzie liczymy raz — kolejne nuty mają wspólną laseczkę.
      if (current.length && Math.abs(e.start - previousStart) < LAYOUT_EPS) continue;
      current.push(e);
      key = nextKey;
      previousStart = e.start;
      previousEnd = e.start + e.dur;
    }
    flush();
  }
  out.sort((a, b) => a[0].start - b[0].start || a[0].voice - b[0].voice);
  return out;
}

/**
 * Kierunek laseczki: przy dwóch głosach w dłoni głos 0 do góry, głos 1 w dół,
 * w jednogłosie — według średniej wysokości (jak dotychczas).
 */
export function stemDirection(steps: number[], middleStep: number, voice = 0, multiVoice = false): boolean {
  if (multiVoice) return voice === 0;
  if (!steps.length) return true;
  // reguła sztycharska: decyduje nuta najdalej od środkowej linii (przy remisie — w dół)
  const lo = Math.min(...steps);
  const hi = Math.max(...steps);
  return middleStep - lo > hi - middleStep;
}

/**
 * Przesunięcia nut w akordzie, które leżą o sekundę od sąsiada.
 * 0 = nuta po zwykłej stronie laseczki, 1 = po przeciwnej (laska w górę — w prawo, w dół — w lewo).
 * Jak w sztychu: przy lasce w górę liczymy od dołu, przy lasce w dół — od góry.
 * Wynik zachowuje kolejność wejściową.
 */
export function secondOffsets(steps: number[], up = true): number[] {
  const offsets = new Array<number>(steps.length).fill(0);
  if (steps.length < 2) return offsets;
  const dir = up ? 1 : -1;
  const order = steps.map((_, i) => i).sort((a, b) => dir * (steps[a] - steps[b]) || a - b);
  let previousStep = Number.NaN;
  let previousOffset = 0;
  for (const i of order) {
    const step = steps[i];
    const second = Number.isFinite(previousStep) && Math.abs(Math.abs(step - previousStep) - 1) < LAYOUT_EPS;
    offsets[i] = second ? (previousOffset === 0 ? 1 : 0) : 0;
    previousStep = step;
    previousOffset = offsets[i];
  }
  return offsets;
}

/**
 * Kolumny znaków chromatycznych w akordzie (0 = najbliżej główek). Od najwyższego dźwięku:
 * znak idzie do pierwszej kolumny, w której sąsiedzi są co najmniej o sekstę dalej.
 */
export function accidentalColumns(steps: number[]): number[] {
  const out = new Array<number>(steps.length).fill(0);
  const columns: number[][] = [];
  const order = steps.map((_, i) => i).sort((a, b) => steps[b] - steps[a] || a - b);
  for (const i of order) {
    let c = columns.findIndex((col) => col.every((s) => Math.abs(s - steps[i]) >= 6));
    if (c < 0) {
      c = columns.length;
      columns.push([]);
    }
    columns[c].push(steps[i]);
    out[i] = c;
  }
  return out;
}

export interface SpacingColumn {
  beat: number;
  /** Miejsce potrzebne na lewo i na prawo od punktu nuty (w odstępach pięciolinii). */
  left: number;
  right: number;
}

export interface SpacingMap {
  beats: number[];
  xs: number[];
  /** Odstępy na ćwierćnutę poza mapą (przed pierwszą i za ostatnią kolumną). */
  ppb: number;
}

/**
 * Odstępy proporcjonalne do czasu, rozciągnięte tam, gdzie symbole by się zderzyły
 * (znaki chromatyczne, kreski taktowe, sekundy, kropki). Przesuwanie po takiej mapie
 * zostaje ciągłe — zmienia się tylko lokalnie prędkość.
 */
export function spacingMap(columns: SpacingColumn[], ppb: number, pad = 0.4): SpacingMap {
  const sorted = [...columns].sort((a, b) => a.beat - b.beat);
  const merged: SpacingColumn[] = [];
  for (const c of sorted) {
    const last = merged[merged.length - 1];
    if (last && c.beat - last.beat < LAYOUT_EPS) {
      last.left = Math.max(last.left, c.left);
      last.right = Math.max(last.right, c.right);
    } else merged.push({ ...c });
  }
  const beats: number[] = [];
  const xs: number[] = [];
  merged.forEach((c, i) => {
    beats.push(c.beat);
    if (i === 0) xs.push(0);
    else {
      const prev = merged[i - 1];
      xs.push(xs[i - 1] + Math.max(ppb * (c.beat - prev.beat), prev.right + c.left + pad));
    }
  });
  return { beats, xs, ppb };
}

/** Położenie uderzenia na mapie odstępów (interpolacja liniowa między kolumnami). */
export function xAt(map: SpacingMap, beat: number): number {
  const { beats, xs, ppb } = map;
  const n = beats.length;
  if (!n) return beat * ppb;
  if (beat <= beats[0]) return xs[0] + (beat - beats[0]) * ppb;
  if (beat >= beats[n - 1]) return xs[n - 1] + (beat - beats[n - 1]) * ppb;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (beats[mid] <= beat) lo = mid;
    else hi = mid;
  }
  const t = (beat - beats[lo]) / (beats[hi] - beats[lo]);
  return xs[lo] + t * (xs[hi] - xs[lo]);
}

export interface RestOptions {
  hands: HandSelection;
  barLength: number;
  pickup: number;
  totalBeats: number;
  /** Długość pulsu metrycznego w ćwierćnutach. */
  beatGroup: number;
}

export interface LayoutRest {
  hand: Hand;
  voice: number;
  start: number;
  dur: number;
  /** Symbol pauzy (nominalna wartość i kropki). */
  base: number;
  dots: number;
  /** Cały pusty takt — symbol pauzy cało­taktowej, wyśrodkowany w takcie. */
  wholeBar: boolean;
}

function soundIntervals(notes: NoteEvent[], from: number, to: number): [number, number][] {
  const intervals: [number, number][] = [];
  for (const n of notes) {
    const a = Math.max(from, n.start);
    const b = Math.min(to, n.start + n.dur);
    if (b - a > LAYOUT_EPS) intervals.push([a, b]);
  }
  intervals.sort((x, y) => x[0] - y[0]);
  const merged: [number, number][] = [];
  for (const interval of intervals) {
    const last = merged[merged.length - 1];
    if (last && interval[0] <= last[1] + LAYOUT_EPS) last[1] = Math.max(last[1], interval[1]);
    else merged.push([...interval]);
  }
  return merged;
}

function silenceGaps(notes: NoteEvent[], from: number, to: number): [number, number][] {
  const gaps: [number, number][] = [];
  let at = from;
  for (const [a, b] of soundIntervals(notes, from, to)) {
    if (a > at + LAYOUT_EPS) gaps.push([at, a]);
    at = Math.max(at, b);
  }
  if (to > at + LAYOUT_EPS) gaps.push([at, to]);
  return gaps;
}

/**
 * Pauzy dla wyświetlanych dłoni. Głos 0 dostaje pauzy we wszystkich taktach,
 * w których milczy (pełny pusty takt — pauza całotaktowa). Głos 1 tylko
 * wewnątrz taktów, w których w ogóle gra, zgodnie z wymaganiami engrawerskimi.
 */
export function restsFor(notes: NoteEvent[], opts: RestOptions): LayoutRest[] {
  const spans = barSpans(opts.pickup, opts.barLength, opts.totalBeats);
  const hands: Hand[] = [];
  for (const hand of ['R', 'L'] as Hand[]) {
    if (opts.hands !== 'both' && opts.hands !== hand) continue;
    if (notes.some((n) => n.hand === hand)) hands.push(hand);
  }
  const maxDotted = Math.max(0.5, opts.beatGroup);
  const out: LayoutRest[] = [];
  const addGapRests = (hand: Hand, voice: number, barStart: number, from: number, to: number) => {
    // Grupy metryczne liczymy od początku taktu, nie od początku pauzy.
    const symbols = splitIntoSymbols(from, to - from, [barStart], opts.beatGroup, { maxDottedValue: maxDotted });
    for (const s of symbols) out.push({ hand, voice, start: s.start, dur: s.dur, base: s.base, dots: s.dots, wholeBar: false });
  };

  for (const hand of hands) {
    const handNotes = notes.filter((n) => n.hand === hand);
    const voices = new Set(handNotes.map((n) => n.voice));

    if (voices.has(0)) {
      const voiceNotes = handNotes.filter((n) => n.voice === 0);
      for (const span of spans) {
        for (const [from, to] of silenceGaps(voiceNotes, span.start, span.end)) {
          const whole = span.index > 0 && from <= span.start + LAYOUT_EPS && to >= span.end - LAYOUT_EPS;
          if (whole) {
            out.push({ hand, voice: 0, start: span.start, dur: span.end - span.start, base: 4, dots: 0, wholeBar: true });
          } else addGapRests(hand, 0, span.start, from, to);
        }
      }
    }

    if (voices.has(1)) {
      const voiceNotes = handNotes.filter((n) => n.voice === 1);
      for (const span of spans) {
        const plays = voiceNotes.some((n) => n.start < span.end - LAYOUT_EPS && n.start + n.dur > span.start + LAYOUT_EPS);
        if (!plays) continue;
        for (const [from, to] of silenceGaps(voiceNotes, span.start, span.end)) addGapRests(hand, 1, span.start, from, to);
      }
    }
  }
  out.sort((a, b) => a.hand.localeCompare(b.hand) || a.voice - b.voice || a.start - b.start);
  return out;
}

export interface TripletLike {
  start: number;
  dur: number;
  voice: number;
  triplet?: boolean;
}

export interface TripletGroup<T> {
  notes: T[];
  start: number;
  end: number;
}

/** Grupuje kolejne triole (po trzy w grupie, bez przerw i bez przekraczania taktu). */
export function tripletGroups<T extends TripletLike>(
  events: T[],
  barLength: number,
  pickup: number,
): TripletGroup<T>[] {
  const byVoice = new Map<number, T[]>();
  for (const e of events) {
    const list = byVoice.get(e.voice);
    if (list) list.push(e);
    else byVoice.set(e.voice, [e]);
  }
  const out: TripletGroup<T>[] = [];
  for (const list of byVoice.values()) {
    list.sort((a, b) => a.start - b.start);
    let current: T[] = [];
    let previousEnd = -Infinity;
    let bar = Number.NaN;
    const flush = () => {
      if (current.length >= 2) {
        const last = current[current.length - 1];
        out.push({ notes: current, start: current[0].start, end: last.start + last.dur });
      }
      current = [];
      previousEnd = -Infinity;
      bar = Number.NaN;
    };
    for (const e of list) {
      const triplet = e.triplet ?? isTripletDuration(e.dur);
      const barStart = barStartAt(e.start, pickup, barLength);
      if (!triplet || current.length >= 3) flush();
      if (!triplet) continue;
      if (current.length && (Math.abs(e.start - previousEnd) > LAYOUT_EPS || barStart !== bar)) flush();
      current.push(e);
      previousEnd = e.start + e.dur;
      bar = barStart;
    }
    flush();
  }
  out.sort((a, b) => a.start - b.start || a.notes[0].voice - b.notes[0].voice);
  return out;
}

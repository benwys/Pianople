import type { NoteMark } from '../../engine/ExerciseEngine';
import { displayBarNumber } from '../../music/bars';
import type { DynamicMark, Hairpin, PedalMark } from '../../music/marks';
import { pedalSpans } from '../../music/playback';
import { keySignatureAlterations, noteName, spelledOctave, type NamingSystem } from '../../music/theory';
import type { Hand, HandSelection, NoteEvent } from '../../music/types';
import { alpha, PAL, PLAY, serifFont } from '../theme';
import {
  accidentalColumns,
  barSpans,
  beamGroups,
  beatGroupLength,
  restsFor,
  secondOffsets,
  spacingMap,
  splitIntoSymbols,
  stemDirection,
  tripletGroups,
  xAt,
  LAYOUT_EPS,
  type BarSpan,
  type LayoutRest,
  type SpacingColumn,
  type SpacingMap,
  type TripletGroup,
} from './staffLayout';

export interface StaffFrame {
  w: number;
  h: number;
  /** Pas u góry przykryty przez interfejs (pasek postępu, liczniki) — nic tam nie rysujemy. */
  top?: number;
  notes: NoteEvent[];
  hands: HandSelection;
  marks: Map<number, NoteMark>;
  beat: number;
  targetIds: Set<number>;
  keySig: number;
  timeSig: [number, number];
  barLength: number;
  pickup: number;
  totalBeats: number;
  /** Przesunięcie numerów taktów — fragmenty lekcji pokazują numery z całości utworu. */
  barOffset?: number;
  accidentals: Map<number, number | null>;
  treble: boolean;
  bass: boolean;
  minGap: number;
  naming: NamingSystem;
  labels: boolean;
  /** Znaczniki wykonawcze z zapisu; bez nich rysunek jest identyczny jak dawniej. */
  pedal?: PedalMark[];
  dynamics?: DynamicMark[];
  hairpins?: Hairpin[];
}

const STAFF_LINE = alpha(PAL.ink, 0.55);
const PAPER_EDGE = alpha(PAL.ink, 0.2);
const BAR_NUMBER = alpha(PAL.ink, 0.45);
const DIM_NOTE = alpha(PAL.ink, 0.25);
const MISSED_NOTE = alpha(PLAY.bad, 0.6);
const NOW_BAND = alpha(PAL.pine, 0.22);
const LABEL_BACK = alpha(PAL.paperHi, 0.86);
/** Najmniejszy czytelny podpis nuty (px). */
const LABEL_MIN_PX = 8;

/** Największy odstęp linii (px) — na laptopie pięciolinia nie rośnie ponad czytelny rozmiar. */
const MAX_UNIT = 26;
/** Wymiary w odstępach pięciolinii (u). */
const HEAD_RX = 0.66;
const HEAD_RY = 0.46;
/** Główka po drugiej stronie laski (sekunda w akordzie). */
const SECOND_DX = 1.2;
const STEM_DX = 0.6;
const STEM_LEN = 3.35;

interface ChordPaint {
  /** Wypełnienie główki nuty (tusz lub kolor stanu). */
  fill: string;
  /** Laseczki, belki, łuki, znaki chromatyczne, kropki i podpisy. */
  line: string;
  /** Czy główka dostaje tuszowy obrys (stany kolorowe). */
  outlined: boolean;
}

const INK_PAINT: ChordPaint = { fill: PAL.ink, line: PAL.ink, outlined: false };
const DIM_PAINT: ChordPaint = { fill: DIM_NOTE, line: DIM_NOTE, outlined: false };
const RH_PAINT: ChordPaint = { fill: PLAY.rh, line: PAL.ink, outlined: true };
const LH_PAINT: ChordPaint = { fill: PLAY.lh, line: PAL.ink, outlined: true };
const OK_PAINT: ChordPaint = { fill: PLAY.ok, line: PAL.ink, outlined: true };
const MISS_PAINT: ChordPaint = { fill: MISSED_NOTE, line: PAL.ink, outlined: true };

export function diatonicStep(n: NoteEvent): number {
  return n.spelling.letter + 7 * spelledOctave(n.midi, n.spelling);
}

/** Znaki chromatyczne do narysowania (z uwzględnieniem znaków przykluczowych i taktu). */
export function computeAccidentals(notes: NoteEvent[], keySig: number, barLength: number, pickup: number): Map<number, number | null> {
  const ks = keySignatureAlterations(keySig);
  const out = new Map<number, number | null>();
  let barIdx = -1;
  let state = new Map<number, number>();
  const sorted = [...notes].sort((a, b) => a.start - b.start || a.midi - b.midi);
  for (const n of sorted) {
    const b = n.start < pickup ? -1 : Math.floor((n.start - pickup) / barLength + 1e-9);
    if (b !== barIdx) {
      barIdx = b;
      state = new Map();
    }
    const step = diatonicStep(n) * 2 + (n.hand === 'R' ? 0 : 1);
    const current = state.get(step) ?? ks[n.spelling.letter];
    if (current !== n.spelling.acc) {
      out.set(n.id, n.spelling.acc);
      state.set(step, n.spelling.acc);
    } else out.set(n.id, null);
  }
  return out;
}

/**
 * Które pięciolinie pokazać: ręka ma swoją, a druga pojawia się też wtedy, gdy dźwięki jednej ręki
 * potrzebowałyby co najmniej trzech linii dodanych (od G4 w górę, od F3 w dół) — przechodzą wtedy na nią.
 */
export function staffClefs(hands: Hand[], range: [number, number]): { treble: boolean; bass: boolean } {
  return {
    treble: hands.includes('R') || range[1] >= 67,
    bass: hands.includes('L') || range[0] <= 53,
  };
}

type Nib = [x: number, y: number, w: number];

/**
 * Pociągnięcie pióra o zmiennej grubości, jak w sztychu nutowym: linia środkowa przez punkty (Catmull-Rom),
 * w każdym punkcie własna szerokość; wynik to wypełniony kontur z zaokrąglonymi końcami.
 */
function pen(ctx: CanvasRenderingContext2D, pts: Nib[]): void {
  const line: Nib[] = [];
  const steps = 10;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const at = (j: 0 | 1) =>
        0.5 * (2 * p1[j] + (p2[j] - p0[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (3 * p1[j] - p0[j] - 3 * p2[j] + p3[j]) * t3);
      const e = t * t * (3 - 2 * t);
      line.push([at(0), at(1), p1[2] + (p2[2] - p1[2]) * e]);
    }
  }
  line.push(pts[pts.length - 1]);
  const left: [number, number][] = [];
  const right: [number, number][] = [];
  line.forEach(([x, y, w], i) => {
    const a = line[Math.max(0, i - 1)];
    const b = line[Math.min(line.length - 1, i + 1)];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = -(b[1] - a[1]) / len;
    const ny = (b[0] - a[0]) / len;
    left.push([x + (nx * w) / 2, y + (ny * w) / 2]);
    right.push([x - (nx * w) / 2, y - (ny * w) / 2]);
  });
  ctx.beginPath();
  ctx.moveTo(left[0][0], left[0][1]);
  for (const [x, y] of left) ctx.lineTo(x, y);
  for (let i = right.length - 1; i >= 0; i--) ctx.lineTo(right[i][0], right[i][1]);
  ctx.closePath();
  ctx.fill();
  for (const [x, y, w] of [line[0], line[line.length - 1]]) {
    ctx.beginPath();
    ctx.arc(x, y, w / 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Punkty pióra w odstępach pięciolinii względem (cx, cy). */
function nibs(cx: number, cy: number, u: number, pts: Nib[], flipY = false): Nib[] {
  return pts.map(([x, y, w]) => [cx + x * u, cy + (flipY ? -y : y) * u, w * u]);
}

/** Równoległobok o pionowych bokach — belki i poprzeczki krzyżyka jak w sztychu. */
function slab(ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, thickness: number): void {
  ctx.beginPath();
  ctx.moveTo(x1, y1 - thickness / 2);
  ctx.lineTo(x2, y2 - thickness / 2);
  ctx.lineTo(x2, y2 + thickness / 2);
  ctx.lineTo(x1, y1 + thickness / 2);
  ctx.closePath();
  ctx.fill();
}

/** Klucz wiolinowy: `gy` — wysokość linii G (druga od dołu), `u` — odstęp między liniami. */
export function trebleClef(ctx: CanvasRenderingContext2D, cx: number, gy: number, u: number): void {
  ctx.save();
  ctx.fillStyle = PAL.ink;
  pen(
    ctx,
    nibs(cx, gy, u, [
      [0.22, 0.02, 0.07], [-0.22, -0.42, 0.11], [0.18, -1.0, 0.16], [0.88, -0.38, 0.34], [0.5, 0.86, 0.2],
      [-0.42, 0.98, 0.14], [-1.02, 0.02, 0.36], [-0.52, -1.42, 0.24], [0.42, -2.55, 0.3], [0.66, -3.8, 0.14],
      [0.28, -4.58, 0.09], [-0.12, -3.9, 0.15], [-0.04, -1.6, 0.2], [0.17, 0.6, 0.19], [0.28, 2.08, 0.15],
      [0.02, 2.72, 0.1], [-0.42, 2.62, 0.08],
    ]),
  );
  ctx.beginPath();
  ctx.arc(cx - 0.4 * u, gy + 2.3 * u, u * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Klucz basowy: `fy` — wysokość linii F (czwarta od dołu), `u` — odstęp między liniami. */
export function bassClef(ctx: CanvasRenderingContext2D, cx: number, fy: number, u: number): void {
  ctx.save();
  ctx.fillStyle = PAL.ink;
  ctx.beginPath();
  ctx.arc(cx - 0.45 * u, fy + 0.05 * u, u * 0.44, 0, Math.PI * 2);
  ctx.fill();
  pen(
    ctx,
    nibs(cx, fy, u, [
      [-0.8, -0.1, 0.12], [-0.4, -0.88, 0.14], [0.45, -1.02, 0.2], [1.12, -0.25, 0.4],
      [0.98, 0.95, 0.36], [0.1, 1.95, 0.2], [-0.85, 2.55, 0.05],
    ]),
  );
  for (const dy of [-0.5, 0.5]) {
    ctx.beginPath();
    ctx.arc(cx + 1.62 * u, fy + dy * u, u * 0.17, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** Klamra łącząca pięciolinie obu rąk; `x` — lewy czubek, `w` — szerokość. */
function brace(ctx: CanvasRenderingContext2D, x: number, y0: number, y1: number, w: number): void {
  const m = (y0 + y1) / 2;
  const h = (y1 - y0) / 2;
  const half = (dir: 1 | -1): Nib[] => [
    [x + w * 1.05, m - dir * h, w * 0.06],
    [x + w * 0.55, m - dir * h * 0.82, w * 0.3],
    [x + w * 0.52, m - dir * h * 0.35, w * 0.42],
    [x + w * 0.22, m - dir * h * 0.08, w * 0.18],
    [x, m, w * 0.06],
  ];
  pen(ctx, half(1));
  pen(ctx, half(-1));
}

function sharp(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  ctx.lineWidth = Math.max(1, u * 0.1);
  ctx.beginPath();
  ctx.moveTo(x - 0.17 * u, y - 1.2 * u);
  ctx.lineTo(x - 0.17 * u, y + 1.3 * u);
  ctx.moveTo(x + 0.17 * u, y - 1.3 * u);
  ctx.lineTo(x + 0.17 * u, y + 1.2 * u);
  ctx.stroke();
  slab(ctx, x - 0.45 * u, y - 0.3 * u, x + 0.45 * u, y - 0.55 * u, u * 0.3);
  slab(ctx, x - 0.45 * u, y + 0.55 * u, x + 0.45 * u, y + 0.3 * u, u * 0.3);
}

function flat(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  ctx.lineWidth = Math.max(1, u * 0.1);
  ctx.beginPath();
  ctx.moveTo(x - 0.3 * u, y - 1.75 * u);
  ctx.lineTo(x - 0.3 * u, y + 0.52 * u);
  ctx.stroke();
  pen(ctx, nibs(x, y, u, [[-0.3, 0.5, 0.06], [0.2, 0.12, 0.2], [0.42, -0.28, 0.24], [0.18, -0.5, 0.12], [-0.3, -0.22, 0.05]]));
}

function natural(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  ctx.lineWidth = Math.max(1, u * 0.1);
  ctx.beginPath();
  ctx.moveTo(x - 0.25 * u, y - 1.25 * u);
  ctx.lineTo(x - 0.25 * u, y + 0.45 * u);
  ctx.moveTo(x + 0.25 * u, y - 0.45 * u);
  ctx.lineTo(x + 0.25 * u, y + 1.25 * u);
  ctx.stroke();
  slab(ctx, x - 0.25 * u, y - 0.22 * u, x + 0.25 * u, y - 0.4 * u, u * 0.28);
  slab(ctx, x - 0.25 * u, y + 0.4 * u, x + 0.25 * u, y + 0.22 * u, u * 0.28);
}

/** Podwójny krzyżyk: „x” z pogrubionymi końcami. */
function doubleSharp(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  const r = 0.36 * u;
  ctx.lineWidth = Math.max(1, u * 0.1);
  ctx.beginPath();
  ctx.moveTo(x - r, y - r);
  ctx.lineTo(x + r, y + r);
  ctx.moveTo(x + r, y - r);
  ctx.lineTo(x - r, y + r);
  ctx.stroke();
  const s = 0.24 * u;
  for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.fillRect(x + dx * r - s / 2, y + dy * r - s / 2, s, s);
}

/** Wymiary znaku chromatycznego na lewo i prawo od środka (w u). */
function accidentalExtent(acc: number): [number, number] {
  if (acc >= 2) return [0.42, 0.42];
  if (acc > 0) return [0.5, 0.5];
  if (acc <= -2) return [0.81, 0.62];
  if (acc < 0) return [0.38, 0.58];
  return [0.32, 0.32];
}

/** Wysokość znaku nad i pod środkiem nuty (w u) — bemol sięga wysoko w górę. */
function accidentalRise(acc: number): [number, number] {
  if (acc >= 2) return [0.5, 0.5];
  if (acc > 0) return [1.35, 1.25];
  if (acc < 0) return [1.75, 0.55];
  return [1.25, 1.25];
}

/** Znak chromatyczny: krzyżyk, bemol, kasownik, podwójny krzyżyk (2) i podwójny bemol (−2). */
export function drawAccidental(ctx: CanvasRenderingContext2D, acc: number, x: number, y: number, u: number): void {
  if (acc >= 2) doubleSharp(ctx, x, y, u);
  else if (acc > 0) sharp(ctx, x, y, u);
  else if (acc <= -2) {
    flat(ctx, x - 0.42 * u, y, u);
    flat(ctx, x + 0.38 * u, y, u);
  } else if (acc < 0) flat(ctx, x, y, u);
  else natural(ctx, x, y, u);
}

const SHARP_STEPS = { treble: [38, 35, 39, 36, 33, 37, 34], bass: [24, 21, 25, 22, 19, 23, 20] };
const FLAT_STEPS = { treble: [34, 37, 33, 36, 32, 35, 31], bass: [20, 23, 19, 22, 18, 21, 17] };

type StaveKind = 'treble' | 'bass';
const STAVE_BASE: Record<StaveKind, number> = { treble: 30, bass: 18 };

interface Stave {
  kind: StaveKind;
  bottom: number;
  base: number;
}

interface NotePiece {
  note: NoteEvent;
  first: boolean;
  nextStart: number | null;
}

interface AccidentalPlace {
  acc: number;
  /** Środek znaku względem punktu nuty (w u, ujemny — na lewo). */
  dx: number;
}

interface ChordPiece {
  hand: Hand;
  voice: number;
  start: number;
  dur: number;
  base: number;
  dots: number;
  triplet: boolean;
  pieces: NotePiece[];
  // geometria liczona raz na utwór (w odstępach pięciolinii)
  stave: StaveKind;
  steps: number[];
  up: boolean;
  offsets: number[];
  accidentals: (AccidentalPlace | null)[];
  beamed: boolean;
  /** Podpisy pod główkami (laska w górę) albo nad nimi; przy dwóch głosach zawsze na zewnątrz pary. */
  labelsBelow: boolean;
}

interface StaffLayout {
  spans: BarSpan[];
  chords: ChordPiece[];
  beams: ChordPiece[][];
  triplets: TripletGroup<ChordPiece>[];
  rests: LayoutRest[];
  multiVoice: Record<Hand, boolean>;
  staves: StaveKind[];
  spacing: SpacingMap;
  /** Kreska taktowa na lewo od punktu pierwszej nuty taktu (w u); indeks jak `spans`, ostatni — kreska końcowa. */
  barGap: number[];
  /** Dolna krawędź numeru taktu nad górną linią (w u), wymagana przez nuty przy początku każdego taktu. */
  numberLift: number[];
  /** Miejsce nad górną pięciolinią, między pięcioliniami i pod dolną (w u). */
  above: number;
  gap: number;
  below: number;
  /** Linia pedału pod dolną pięciolinią (w u). */
  pedalDrop: number;
}

interface ChordView {
  ch: ChordPiece;
  stave: Stave;
  x: number;
  ys: number[];
  paint: ChordPaint;
  visible: boolean;
  beam: BeamView | null;
  /** Koniec laski (px) — dynamika i pedał omijają też laski. */
  tip: number | null;
}

interface BeamView {
  up: boolean;
  x0: number;
  /** Przesunięcie laski względem środka główki (± 0,6 u). */
  stemDx: number;
  y0: number;
  slope: number;
  events: ChordView[];
  color: string;
}

/** Układ nut nie zmienia się między klatkami animacji — liczymy go raz na utwór i ustawienia. */
const layoutCache = new WeakMap<NoteEvent[], Map<string, { accidentals: StaffFrame['accidentals']; layout: StaffLayout }>>();

/** Najwięcej linii dodanych, których wymagają dźwięki na danej pięciolinii. */
function ledgerLines(steps: number[], kind: StaveKind): number {
  const base = STAVE_BASE[kind];
  let n = 0;
  for (const s of steps) n = Math.max(n, Math.floor((s - base - 8) / 2), Math.floor((base - s) / 2));
  return n;
}

function headExtents(ch: Pick<ChordPiece, 'up' | 'offsets'>): { left: number; right: number } {
  const shifted = ch.offsets.some((o) => o > 0);
  return {
    left: HEAD_RX + (shifted && !ch.up ? SECOND_DX : 0),
    right: HEAD_RX + (shifted && ch.up ? SECOND_DX : 0),
  };
}

function placeAccidentals(ch: ChordPiece, f: StaffFrame): void {
  const items: { i: number; acc: number; step: number }[] = [];
  ch.pieces.forEach((p, i) => {
    const acc = p.first ? f.accidentals.get(p.note.id) : null;
    if (acc !== null && acc !== undefined) items.push({ i, acc, step: ch.steps[i] });
  });
  ch.accidentals = ch.pieces.map(() => null);
  if (!items.length) return;
  const cols = accidentalColumns(items.map((it) => it.step));
  const widths: number[] = [];
  items.forEach((it, k) => {
    const [l, r] = accidentalExtent(it.acc);
    widths[cols[k]] = Math.max(widths[cols[k]] ?? 0, l + r);
  });
  const edge = headExtents(ch).left + 0.2;
  const colRight: number[] = [];
  let at = edge;
  for (let c = 0; c < widths.length; c++) {
    colRight.push(at);
    at += widths[c] + 0.12;
  }
  items.forEach((it, k) => {
    const [, r] = accidentalExtent(it.acc);
    ch.accidentals[it.i] = { acc: it.acc, dx: -(colRight[cols[k]] + r) };
  });
}

/** Miejsce na lewo od punktu nuty: główki, znaki chromatyczne, podpis (`label` — skala podpisów, 0 = bez). */
function chordLeft(ch: ChordPiece, label: number): number {
  let left = headExtents(ch).left;
  for (const a of ch.accidentals) if (a) left = Math.max(left, -a.dx + accidentalExtent(a.acc)[0]);
  return Math.max(left, 1.3 * label);
}

/** Miejsce na prawo od punktu nuty: główki, kropki, chorągiewki, podpis. */
function chordRight(ch: ChordPiece, label: number): number {
  let right = headExtents(ch).right;
  if (ch.dots > 0) right += 0.4 + 0.16 + (ch.dots - 1) * 0.55 + 0.1;
  if (ch.up && !ch.beamed && ch.base <= 0.5 + LAYOUT_EPS) right = Math.max(right, STEM_DX + 1.25);
  return Math.max(right, 1.3 * label);
}

/**
 * `label` — wysokość podpisu nuty w stosunku do 0,95 u (podpisy mają najmniejszy rozmiar w px, więc przy małej skali
 * rosną względem pięciolinii); 0 — bez podpisów.
 */
function buildLayout(f: StaffFrame, label: number): StaffLayout {
  const spans = barSpans(f.pickup, f.barLength, f.totalBeats);
  const barStarts = spans.map((s) => s.start);
  const group = beatGroupLength(f.timeSig);
  const both = f.treble && f.bass;
  const staves: StaveKind[] = both ? ['treble', 'bass'] : [f.treble ? 'treble' : 'bass'];
  const staveOf = (hand: Hand): StaveKind => (both ? (hand === 'R' ? 'treble' : 'bass') : staves[0]);
  const chords = new Map<string, ChordPiece>();
  const voices: Record<Hand, Set<number>> = { R: new Set(), L: new Set() };

  for (const n of f.notes) {
    const symbols = splitIntoSymbols(n.start, n.dur, barStarts, group);
    if (!symbols.length) continue;
    voices[n.hand].add(n.voice);
    symbols.forEach((s, i) => {
      const key = `${n.hand}|${n.voice}|${s.start.toFixed(5)}|${s.dur.toFixed(5)}`;
      let chord = chords.get(key);
      if (!chord) {
        chord = {
          hand: n.hand,
          voice: n.voice,
          start: s.start,
          dur: s.dur,
          base: s.base,
          dots: s.dots,
          triplet: s.triplet,
          pieces: [],
          stave: staveOf(n.hand),
          steps: [],
          up: true,
          offsets: [],
          accidentals: [],
          beamed: false,
          labelsBelow: false,
        };
        chords.set(key, chord);
      }
      chord.pieces.push({ note: n, first: i === 0, nextStart: symbols[i + 1]?.start ?? null });
      chord.steps.push(diatonicStep(n));
    });
  }

  const multiVoice = { R: voices.R.size > 1, L: voices.L.size > 1 };
  const list = [...chords.values()].sort((a, b) => a.start - b.start || a.hand.localeCompare(b.hand) || a.voice - b.voice);
  const byVoice = new Map<string, ChordPiece[]>();
  for (const chord of list) {
    const key = `${chord.hand}|${chord.voice}`;
    const events = byVoice.get(key);
    if (events) events.push(chord);
    else byVoice.set(key, [chord]);
  }
  const beams: ChordPiece[][] = [];
  const triplets: TripletGroup<ChordPiece>[] = [];
  for (const events of byVoice.values()) {
    beams.push(...beamGroups(events, f.timeSig, f.pickup));
    triplets.push(...tripletGroups(events, f.barLength, f.pickup));
  }
  // fragment daleko od pięciolinii swojej ręki (≥ 3 linie dodane) przechodzi na drugą, jeśli tam mieści się lepiej —
  // jak zmiana klucza w nutach; belka zostaje w całości na jednej pięciolinii
  if (both) {
    const units: ChordPiece[][] = [...beams];
    const beamed = new Set(beams.flat());
    for (const chord of list) if (!beamed.has(chord)) units.push([chord]);
    for (const unit of units) {
      const home = unit[0].stave;
      const other: StaveKind = home === 'treble' ? 'bass' : 'treble';
      const steps = unit.flatMap((c) => c.steps);
      const need = ledgerLines(steps, home);
      if (need >= 3 && ledgerLines(steps, other) < need) for (const c of unit) c.stave = other;
    }
  }
  for (const chord of list) chord.up = stemDirection(chord.steps, STAVE_BASE[chord.stave] + 4, chord.voice, multiVoice[chord.hand]);
  // cała belka ma jeden kierunek lasek
  for (const beam of beams) {
    const first = beam[0];
    const up = stemDirection(beam.flatMap((c) => c.steps), STAVE_BASE[first.stave] + 4, first.voice, multiVoice[first.hand]);
    for (const c of beam) {
      c.up = up;
      c.beamed = true;
    }
  }
  for (const chord of list) {
    chord.labelsBelow = multiVoice[chord.hand] ? chord.voice > 0 : chord.up;
    chord.offsets = secondOffsets(chord.steps, chord.up);
    placeAccidentals(chord, f);
  }

  const rests = restsFor(f.notes, {
    hands: 'both',
    barLength: f.barLength,
    pickup: f.pickup,
    totalBeats: f.totalBeats,
    beatGroup: group,
  });

  // odstępy w poziomie: kolumny nut i pauz, przed kreską taktową dodatkowy oddech
  const ppb = Math.max(3.2, Math.min(14, 2.1 / Math.max(0.125, f.minGap)));
  const columns: SpacingColumn[] = [];
  const leftAt = new Map<string, number>();
  const keyOf = (beat: number) => beat.toFixed(4);
  for (const chord of list) {
    const left = chordLeft(chord, label);
    columns.push({ beat: chord.start, left, right: chordRight(chord, label) });
    const k = keyOf(chord.start);
    leftAt.set(k, Math.max(leftAt.get(k) ?? 0, left));
  }
  for (const rest of rests) {
    if (!rest.wholeBar) columns.push({ beat: rest.start, left: 0.7, right: 0.7 + rest.dots * 0.55 });
  }
  const barGap: number[] = [];
  const barBeats = [...spans.slice(1).map((s) => s.start), f.totalBeats];
  for (const beat of barBeats) {
    const gap = Math.max(0.9, (leftAt.get(keyOf(beat)) ?? HEAD_RX) + 0.45);
    barGap.push(gap);
    columns.push({ beat, left: gap + 0.75, right: 0 });
  }
  const spacing = spacingMap(columns, ppb);

  // miejsce w pionie: nuty, laski, belki, podpisy i triole. Między pięcioliniami liczymy profil co 1 u w poziomie —
  // niska nuta prawej ręki i wysoka lewej w różnych miejscach taktu nie sumują się
  const bars = Math.max(1, spans.length);
  const barOf = (beat: number) => {
    let i = 0;
    while (i + 1 < spans.length && spans[i + 1].start <= beat + LAYOUT_EPS) i++;
    return i;
  };
  const BIN = 0.5;
  const originX = (spacing.xs[0] ?? 0) - 8;
  const binCount = Math.max(1, Math.ceil(((spacing.xs[spacing.xs.length - 1] ?? 0) - originX + 16) / BIN));
  const upperBelow = new Float32Array(binCount);
  const lowerAbove = new Float32Array(binCount);
  const lowerBelow = new Float32Array(binCount);
  const marks: Record<Hand, Uint8Array> = { R: new Uint8Array(binCount), L: new Uint8Array(binCount) };
  const cover = (from: number, to: number, fn: (i: number) => void) => {
    const i0 = Math.max(0, Math.floor((from - originX) / BIN));
    const i1 = Math.min(binCount - 1, Math.floor((to - originX) / BIN));
    for (let i = i0; i <= i1; i++) fn(i);
  };
  let aboveMax = 0;
  let belowMax = 0;

  const beamOf = new Map<ChordPiece, ChordPiece[]>();
  for (const beam of beams) for (const c of beam) beamOf.set(c, beam);
  const tripletOf = new Map<ChordPiece, TripletGroup<ChordPiece>>();
  for (const t of triplets) for (const c of t.notes) tripletOf.set(c, t);
  const pos = (chord: ChordPiece, step: number) => (step - STAVE_BASE[chord.stave]) / 2;
  const chordSpan = (chord: ChordPiece) => {
    let top = pos(chord, Math.max(...chord.steps)) + HEAD_RY + 0.1;
    let bottom = pos(chord, Math.min(...chord.steps)) - HEAD_RY - 0.1;
    chord.accidentals.forEach((a, i) => {
      if (!a) return;
      const [rise, drop] = accidentalRise(a.acc);
      top = Math.max(top, pos(chord, chord.steps[i]) + rise);
      bottom = Math.min(bottom, pos(chord, chord.steps[i]) - drop);
    });
    // łuk przedłużający wygina się od główek na stronę przeciwną lasce
    if (chord.pieces.some((p) => p.nextStart !== null)) {
      if (chord.up) bottom = Math.min(bottom, pos(chord, Math.min(...chord.steps)) - 1.1);
      else top = Math.max(top, pos(chord, Math.max(...chord.steps)) + 1.1);
    }
    const head = { top, bottom };
    if (chord.base < 4 - LAYOUT_EPS) {
      // laska (przy belce — od skrajnej nuty grupy), w jednym głosie co najmniej do środkowej linii
      const group = beamOf.get(chord) ?? [chord];
      const heads = group.flatMap((c) => c.steps.map((s) => pos(c, s)));
      const lift = group.length > 1 ? 0.55 : chord.base <= 0.25 + LAYOUT_EPS ? 0.9 : 0.15;
      const toMiddle = !multiVoice[chord.hand];
      if (chord.up) {
        const tip = Math.max(...heads) + STEM_LEN;
        top = Math.max(top, (toMiddle ? Math.max(tip, 2) : tip) + lift);
      } else {
        const tip = Math.min(...heads) - STEM_LEN;
        bottom = Math.min(bottom, (toMiddle ? Math.min(tip, 2) : tip) - lift);
      }
    }
    return { top, bottom, head };
  };
  const numberLift: number[] = new Array(bars).fill(0.4);
  const spanOf = new Map<ChordPiece, { top: number; bottom: number; head: { top: number; bottom: number } }>();
  for (const chord of list) spanOf.set(chord, chordSpan(chord));
  for (const chord of list) {
    const full = spanOf.get(chord)!;
    const span = { top: full.top, bottom: full.bottom };
    const head = { ...full.head };
    const hi = pos(chord, Math.max(...chord.steps));
    const lo = pos(chord, Math.min(...chord.steps));
    const x = xAt(spacing, chord.start);
    const from = x - chordLeft(chord, label);
    const tieEnd = Math.max(-Infinity, ...chord.pieces.map((p) => p.nextStart ?? -Infinity));
    const to = Math.max(x + chordRight(chord, label), Number.isFinite(tieEnd) ? xAt(spacing, tieEnd) : -Infinity);
    if (label > 0) {
      const n = chord.pieces.filter((p) => p.first).length;
      const stack = (0.48 + Math.max(0, n - 1) * 1.07 + 0.55) * label;
      if (chord.labelsBelow) head.bottom = Math.min(head.bottom, lo - 1.55 - stack);
      else head.top = Math.max(head.top, hi + 1.25 + stack);
      span.top = Math.max(span.top, head.top);
      span.bottom = Math.min(span.bottom, head.bottom);
    }
    // główki zajmują całą szerokość akordu, laska tylko swój pasek, belka i triola — cały odcinek grupy
    const stemX = x + (chord.up ? STEM_DX : -STEM_DX);
    const flagged = chord.base <= 0.5 + LAYOUT_EPS;
    let reach: [number, number] = [stemX - 0.3, stemX + (flagged ? 1.3 : 0.3)];
    const beam = beamOf.get(chord);
    if (beam) reach = [xAt(spacing, beam[0].start) - 0.7, xAt(spacing, beam[beam.length - 1].start) + 0.7];
    const t = tripletOf.get(chord);
    if (t) {
      const members = t.notes.map((c) => spanOf.get(c)!);
      if (chord.up) span.top = Math.max(span.top, Math.max(...members.map((m) => m.top)) + 1.9);
      else span.bottom = Math.min(span.bottom, Math.min(...members.map((m) => m.bottom)) - 1.9);
      reach = [Math.min(reach[0], xAt(spacing, t.start) - 0.8), Math.max(reach[1], xAt(spacing, t.end) + 0.8)];
    }
    const upper = chord.stave === staves[0];
    const lower = chord.stave === staves[staves.length - 1];
    if (upper) {
      aboveMax = Math.max(aboveMax, span.top - 4);
      const b = barOf(chord.start);
      const bar = spans[b];
      // numer taktu stoi nad początkiem taktu — podnosimy go nad wysokie nuty, które tam są
      if (bar && x - xAt(spacing, bar.start) < 2.2) numberLift[b] = Math.max(numberLift[b], span.top - 4 + 0.3);
    }
    if (lower) belowMax = Math.max(belowMax, -span.bottom);
    const mark = (arr: Float32Array, a: number, b: number, v: number) => cover(a, b, (i) => (arr[i] = Math.max(arr[i], v)));
    for (const [a, b, part] of [[from, to, head], [reach[0], reach[1], span]] as const) {
      if (both && upper) mark(upperBelow, a, b, -part.bottom);
      if (both && lower) mark(lowerAbove, a, b, part.top - 4);
      if (!both) mark(lowerBelow, a, b, -part.bottom);
    }
  }

  // znaki dynamiki i widełki: tekst ok. 1,5 u w każdą stronę, widełki na całej długości
  for (const d of f.dynamics ?? []) {
    const x = xAt(spacing, d.beat);
    cover(x - 1.6, x + 1.6, (i) => (marks[d.hand][i] = 1));
  }
  for (const hp of f.hairpins ?? []) cover(xAt(spacing, hp.start), xAt(spacing, hp.end), (i) => (marks[hp.hand][i] = 1));

  // klucz i znaki przykluczowe też muszą się zmieścić (klucz wiolinowy wystaje 1,6 u nad i 2,1 u pod pięciolinię)
  const ksCount = Math.min(7, Math.abs(f.keySig));
  for (const kind of staves) {
    let hi = kind === 'treble' ? 5.6 : 4.2;
    let lo = kind === 'treble' ? -2.15 : -0.5;
    const steps = (f.keySig > 0 ? SHARP_STEPS : FLAT_STEPS)[kind].slice(0, ksCount);
    for (const step of steps) {
      const [rise, drop] = accidentalRise(f.keySig > 0 ? 1 : -1);
      hi = Math.max(hi, (step - STAVE_BASE[kind]) / 2 + rise);
      lo = Math.min(lo, (step - STAVE_BASE[kind]) / 2 - drop);
    }
    if (kind === staves[0]) aboveMax = Math.max(aboveMax, hi - 4);
    if (kind === staves[staves.length - 1]) belowMax = Math.max(belowMax, -lo);
  }

  // dynamika stoi pod nutami prawej ręki / nad nutami lewej w promieniu ok. 3 u
  const LANE = 2.1;
  const near = (arr: Float32Array, i: number) => {
    let m = 0;
    for (let k = Math.max(0, i - 6); k <= Math.min(binCount - 1, i + 6); k++) m = Math.max(m, arr[k]);
    return m;
  };
  const above = Math.max(1.7, aboveMax + 0.3, Math.max(...numberLift) + 1.0);
  let gap = both ? 4 : 0;
  let notesBelow = belowMax;
  for (let i = 0; i < binCount; i++) {
    if (both) {
      const r = marks.R[i] ? near(upperBelow, i) + LANE : upperBelow[i];
      const l = marks.L[i] ? near(lowerAbove, i) + LANE : lowerAbove[i];
      gap = Math.max(gap, r + l + 0.6);
    } else if (marks.R[i] || marks.L[i]) notesBelow = Math.max(notesBelow, near(lowerBelow, i) + LANE + 0.6);
  }
  const pedalDrop = Math.max(both ? 1.55 : 2.9, notesBelow + 0.9);
  const below = f.pedal?.length ? pedalDrop + 0.35 : Math.max(0.6, notesBelow + 0.3);

  return {
    spans,
    chords: list,
    beams,
    triplets,
    rests,
    multiVoice,
    staves,
    spacing,
    barGap,
    numberLift,
    above,
    gap,
    below,
    pedalDrop,
  };
}

/** Miejsce nad, między i pod pięcioliniami (w odstępach) — do testów układu. */
export function staffSpan(f: StaffFrame): { above: number; gap: number; below: number } {
  const { above, gap, below } = layoutOf(f, f.labels ? 1 : 0);
  return { above, gap, below };
}

function layoutOf(f: StaffFrame, label: number): StaffLayout {
  const key = [
    label,
    f.notes.length,
    f.timeSig.join('/'),
    f.barLength,
    f.pickup,
    f.totalBeats,
    f.treble,
    f.bass,
    f.minGap,
    f.pedal?.length ?? 0,
    f.dynamics?.length ?? 0,
    f.hairpins?.length ?? 0,
  ].join('|');
  let byKey = layoutCache.get(f.notes);
  if (!byKey) layoutCache.set(f.notes, (byKey = new Map()));
  const cached = byKey.get(key);
  if (cached?.accidentals === f.accidentals) return cached.layout;
  const layout = buildLayout(f, label);
  byKey.set(key, { accidentals: f.accidentals, layout });
  return layout;
}

function chordPaint(ch: ChordPiece, f: StaffFrame): ChordPaint {
  if (f.hands !== 'both' && ch.hand !== f.hands) return DIM_PAINT;
  if (ch.pieces.some((p) => f.targetIds.has(p.note.id))) return ch.hand === 'R' ? RH_PAINT : LH_PAINT;
  if (ch.pieces.every((p) => f.marks.get(p.note.id)?.state === 'hit')) return OK_PAINT;
  if (ch.pieces.some((p) => f.marks.get(p.note.id)?.state === 'missed')) return MISS_PAINT;
  return INK_PAINT;
}

/** Koniec laski bez belki: 3,35 u od główki, a przy nutach daleko od pięciolinii — aż do środkowej linii. */
function stemTip(g: ChordView, u: number, multiVoice: boolean): number {
  const mid = g.stave.bottom - 2 * u;
  // dwie chorągiewki potrzebują dłuższej laski
  const len = (STEM_LEN + (!g.ch.beamed && g.ch.base <= 0.25 + LAYOUT_EPS ? 0.75 : 0)) * u;
  if (g.ch.up) {
    const tip = Math.min(...g.ys) - len;
    return multiVoice ? tip : Math.min(tip, mid);
  }
  const tip = Math.max(...g.ys) + len;
  return multiVoice ? tip : Math.max(tip, mid);
}

function drawStem(ctx: CanvasRenderingContext2D, g: ChordView, u: number, tip: number): void {
  if (g.ch.base >= 4 - LAYOUT_EPS) return;
  const up = g.ch.up;
  const attach = up ? Math.max(...g.ys) : Math.min(...g.ys);
  const sx = up ? g.x + STEM_DX * u : g.x - STEM_DX * u;
  ctx.strokeStyle = g.paint.line;
  ctx.fillStyle = g.paint.line;
  ctx.lineCap = 'butt';
  ctx.lineWidth = Math.max(1.1, u * 0.11);
  ctx.beginPath();
  ctx.moveTo(sx, attach);
  ctx.lineTo(sx, tip);
  ctx.stroke();
  const flags = g.ch.base <= 0.25 + LAYOUT_EPS ? 2 : g.ch.base <= 0.5 + LAYOUT_EPS ? 1 : 0;
  // chorągiewka: grube nasadzenie przy lasce, łuk w prawo i cienki haczyk w stronę główki
  for (let i = 0; i < flags; i++) {
    const fy = tip + (up ? 1 : -1) * i * 0.8 * u;
    pen(ctx, nibs(sx, fy, u, [[0, 0, 0.3], [0.14, 0.7, 0.36], [0.78, 1.42, 0.26], [1.02, 2.22, 0.14], [0.78, 2.95, 0.04]], !up));
  }
}

function drawBeam(ctx: CanvasRenderingContext2D, beam: BeamView, u: number): void {
  const yAt = (x: number) => beam.y0 + beam.slope * (x - beam.x0);
  const stemX = (g: ChordView) => g.x + beam.stemDx;
  const stemW = Math.max(1.1, u * 0.11);
  const half = stemW / 2;
  const xFirst = stemX(beam.events[0]);
  const xLast = stemX(beam.events[beam.events.length - 1]);
  const thickness = Math.max(2, u * 0.5);
  ctx.strokeStyle = beam.color;
  ctx.fillStyle = beam.color;
  ctx.lineCap = 'butt';

  // laski od główek do belki (końce schowane w belce)
  ctx.lineWidth = stemW;
  for (const g of beam.events) {
    if (!g.visible) continue;
    const sx = stemX(g);
    const attach = beam.up ? Math.max(...g.ys) : Math.min(...g.ys);
    ctx.beginPath();
    ctx.moveTo(sx, attach);
    ctx.lineTo(sx, yAt(sx));
    ctx.stroke();
  }

  // belka główna (pionowe końce, jak w sztychu): od zewnętrznej krawędzi pierwszej laski do zewnętrznej krawędzi ostatniej;
  // środek belki leży pół grubości od końca lasek w stronę główek
  const inward = ((beam.up ? 1 : -1) * thickness) / 2;
  slab(ctx, xFirst - half, yAt(xFirst - half) + inward, xLast + half, yAt(xLast + half) + inward, thickness);

  // belki szesnastkowe: między sąsiednimi laskami albo krótkie „haczyki”
  const counts = beam.events.map((g) => (g.ch.base <= 0.25 + LAYOUT_EPS ? 2 : 1));
  const offset = inward + (beam.up ? 1 : -1) * thickness * 1.5;
  const segment = (x1: number, x2: number) => slab(ctx, x1, yAt(x1) + offset, x2, yAt(x2) + offset, thickness);
  for (let i = 0; i < beam.events.length - 1; i++) {
    if (counts[i] >= 2 && counts[i + 1] >= 2) segment(stemX(beam.events[i]) - half, stemX(beam.events[i + 1]) + half);
  }
  const hook = Math.max(0.8 * u, Math.min(1.2 * u, (xLast - xFirst) / Math.max(1, beam.events.length - 1) / 2));
  for (let i = 0; i < counts.length; i++) {
    if (counts[i] < 2) continue;
    const previous = i > 0 && counts[i - 1] >= 2;
    const next = i < counts.length - 1 && counts[i + 1] >= 2;
    if (previous || next) continue;
    const sx = stemX(beam.events[i]);
    if (i < counts.length - 1) segment(sx - half, sx + hook);
    else segment(sx - hook, sx + half);
  }
}

/** Główka nuty: czarna — owal pochylony; pusta (półnuta) — owal z wąskim, mocniej pochylonym prześwitem; cała — szeroki owal. */
function drawHead(ctx: CanvasRenderingContext2D, x: number, y: number, u: number, base: number, paint: ChordPaint): void {
  const whole = base >= 4 - LAYOUT_EPS;
  const hollow = base >= 2 - LAYOUT_EPS;
  ctx.save();
  ctx.translate(x, y);
  if (!hollow) {
    ctx.rotate(-0.35);
    ctx.beginPath();
    ctx.ellipse(0, 0, HEAD_RX * u, HEAD_RY * u, 0, 0, Math.PI * 2);
    ctx.fillStyle = paint.fill;
    ctx.fill();
    if (paint.outlined) {
      ctx.strokeStyle = paint.line;
      ctx.lineWidth = Math.max(1, u * 0.1);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  const [rx, ry, rot] = whole ? [0.8 * u, 0.5 * u, 0] : [HEAD_RX * u, HEAD_RY * u, -0.35];
  const [hx, hy, hrot] = whole ? [0.4 * u, 0.29 * u, -1.05] : [0.54 * u, 0.26 * u, -0.6];
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, rot, 0, Math.PI * 2);
  ctx.ellipse(0, 0, hx, hy, hrot, 0, Math.PI * 2);
  // pusta główka w stanie: tuszowy pierścień z kolorowym prześwitem — sam kolorowy kontur ginął na papierze
  ctx.fillStyle = paint.line;
  ctx.fill('evenodd');
  if (paint.outlined) {
    ctx.beginPath();
    ctx.ellipse(0, 0, hx, hy, hrot, 0, Math.PI * 2);
    ctx.fillStyle = paint.fill;
    ctx.fill();
  }
  ctx.restore();
}

/** Cała nuta tuszem (pięciolinia w quizie nut). */
export function drawWholeNote(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  drawHead(ctx, x, y, u, 4, INK_PAINT);
}

function drawChordNotes(ctx: CanvasRenderingContext2D, g: ChordView, f: StaffFrame, u: number): void {
  const { ch, stave, x, ys, paint } = g;
  const { steps, offsets, up } = ch;
  const yOfStep = (step: number) => stave.bottom - ((step - stave.base) * u) / 2;
  const headX = (i: number) => x + (up ? 1 : -1) * offsets[i] * SECOND_DX * u;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

  // linie dodane — ten sam tusz i grubość co pięciolinia, pod wszystkimi główkami akordu
  const minStep = Math.min(...steps);
  const maxStep = Math.max(...steps);
  const heads = steps.map((_, i) => headX(i));
  const ledgerFrom = Math.min(...heads) - (HEAD_RX + 0.34) * u;
  const ledgerTo = Math.max(...heads) + (HEAD_RX + 0.34) * u;
  ctx.strokeStyle = STAFF_LINE;
  ctx.lineWidth = Math.max(1, u * 0.08);
  ctx.beginPath();
  for (let s = stave.base - 2; s >= minStep; s -= 2) {
    const y = Math.round(yOfStep(s)) + 0.5;
    ctx.moveTo(ledgerFrom, y);
    ctx.lineTo(ledgerTo, y);
  }
  for (let s = stave.base + 10; s <= maxStep; s += 2) {
    const y = Math.round(yOfStep(s)) + 0.5;
    ctx.moveTo(ledgerFrom, y);
    ctx.lineTo(ledgerTo, y);
  }
  ctx.stroke();

  const dotX = Math.max(...heads) + 1.05 * u;

  ch.pieces.forEach((_, i) => {
    const y = ys[i];
    const nx = heads[i];
    drawHead(ctx, nx, y, u, ch.base, paint);

    const acc = ch.accidentals[i];
    if (acc) {
      ctx.strokeStyle = paint.line;
      ctx.fillStyle = paint.line;
      drawAccidental(ctx, acc.acc, x + acc.dx * u, y, u);
    }
    if (ch.dots > 0) {
      const onLine = (steps[i] - stave.base) % 2 === 0;
      ctx.fillStyle = paint.line;
      for (let d = 0; d < ch.dots; d++) {
        ctx.beginPath();
        ctx.arc(dotX + d * 0.55 * u, y - (onLine ? u / 2 : 0), u * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  });

  if (f.labels) drawChordLabels(ctx, g, f, u);
}

/** Nazwy dźwięków akordu jednym stosem (od najwyższego), pod główkami przy laskach w górę, nad nimi przy laskach w dół (przy dwóch głosach — na zewnątrz). */
function drawChordLabels(ctx: CanvasRenderingContext2D, g: ChordView, f: StaffFrame, u: number): void {
  const items: { y: number; text: string }[] = [];
  g.ch.pieces.forEach((piece, i) => {
    if (piece.first) items.push({ y: g.ys[i], text: noteName(piece.note.midi, { system: f.naming, spelling: piece.note.spelling }) });
  });
  if (!items.length) return;
  items.sort((a, b) => a.y - b.y);
  const size = Math.max(LABEL_MIN_PX, u * 0.95);
  const line = size * 1.12;
  const n = items.length;
  const first = g.ch.labelsBelow ? Math.max(...g.ys) + 1.55 * u + size * 0.5 : Math.min(...g.ys) - 1.25 * u - size * 0.5 - (n - 1) * line;
  ctx.font = serifFont(size, { bold: true });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let k = 0; k < n; k++) {
    const cy = first + k * line;
    const tw = ctx.measureText(items[k].text).width;
    ctx.fillStyle = LABEL_BACK;
    ctx.fillRect(Math.round(g.x - tw / 2 - 2), Math.round(cy - size * 0.55), Math.round(tw + 4), Math.round(size * 1.1));
    ctx.fillStyle = g.paint === DIM_PAINT ? DIM_NOTE : PAL.ink;
    ctx.fillText(items[k].text, g.x, cy + 0.5);
  }
  ctx.textBaseline = 'alphabetic';
}

/** Pauza; `bottom` — dolna linia, `shift` — przesunięcie w pionie przy dwóch głosach (w u, dodatnie w dół). */
function drawRestSymbol(ctx: CanvasRenderingContext2D, rest: LayoutRest, x: number, bottom: number, u: number, shift: number): void {
  const base = bottom + shift * u;
  const mid = base - 2 * u;
  ctx.strokeStyle = PAL.ink;
  ctx.fillStyle = PAL.ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (rest.wholeBar || rest.base >= 4) {
    ctx.fillRect(x - 0.6 * u, base - 3 * u, 1.2 * u, 0.5 * u);
  } else if (rest.base >= 2) {
    ctx.fillRect(x - 0.6 * u, base - 2.5 * u, 1.2 * u, 0.5 * u);
  } else if (rest.base >= 1) {
    // pauza ćwierćnutowa: zygzak z grubym ukośnym pociągnięciem i haczykiem u dołu
    pen(ctx, nibs(x, mid, u, [[-0.12, -1.45, 0.06], [0.32, -0.85, 0.12], [-0.2, -0.2, 0.4], [0.3, 0.35, 0.12]]));
    pen(ctx, nibs(x, mid, u, [[0.3, 0.35, 0.1], [-0.2, 0.62, 0.26], [-0.12, 1.02, 0.18], [0.16, 1.32, 0.05]]));
  } else {
    // pauza ósemkowa i szesnastkowa: ukośna laska z kulkami na haczykach
    const hooks = rest.base <= 0.25 + LAYOUT_EPS ? 2 : 1;
    const top = mid - (hooks === 2 ? 1.0 : 0.75) * u;
    const foot = mid + (hooks === 2 ? 1.35 : 1.0) * u;
    const slope = 0.3;
    ctx.lineWidth = Math.max(1, u * 0.12);
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(x + 0.32 * u, top);
    ctx.lineTo(x + 0.32 * u - (foot - top) * slope, foot);
    ctx.stroke();
    for (let i = 0; i < hooks; i++) {
      const hy = top + i * 0.85 * u;
      const hx = x + 0.32 * u - i * 0.85 * u * slope;
      pen(ctx, [[hx - 0.55 * u, hy + 0.12 * u, 0.1 * u], [hx - 0.25 * u, hy + 0.28 * u, 0.12 * u], [hx, hy, 0.1 * u]]);
      ctx.beginPath();
      ctx.arc(hx - 0.6 * u, hy, u * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (rest.dots > 0) {
    for (let i = 0; i < rest.dots; i++) {
      ctx.beginPath();
      ctx.arc(x + (0.9 + i * 0.55) * u, base - 2.5 * u, u * 0.16, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

const DYNAMIC_INK = alpha(PAL.ink, 0.88);
const HAIRPIN_INK = alpha(PAL.ink, 0.72);
const PEDAL_INK = alpha(PAL.ink, 0.8);

interface MarkGeometry {
  u: number;
  staves: Stave[];
  both: boolean;
  chords: ChordView[];
  xOf: (beat: number) => number;
  left: number;
  w: number;
  /** Najniższe miejsce na znaki pod pięciolinią (nad pedałem). */
  floor: number;
  pedalY: number;
  /** Kreski taktowe (px) — przecinają też przestrzeń między pięcioliniami. */
  bars: number[];
}

/** Znak dynamiki odsunięty w prawo, jeśli trafiłby na kreskę taktową. */
function clearOfBars(g: MarkGeometry, x: number, half: number): number {
  for (const bx of g.bars) if (Math.abs(bx - x) < half + 0.15 * g.u) return bx + half + 0.25 * g.u;
  return x;
}

/** Najwyższy i najniższy punkt nut (główki i laski, w px) w pobliżu znaku — żeby dynamika nie wchodziła na nuty. */
function nearbyExtent(chords: ChordView[], stave: Stave, x: number, radius: number): { hi: number; lo: number } | null {
  let hi = Infinity;
  let lo = -Infinity;
  let any = false;
  for (const ch of chords) {
    if (!ch.visible || ch.stave !== stave || Math.abs(ch.x - x) > radius) continue;
    any = true;
    for (const y of ch.tip === null ? ch.ys : [...ch.ys, ch.tip]) {
      if (y < hi) hi = y;
      if (y > lo) lo = y;
    }
  }
  return any ? { hi, lo } : null;
}

/** Pion znaku dynamiki: przy swojej pięciolinii, a gdy nuty zajmują to miejsce — obok nich. */
function markLane(g: MarkGeometry, hand: Hand, x: number): number {
  const { u, both, staves } = g;
  const half = 0.62 * u;
  const ext = nearbyExtent(g.chords, both && hand === 'L' ? staves[1] : staves[0], x, 2.8 * u);
  if (both) {
    const treble = staves[0].bottom;
    const bassTop = staves[1].bottom - 4 * u;
    if (hand === 'R') {
      let y = treble + 1.35 * u;
      if (ext && y + half > ext.hi && y - half < ext.lo) y = ext.lo + 1.2 * u;
      return Math.max(treble + 1.05 * u, Math.min(y, bassTop - 0.95 * u));
    }
    let y = bassTop - 1.1 * u;
    if (ext && y + half > ext.hi && y - half < ext.lo) y = ext.hi - 1.2 * u;
    return Math.min(bassTop - 1.0 * u, Math.max(y, treble + 1.0 * u));
  }
  const bottom = staves[0].bottom;
  let y = bottom + 1.35 * u;
  if (ext && y + half > ext.hi && y - half < ext.lo) y = ext.lo + 1.2 * u;
  return Math.max(bottom + 1.05 * u, Math.min(y, g.floor));
}

/** Pion widełek: najbezpieczniejsze miejsce na całym odcinku (pod nutami R, nad nutami L). */
function hairpinLane(g: MarkGeometry, hand: Hand, x0: number, x1: number): number {
  let y = markLane(g, hand, x0);
  for (let x = x0 + 3 * g.u; x < x1; x += 3 * g.u) {
    const next = markLane(g, hand, x);
    y = g.both && hand === 'L' ? Math.min(y, next) : Math.max(y, next);
  }
  const last = markLane(g, hand, x1);
  return g.both && hand === 'L' ? Math.min(y, last) : Math.max(y, last);
}

function drawDynamics(ctx: CanvasRenderingContext2D, f: StaffFrame, g: MarkGeometry): void {
  if (!f.dynamics?.length) return;
  const size = Math.max(11, g.u * 1.6);
  ctx.save();
  ctx.font = serifFont(size, { bold: true, italic: true });
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = DYNAMIC_INK;
  for (const mark of [...f.dynamics].sort((a, b) => a.beat - b.beat)) {
    if (f.hands !== 'both' && mark.hand !== f.hands) continue;
    const x = g.xOf(mark.beat);
    if (x < g.left - 2 * g.u || x > g.w + 2 * g.u) continue;
    const at = clearOfBars(g, x, ctx.measureText(mark.level).width / 2);
    ctx.fillText(mark.level, at, markLane(g, mark.hand, at));
  }
  ctx.restore();
}

/** Widełki: dwie kreski rozchodzące się (crescendo) albo zbiegające (diminuendo). */
function drawHairpins(ctx: CanvasRenderingContext2D, f: StaffFrame, g: MarkGeometry): void {
  if (!f.hairpins?.length) return;
  const u = g.u;
  const size = Math.max(9, u * 1.15);
  ctx.save();
  ctx.strokeStyle = HAIRPIN_INK;
  ctx.lineWidth = Math.max(1, u * 0.09);
  ctx.lineCap = 'butt';
  for (const hp of [...f.hairpins].sort((a, b) => a.start - b.start)) {
    if (f.hands !== 'both' && hp.hand !== f.hands) continue;
    if (hp.end <= hp.start + LAYOUT_EPS) continue;
    const x0 = g.xOf(hp.start);
    const x1 = g.xOf(hp.end);
    if (x1 < g.left || x0 > g.w) continue;
    // znak dynamiki na początku widełek stoi przed nimi, nie pod nimi
    let sx = x0;
    let ex = x1;
    ctx.font = serifFont(size, { bold: true, italic: true });
    const startMark = f.dynamics?.find((m) => m.hand === hp.hand && Math.abs(m.beat - hp.start) < LAYOUT_EPS);
    if (startMark) {
      const half = ctx.measureText(startMark.level).width / 2;
      sx = clearOfBars(g, x0, half) + half + 0.5 * u;
    }
    const endMark = f.dynamics?.find((m) => m.hand === hp.hand && Math.abs(m.beat - hp.end) < LAYOUT_EPS);
    if (endMark) {
      const half = ctx.measureText(endMark.level).width / 2;
      ex = clearOfBars(g, x1, half) - half - 0.5 * u;
    }
    if (ex - sx < 1.1 * u) {
      sx = x0;
      ex = x1;
    }
    const y = hairpinLane(g, hp.hand, Math.max(g.left, sx), Math.min(g.w, ex));
    const gapStart = (hp.kind === 'cresc' ? 0.22 : 1.35) * u;
    const gapEnd = (hp.kind === 'cresc' ? 1.35 : 0.22) * u;
    ctx.beginPath();
    ctx.moveTo(sx, y - gapStart / 2);
    ctx.lineTo(ex, y - gapEnd / 2);
    ctx.moveTo(sx, y + gapStart / 2);
    ctx.lineTo(ex, y + gapEnd / 2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Klamra pedału pod najniższą pięciolinią: kreska, haczyki i daszek przy zmianie. */
function drawPedal(ctx: CanvasRenderingContext2D, f: StaffFrame, g: MarkGeometry): void {
  if (!f.pedal?.length) return;
  const spans = pedalSpans(f.pedal, f.totalBeats);
  if (!spans.length) return;
  const { u, pedalY: y } = g;
  const changes = f.pedal.filter((m) => m.kind === 'change').map((m) => m.beat);
  const atChange = (beat: number) => changes.some((b) => Math.abs(b - beat) < 1e-6);
  ctx.save();
  ctx.strokeStyle = PEDAL_INK;
  ctx.lineWidth = Math.max(1, u * 0.09);
  ctx.lineCap = 'butt';
  for (const span of spans) {
    const x0 = g.xOf(span.start);
    const x1 = g.xOf(span.end);
    if (x1 < g.left - u || x0 > g.w + u) continue;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    // przy zmianie zamiast haczyka rysujemy daszek
    if (!atChange(span.start)) {
      ctx.moveTo(x0, y);
      ctx.lineTo(x0, y - 0.7 * u);
    }
    if (!atChange(span.end)) {
      ctx.moveTo(x1, y);
      ctx.lineTo(x1, y - 0.7 * u);
    }
    ctx.stroke();
  }
  for (const mark of f.pedal) {
    if (mark.kind !== 'change') continue;
    const x = g.xOf(mark.beat);
    if (x < g.left - u || x > g.w + u) continue;
    ctx.beginPath();
    ctx.moveTo(x - 0.35 * u, y);
    ctx.lineTo(x, y - 0.5 * u);
    ctx.lineTo(x + 0.35 * u, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawPerformanceMarks(ctx: CanvasRenderingContext2D, f: StaffFrame, g: MarkGeometry): void {
  if (!f.pedal?.length && !f.dynamics?.length && !f.hairpins?.length) return;
  drawDynamics(ctx, f, g);
  drawHairpins(ctx, f, g);
  drawPedal(ctx, f, g);
}

/** Rysuje pięciolinię; zwraca odstęp linii (px), na jaki zmieściła się zawartość utworu. */
export function drawStaff(ctx: CanvasRenderingContext2D, f: StaffFrame): number {
  const { w, h } = f;
  // Tło zostaje przezroczyste — kremowy papier daje CSS pod canvasem.
  ctx.clearRect(0, 0, w, h);

  // skala: cała zawartość utworu (z liniami dodanymi, laskami, podpisami i pedałem) mieści się w pionie;
  // podpisy nie maleją poniżej 8 px, więc przy małej skali liczymy układ jeszcze raz z większymi podpisami
  const top = Math.max(0, f.top ?? 0);
  const room = Math.max(1, h - top - 2);
  const fit = (l: StaffLayout) => {
    const span = l.above + (l.staves.length === 2 ? 8 + l.gap : 4) + l.below;
    return { span, u: Math.max(2, Math.min(MAX_UNIT, room / span)) };
  };
  let label = f.labels ? 1 : 0;
  let layout = layoutOf(f, label);
  let { span, u } = fit(layout);
  for (let i = 0; i < 3 && label > 0; i++) {
    const need = Math.max(1, Math.ceil((LABEL_MIN_PX / (0.95 * u)) * 4) / 4);
    if (need <= label) break;
    label = need;
    layout = layoutOf(f, label);
    ({ span, u } = fit(layout));
  }
  const both = layout.staves.length === 2;
  const firstTop = top + 1 + (room - span * u) / 2 + layout.above * u;
  const staves: Stave[] = layout.staves.map((kind, i) => ({
    kind,
    base: STAVE_BASE[kind],
    bottom: firstTop + 4 * u + i * (4 + layout.gap) * u,
  }));

  // lewa część: (klamra) klucz, znaki przykluczowe, metrum
  const ksCount = Math.min(7, Math.abs(f.keySig));
  const sysX = (both ? 1.6 : 0.5) * u;
  // cyfry metrum (pogrubiony krój szeryfowy) mają po dwa odstępy wysokości
  const meterSize = Math.max(12, u * 3.0);
  ctx.font = serifFont(meterSize, { bold: true });
  const meterRise = ctx.measureText('0').actualBoundingBoxAscent / 2;
  const meterW = Math.max(ctx.measureText(String(f.timeSig[0])).width, ctx.measureText(String(f.timeSig[1])).width);
  const meterX = sysX + (3.4 + ksCount * 1.05 + 0.25) * u + meterW / 2;
  const left = meterX + meterW / 2 + 0.95 * u;
  const playX = left + Math.max(3 * u, w * 0.1);

  const yOf = (st: Stave, step: number) => st.bottom - ((step - st.base) * u) / 2;
  const staffForHand = (hand: Hand): Stave => (both ? (hand === 'R' ? staves[0] : staves[1]) : staves[0]);
  const nowX = xAt(layout.spacing, f.beat);
  const xOf = (beat: number) => playX + (xAt(layout.spacing, beat) - nowX) * u;
  const topY = staves[0].bottom - 4 * u;
  const botY = staves[staves.length - 1].bottom;

  // kursor „teraz”: płaski pas bez gradientu
  ctx.fillStyle = NOW_BAND;
  ctx.fillRect(playX - 2.6 * u, top, 4.4 * u, h - top);

  // linie pięciolinii
  ctx.strokeStyle = STAFF_LINE;
  ctx.lineWidth = Math.max(1, u * 0.08);
  ctx.beginPath();
  for (const st of staves) {
    for (let i = 0; i < 5; i++) {
      const y = Math.round(st.bottom - i * u) + 0.5;
      ctx.moveTo(left, y);
      ctx.lineTo(w, y);
    }
  }
  ctx.stroke();

  // takty
  const barLines = layout.spans.slice(1).map((s, i) => ({ x: xOf(s.start) - layout.barGap[i] * u, span: s }));
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = Math.max(1, u * 0.1);
  ctx.beginPath();
  for (const { x } of barLines) {
    if (x < left || x > w) continue;
    ctx.moveTo(x, topY);
    ctx.lineTo(x, botY);
  }
  ctx.stroke();

  // numery taktów (nad pierwszą nutą taktu; przy gęstych taktach co drugi)
  const firstBar = layout.spans[0];
  const numbered = firstBar ? [{ x: xOf(firstBar.start) - HEAD_RX * u - 0.2 * u, span: firstBar }, ...barLines] : barLines;
  const dense = f.barLength * layout.spacing.ppb < 5;
  ctx.font = serifFont(Math.max(9, u * 1.1), { italic: true });
  ctx.fillStyle = BAR_NUMBER;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  // jeden rząd numerów nad najwyższą nutą przy początku taktu
  const numberY = topY - Math.max(...layout.numberLift) * u;
  for (const { x: bx, span: s } of numbered) {
    const x = bx + u * 0.4;
    if (x < left || x > w - u * 0.5) continue;
    if (s.index === 0 || (dense && s.index % 2 === 0)) continue;
    ctx.fillText(String(displayBarNumber(s.index, f.barOffset ?? 0)), x, numberY);
  }
  ctx.textBaseline = 'alphabetic';

  // cienka + gruba kreska końcowa
  const endX = xOf(f.totalBeats) - layout.barGap[layout.barGap.length - 1] * u;
  if (endX >= left && endX <= w) {
    ctx.strokeStyle = PAL.ink;
    ctx.fillStyle = PAL.ink;
    ctx.lineWidth = Math.max(1, u * 0.1);
    ctx.beginPath();
    ctx.moveTo(endX, topY);
    ctx.lineTo(endX, botY);
    ctx.stroke();
    ctx.fillRect(endX + u * 0.4, topY, u * 0.5, botY - topY);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, w - left, h - top);
  ctx.clip();

  // pauzy (przy dwóch głosach: głos 1 wyżej, głos 2 niżej)
  for (const rest of layout.rests) {
    if (f.hands !== 'both' && rest.hand !== f.hands) continue;
    const st = staffForHand(rest.hand);
    const x = rest.wholeBar ? xOf(rest.start + rest.dur / 2) : xOf(rest.start);
    if (x < left - 2 * u || x > w + 2 * u) continue;
    const shift = layout.multiVoice[rest.hand] ? (rest.voice === 0 ? -1 : 1) : 0;
    drawRestSymbol(ctx, rest, x, st.bottom, u, shift);
  }

  // geometria nut i belek
  const staveOf = (kind: StaveKind): Stave => staves.find((st) => st.kind === kind) ?? staves[0];
  const geoms: ChordView[] = layout.chords.map((ch) => {
    const st = staveOf(ch.stave);
    const x = xOf(ch.start);
    return {
      ch,
      stave: st,
      x,
      ys: ch.steps.map((s) => yOf(st, s)),
      paint: chordPaint(ch, f),
      visible: x >= left - 5 * u && x <= w + 3 * u,
      beam: null,
      tip: null,
    };
  });
  const byChord = new Map<ChordPiece, ChordView>();
  for (const g of geoms) byChord.set(g.ch, g);

  const beams: BeamView[] = [];
  for (const group of layout.beams) {
    const events: ChordView[] = [];
    for (const ch of group) {
      const g = byChord.get(ch);
      if (g) events.push(g);
    }
    if (events.length < 2) continue;
    const first = events[0];
    const up = first.ch.up;
    const multi = layout.multiVoice[first.ch.hand];
    // belka łączy laski, nie środki główek — laska stoi 0,6 u obok główki
    const stemDx = (up ? STEM_DX : -STEM_DX) * u;
    const x0 = first.x + stemDx;
    const xLast = events[events.length - 1].x + stemDx;
    const tip = (g: ChordView) => stemTip(g, u, multi);
    let y0 = tip(first);
    let slope = xLast - x0 > u * 0.1 ? (tip(events[events.length - 1]) - y0) / (xLast - x0) : 0;
    if (Math.abs(slope * (xLast - x0)) > 0.5 * u) slope = (Math.sign(slope) * 0.5 * u) / (xLast - x0);
    let shift = 0;
    for (const g of events) {
      const line = y0 + slope * (g.x + stemDx - x0);
      if (up) {
        const need = Math.min(...g.ys) - 2.7 * u;
        if (line > need) shift = Math.max(shift, line - need);
      } else {
        const need = Math.max(...g.ys) + 2.7 * u;
        if (line < need) shift = Math.max(shift, need - line);
      }
    }
    y0 += up ? -shift : shift;
    const beam: BeamView = { up, x0, stemDx, y0, slope, events, color: (events.find((g) => g.visible) ?? first).paint.line };
    for (const g of events) g.beam = beam;
    beams.push(beam);
  }

  // laseczki nut pojedynczych i belki
  for (const g of geoms) {
    if (!g.visible || g.ch.base >= 4 - LAYOUT_EPS) continue;
    if (g.beam) g.tip = g.beam.y0 + g.beam.slope * (g.x + g.beam.stemDx - g.beam.x0);
    else {
      g.tip = stemTip(g, u, layout.multiVoice[g.ch.hand]);
      drawStem(ctx, g, u, g.tip);
    }
  }
  for (const beam of beams) {
    if (beam.events[beam.events.length - 1].x < left - 3 * u || beam.x0 > w + 3 * u) continue;
    drawBeam(ctx, beam, u);
  }

  // główki nut, znaki chromatyczne, kropki, podpisy
  for (const g of geoms) if (g.visible) drawChordNotes(ctx, g, f, u);

  // łuki między segmentami nuty (przecięte takty, długie nuty)
  for (const g of geoms) {
    for (let i = 0; i < g.ch.pieces.length; i++) {
      const piece = g.ch.pieces[i];
      if (piece.nextStart === null) continue;
      const x1 = g.x + 0.95 * u;
      const x2 = xOf(piece.nextStart) - 0.95 * u;
      if (x2 < left || x1 > w || x2 - x1 < 0.3 * u) continue;
      const direction = g.ch.up ? 1 : -1;
      const y = g.ys[i] + direction * 0.5 * u;
      // łuk jak w sztychu: cienkie końce, pogrubiony środek
      const depth = Math.min(1.1, 0.55 + (x2 - x1) / u / 20) * u;
      const thick = Math.max(1.2, u * 0.2);
      ctx.fillStyle = g.paint.line;
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.quadraticCurveTo((x1 + x2) / 2, y + direction * (depth + thick), x2, y);
      ctx.quadraticCurveTo((x1 + x2) / 2, y + direction * depth, x1, y);
      ctx.fill();
    }
  }

  // oznaczenia triol: przy belce cyfra, bez belki klamra za końcami lasek
  for (const group of layout.triplets) {
    const events: ChordView[] = [];
    for (const ch of group.notes) {
      const g = byChord.get(ch);
      if (g) events.push(g);
    }
    if (!events.length) continue;
    const startX = xOf(group.start) - HEAD_RX * u;
    const endX = events[events.length - 1].x + HEAD_RX * u;
    if (endX < left || startX > w) continue;
    const first = events[0];
    const up = first.ch.up;
    const beamed = events.every((g) => g.beam !== null && g.beam === first.beam);
    const color = first.paint.line;
    const mid = (startX + endX) / 2;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.font = serifFont(Math.max(9, u * 1.25), { bold: true, italic: true });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (beamed && first.beam) {
      const beam = first.beam;
      const y = beam.y0 + beam.slope * (mid - beam.x0) + (up ? -0.85 * u : 1.3 * u);
      ctx.fillText('3', mid, y);
    } else {
      const ends = events.flatMap((g) => (g.tip === null ? g.ys : [...g.ys, g.tip]));
      const y = up ? Math.min(...ends) - 0.9 * u : Math.max(...ends) + 0.9 * u;
      const tick = up ? 0.38 * u : -0.38 * u;
      ctx.lineWidth = Math.max(1, u * 0.08);
      ctx.beginPath();
      ctx.moveTo(startX, y + tick);
      ctx.lineTo(startX, y);
      ctx.lineTo(mid - 0.6 * u, y);
      ctx.moveTo(mid + 0.6 * u, y);
      ctx.lineTo(endX, y);
      ctx.lineTo(endX, y + tick);
      ctx.stroke();
      ctx.fillText('3', mid, y + 0.05 * u);
    }
  }

  // pedał, dynamika i widełki — przewijają się razem z nutami
  const pedalY = botY + layout.pedalDrop * u;
  drawPerformanceMarks(ctx, f, {
    u,
    staves,
    both,
    chords: geoms,
    xOf,
    left,
    w,
    floor: f.pedal?.length ? pedalY - 1.1 * u : h - 0.7 * u,
    pedalY,
    bars: [...barLines.map((b) => b.x), endX],
  });

  ctx.textBaseline = 'alphabetic';
  ctx.restore();

  // lewa część na wierzchu, z tłem papieru
  ctx.fillStyle = PAL.paperHi;
  ctx.fillRect(0, top, left, h - top);
  ctx.strokeStyle = STAFF_LINE;
  ctx.lineWidth = Math.max(1, u * 0.08);
  ctx.beginPath();
  for (const st of staves) {
    for (let i = 0; i < 5; i++) {
      const y = Math.round(st.bottom - i * u) + 0.5;
      ctx.moveTo(sysX, y);
      ctx.lineTo(left, y);
    }
  }
  ctx.stroke();
  ctx.strokeStyle = PAL.ink;
  ctx.fillStyle = PAL.ink;
  ctx.lineWidth = Math.max(1, u * 0.12);
  ctx.beginPath();
  ctx.moveTo(sysX, topY);
  ctx.lineTo(sysX, botY);
  ctx.stroke();
  if (both) brace(ctx, sysX - 1.4 * u, topY, botY, 1.1 * u);
  for (const st of staves) {
    if (st.kind === 'treble') trebleClef(ctx, sysX + 1.4 * u, st.bottom - u, u);
    else bassClef(ctx, sysX + 1.3 * u, st.bottom - 3 * u, u);
    const list = f.keySig > 0 ? SHARP_STEPS[st.kind] : FLAT_STEPS[st.kind];
    for (let i = 0; i < ksCount; i++) {
      const x = sysX + (3.4 + i * 1.05) * u;
      const y = yOf(st, list[i]);
      if (f.keySig > 0) sharp(ctx, x, y, u);
      else flat(ctx, x, y, u);
    }
    ctx.font = serifFont(meterSize, { bold: true });
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(String(f.timeSig[0]), meterX, st.bottom - 3 * u + meterRise);
    ctx.fillText(String(f.timeSig[1]), meterX, st.bottom - u + meterRise);
    ctx.textBaseline = 'alphabetic';
  }

  // prawa krawędź paska z kluczem — jak brzeg kartki
  ctx.fillStyle = PAPER_EDGE;
  ctx.fillRect(Math.round(left) - 1, top, 1, h - top);

  // linia „teraz” z trójkątnymi znacznikami na końcach
  const lineX = Math.round(playX - u * 1.6);
  const lineTop = Math.max(top + 2, topY - 1.5 * u);
  const lineBottom = Math.min(h - 2, botY + 1.5 * u);
  ctx.strokeStyle = PAL.pineDk;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(lineX, lineTop);
  ctx.lineTo(lineX, lineBottom);
  ctx.stroke();
  const t = Math.max(3, 0.42 * u);
  ctx.fillStyle = PAL.pineDk;
  ctx.beginPath();
  ctx.moveTo(lineX - t, lineTop);
  ctx.lineTo(lineX + t, lineTop);
  ctx.lineTo(lineX, lineTop + t);
  ctx.moveTo(lineX - t, lineBottom);
  ctx.lineTo(lineX + t, lineBottom);
  ctx.lineTo(lineX, lineBottom - t);
  ctx.fill();
  return u;
}

import type { NoteMark } from '../../engine/ExerciseEngine';
import type { DynamicMark, Hairpin, PedalMark } from '../../music/marks';
import { pedalSpans } from '../../music/playback';
import { keySignatureAlterations, noteName, spelledOctave, type NamingSystem } from '../../music/theory';
import type { Hand, HandSelection, NoteEvent } from '../../music/types';
import { alpha, PAL, pixelFont, PLAY } from '../theme';
import {
  barSpans,
  beamGroups,
  beatGroupLength,
  restsFor,
  secondOffsets,
  splitIntoSymbols,
  stemDirection,
  tripletGroups,
  LAYOUT_EPS,
  type BarSpan,
  type LayoutRest,
  type TripletGroup,
} from './staffLayout';

export interface StaffFrame {
  w: number;
  h: number;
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

/** Gładka krzywa przez punkty (Catmull-Rom → Bézier). */
function spline(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6,
      p2[0], p2[1],
    );
  }
}

/** Klucz wiolinowy: `gy` — wysokość linii G (druga od dołu), `u` — odstęp między liniami. */
export function trebleClef(ctx: CanvasRenderingContext2D, cx: number, gy: number, u: number): void {
  const P = (x: number, y: number): [number, number] => [cx + x * u, gy + y * u];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = u * 0.2;
  ctx.beginPath();
  spline(ctx, [
    P(0.2, 0.05), P(-0.25, -0.45), P(0.2, -1.0), P(0.85, -0.35), P(0.45, 0.85), P(-0.45, 0.95),
    P(-1.0, 0.0), P(-0.5, -1.45), P(0.45, -2.6), P(0.65, -3.85), P(0.25, -4.55), P(-0.12, -3.85),
    P(-0.02, -1.6), P(0.18, 0.6), P(0.28, 2.1), P(0.0, 2.75), P(-0.5, 2.55),
  ]);
  ctx.stroke();
  ctx.fillStyle = PAL.ink;
  ctx.beginPath();
  ctx.arc(cx - 0.42 * u, gy + 2.25 * u, u * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Klucz basowy: `fy` — wysokość linii F (czwarta od dołu), `u` — odstęp między liniami. */
export function bassClef(ctx: CanvasRenderingContext2D, cx: number, fy: number, u: number): void {
  const P = (x: number, y: number): [number, number] => [cx + x * u, fy + y * u];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = PAL.ink;
  ctx.fillStyle = PAL.ink;
  ctx.lineWidth = u * 0.24;
  ctx.beginPath();
  ctx.arc(cx - 0.45 * u, fy + 0.05 * u, u * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  spline(ctx, [P(-0.75, -0.15), P(-0.35, -0.9), P(0.5, -1.0), P(1.15, -0.2), P(0.9, 1.0), P(-0.1, 2.0), P(-0.8, 2.5)]);
  ctx.stroke();
  for (const dy of [-0.5, 0.5]) {
    ctx.beginPath();
    ctx.arc(cx + 1.55 * u, fy + dy * u, u * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function sharp(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  ctx.lineWidth = u * 0.11;
  ctx.beginPath();
  ctx.moveTo(x - 0.18 * u, y - 1.2 * u);
  ctx.lineTo(x - 0.18 * u, y + 1.2 * u);
  ctx.moveTo(x + 0.18 * u, y - 1.3 * u);
  ctx.lineTo(x + 0.18 * u, y + 1.1 * u);
  ctx.stroke();
  ctx.lineWidth = u * 0.24;
  ctx.beginPath();
  ctx.moveTo(x - 0.45 * u, y - 0.3 * u);
  ctx.lineTo(x + 0.45 * u, y - 0.55 * u);
  ctx.moveTo(x - 0.45 * u, y + 0.55 * u);
  ctx.lineTo(x + 0.45 * u, y + 0.3 * u);
  ctx.stroke();
}

function flat(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  ctx.lineWidth = u * 0.12;
  ctx.beginPath();
  ctx.moveTo(x - 0.3 * u, y - 1.7 * u);
  ctx.lineTo(x - 0.3 * u, y + 0.5 * u);
  ctx.bezierCurveTo(x + 0.2 * u, y + 0.2 * u, x + 0.65 * u, y - 0.15 * u, x + 0.35 * u, y - 0.45 * u);
  ctx.bezierCurveTo(x + 0.1 * u, y - 0.7 * u, x - 0.2 * u, y - 0.4 * u, x - 0.3 * u, y - 0.2 * u);
  ctx.stroke();
}

function natural(ctx: CanvasRenderingContext2D, x: number, y: number, u: number): void {
  ctx.lineWidth = u * 0.11;
  ctx.beginPath();
  ctx.moveTo(x - 0.25 * u, y - 1.2 * u);
  ctx.lineTo(x - 0.25 * u, y + 0.5 * u);
  ctx.moveTo(x + 0.25 * u, y - 0.5 * u);
  ctx.lineTo(x + 0.25 * u, y + 1.2 * u);
  ctx.stroke();
  ctx.lineWidth = u * 0.22;
  ctx.beginPath();
  ctx.moveTo(x - 0.25 * u, y - 0.25 * u);
  ctx.lineTo(x + 0.25 * u, y - 0.45 * u);
  ctx.moveTo(x - 0.25 * u, y + 0.45 * u);
  ctx.lineTo(x + 0.25 * u, y + 0.25 * u);
  ctx.stroke();
}

/** Znak chromatyczny: dodatni — krzyżyk, ujemny — bemol, 0 — kasownik. */
export function drawAccidental(ctx: CanvasRenderingContext2D, acc: number, x: number, y: number, u: number): void {
  if (acc > 0) sharp(ctx, x, y, u);
  else if (acc < 0) flat(ctx, x, y, u);
  else natural(ctx, x, y, u);
}

const SHARP_STEPS = { treble: [38, 35, 39, 36, 33, 37, 34], bass: [24, 21, 25, 22, 19, 23, 20] };
const FLAT_STEPS = { treble: [34, 37, 33, 36, 32, 35, 31], bass: [20, 23, 19, 22, 18, 21, 17] };

interface Stave {
  kind: 'treble' | 'bass';
  bottom: number;
  base: number;
}

interface NotePiece {
  note: NoteEvent;
  first: boolean;
  nextStart: number | null;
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
}

interface StaffLayout {
  spans: BarSpan[];
  chords: ChordPiece[];
  beams: ChordPiece[][];
  triplets: TripletGroup<ChordPiece>[];
  rests: LayoutRest[];
  multiVoice: Record<Hand, boolean>;
}

interface ChordView {
  ch: ChordPiece;
  stave: Stave;
  x: number;
  steps: number[];
  ys: number[];
  offsets: number[];
  up: boolean;
  paint: ChordPaint;
  visible: boolean;
  beam: BeamView | null;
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

/** Układ nut nie zmienia się między klatkami animacji — liczymy go raz na utwór. */
const layoutCache = new WeakMap<NoteEvent[], { key: string; layout: StaffLayout }>();

function buildLayout(f: StaffFrame): StaffLayout {
  const spans = barSpans(f.pickup, f.barLength, f.totalBeats);
  const barStarts = spans.map((s) => s.start);
  const group = beatGroupLength(f.timeSig);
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
        };
        chords.set(key, chord);
      }
      chord.pieces.push({ note: n, first: i === 0, nextStart: symbols[i + 1]?.start ?? null });
    });
  }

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
  const rests = restsFor(f.notes, {
    hands: 'both',
    barLength: f.barLength,
    pickup: f.pickup,
    totalBeats: f.totalBeats,
    beatGroup: group,
  });
  return {
    spans,
    chords: list,
    beams,
    triplets,
    rests,
    multiVoice: { R: voices.R.size > 1, L: voices.L.size > 1 },
  };
}

function layoutOf(f: StaffFrame): StaffLayout {
  const key = `${f.notes.length}|${f.timeSig[0]}/${f.timeSig[1]}|${f.barLength}|${f.pickup}|${f.totalBeats}`;
  const cached = layoutCache.get(f.notes);
  if (cached?.key === key) return cached.layout;
  const layout = buildLayout(f);
  layoutCache.set(f.notes, { key, layout });
  return layout;
}

function chordPaint(ch: ChordPiece, f: StaffFrame): ChordPaint {
  if (f.hands !== 'both' && ch.hand !== f.hands) return DIM_PAINT;
  if (ch.pieces.some((p) => f.targetIds.has(p.note.id))) return ch.hand === 'R' ? RH_PAINT : LH_PAINT;
  if (ch.pieces.every((p) => f.marks.get(p.note.id)?.state === 'hit')) return OK_PAINT;
  if (ch.pieces.some((p) => f.marks.get(p.note.id)?.state === 'missed')) return MISS_PAINT;
  return INK_PAINT;
}

function drawStem(ctx: CanvasRenderingContext2D, g: ChordView, u: number, h: number): void {
  if (g.ch.base >= 4 - LAYOUT_EPS) return;
  const up = g.up;
  const attach = up ? Math.max(...g.ys) : Math.min(...g.ys);
  // laska mieści się na kartce (skrócona najwyżej do 2,2 u)
  const tip = up
    ? Math.max(Math.min(...g.ys) - 3.3 * u, Math.min(3, Math.min(...g.ys) - 2.2 * u))
    : Math.min(Math.max(...g.ys) + 3.3 * u, Math.max(h - 3, Math.max(...g.ys) + 2.2 * u));
  const sx = up ? g.x + 0.6 * u : g.x - 0.6 * u;
  ctx.strokeStyle = g.paint.line;
  ctx.lineCap = 'butt';
  ctx.lineWidth = Math.max(1.2, u * 0.12);
  ctx.beginPath();
  ctx.moveTo(sx, attach);
  ctx.lineTo(sx, tip);
  ctx.stroke();
  const flags = g.ch.base <= 0.25 + LAYOUT_EPS ? 2 : g.ch.base <= 0.5 + LAYOUT_EPS ? 1 : 0;
  if (!flags) return;
  ctx.lineWidth = u * 0.22;
  for (let i = 0; i < flags; i++) {
    const fy = tip + (up ? 1 : -1) * i * 0.85 * u;
    ctx.beginPath();
    ctx.moveTo(sx, fy);
    if (up) ctx.bezierCurveTo(sx + 0.3 * u, fy + 0.9 * u, sx + 1.2 * u, fy + 1.2 * u, sx + 0.8 * u, fy + 2.2 * u);
    else ctx.bezierCurveTo(sx + 0.3 * u, fy - 0.9 * u, sx + 1.2 * u, fy - 1.2 * u, sx + 0.8 * u, fy - 2.2 * u);
    ctx.stroke();
  }
}

function drawBeam(ctx: CanvasRenderingContext2D, beam: BeamView, u: number): void {
  const yAt = (x: number) => beam.y0 + beam.slope * (x - beam.x0);
  const stemX = (g: ChordView) => g.x + beam.stemDx;
  const stemW = Math.max(1.2, u * 0.12);
  const half = stemW / 2;
  const xFirst = stemX(beam.events[0]);
  const xLast = stemX(beam.events[beam.events.length - 1]);
  const thickness = Math.max(2, u * 0.38);
  ctx.strokeStyle = beam.color;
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

  // belka główna: od zewnętrznej krawędzi pierwszej laski do zewnętrznej krawędzi ostatniej
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(xFirst - half, yAt(xFirst - half));
  ctx.lineTo(xLast + half, yAt(xLast + half));
  ctx.stroke();

  // belki szesnastkowe: między sąsiednimi laskami albo krótkie „haczyki”
  const counts = beam.events.map((g) => (g.ch.base <= 0.25 + LAYOUT_EPS ? 2 : 1));
  const offset = (beam.up ? 1 : -1) * thickness * 1.35;
  const segment = (x1: number, x2: number) => {
    ctx.beginPath();
    ctx.moveTo(x1, yAt(x1) + offset);
    ctx.lineTo(x2, yAt(x2) + offset);
    ctx.stroke();
  };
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

function drawChordNotes(ctx: CanvasRenderingContext2D, g: ChordView, f: StaffFrame, u: number): void {
  const { ch, stave, x, steps, ys, offsets, up, paint } = g;
  const yOfStep = (step: number) => stave.bottom - ((step - stave.base) * u) / 2;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

  // linie dodane — ten sam tusz i grubość co pięciolinia
  const minStep = Math.min(...steps);
  const maxStep = Math.max(...steps);
  const ledgerHalf = (1.0 + Math.max(...offsets) * 1.15) * u;
  ctx.strokeStyle = STAFF_LINE;
  ctx.lineWidth = Math.max(1, u * 0.08);
  for (let s = stave.base - 2; s >= minStep; s -= 2) {
    const y = yOfStep(s);
    ctx.beginPath();
    ctx.moveTo(x - ledgerHalf, y);
    ctx.lineTo(x + ledgerHalf, y);
    ctx.stroke();
  }
  for (let s = stave.base + 10; s <= maxStep; s += 2) {
    const y = yOfStep(s);
    ctx.beginPath();
    ctx.moveTo(x - ledgerHalf, y);
    ctx.lineTo(x + ledgerHalf, y);
    ctx.stroke();
  }

  const hollow = ch.base >= 2;
  const offsetDirection = up ? -1 : 1;
  const accidentalX = x - (1.55 + Math.max(...offsets) * 1.15) * u;

  ch.pieces.forEach((piece, i) => {
    const y = ys[i];
    const nx = x + offsetDirection * offsets[i] * 1.15 * u;
    ctx.save();
    ctx.translate(nx, y);
    ctx.rotate(-0.33);
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.66 * u, 0.46 * u, 0, 0, Math.PI * 2);
    if (hollow) {
      if (paint.outlined) {
        // pusta główka w stanie: tuszowy pierścień z kolorowym środkiem — żółty kontur na papierze ginął
        ctx.lineWidth = u * 0.36;
        ctx.strokeStyle = paint.line;
        ctx.stroke();
        ctx.lineWidth = u * 0.17;
        ctx.strokeStyle = paint.fill;
        ctx.stroke();
      } else {
        ctx.lineWidth = u * 0.2;
        ctx.strokeStyle = paint.line;
        ctx.stroke();
      }
    } else {
      ctx.fillStyle = paint.fill;
      ctx.fill();
      if (paint.outlined) {
        ctx.strokeStyle = paint.line;
        ctx.lineWidth = Math.max(1, u * 0.12);
        ctx.stroke();
      }
    }
    ctx.restore();

    const acc = piece.first ? f.accidentals.get(piece.note.id) : null;
    if (acc !== null && acc !== undefined) {
      ctx.strokeStyle = paint.line;
      ctx.fillStyle = paint.line;
      drawAccidental(ctx, acc, accidentalX, y, u);
    }
    if (ch.dots > 0) {
      const onLine = (steps[i] - stave.base) % 2 === 0;
      const dotX = Math.max(x, nx) + 1.05 * u;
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

/** Nazwy dźwięków akordu jednym stosem (od najwyższego), pod główkami przy laskach w górę, nad nimi przy laskach w dół. */
function drawChordLabels(ctx: CanvasRenderingContext2D, g: ChordView, f: StaffFrame, u: number): void {
  const items: { y: number; text: string }[] = [];
  g.ch.pieces.forEach((piece, i) => {
    if (piece.first) items.push({ y: g.ys[i], text: noteName(piece.note.midi, { system: f.naming, spelling: piece.note.spelling }) });
  });
  if (!items.length) return;
  items.sort((a, b) => a.y - b.y);
  const size = Math.max(8, u * 0.95);
  const line = size * 1.12;
  const n = items.length;
  const first = g.up ? Math.max(...g.ys) + 1.55 * u + size * 0.5 : Math.min(...g.ys) - 1.25 * u - size * 0.5 - (n - 1) * line;
  ctx.font = pixelFont(size);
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

function drawRestSymbol(ctx: CanvasRenderingContext2D, rest: LayoutRest, x: number, bottom: number, u: number): void {
  const mid = bottom - 2 * u;
  ctx.strokeStyle = PAL.ink;
  ctx.fillStyle = PAL.ink;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (rest.wholeBar || rest.base >= 4) {
    ctx.fillRect(x - 0.6 * u, bottom - 3 * u, 1.2 * u, 0.5 * u);
  } else if (rest.base >= 2) {
    ctx.fillRect(x - 0.6 * u, bottom - 2.5 * u, 1.2 * u, 0.5 * u);
  } else if (rest.base >= 1) {
    ctx.lineWidth = u * 0.2;
    ctx.beginPath();
    ctx.moveTo(x + 0.35 * u, mid - 1.25 * u);
    ctx.lineTo(x - 0.3 * u, mid - 0.1 * u);
    ctx.lineTo(x + 0.28 * u, mid + 0.1 * u);
    ctx.bezierCurveTo(x - 0.05 * u, mid + 0.45 * u, x - 0.42 * u, mid + 0.65 * u, x - 0.1 * u, mid + 1.15 * u);
    ctx.stroke();
  } else {
    ctx.lineWidth = u * 0.16;
    ctx.beginPath();
    ctx.moveTo(x + 0.2 * u, mid - 1.15 * u);
    ctx.lineTo(x - 0.3 * u, mid + 1.1 * u);
    ctx.stroke();
    const hooks = rest.base <= 0.25 + LAYOUT_EPS ? 2 : 1;
    for (let i = 0; i < hooks; i++) {
      ctx.beginPath();
      ctx.arc(x - 0.05 * u, mid - (0.95 - i * 0.5) * u, u * 0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (rest.dots > 0) {
    for (let i = 0; i < rest.dots; i++) {
      ctx.beginPath();
      ctx.arc(x + (0.9 + i * 0.55) * u, bottom - 2.5 * u, u * 0.16, 0, Math.PI * 2);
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
  h: number;
}

/** Najwyższa i najniższa główka nuty (w px) w pobliżu znaku — żeby dynamika nie wchodziła na nuty. */
function nearbyExtent(chords: ChordView[], x: number, radius: number): { hi: number; lo: number } | null {
  let hi = Infinity;
  let lo = -Infinity;
  let any = false;
  for (const ch of chords) {
    if (!ch.visible || Math.abs(ch.x - x) > radius) continue;
    any = true;
    for (const y of ch.ys) {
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
  const ext = nearbyExtent(g.chords, x, 2.8 * u);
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
  return Math.max(bottom + 1.05 * u, Math.min(y, g.h - 2.7 * u));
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
  const size = Math.max(9, g.u * 1.15);
  ctx.save();
  ctx.font = `italic ${pixelFont(size)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = DYNAMIC_INK;
  for (const mark of [...f.dynamics].sort((a, b) => a.beat - b.beat)) {
    if (f.hands !== 'both' && mark.hand !== f.hands) continue;
    const x = g.xOf(mark.beat);
    if (x < g.left - 2 * g.u || x > g.w + 2 * g.u) continue;
    ctx.fillText(mark.level, x, markLane(g, mark.hand, x));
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
    ctx.font = `italic ${pixelFont(size)}`;
    const startMark = f.dynamics?.find((m) => m.hand === hp.hand && Math.abs(m.beat - hp.start) < LAYOUT_EPS);
    if (startMark) sx = x0 + ctx.measureText(startMark.level).width / 2 + 0.45 * u;
    const endMark = f.dynamics?.find((m) => m.hand === hp.hand && Math.abs(m.beat - hp.end) < LAYOUT_EPS);
    if (endMark) ex = x1 - ctx.measureText(endMark.level).width / 2 - 0.35 * u;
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
  const { u } = g;
  let lowest = -Infinity;
  for (const ch of g.chords) {
    if (!ch.visible) continue;
    for (const y of ch.ys) if (y > lowest) lowest = y;
  }
  const base = g.both ? g.staves[1].bottom : g.staves[0].bottom;
  const preferred = base + (g.both ? 1.55 : 2.9) * u;
  const y = Math.min(g.h - 0.65 * u, Number.isFinite(lowest) ? Math.max(preferred, lowest + 1.25 * u) : preferred);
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

export function drawStaff(ctx: CanvasRenderingContext2D, f: StaffFrame): void {
  const { w, h } = f;
  // Tło zostaje przezroczyste — kremowy papier daje CSS pod canvasem.
  ctx.clearRect(0, 0, w, h);

  const both = f.treble && f.bass;
  // odstęp linii: do 16 px na telefonie, na laptopie do 24 px — wykorzystuje wysokość kartki
  const u = Math.min(both ? h / 19 : h / 12, 24);
  const staves: Stave[] = [];
  if (both) {
    staves.push({ kind: 'treble', bottom: h / 2 - 2.6 * u, base: 30 });
    staves.push({ kind: 'bass', bottom: h / 2 + 6.6 * u, base: 18 });
  } else if (f.treble) staves.push({ kind: 'treble', bottom: h / 2 + 2 * u, base: 30 });
  else staves.push({ kind: 'bass', bottom: h / 2 + 2 * u, base: 18 });

  const ksCount = Math.abs(f.keySig);
  const left = u * (3.6 + ksCount * 1.05 + 2.4);
  const playX = left + Math.max(3 * u, w * 0.1);
  const ppb = Math.max(u * 3.2, Math.min(u * 14, (u * 2.1) / Math.max(0.125, f.minGap)));
  const yOf = (st: Stave, step: number) => st.bottom - ((step - st.base) * u) / 2;
  const staffForHand = (hand: Hand): Stave => (both ? (hand === 'R' ? staves[0] : staves[1]) : staves[0]);
  const xOf = (beat: number) => playX + (beat - f.beat) * ppb;
  const barX = (beat: number) => xOf(beat) - u * 0.9;
  const topY = staves[0].bottom - 4 * u;
  const botY = staves[staves.length - 1].bottom;
  const layout = layoutOf(f);

  // kursor „teraz”: płaski pas bez gradientu
  ctx.fillStyle = NOW_BAND;
  ctx.fillRect(playX - 2.6 * u, 0, 4.4 * u, h);

  // linie pięciolinii
  ctx.strokeStyle = STAFF_LINE;
  ctx.lineWidth = Math.max(1, u * 0.08);
  for (const st of staves) {
    for (let i = 0; i < 5; i++) {
      const y = Math.round(st.bottom - i * u) + 0.5;
      ctx.beginPath();
      ctx.moveTo(u * 0.5, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
  }

  // takty
  ctx.strokeStyle = PAL.ink;
  ctx.lineWidth = Math.max(1, u * 0.08);
  for (let i = 1; i < layout.spans.length; i++) {
    const x = barX(layout.spans[i].start);
    if (x < left || x > w) continue;
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x, botY);
    ctx.stroke();
  }

  // numery taktów
  const dense = f.barLength * ppb < u * 5;
  ctx.font = pixelFont(Math.max(8, u * 0.95));
  ctx.fillStyle = BAR_NUMBER;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  let visibleNumbers = 0;
  for (const span of layout.spans) {
    const x = barX(span.start) + u * 0.45;
    if (x < left || x > w - u * 0.5) continue;
    if (dense && visibleNumbers % 2 === 1) {
      visibleNumbers++;
      continue;
    }
    visibleNumbers++;
    ctx.fillText(String(span.index), x, topY - u * 0.35);
  }
  ctx.textBaseline = 'alphabetic';

  // cienka + gruba kreska końcowa
  const endX = barX(f.totalBeats);
  if (endX >= left && endX <= w) {
    ctx.strokeStyle = PAL.ink;
    ctx.fillStyle = PAL.ink;
    ctx.lineWidth = Math.max(1, u * 0.1);
    ctx.beginPath();
    ctx.moveTo(endX, topY);
    ctx.lineTo(endX, botY);
    ctx.stroke();
    ctx.fillRect(endX + u * 0.45, topY, u * 0.55, botY - topY);
  }

  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, w - left, h);
  ctx.clip();

  // pauzy
  for (const rest of layout.rests) {
    if (f.hands !== 'both' && rest.hand !== f.hands) continue;
    const st = staffForHand(rest.hand);
    const x = rest.wholeBar ? xOf(rest.start + rest.dur / 2) : xOf(rest.start);
    if (x < left - 2 * u || x > w + 2 * u) continue;
    drawRestSymbol(ctx, rest, x, st.bottom, u);
  }

  // geometria nut i belek
  const geoms: ChordView[] = layout.chords.map((ch) => {
    const st = staffForHand(ch.hand);
    const x = xOf(ch.start);
    const steps = ch.pieces.map((p) => diatonicStep(p.note));
    const ys = steps.map((s) => yOf(st, s));
    return {
      ch,
      stave: st,
      x,
      steps,
      ys,
      offsets: secondOffsets(steps),
      up: stemDirection(steps, st.base + 4, ch.voice, layout.multiVoice[ch.hand]),
      paint: chordPaint(ch, f),
      visible: x >= left - 3 * u && x <= w + 2 * u,
      beam: null,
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
    const up = stemDirection(events.flatMap((g) => g.steps), first.stave.base + 4, first.ch.voice, layout.multiVoice[first.ch.hand]);
    // belka łączy laski, nie środki główek — laska stoi 0,6 u obok główki
    const stemDx = (up ? 0.6 : -0.6) * u;
    const x0 = first.x + stemDx;
    const xLast = events[events.length - 1].x + stemDx;
    const tip = (g: ChordView) => (up ? Math.max(...g.ys) - 3.35 * u : Math.min(...g.ys) + 3.35 * u);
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
    // belka nie może wyjść poza kartkę — przy skrajnych nutach skracamy laski (najwyżej do 2,2 u)
    const half = Math.max(2, u * 0.38) / 2 + 2;
    const lines = events.map((g) => y0 + slope * (g.x + stemDx - x0));
    if (up) {
      const over = half - Math.min(...lines);
      const room = Math.min(...events.map((g, i) => Math.min(...g.ys) - 2.2 * u - lines[i]));
      if (over > 0) y0 += Math.max(0, Math.min(over, room));
    } else {
      const over = Math.max(...lines) - (h - half);
      const room = Math.min(...events.map((g, i) => lines[i] - (Math.max(...g.ys) + 2.2 * u)));
      if (over > 0) y0 -= Math.max(0, Math.min(over, room));
    }
    const beam: BeamView = { up, x0, stemDx, y0, slope, events, color: (events.find((g) => g.visible) ?? first).paint.line };
    for (const g of events) {
      g.up = up;
      g.beam = beam;
    }
    beams.push(beam);
  }

  // laseczki nut pojedynczych i belki
  for (const g of geoms) if (g.visible && !g.beam) drawStem(ctx, g, u, h);
  for (const beam of beams) {
    if (beam.events[beam.events.length - 1].x < left || beam.x0 > w) continue;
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
      const direction = g.up ? 1 : -1;
      const y = g.ys[i] + direction * 0.5 * u;
      ctx.strokeStyle = g.paint.line;
      ctx.lineWidth = Math.max(1, u * 0.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x1, y);
      ctx.quadraticCurveTo((x1 + x2) / 2, y + direction * 0.85 * u, x2, y);
      ctx.stroke();
    }
  }

  // oznaczenia triol
  for (const group of layout.triplets) {
    const events: ChordView[] = [];
    for (const ch of group.notes) {
      const g = byChord.get(ch);
      if (g) events.push(g);
    }
    if (!events.length) continue;
    const startX = xOf(group.start);
    const endX = xOf(group.end);
    if (endX < left || startX > w) continue;
    const first = events[0];
    const beamed = events.every((g) => g.beam !== null && g.beam === first.beam);
    const color = first.paint.line;
    const mid = (startX + endX) / 2;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.font = pixelFont(Math.max(8, u * 1.05));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (beamed && first.beam) {
      const beam = first.beam;
      const y = beam.y0 + beam.slope * (mid - beam.x0) + (beam.up ? -0.8 * u : 1.25 * u);
      ctx.fillText('3', mid, y);
    } else {
      const top = Math.min(...events.flatMap((g) => g.ys));
      const bottom = Math.max(...events.flatMap((g) => g.ys));
      const y = first.up ? top - 1.15 * u : bottom + 1.55 * u;
      const tick = first.up ? 0.38 * u : -0.38 * u;
      ctx.lineWidth = Math.max(1, u * 0.08);
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
      ctx.moveTo(startX, y);
      ctx.lineTo(startX, y + tick);
      ctx.moveTo(endX, y);
      ctx.lineTo(endX, y + tick);
      ctx.stroke();
      ctx.fillText('3', mid, first.up ? y - 0.55 * u : y + 0.55 * u);
    }
  }

  // pedał, dynamika i widełki — przewijają się razem z nutami
  drawPerformanceMarks(ctx, f, { u, staves, both, chords: geoms, xOf, left, w, h });

  ctx.textBaseline = 'alphabetic';
  ctx.restore();

  // lewa część: klucze, znaki przykluczowe, metrum (na wierzchu, z tłem)
  ctx.fillStyle = PAL.paperHi;
  ctx.fillRect(0, 0, left, h);
  ctx.strokeStyle = STAFF_LINE;
  ctx.lineWidth = Math.max(1, u * 0.08);
  for (const st of staves) {
    for (let i = 0; i < 5; i++) {
      const y = Math.round(st.bottom - i * u) + 0.5;
      ctx.beginPath();
      ctx.moveTo(u * 0.5, y);
      ctx.lineTo(left, y);
      ctx.stroke();
    }
  }
  ctx.strokeStyle = PAL.ink;
  ctx.fillStyle = PAL.ink;
  if (both) {
    ctx.lineWidth = u * 0.14;
    ctx.beginPath();
    ctx.moveTo(u * 0.5, topY);
    ctx.lineTo(u * 0.5, botY);
    ctx.stroke();
  }
  for (const st of staves) {
    if (st.kind === 'treble') trebleClef(ctx, u * 1.9, st.bottom - u, u);
    else bassClef(ctx, u * 1.8, st.bottom - 3 * u, u);
    const list = f.keySig > 0 ? SHARP_STEPS[st.kind] : FLAT_STEPS[st.kind];
    for (let i = 0; i < ksCount; i++) {
      const x = u * (3.9 + i * 1.05);
      const y = yOf(st, list[i]);
      if (f.keySig > 0) sharp(ctx, x, y, u);
      else flat(ctx, x, y, u);
    }
    const tx = u * (3.9 + ksCount * 1.05 + 0.9);
    ctx.font = pixelFont(Math.max(10, u * 2.2));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(f.timeSig[0]), tx, st.bottom - 3 * u);
    ctx.fillText(String(f.timeSig[1]), tx, st.bottom - u);
    ctx.textBaseline = 'alphabetic';
  }

  // prawa krawędź paska z kluczem — jak brzeg kartki
  ctx.fillStyle = PAPER_EDGE;
  ctx.fillRect(Math.round(left) - 1, 0, 1, h);

  ctx.strokeStyle = PAL.pineDk;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(playX - u * 1.6, topY - 1.5 * u);
  ctx.lineTo(playX - u * 1.6, botY + 1.5 * u);
  ctx.stroke();
}

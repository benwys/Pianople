import type { NoteMark } from '../../engine/ExerciseEngine';
import { barOfBeat } from '../../music/bars';
import type { PedalMark } from '../../music/marks';
import { pedalPressedAt, pedalSpans } from '../../music/playback';
import { isBlack, noteName, octaveOf, pitchClass, type NamingSystem } from '../../music/theory';
import type { Hand, HandSelection, NoteEvent } from '../../music/types';
import { alpha, PAL, pixelFont, PLAY } from '../theme';
import {
  advanceGuide,
  effectProgress,
  FRESH_HIT,
  FX_COLORS,
  fxState,
  GUIDE_FADE,
  HIT_FX_LIFE,
  lighten,
  MISS_COLOR,
  MISS_FADE,
  nextPositions,
  observeMark,
  POPUP_LIFE,
  schedulePopup,
  type GuideState,
  type PianoFxState,
  type PositionBand,
} from './pianoFx';

/** Kolory ćwiczeń (zgodność wstecz — źródłem jest `PLAY` z theme.ts). */
export const COLORS = {
  rh: PLAY.rh,
  lh: PLAY.lh,
  ok: PLAY.ok,
  bad: PLAY.bad,
  free: PLAY.free,
  accent: PLAY.accent,
};

export interface KeyRect {
  midi: number;
  x: number;
  w: number;
  black: boolean;
}

export interface KeyLayout {
  keys: KeyRect[];
  byMidi: Map<number, KeyRect>;
  whiteW: number;
  lo: number;
  hi: number;
}

const BLACK_OFFSET: Record<number, number> = { 1: -0.1, 3: 0.1, 6: -0.12, 8: 0, 10: 0.12 };

export function layoutKeys(lo: number, hi: number, width: number): KeyLayout {
  let whites = 0;
  for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites++;
  const whiteW = width / Math.max(1, whites);
  const keys: KeyRect[] = [];
  const byMidi = new Map<number, KeyRect>();
  let wi = 0;
  for (let m = lo; m <= hi; m++) {
    let r: KeyRect;
    if (!isBlack(m)) {
      r = { midi: m, x: wi * whiteW, w: whiteW, black: false };
      wi++;
    } else {
      const bw = whiteW * 0.62;
      r = { midi: m, x: wi * whiteW - bw / 2 + BLACK_OFFSET[pitchClass(m)] * whiteW, w: bw, black: true };
    }
    keys.push(r);
    byMidi.set(m, r);
  }
  return { keys, byMidi, whiteW, lo, hi };
}

export function hitTest(layout: KeyLayout, x: number, y: number, kbTop: number, kbH: number): number | null {
  if (y < kbTop || y > kbTop + kbH) return null;
  if (y < kbTop + kbH * BLACK_H) {
    for (const k of layout.keys) if (k.black && x >= k.x && x <= k.x + k.w) return k.midi;
  }
  for (const k of layout.keys) if (!k.black && x >= k.x && x < k.x + k.w) return k.midi;
  return null;
}

export interface Target {
  hand: Hand;
  finger?: number;
}

export interface HistoryNote {
  midi: number;
  t0: number;
  t1: number | null;
  color: string;
}

export interface PianoFrame {
  w: number;
  h: number;
  layout: KeyLayout;
  kbTop: number;
  kbH: number;
  now: number;
  notes?: NoteEvent[];
  hands?: HandSelection;
  marks?: Map<number, NoteMark>;
  beat?: number;
  ppb?: number;
  bars?: { first: number; len: number; end: number; offset?: number };
  targets: Map<number, Target>;
  active: Set<number>;
  /** midi → kolor i czas (s, zegar `now`) ostatniego błysku */
  flashes: Map<number, { color: string; t: number }>;
  history?: HistoryNote[];
  historySpeed?: number;
  naming: NamingSystem;
  labels: boolean;
  fingers: boolean;
  preferFlats: boolean;
  /** Kolor aktywnego klawisza, który nie jest celem (tryb swobodny). */
  freeColor?: string;
  /** Rysuj tylko klawiaturę (np. pod pięciolinią). */
  onlyKeyboard?: boolean;
  /** Pedał z zapisu — pas przy lewej krawędzi i lampka nad klawiaturą. */
  pedal?: PedalMark[];
}

/** Wysokość czarnego klawisza względem białego. */
const BLACK_H = 0.62;
const INK = PAL.ink;
const INK_SHADOW = alpha(PAL.ink, 0.16);
const GUIDE_LINE_C = alpha(PAL.ink, 0.1);
const GUIDE_LINE_F = alpha(PAL.ink, 0.05);
const BAR_LINE = alpha(PAL.ink, 0.22);
const BAR_NUM = alpha(PAL.ink, 0.5);
const NOW_BAND = alpha(PAL.pine, 0.3);
const IVORY = PAL.ivory;

const handColor = (h: Hand) => (h === 'R' ? PLAY.rh : PLAY.lh);

/** Jaśniejszy pasek na czubku nuty, liczony raz na kolor. */
const capCache = new Map<string, string>();
function capColor(color: string): string {
  let c = capCache.get(color);
  if (c === undefined) {
    c = lighten(color, 0.22);
    capCache.set(color, c);
  }
  return c;
}

/** Kolor z przezroczystością, liczony raz na parę. */
const tintCache = new Map<string, string>();
function tint(color: string, a: number): string {
  const key = color + a.toFixed(2);
  let c = tintCache.get(key);
  if (c === undefined) {
    c = color.startsWith('#') && color.length === 7 ? alpha(color, a) : color;
    tintCache.set(key, c);
  }
  return c;
}

const POPUP_HANDS = ['R', 'L'] as const;
/** Pozycje rąk są wspólne dla kolejnych klatek renderera. */
const guides: Record<Hand, GuideState | null> = { R: null, L: null };

/** Rejestruje nowe trafienia/chybienia i etykiety czasu. */
function observeNotes(f: PianoFrame, fx: PianoFxState): void {
  if (!f.notes || !f.marks) return;
  for (const n of f.notes) {
    const mark = f.marks.get(n.id);
    if (!mark) continue;
    if (observeMark(fx, n.id, mark, f.now) !== FRESH_HIT) continue;
    const key = f.layout.byMidi.get(n.midi);
    if (key) schedulePopup(fx, n.hand, mark, f.now, key.x + key.w / 2);
  }
}

/** Pikselowy wybuch: rozszerzający się romb i kwadratowe iskry z grawitacją. */
function drawBurst(ctx: CanvasRenderingContext2D, x: number, y: number, p: number, color: string, seed: number): void {
  const e = 1 - Math.pow(1 - p, 3);
  const fade = 1 - p;
  ctx.globalAlpha = fade;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  const r = 4 + 15 * e;
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = color;
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i - 2) * 0.48 + (((seed * 7 + i * 3) % 5) - 2) * 0.06;
    const d = 5 + 22 * e;
    const s = Math.max(1.5, 4 * (1 - p * 0.7));
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d + 16 * p * p;
    ctx.fillRect(Math.round(px - s / 2), Math.round(py - s / 2), s, s);
  }
  ctx.globalAlpha = 1;
}

/** Iskry trafień przy linii „teraz”. */
function drawHitEffects(ctx: CanvasRenderingContext2D, f: PianoFrame, fx: PianoFxState): void {
  if (!f.notes || !f.marks) return;
  for (const n of f.notes) {
    const t = fx.hits.get(n.id);
    if (t === undefined) continue;
    const p = effectProgress(f.now, t, HIT_FX_LIFE);
    if (p === null) continue;
    const key = f.layout.byMidi.get(n.midi);
    if (!key) continue;
    const grade = f.marks.get(n.id)?.grade;
    drawBurst(ctx, key.x + key.w / 2, f.kbTop - 10, p, grade ? FX_COLORS[grade] : FX_COLORS.perfect, n.id);
  }
}

/** Najwyżej jedna etykieta oceny na rękę — papierowa naklejka unosząca się nad linią. */
function drawPopups(ctx: CanvasRenderingContext2D, f: PianoFrame, fx: PianoFxState): void {
  ctx.font = pixelFont(12);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const hand of POPUP_HANDS) {
    const popup = fx.popups[hand];
    if (!popup) continue;
    const p = effectProgress(f.now, popup.t, POPUP_LIFE);
    if (p === null) {
      delete fx.popups[hand];
      continue;
    }
    const text = popup.text.toUpperCase();
    const pop = p < 0.12 ? 0.75 + (p / 0.12) * 0.3 : p < 0.22 ? 1.05 - ((p - 0.12) / 0.1) * 0.05 : 1;
    ctx.globalAlpha = p < 0.6 ? 1 : (1 - p) / 0.4;
    const tw = ctx.measureText(text).width;
    const bw = (tw + 14) * pop;
    const bh = 18 * pop;
    const cx = Math.max(bw / 2 + 6, Math.min(f.w - bw / 2 - 6, popup.x));
    const cy = Math.round(f.kbTop - 34 - 18 * p);
    const x0 = Math.round(cx - bw / 2);
    const y0 = Math.round(cy - bh / 2);
    ctx.fillStyle = INK;
    ctx.fillRect(x0 + 2, y0 + 2, Math.round(bw), Math.round(bh));
    ctx.fillRect(x0, y0, Math.round(bw), Math.round(bh));
    ctx.fillStyle = PAL.paperHi;
    ctx.fillRect(x0 + 2, y0 + 2, Math.round(bw) - 4, Math.round(bh) - 4);
    ctx.fillStyle = popup.color;
    ctx.fillRect(x0 + 2, y0 + 2, 3, Math.round(bh) - 4);
    ctx.fillStyle = INK;
    ctx.fillText(text, cx + 1.5, cy + 0.5);
  }
  ctx.globalAlpha = 1;
  ctx.textBaseline = 'alphabetic';
}

function drawGuideBand(ctx: CanvasRenderingContext2D, f: PianoFrame, band: PositionBand, hand: Hand, a: number): void {
  if (a <= 0.005) return;
  let x0 = Infinity;
  let x1 = -Infinity;
  for (const k of f.layout.keys) {
    if (k.black || k.midi < band.lo || k.midi > band.hi) continue;
    if (k.x < x0) x0 = k.x;
    if (k.x + k.w > x1) x1 = k.x + k.w;
  }
  if (!(x1 > x0)) return;
  ctx.globalAlpha = a;
  ctx.fillStyle = INK;
  ctx.fillRect(Math.round(x0) + 1, f.kbTop - 9, Math.round(x1 - x0) - 2, 6);
  ctx.fillStyle = handColor(hand);
  ctx.fillRect(Math.round(x0) + 2, f.kbTop - 8, Math.round(x1 - x0) - 4, 4);
  ctx.globalAlpha = 1;
}

/** Pasmo pozycji pięciopalcowej nad klawiaturą. */
function drawGuides(ctx: CanvasRenderingContext2D, f: PianoFrame): void {
  if (!f.fingers || !f.notes || f.beat === undefined) {
    guides.R = null;
    guides.L = null;
    return;
  }
  const positions = nextPositions(f.notes, f.beat, f.hands ?? 'both');
  for (const hand of POPUP_HANDS) {
    guides[hand] = advanceGuide(guides[hand], positions[hand], f.now);
    const g = guides[hand];
    if (!g) continue;
    const t = Math.min(1, Math.max(0, (f.now - g.since) / GUIDE_FADE));
    const ease = t * t * (3 - 2 * t);
    if (g.prevLo !== null && g.prevHi !== null && t < 1) drawGuideBand(ctx, f, { lo: g.prevLo, hi: g.prevHi }, hand, 0.7 * (1 - ease));
    drawGuideBand(ctx, f, g, hand, 0.7 * (t < 1 ? ease : 1));
  }
}

/** Nuta jak wycięta z kolorowego papieru: twardy cień, ramka tuszem, jaśniejszy czubek. */
function drawBlock(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, fill: string, outline: string, lw: number): void {
  const X = Math.round(x);
  const Y = Math.round(y);
  const W = Math.max(2, Math.round(w));
  const H = Math.max(2, Math.round(h));
  ctx.fillStyle = INK_SHADOW;
  ctx.fillRect(X + 2, Y + 2, W, H);
  ctx.fillStyle = outline;
  ctx.fillRect(X, Y, W, H);
  if (W > lw * 2 && H > lw * 2) {
    ctx.fillStyle = fill;
    ctx.fillRect(X + lw, Y + lw, W - lw * 2, H - lw * 2);
    if (H > lw * 2 + 6) {
      ctx.fillStyle = capColor(fill);
      ctx.fillRect(X + lw, Y + lw, W - lw * 2, 2);
    }
  }
}

/** Szerokość pasa pedału ~0,35 rem (w bazowym rozmiarze fontu telefonu/laptopa). */
function pedalStripWidth(w: number): number {
  return Math.max(4, Math.round((w >= 1100 ? 19 : 14) * 0.35));
}

/** Pionowy pas przy lewej krawędzi: wypełniony, gdy pedał jest wciśnięty; przerwa przy zmianie. */
function drawPedalStrip(ctx: CanvasRenderingContext2D, f: PianoFrame, nowY: number): void {
  if (!f.pedal?.length || f.beat === undefined || !f.ppb) return;
  const width = pedalStripWidth(f.w);
  const gap = Math.max(2, Math.round(width * 0.7));
  const changes = f.pedal.filter((m) => m.kind === 'change').map((m) => m.beat);
  const atChange = (beat: number) => changes.some((b) => Math.abs(b - beat) < 1e-6);
  ctx.save();
  ctx.fillStyle = alpha(PAL.ink, 0.7);
  for (const span of pedalSpans(f.pedal, Number.POSITIVE_INFINITY)) {
    const yStart = nowY - (span.start - f.beat) * f.ppb;
    const yEnd = nowY - (span.end - f.beat) * f.ppb;
    let top = Math.max(0, Math.min(yStart, yEnd));
    let bottom = Math.min(nowY, Math.max(yStart, yEnd));
    if (bottom <= top) continue;
    if (atChange(span.end)) top += gap / 2;
    if (atChange(span.start)) bottom -= gap / 2;
    if (bottom - top < 1) continue;
    ctx.fillRect(0, Math.round(top), width, Math.max(1, Math.round(bottom - top)));
  }
  ctx.restore();
}

/** Lampka „P” nad klawiaturą — świeci, gdy pedał jest wciśnięty w bieżącym momencie. */
function drawPedalLamp(ctx: CanvasRenderingContext2D, f: PianoFrame): void {
  if (!f.pedal?.length) return;
  const size = Math.max(12, Math.round((f.w >= 1100 ? 19 : 14) * 0.85));
  const on = f.beat !== undefined && pedalPressedAt(f.pedal, f.beat);
  const x = Math.round(pedalStripWidth(f.w) + 5);
  const y = Math.round(f.kbTop - size - 14);
  ctx.save();
  ctx.fillStyle = INK;
  ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
  ctx.fillStyle = on ? PLAY.ok : PAL.paperHi;
  ctx.fillRect(x, y, size, size);
  if (on) {
    ctx.fillStyle = PAL.leafLt;
    ctx.fillRect(x + 1, y + 1, size - 2, 2);
  }
  ctx.font = pixelFont(Math.max(9, size * 0.78));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = on ? INK : PAL.ink3;
  ctx.fillText('P', x + size / 2, y + size / 2 + 1);
  ctx.restore();
}

export function drawPiano(ctx: CanvasRenderingContext2D, f: PianoFrame): void {
  const { w, layout, kbTop, kbH, now } = f;
  const nowY = kbTop;
  if (f.onlyKeyboard) {
    ctx.clearRect(0, kbTop - 12, w, kbH + 12);
    drawKeyboard(ctx, f);
    return;
  }
  ctx.clearRect(0, 0, w, f.h);
  drawPedalStrip(ctx, f, nowY);

  // ───── prowadnice C i F ─────
  for (const k of layout.keys) {
    if (k.black) continue;
    const pc = pitchClass(k.midi);
    if (pc !== 0 && pc !== 5) continue;
    ctx.fillStyle = pc === 0 ? GUIDE_LINE_C : GUIDE_LINE_F;
    ctx.fillRect(Math.round(k.x), 0, 1, nowY);
  }

  // ───── linie taktów, spadające nuty, efekty i numery taktów ─────
  if (f.notes && f.beat !== undefined && f.ppb) {
    const { beat, ppb } = f;
    const fx = f.marks && f.marks.size > 0 ? fxState(f.marks) : null;
    if (fx) observeNotes(f, fx);
    if (f.bars && f.bars.len > 0) {
      ctx.fillStyle = BAR_LINE;
      for (let b = f.bars.first; b <= f.bars.end + 1e-6; b += f.bars.len) {
        const y = Math.round(nowY - (b - beat) * ppb);
        if (y < 0) break;
        if (y > nowY) continue;
        for (let x = 0; x < w; x += 8) ctx.fillRect(x, y, 4, 1);
      }
    }
    const fontPx = Math.max(10, Math.min(15, layout.whiteW * 0.44));
    const lw = layout.whiteW > 22 ? 2 : 1.5;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    for (const n of f.notes) {
      const y1 = nowY - (n.start - beat) * ppb;
      if (y1 < -2) break;
      const len = Math.max(8, n.dur * ppb - 3);
      const y0 = y1 - len;
      if (y0 > nowY) continue;
      const key = layout.byMidi.get(n.midi);
      if (!key) continue;
      const inHands = !f.hands || f.hands === 'both' || f.hands === n.hand;
      const mark = f.marks?.get(n.id);
      let fill: string = handColor(n.hand);
      let outline: string = INK;
      let fade = 1;
      if (!inHands) {
        fill = PAL.paperDk;
        outline = PAL.ink3;
      } else if (mark?.state === 'hit') fill = PLAY.ok;
      else if (mark?.state === 'missed') {
        fill = MISS_COLOR;
        outline = PAL.ink3;
        const missAt = fx?.misses.get(n.id);
        const p = missAt === undefined ? null : effectProgress(now, missAt, MISS_FADE);
        fade = p === null ? 0.35 : 1 - p * 0.65;
      }
      const a = (inHands ? 1 : 0.45) * fade;
      if (a <= 0.015) continue;
      const pad = key.black ? 1 : Math.max(2, key.w * 0.1);
      const bx = key.x + pad;
      const bw = key.w - pad * 2;
      const bottom = Math.min(y1, nowY);
      const top = Math.max(y0, -10);
      const hgt = bottom - top;
      if (hgt <= 0) continue;
      ctx.globalAlpha = a;
      drawBlock(ctx, bx, top, bw, hgt, fill, outline, lw);
      // trzymany klawisz: zagrana część nuty jaśniejsza
      if (inHands && mark?.state === 'hit' && f.active.has(n.midi) && y1 > nowY && y0 < nowY) {
        const played = Math.min(hgt, y1 - nowY);
        if (played > lw * 2) {
          ctx.fillStyle = PAL.leafLt;
          ctx.fillRect(Math.round(bx) + lw, Math.round(bottom - played) + lw, Math.round(bw) - lw * 2, Math.round(played) - lw * 2);
        }
      }
      if (inHands && hgt > fontPx + 6 && bw > fontPx * 0.8) {
        const finger = f.fingers && n.finger ? String(n.finger) : '';
        const tall = hgt > fontPx * 2 + 6;
        // przy krótkiej nucie i palcu nazwa i tak się nie zmieści — nie liczymy jej
        const name = f.labels && (!finger || tall) ? noteName(n.midi, { system: f.naming, spelling: n.spelling }) : '';
        const cx = Math.round(key.x + key.w / 2);
        const baseY = Math.round(bottom - 5);
        const nameFont = Math.max(9, Math.min(fontPx * 0.8, 12));
        ctx.fillStyle = INK;
        if (finger && name && tall && bw > name.length * nameFont * 0.62 + 2) {
          // palec i nazwa dźwięku w dwóch liniach
          ctx.font = pixelFont(nameFont);
          ctx.fillText(name, cx, baseY - fontPx - 1);
          ctx.font = pixelFont(fontPx);
          ctx.fillText(finger, cx, baseY);
        } else {
          const label = finger || name;
          if (label) {
            ctx.font = pixelFont(label.length > 2 ? Math.max(9, fontPx * 0.8) : fontPx);
            ctx.fillText(label, cx, baseY);
          }
        }
      }
      ctx.globalAlpha = 1;
    }
    if (fx) {
      drawHitEffects(ctx, f, fx);
      drawPopups(ctx, f, fx);
    }
    // numery taktów — przy lewej krawędzi, nad linią taktu
    if (f.bars && f.bars.len > 0) {
      const barInfo = { pickup: f.bars.first, barLength: f.bars.len, totalBeats: f.bars.end, barOffset: f.bars.offset };
      ctx.font = pixelFont(Math.max(10, Math.min(12, layout.whiteW * 0.34)));
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = BAR_NUM;
      for (let b = f.bars.first; b <= f.bars.end + 1e-6; b += f.bars.len) {
        const y = nowY - (b - beat) * ppb;
        if (y < 14) break;
        if (y > nowY - 4) continue;
        ctx.fillText(String(barOfBeat(barInfo, b)), 5, Math.round(y) - 2);
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
    }
  }

  // ───── historia zagranych dźwięków (wolna gra) ─────
  if (f.history && f.historySpeed) {
    for (const hn of f.history) {
      const key = layout.byMidi.get(hn.midi);
      if (!key) continue;
      const yb = nowY - (now - (hn.t1 ?? now)) * f.historySpeed;
      const yt = nowY - (now - hn.t0) * f.historySpeed;
      if (yb < 0) continue;
      const pad = key.black ? 1 : key.w * 0.12;
      const top = Math.max(0, yt);
      ctx.globalAlpha = Math.max(0.25, Math.min(1, yb / (nowY * 0.6)));
      drawBlock(ctx, key.x + pad, top, key.w - pad * 2, Math.max(4, yb - top), hn.color, INK, 1.5);
    }
    ctx.globalAlpha = 1;
  }

  // linia „teraz”: pasek ananasa nad klawiaturą
  ctx.fillStyle = NOW_BAND;
  ctx.fillRect(0, nowY - 10, w, 10);
  ctx.fillStyle = PAL.pineDk;
  ctx.fillRect(0, nowY - 3, w, 2);

  drawGuides(ctx, f);
  drawPedalLamp(ctx, f);
  drawKeyboard(ctx, f);
}

function drawKeyboard(ctx: CanvasRenderingContext2D, f: PianoFrame): void {
  const { w, layout, kbTop, kbH, now } = f;
  const pulse = 0.5 + 0.22 * Math.sin(now * 6);
  const stateColor = (midi: number): { fill: string | null; strong: boolean } => {
    const fl = f.flashes.get(midi);
    if (fl && now - fl.t < 0.35) return { fill: fl.color, strong: true };
    const tgt = f.targets.get(midi);
    if (f.active.has(midi)) return { fill: tgt ? PLAY.ok : (f.freeColor ?? PLAY.free), strong: true };
    if (tgt) return { fill: handColor(tgt.hand), strong: false };
    return { fill: null, strong: false };
  };

  // spód klawiatury (tusz) z górną listwą
  ctx.fillStyle = INK;
  ctx.fillRect(0, kbTop - 1, w, kbH + 1);
  const lip = Math.max(3, Math.round(kbH * 0.045));
  const wfont = Math.max(9, Math.min(14, layout.whiteW * 0.38));
  const keyBottom = kbTop + kbH;
  for (const k of layout.keys) {
    if (k.black) continue;
    const st = stateColor(k.midi);
    const x = Math.round(k.x) + 1;
    const kw = Math.round(k.x + k.w) - x;
    const pressed = f.active.has(k.midi);
    const yOff = pressed ? 2 : 0;
    const top = kbTop + 1 + yOff;
    const bodyH = keyBottom - top - (pressed ? 1 : lip);
    // klawisz kości słoniowej + ciemniejsza „warga” na dole
    ctx.fillStyle = pressed ? PAL.paperLo : PAL.paperDk;
    ctx.fillRect(x, top, kw, keyBottom - top - 1);
    ctx.fillStyle = IVORY;
    ctx.fillRect(x, top, kw, bodyH);
    if (st.fill) {
      ctx.fillStyle = st.strong ? st.fill : tint(st.fill, pulse);
      ctx.fillRect(x, top, kw, bodyH);
    }
    if (pressed) {
      ctx.fillStyle = alpha(PAL.ink, 0.25);
      ctx.fillRect(x, top, kw, 2);
    }
    const pc = pitchClass(k.midi);
    if (f.labels || pc === 0) {
      const nm = noteName(k.midi, { system: f.naming });
      const lbl = pc === 0 ? nm + octaveOf(k.midi) : nm;
      if (f.labels || layout.whiteW > 16) {
        ctx.font = pixelFont(pc === 0 ? wfont : wfont * 0.92);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'alphabetic';
        ctx.fillStyle = st.fill ? INK : pc === 0 ? PAL.ink2 : PAL.ink3;
        ctx.fillText(lbl, Math.round(k.x + k.w / 2), Math.round(top + bodyH - 5));
      }
    }
    if (k.midi === 60) {
      // środkowe C: mały żółty kwadrat z obwódką
      const s = Math.max(5, Math.round(wfont * 0.5));
      const cx = Math.round(k.x + k.w / 2 - s / 2);
      const cy = Math.round(top + bodyH - wfont - 10 - s);
      ctx.fillStyle = INK;
      ctx.fillRect(cx - 1, cy - 1, s + 2, s + 2);
      ctx.fillStyle = st.fill ? PAL.paperHi : PAL.pine;
      ctx.fillRect(cx, cy, s, s);
    }
  }
  const bh = Math.round(kbH * BLACK_H);
  for (const k of layout.keys) {
    if (!k.black) continue;
    const st = stateColor(k.midi);
    const pressed = f.active.has(k.midi);
    const yOff = pressed ? 2 : 0;
    const x = Math.round(k.x);
    const kw = Math.max(3, Math.round(k.w));
    const top = kbTop + yOff;
    const hgt = bh - yOff;
    ctx.fillStyle = INK;
    ctx.fillRect(x, top, kw, hgt);
    if (st.fill) {
      ctx.fillStyle = st.strong ? st.fill : tint(st.fill, Math.min(1, pulse + 0.25));
      ctx.fillRect(x + 2, top, kw - 4, hgt - 2);
    } else {
      // połysk: jaśniejsza listwa na dole i wąska krawędź z lewej
      ctx.fillStyle = PAL.ink2;
      ctx.fillRect(x + 2, top + hgt - Math.max(4, Math.round(hgt * 0.1)), kw - 4, Math.max(2, Math.round(hgt * 0.06)));
      ctx.fillStyle = alpha(PAL.paperHi, 0.14);
      ctx.fillRect(x + 2, top, 1, hgt - 6);
    }
  }

  // numery palców i nazwy na celach: kwadratowe plakietki
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [midi, t] of f.targets) {
    const k = layout.byMidi.get(midi);
    if (!k) continue;
    const label = f.fingers && t.finger ? String(t.finger) : k.black && f.labels ? noteName(midi, { system: f.naming, preferFlats: f.preferFlats }) : '';
    if (!label) continue;
    const s = Math.round(Math.max(15, Math.min(24, k.w * (k.black ? 0.95 : 0.66))));
    const cx = Math.round(k.x + k.w / 2);
    const cy = Math.round(k.black ? kbTop + bh - s / 2 - 6 : kbTop + kbH * 0.6);
    ctx.fillStyle = INK;
    ctx.fillRect(cx - s / 2, cy - s / 2, s, s);
    ctx.fillStyle = handColor(t.hand);
    ctx.font = pixelFont(label.length > 2 ? s * 0.55 : s * 0.78);
    ctx.fillText(label, cx, cy + 1);
  }
  ctx.textBaseline = 'alphabetic';
}

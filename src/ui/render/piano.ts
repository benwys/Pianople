import type { NoteMark } from '../../engine/ExerciseEngine';
import { isBlack, noteName, octaveOf, pitchClass, type NamingSystem } from '../../music/theory';
import type { Hand, HandSelection, NoteEvent } from '../../music/types';

export const COLORS = {
  rh: '#4fc3f7',
  lh: '#ffb74d',
  ok: '#66bb6a',
  bad: '#ef5350',
  free: '#ffd54f',
  accent: '#8c9bff',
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
  if (y < kbTop + kbH * 0.62) {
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
  bars?: { first: number; len: number; end: number };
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
  /** Kolor aktywnego klawisza, który nie jest celem (tryb swobodny: żółty). */
  freeColor?: string;
  /** Rysuj tylko klawiaturę (np. pod pięciolinią). */
  onlyKeyboard?: boolean;
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | number[]): void {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function mix(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

const handColor = (h: Hand) => (h === 'R' ? COLORS.rh : COLORS.lh);

export function drawPiano(ctx: CanvasRenderingContext2D, f: PianoFrame): void {
  const { w, layout, kbTop, kbH, now } = f;
  const nowY = kbTop;
  if (f.onlyKeyboard) {
    ctx.clearRect(0, kbTop, w, kbH);
    drawKeyboard(ctx, f);
    return;
  }
  ctx.clearRect(0, 0, w, f.h);

  // ───── tło obszaru nut ─────
  const bg = ctx.createLinearGradient(0, 0, 0, nowY);
  bg.addColorStop(0, '#0a0d1a');
  bg.addColorStop(1, '#11152b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, nowY);
  for (const k of layout.keys) {
    if (k.black) continue;
    const pc = pitchClass(k.midi);
    if (pc !== 0 && pc !== 5) continue;
    ctx.fillStyle = pc === 0 ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.035)';
    ctx.fillRect(Math.round(k.x), 0, 1, nowY);
  }

  // ───── linie taktów i spadające nuty ─────
  if (f.notes && f.beat !== undefined && f.ppb) {
    const { beat, ppb } = f;
    if (f.bars) {
      ctx.fillStyle = 'rgba(140,155,255,0.13)';
      for (let b = f.bars.first; b <= f.bars.end + 1e-6; b += f.bars.len) {
        const y = nowY - (b - beat) * ppb;
        if (y < 0) break;
        if (y > nowY) continue;
        ctx.fillRect(0, Math.round(y), w, 1);
      }
    }
    const fontPx = Math.max(10, Math.min(15, layout.whiteW * 0.42));
    ctx.font = `700 ${fontPx}px system-ui, sans-serif`;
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
      let color = handColor(n.hand);
      if (mark?.state === 'hit') color = COLORS.ok;
      else if (mark?.state === 'missed') color = COLORS.bad;
      const pad = key.black ? 1 : Math.max(1.5, key.w * 0.08);
      const bx = key.x + pad;
      const bw = key.w - pad * 2;
      const bottom = Math.min(y1, nowY);
      const hgt = bottom - Math.max(y0, -10);
      if (hgt <= 0) continue;
      ctx.globalAlpha = inHands ? (mark?.state === 'missed' ? 0.55 : 1) : 0.25;
      const grad = ctx.createLinearGradient(0, y0, 0, bottom);
      grad.addColorStop(0, mix(color, 0.75));
      grad.addColorStop(1, color);
      ctx.fillStyle = grad;
      rr(ctx, bx, Math.max(y0, -10), bw, hgt, Math.min(7, bw / 3));
      ctx.fill();
      if (inHands && hgt > fontPx + 6 && bw > fontPx * 0.9) {
        let label = '';
        if (f.fingers && n.finger) label = String(n.finger);
        else if (f.labels) label = noteName(n.midi, { system: f.naming, spelling: n.spelling });
        if (label) {
          if (label.length > 2) ctx.font = `700 ${fontPx * 0.78}px system-ui, sans-serif`;
          ctx.fillStyle = 'rgba(8,10,24,0.85)';
          ctx.fillText(label, key.x + key.w / 2, bottom - 5);
          if (label.length > 2) ctx.font = `700 ${fontPx}px system-ui, sans-serif`;
        }
      }
      ctx.globalAlpha = 1;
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
      const pad = key.black ? 1 : key.w * 0.1;
      ctx.fillStyle = mix(hn.color, 0.8);
      rr(ctx, key.x + pad, Math.max(0, yt), key.w - pad * 2, Math.max(4, yb - Math.max(0, yt)), 5);
      ctx.fill();
    }
  }

  // linia „teraz”
  const glow = ctx.createLinearGradient(0, nowY - 10, 0, nowY);
  glow.addColorStop(0, 'rgba(140,155,255,0)');
  glow.addColorStop(1, 'rgba(140,155,255,0.35)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, nowY - 10, w, 10);

  drawKeyboard(ctx, f);
}

function drawKeyboard(ctx: CanvasRenderingContext2D, f: PianoFrame): void {
  const { w, layout, kbTop, kbH, now } = f;
  // ───── klawiatura ─────
  const pulse = 0.55 + 0.25 * Math.sin(now * 6);
  const stateColor = (midi: number): { fill: string | null; strong: boolean } => {
    const fl = f.flashes.get(midi);
    if (fl && now - fl.t < 0.35) return { fill: fl.color, strong: true };
    const tgt = f.targets.get(midi);
    if (f.active.has(midi)) return { fill: tgt ? COLORS.ok : (f.freeColor ?? COLORS.free), strong: true };
    if (tgt) return { fill: handColor(tgt.hand), strong: false };
    return { fill: null, strong: false };
  };

  ctx.fillStyle = '#05060d';
  ctx.fillRect(0, kbTop, w, kbH);
  const wfont = Math.max(9, Math.min(14, layout.whiteW * 0.36));
  for (const k of layout.keys) {
    if (k.black) continue;
    const st = stateColor(k.midi);
    const x = k.x + 0.5;
    const kw = k.w - 1;
    const g = ctx.createLinearGradient(0, kbTop, 0, kbTop + kbH);
    if (st.fill) {
      const a = st.strong ? 1 : pulse;
      g.addColorStop(0, mix(st.fill, 0.55 * a + 0.2));
      g.addColorStop(1, mix(st.fill, a));
    } else {
      g.addColorStop(0, '#d9dbe6');
      g.addColorStop(0.12, '#f6f7fb');
      g.addColorStop(1, '#ffffff');
    }
    ctx.fillStyle = g;
    rr(ctx, x, kbTop, kw, kbH - 1, [0, 0, 5, 5]);
    ctx.fill();
    if (f.labels || pitchClass(k.midi) === 0) {
      ctx.font = `600 ${wfont}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = st.fill ? 'rgba(10,12,30,0.85)' : pitchClass(k.midi) === 0 ? '#5d6596' : '#9aa0bd';
      const nm = noteName(k.midi, { system: f.naming });
      const lbl = pitchClass(k.midi) === 0 ? nm + octaveOf(k.midi) : nm;
      if (f.labels || layout.whiteW > 16) ctx.fillText(lbl, k.x + k.w / 2, kbTop + kbH - 6);
    }
    if (k.midi === 60) {
      ctx.fillStyle = st.fill ? 'rgba(10,12,30,0.6)' : '#8c9bff';
      ctx.beginPath();
      ctx.arc(k.x + k.w / 2, kbTop + kbH - wfont - 14, 2.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const bh = kbH * 0.62;
  for (const k of layout.keys) {
    if (!k.black) continue;
    const st = stateColor(k.midi);
    const g = ctx.createLinearGradient(0, kbTop, 0, kbTop + bh);
    if (st.fill) {
      const a = st.strong ? 1 : pulse;
      g.addColorStop(0, mix(st.fill, a * 0.8));
      g.addColorStop(1, mix(st.fill, a));
    } else {
      g.addColorStop(0, '#26283a');
      g.addColorStop(0.85, '#11121c');
      g.addColorStop(1, '#2c2f44');
    }
    ctx.fillStyle = g;
    rr(ctx, k.x, kbTop - 1, k.w, bh, [0, 0, 4, 4]);
    ctx.fill();
  }

  // numery palców i nazwy na celach
  for (const [midi, t] of f.targets) {
    const k = layout.byMidi.get(midi);
    if (!k) continue;
    const label = f.fingers && t.finger ? String(t.finger) : k.black && f.labels ? noteName(midi, { system: f.naming, preferFlats: f.preferFlats }) : '';
    if (!label) continue;
    const r = Math.max(8, Math.min(13, k.w * 0.36));
    const cy = k.black ? kbTop + bh - r - 6 : kbTop + kbH * 0.62;
    ctx.fillStyle = '#0b0e22';
    ctx.beginPath();
    ctx.arc(k.x + k.w / 2, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = handColor(t.hand);
    ctx.font = `800 ${label.length > 2 ? r * 0.8 : r * 1.15}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, k.x + k.w / 2, cy + 0.5);
  }
  ctx.textBaseline = 'alphabetic';
}

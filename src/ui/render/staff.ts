import type { NoteMark } from '../../engine/ExerciseEngine';
import { keySignatureAlterations, noteName, spelledOctave, type NamingSystem } from '../../music/theory';
import type { HandSelection, NoteEvent } from '../../music/types';
import { COLORS } from './piano';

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
}

const FG = '#e8ebff';
const DIM = 'rgba(232,235,255,0.35)';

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

function trebleClef(ctx: CanvasRenderingContext2D, cx: number, gy: number, u: number): void {
  const P = (x: number, y: number): [number, number] => [cx + x * u, gy + y * u];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = FG;
  ctx.lineWidth = u * 0.2;
  ctx.beginPath();
  spline(ctx, [
    P(0.2, 0.05), P(-0.25, -0.45), P(0.2, -1.0), P(0.85, -0.35), P(0.45, 0.85), P(-0.45, 0.95),
    P(-1.0, 0.0), P(-0.5, -1.45), P(0.45, -2.6), P(0.65, -3.85), P(0.25, -4.55), P(-0.12, -3.85),
    P(-0.02, -1.6), P(0.18, 0.6), P(0.28, 2.1), P(0.0, 2.75), P(-0.5, 2.55),
  ]);
  ctx.stroke();
  ctx.fillStyle = FG;
  ctx.beginPath();
  ctx.arc(cx - 0.42 * u, gy + 2.25 * u, u * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function bassClef(ctx: CanvasRenderingContext2D, cx: number, fy: number, u: number): void {
  const P = (x: number, y: number): [number, number] => [cx + x * u, fy + y * u];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = FG;
  ctx.fillStyle = FG;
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

function drawAccidental(ctx: CanvasRenderingContext2D, acc: number, x: number, y: number, u: number): void {
  if (acc > 0) sharp(ctx, x, y, u);
  else if (acc < 0) flat(ctx, x, y, u);
  else natural(ctx, x, y, u);
}

const SHARP_STEPS = { treble: [38, 35, 39, 36, 33, 37, 34], bass: [24, 21, 25, 22, 19, 23, 20] };
const FLAT_STEPS = { treble: [34, 37, 33, 36, 32, 35, 31], bass: [20, 23, 19, 22, 18, 21, 17] };

function baseDuration(d: number): { base: number; dots: number } {
  for (const b of [4, 2, 1, 0.5, 0.25, 0.125]) {
    if (Math.abs(d - b) < 1e-3) return { base: b, dots: 0 };
    if (Math.abs(d - b * 1.5) < 1e-3) return { base: b, dots: 1 };
    if (Math.abs(d - b * 1.75) < 1e-3) return { base: b, dots: 2 };
  }
  for (const b of [4, 2, 1, 0.5, 0.25]) if (d >= b) return { base: b, dots: 0 };
  return { base: 0.25, dots: 0 };
}

export function drawStaff(ctx: CanvasRenderingContext2D, f: StaffFrame): void {
  const { w, h } = f;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#0d1022';
  ctx.fillRect(0, 0, w, h);

  const both = f.treble && f.bass;
  const u = Math.min(both ? h / 19 : h / 12, 16);
  const staves: { kind: 'treble' | 'bass'; bottom: number; base: number }[] = [];
  if (both) {
    staves.push({ kind: 'treble', bottom: h / 2 - 2.6 * u, base: 30 });
    staves.push({ kind: 'bass', bottom: h / 2 + 6.6 * u, base: 18 });
  } else if (f.treble) staves.push({ kind: 'treble', bottom: h / 2 + 2 * u, base: 30 });
  else staves.push({ kind: 'bass', bottom: h / 2 + 2 * u, base: 18 });

  const ksCount = Math.abs(f.keySig);
  const left = u * (3.6 + ksCount * 1.05 + 2.4);
  const playX = left + Math.max(3 * u, w * 0.1);
  const ppb = Math.max(u * 3.2, Math.min(u * 14, (u * 2.1) / Math.max(0.125, f.minGap)));
  const yOf = (st: { bottom: number; base: number }, step: number) => st.bottom - ((step - st.base) * u) / 2;
  const staffFor = (n: NoteEvent) => (both ? (n.hand === 'R' ? staves[0] : staves[1]) : staves[0]);

  // podświetlenie pozycji odtwarzania
  const hl = ctx.createLinearGradient(playX - 3 * u, 0, playX + 3 * u, 0);
  hl.addColorStop(0, 'rgba(140,155,255,0)');
  hl.addColorStop(0.5, 'rgba(140,155,255,0.16)');
  hl.addColorStop(1, 'rgba(140,155,255,0)');
  ctx.fillStyle = hl;
  ctx.fillRect(playX - 3 * u, 0, 6 * u, h);

  // linie pięciolinii
  ctx.strokeStyle = 'rgba(232,235,255,0.55)';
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
  const topY = staves[0].bottom - 4 * u;
  const botY = staves[staves.length - 1].bottom;

  // takty
  ctx.strokeStyle = 'rgba(232,235,255,0.4)';
  const firstBar = f.pickup > 0 ? f.pickup : f.barLength;
  for (let b = firstBar; b <= f.totalBeats + 1e-6; b += f.barLength) {
    const x = playX + (b - f.beat) * ppb - u * 0.9;
    if (x < left || x > w) continue;
    ctx.beginPath();
    ctx.moveTo(x, topY);
    ctx.lineTo(x, botY);
    ctx.stroke();
  }

  // nuty
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, 0, w - left, h);
  ctx.clip();
  const groups = new Map<string, NoteEvent[]>();
  for (const n of f.notes) {
    const x = playX + (n.start - f.beat) * ppb;
    if (x < left - 4 * u || x > w + 2 * u) continue;
    const key = `${n.start.toFixed(4)}|${both ? n.hand : 'X'}`;
    const g = groups.get(key) ?? [];
    g.push(n);
    groups.set(key, g);
  }
  for (const g of groups.values()) {
    const st = staffFor(g[0]);
    const x = playX + (g[0].start - f.beat) * ppb;
    const steps = g.map(diatonicStep);
    const inHands = f.hands === 'both' || g[0].hand === f.hands;
    let color = inHands ? FG : DIM;
    if (g.some((n) => f.targetIds.has(n.id))) color = g[0].hand === 'R' ? COLORS.rh : COLORS.lh;
    else if (inHands && g.every((n) => f.marks.get(n.id)?.state === 'hit')) color = COLORS.ok;
    else if (inHands && g.some((n) => f.marks.get(n.id)?.state === 'missed')) color = COLORS.bad;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;

    // linie dodane
    ctx.lineWidth = Math.max(1, u * 0.1);
    const minS = Math.min(...steps);
    const maxS = Math.max(...steps);
    for (let s = st.base - 2; s >= minS; s -= 2) {
      const y = yOf(st, s);
      ctx.beginPath();
      ctx.moveTo(x - 1.0 * u, y);
      ctx.lineTo(x + 1.0 * u, y);
      ctx.stroke();
    }
    for (let s = st.base + 10; s <= maxS; s += 2) {
      const y = yOf(st, s);
      ctx.beginPath();
      ctx.moveTo(x - 1.0 * u, y);
      ctx.lineTo(x + 1.0 * u, y);
      ctx.stroke();
    }

    const { base, dots } = baseDuration(Math.min(...g.map((n) => n.dur)));
    const hollow = base >= 2;
    const middle = st.base + 4;
    const avg = steps.reduce((a, b) => a + b, 0) / steps.length;
    const up = avg < middle;

    g.forEach((n, i) => {
      const y = yOf(st, steps[i]);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.33);
      ctx.beginPath();
      ctx.ellipse(0, 0, 0.66 * u, 0.46 * u, 0, 0, Math.PI * 2);
      if (hollow) {
        ctx.lineWidth = u * 0.2;
        ctx.stroke();
      } else ctx.fill();
      ctx.restore();
      const acc = f.accidentals.get(n.id);
      if (acc !== null && acc !== undefined) drawAccidental(ctx, acc, x - 1.55 * u, y, u);
      if (dots) {
        const onLine = (steps[i] - st.base) % 2 === 0;
        ctx.beginPath();
        ctx.arc(x + 1.05 * u, y - (onLine ? u / 2 : 0), u * 0.16, 0, Math.PI * 2);
        ctx.fill();
      }
      if (f.labels) {
        ctx.font = `700 ${u * 0.95}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(noteName(n.midi, { system: f.naming, spelling: n.spelling }), x, (up ? y + 2.3 * u : y - 1.6 * u));
      }
    });

    if (base < 4) {
      const ys = steps.map((s) => yOf(st, s));
      const sx = up ? x + 0.6 * u : x - 0.6 * u;
      const yStart = up ? Math.max(...ys) : Math.min(...ys);
      const yEnd = up ? Math.min(...ys) - 3.3 * u : Math.max(...ys) + 3.3 * u;
      ctx.lineWidth = Math.max(1.2, u * 0.12);
      ctx.beginPath();
      ctx.moveTo(sx, yStart);
      ctx.lineTo(sx, yEnd);
      ctx.stroke();
      const flags = base <= 0.25 ? 2 : base <= 0.5 ? 1 : 0;
      for (let i = 0; i < flags; i++) {
        const fy = yEnd + (up ? 1 : -1) * i * 0.85 * u;
        ctx.lineWidth = u * 0.22;
        ctx.beginPath();
        ctx.moveTo(sx, fy);
        if (up) ctx.bezierCurveTo(sx + 0.3 * u, fy + 0.9 * u, sx + 1.2 * u, fy + 1.2 * u, sx + 0.8 * u, fy + 2.2 * u);
        else ctx.bezierCurveTo(sx + 0.3 * u, fy - 0.9 * u, sx + 1.2 * u, fy - 1.2 * u, sx + 0.8 * u, fy - 2.2 * u);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  // lewa część: klucze, znaki przykluczowe, metrum (na wierzchu, z tłem)
  ctx.fillStyle = '#0d1022';
  ctx.fillRect(0, 0, left, h);
  ctx.strokeStyle = 'rgba(232,235,255,0.55)';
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
  ctx.strokeStyle = FG;
  ctx.fillStyle = FG;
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
    ctx.font = `800 ${u * 2.15}px Georgia, 'Times New Roman', serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(f.timeSig[0]), tx, st.bottom - 3 * u);
    ctx.fillText(String(f.timeSig[1]), tx, st.bottom - u);
    ctx.textBaseline = 'alphabetic';
  }

  ctx.strokeStyle = 'rgba(140,155,255,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(playX - u * 1.6, topY - 1.5 * u);
  ctx.lineTo(playX - u * 1.6, botY + 1.5 * u);
  ctx.stroke();
}

import type { QuizClef, QuizNote } from '../../games/noteQuiz';
import { alpha, PAL, pixelFont } from '../theme';
import { drawAccidental } from './staff';

export interface QuizStaffFrame {
  w: number;
  h: number;
  clef: QuizClef;
  note: QuizNote | null;
  /** Kolor podświetlenia po odpowiedzi (PLAY.ok / PLAY.bad); nuta zostaje w tuszu. */
  color?: string;
}

/** Położenie nuty na pięciolinii: dolna linia = 30 (wiolinowy) / 18 (basowy). */
function staffBase(clef: QuizClef): number {
  return clef === 'treble' ? 30 : 18;
}

function spline(ctx: CanvasRenderingContext2D, pts: [number, number][]): void {
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    ctx.bezierCurveTo(
      p1[0] + (p2[0] - p0[0]) / 6,
      p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6,
      p2[1] - (p3[1] - p1[1]) / 6,
      p2[0],
      p2[1],
    );
  }
}

/**
 * Klucze tuszem. `staff.ts` rysuje swoje klucze starym jasnym kolorem, więc
 * quiz ma lokalne wersje tych samych kształtów w palecie „papier i tusz”.
 */
function trebleClefInk(ctx: CanvasRenderingContext2D, cx: number, gy: number, u: number): void {
  const P = (x: number, y: number): [number, number] => [cx + x * u, gy + y * u];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PAL.ink;
  ctx.fillStyle = PAL.ink;
  ctx.lineWidth = u * 0.2;
  ctx.beginPath();
  spline(ctx, [
    P(0.2, 0.05), P(-0.25, -0.45), P(0.2, -1.0), P(0.85, -0.35), P(0.45, 0.85), P(-0.45, 0.95),
    P(-1.0, 0.0), P(-0.5, -1.45), P(0.45, -2.6), P(0.65, -3.85), P(0.25, -4.55), P(-0.12, -3.85),
    P(-0.02, -1.6), P(0.18, 0.6), P(0.28, 2.1), P(0.0, 2.75), P(-0.5, 2.55),
  ]);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx - 0.42 * u, gy + 2.25 * u, u * 0.36, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function bassClefInk(ctx: CanvasRenderingContext2D, cx: number, fy: number, u: number): void {
  const P = (x: number, y: number): [number, number] => [cx + x * u, fy + y * u];
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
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

/**
 * Rysuje jedną pięciolinię z kluczem i jedną całą nutą (z liniami dodanymi
 * i ewentualnym znakiem chromatycznym). Tło jest przezroczyste — papier daje CSS.
 */
export function drawQuizStaff(ctx: CanvasRenderingContext2D, f: QuizStaffFrame): void {
  const { w, h } = f;
  ctx.clearRect(0, 0, w, h);
  if (w <= 0 || h <= 0) return;

  // dolna nuta z linią dodaną (3u pod pięciolinią) i cała nuta muszą się zmieścić
  const u = Math.max(5, Math.min(60, w / 15, (h / 2 - 4) / 5.5));
  const base = staffBase(f.clef);
  const bottom = h / 2 + 2 * u;
  const left = u * 0.6;
  const right = w - u * 0.6;
  const yOf = (step: number) => bottom - ((step - base) * u) / 2;
  const line = alpha(PAL.ink, 0.5);

  // pięciolinia
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(1, u * 0.07);
  for (let i = 0; i < 5; i++) {
    const y = Math.round(bottom - i * u) + 0.5;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }

  // klucz — wiolinowy na linii G, basowy na linii F
  if (f.clef === 'treble') trebleClefInk(ctx, u * 2.5, bottom - u, u);
  else bassClefInk(ctx, u * 2.3, bottom - 3 * u, u);

  const note = f.note;
  if (!note) return;

  const x = Math.min(w - 2 * u, Math.max(u * 6, w * 0.62));
  const y = yOf(note.step);

  // podświetlenie odpowiedzi — kolor z ekranu, nuta pozostaje w tuszu
  if (f.color) {
    ctx.fillStyle = alpha(f.color, 0.18);
    ctx.beginPath();
    ctx.arc(x, y, u * 1.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = alpha(f.color, 0.65);
    ctx.lineWidth = Math.max(1, u * 0.09);
    ctx.beginPath();
    ctx.arc(x, y, u * 1.7, 0, Math.PI * 2);
    ctx.stroke();
  }

  // linie dodane: co dwa stopnie poza pięciolinią
  ctx.strokeStyle = line;
  ctx.lineWidth = Math.max(1, u * 0.07);
  ctx.lineCap = 'butt';
  if (note.step < base) {
    for (let s = base - 2; s >= note.step; s -= 2) {
      const ly = yOf(s);
      ctx.beginPath();
      ctx.moveTo(x - 1.05 * u, ly);
      ctx.lineTo(x + 1.05 * u, ly);
      ctx.stroke();
    }
  } else if (note.step > base + 8) {
    for (let s = base + 10; s <= note.step; s += 2) {
      const ly = yOf(s);
      ctx.beginPath();
      ctx.moveTo(x - 1.05 * u, ly);
      ctx.lineTo(x + 1.05 * u, ly);
      ctx.stroke();
    }
  }

  ctx.strokeStyle = PAL.ink;
  ctx.fillStyle = PAL.ink;
  ctx.lineWidth = Math.max(1.2, u * 0.11);
  if (note.spelling.acc !== 0) drawAccidental(ctx, note.spelling.acc, x - 1.7 * u, y, u);

  // cała nuta (pusta)
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.33);
  ctx.lineWidth = Math.max(1.2, u * 0.2);
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.7 * u, 0.5 * u, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // podpis pięciolinii — piksel, jak etykiety w reszcie aplikacji
  ctx.fillStyle = alpha(PAL.ink, 0.55);
  ctx.font = pixelFont(Math.max(10, Math.min(16, u * 0.75)));
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(f.clef === 'treble' ? 'WIOLINOWY' : 'BASOWY', left, Math.max(2, u * 0.15));
}

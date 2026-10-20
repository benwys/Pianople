import type { QuizClef, QuizNote } from '../../games/noteQuiz';
import { bassClef, drawAccidental, trebleClef } from './staff';

export interface QuizStaffFrame {
  w: number;
  h: number;
  clef: QuizClef;
  note: QuizNote | null;
  /** Kolor nuty (np. zielony/czerwony po odpowiedzi); domyślnie jasny. */
  color?: string;
}

const FG = '#e8ebff';
const LINE = 'rgba(232,235,255,0.55)';

/** Położenie nuty na pięciolinii: dolna linia = 30 (wiolinowy) / 18 (basowy). */
function staffBase(clef: QuizClef): number {
  return clef === 'treble' ? 30 : 18;
}

/**
 * Rysuje jedną pięciolinię z kluczem i jedną całą nutą (z liniami dodanymi
 * i ewentualnym znakiem chromatycznym). Tło jest przezroczyste — ustawia je CSS.
 */
export function drawQuizStaff(ctx: CanvasRenderingContext2D, f: QuizStaffFrame): void {
  const { w, h } = f;
  ctx.clearRect(0, 0, w, h);
  if (w <= 0 || h <= 0) return;

  const u = Math.max(5, Math.min(34, w / 15, h / 12));
  const base = staffBase(f.clef);
  const bottom = h / 2 + 2 * u;
  const left = u * 0.6;
  const right = w - u * 0.6;
  const yOf = (step: number) => bottom - ((step - base) * u) / 2;
  const color = f.color ?? FG;

  // pięciolinia
  ctx.strokeStyle = LINE;
  ctx.lineWidth = Math.max(1, u * 0.08);
  for (let i = 0; i < 5; i++) {
    const y = Math.round(bottom - i * u) + 0.5;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
  }

  // klucz — wiolinowy na linii G, basowy na linii F
  ctx.strokeStyle = FG;
  ctx.fillStyle = FG;
  if (f.clef === 'treble') trebleClef(ctx, u * 2.5, bottom - u, u);
  else bassClef(ctx, u * 2.3, bottom - 3 * u, u);

  const note = f.note;
  if (!note) return;

  const x = Math.min(w - 2 * u, Math.max(u * 6, w * 0.62));
  const y = yOf(note.step);

  // delikatna poświata w kolorze odpowiedzi
  if (f.color) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, u * 2.2);
    glow.addColorStop(0, `${f.color}44`);
    glow.addColorStop(1, `${f.color}00`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, u * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1, u * 0.11);

  // linie dodane: co dwa stopnie poza pięciolinią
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
}

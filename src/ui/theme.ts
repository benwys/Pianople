/**
 * Paleta „papier i tusz” — jedno źródło kolorów dla canvasów.
 * Te same wartości są zmiennymi CSS w `styles.css` (:root); zmieniaj je razem.
 */
export const PAL = {
  paper: '#f1e8d4',
  paperHi: '#faf5ea',
  paperLo: '#e6dabf',
  paperDk: '#d6c7a6',
  ink: '#2b1d14',
  ink2: '#5b4535',
  ink3: '#8c7660',
  pine: '#f5c02f',
  pineDk: '#d4970f',
  pineLt: '#fbe29b',
  leaf: '#5e9a3b',
  leafDk: '#3f7027',
  leafLt: '#bcdc9a',
  tomato: '#e2482b',
  tomatoLt: '#f6b4a3',
  peach: '#f3b48a',
  sea: '#2f86bb',
  seaDk: '#1f5f87',
  seaLt: '#a9d3ea',
  ivory: '#fdf8ec',
} as const;

/** Kroje: piksel do etykiet i liczb, mono do tekstu, matryca kropkowa do wyświetlaczy. */
export const FONT = {
  pixel: "'Tiny5', 'Sometype Mono', ui-monospace, monospace",
  text: "'Sometype Mono', ui-monospace, monospace",
  lcd: "'Doto Variable', 'Tiny5', ui-monospace, monospace",
  /** Nuty w klasycznym stylu: metrum, dynamika, numery taktów (cyfry jednej wysokości — Georgia ma cyfry nautyczne). */
  serif: "'Times New Roman', Times, 'TeX Gyre Termes', 'Nimbus Roman', 'Liberation Serif', 'Noto Serif', serif",
} as const;

/** `ctx.font` z krojem pikselowym (Tiny5 ma jedną grubość — `weight` dotyczy zapasowego kroju). */
export function pixelFont(px: number): string {
  return `${Math.round(px)}px ${FONT.pixel}`;
}

/** `ctx.font` z krojem szeryfowym jak w drukowanych nutach. */
export function serifFont(px: number, opts: { bold?: boolean; italic?: boolean } = {}): string {
  return `${opts.italic ? 'italic ' : ''}${opts.bold ? '700' : '400'} ${Math.round(px)}px ${FONT.serif}`;
}

export function textFont(px: number, weight = 500): string {
  return `${weight} ${Math.round(px)}px ${FONT.text}`;
}

/** rgba() z #rrggbb. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Kolory rąk i stanów w ćwiczeniach. */
export const PLAY = {
  /** jaśniejszy błękit niż PAL.sea — tusz na nim jest czytelny */
  rh: '#58a6d6',
  lh: PAL.pine,
  ok: PAL.leaf,
  bad: PAL.tomato,
  free: PAL.peach,
  accent: PAL.sea,
} as const;

/** Kolory poziomów trudności 1–5 (paski poziomu, etykiety). */
export const LEVEL_COLORS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: PAL.leaf,
  2: PAL.sea,
  3: PAL.pine,
  4: '#e9a36f',
  5: PAL.tomato,
};

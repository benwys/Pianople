/** Modele dźwięków pianina: alikwoty struny z nieharmonicznością i okna, w których ich szukamy w widmie. */

export interface NoteModel {
  midi: number;
  f0: number;
  /** Współczynnik nieharmoniczności struny: alikwot k ma częstotliwość k·f0·√(1 + B·k²). */
  B: number;
  lo: Float64Array;
  hi: Float64Array;
  count: number;
  /** Rozszerzone okna alikwotów (do 30.) — do „wyjaśniania” widma i strażnika harmonicznych. */
  xlo: Float64Array;
  xhi: Float64Array;
  xcount: number;
}

export const MAX_PARTIALS = 12;
export const MAX_EXT = 30;

/** Nieharmoniczność struny w zależności od wysokości (średnio dla pianin i fortepianów). */
export function inharmonicity(m: number): number {
  return m >= 48 ? 0.00015 * Math.pow(2, (m - 48) / 14) : 0.00015 * Math.pow(2, (48 - m) / 30);
}

/** Częstotliwość k-tego alikwotu struny — jedna funkcja dla wszystkich ścieżek detektora. */
export function partialFreq(f0: number, k: number, B: number): number {
  return k * f0 * Math.sqrt(1 + B * k * k);
}

export function buildModels(a4: number, minMidi: number, maxMidi: number): NoteModel[] {
  const models: NoteModel[] = [];
  for (let m = minMidi; m <= maxMidi; m++) {
    const f0 = a4 * Math.pow(2, (m - 69) / 12);
    const B = inharmonicity(m);
    const lo = new Float64Array(MAX_PARTIALS + 1);
    const hi = new Float64Array(MAX_PARTIALS + 1);
    const xlo = new Float64Array(MAX_EXT + 1);
    const xhi = new Float64Array(MAX_EXT + 1);
    let count = 0;
    let xcount = 0;
    for (let k = 1; k <= MAX_EXT; k++) {
      const fk = partialFreq(f0, k, B);
      if (fk > 5200) break;
      const xtol = Math.min(160, 35 + 5 * k) / 1200;
      // przy dużych k rzeczywista nieharmoniczność bywa większa — okno przesunięte w górę
      xlo[k] = fk * Math.pow(2, -xtol * 0.6);
      xhi[k] = fk * Math.pow(2, xtol);
      xcount = k;
      if (k <= MAX_PARTIALS) {
        const tol = Math.min(65, 35 + 3 * k) / 1200;
        lo[k] = fk * Math.pow(2, -tol);
        hi[k] = fk * Math.pow(2, tol);
        count = k;
      }
    }
    models.push({ midi: m, f0, B, lo, hi, count, xlo, xhi, xcount });
  }
  return models;
}

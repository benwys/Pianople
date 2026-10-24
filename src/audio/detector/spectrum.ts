import { RealFFT, hann } from '../fft';
import { REF_FPS } from './config';

/** Pik widma: częstotliwość (z interpolacją), amplituda, amplituda po odjęciu wybranych dźwięków, stosunek do szumu. */
export interface Peak {
  f: number;
  a: number;
  r: number;
  snr: number;
}

export const LOG_EPS = 1e-12;

export function pow2Near(x: number): number {
  return Math.pow(2, Math.round(Math.log2(x)));
}

/** `ranges` — przedziały [od, do, od, do, …]. */
export function inRanges(f: number, ranges: number[]): boolean {
  for (let i = 0; i + 1 < ranges.length; i += 2) if (f >= ranges[i] && f <= ranges[i + 1]) return true;
  return false;
}

/** Widmo amplitudowe jednego okna: próg szumu, piki i ich amplitudy „resztkowe” (po odejmowaniu wybranych dźwięków). */
export class Spectrum {
  readonly n: number;
  readonly binHz: number;
  readonly fMax: number;
  private readonly fft: RealFFT;
  private readonly win: Float64Array;
  private readonly frame: Float64Array;
  readonly mag: Float64Array;
  private readonly pow: Float64Array;
  private readonly minPow: Float64Array;
  private readonly floor: Float64Array;
  /** Poziom szumu stacjonarnego (minimum czasowe mocy) — dolna granica amplitudy przed logarytmem. */
  readonly noise: Float64Array;
  readonly kMin: number;
  readonly kMax: number;
  /** Najwyższy prążek, który czyta ktokolwiek (próg szumu, piki, historia log-amplitud) — dalej widma nie liczymy. */
  readonly readBins: number;
  private readonly scale: number;
  private frames = 0;
  private readonly block = 24;
  private readonly medians: Float64Array;
  private readonly scratch: Float64Array;
  peaks: Peak[] = [];
  /** Przedziały pominięte przy szukaniu pików w tej ramce (`findPeaks`: `exclude`). */
  private excluded: number[] | undefined;

  /** `readTo` — do jakiej częstotliwości (Hz) czytamy widmo poza pasmem pików (np. wzrost całego widma). */
  constructor(n: number, sr: number, fMin: number, fMax: number, readTo = 0) {
    this.n = n;
    this.binHz = sr / n;
    this.fMax = fMax;
    this.fft = new RealFFT(n);
    this.win = hann(n);
    this.frame = new Float64Array(n);
    const bins = n / 2 + 1;
    this.mag = new Float64Array(bins);
    this.pow = new Float64Array(bins);
    this.minPow = new Float64Array(bins);
    this.floor = new Float64Array(bins);
    this.noise = new Float64Array(bins).fill(1e-6);
    this.kMin = Math.max(4, Math.floor(fMin / this.binHz));
    this.kMax = Math.min(n / 2 - 4, Math.ceil(fMax / this.binHz));
    this.readBins = Math.min(n / 2, Math.max(this.kMax + 3, Math.ceil(Math.max(fMax, readTo) / this.binHz) + 2));
    let s = 0;
    for (let i = 0; i < n; i++) s += this.win[i];
    this.scale = 2 / s;
    this.medians = new Float64Array(Math.ceil((this.kMax - this.kMin + 1) / this.block) + 1);
    this.scratch = new Float64Array(this.block);
  }

  /** Zapomina historię szumu (nowy strumień dźwięku). */
  reset(): void {
    this.frames = 0;
    this.noise.fill(1e-6);
    this.peaks = [];
  }

  compute(ring: Float32Array, writePos: number): void {
    const { n, frame, win, mag } = this;
    const len = ring.length;
    let idx = (writePos - n + len) % len;
    for (let i = 0; i < n; i++) {
      frame[i] = ring[idx] * win[i];
      idx++;
      if (idx === len) idx = 0;
    }
    this.fft.magnitude(frame, mag, this.readBins);
    const sc = this.scale;
    for (let k = 0; k <= this.readBins; k++) mag[k] *= sc;
  }

  /**
   * Próg szumu = max(dolny kwartyl widma w paśmie, minimum czasowe mocy).
   * Kwartyl tłumi szum szerokopasmowy i stuk młoteczka, minimum czasowe — stałe buczenie.
   */
  updateFloor(fps: number): void {
    const { mag, pow, minPow, floor, kMin, kMax, block, medians, scratch } = this;
    const rel = Math.pow(10, 2 / 10 / fps);
    // wygładzanie mocy o stałej czasowej jak 0,6 na ramkę przy 44,1 kHz (REF_FPS)
    const keep = Math.pow(0.6, REF_FPS / fps);
    const add = 1 - keep;
    const first = this.frames === 0;
    this.frames++;
    for (let k = kMin - 3; k <= kMax + 3; k++) {
      const p = mag[k] * mag[k];
      pow[k] = first ? p : pow[k] * keep + p * add;
      minPow[k] = first ? pow[k] : Math.min(minPow[k] * rel, pow[k]);
      this.noise[k] = Math.max(1e-6, Math.sqrt(minPow[k] * 2));
    }
    let b = 0;
    for (let start = kMin; start <= kMax; start += block, b++) {
      const end = Math.min(kMax, start + block - 1);
      const cnt = end - start + 1;
      for (let i = 0; i < cnt; i++) scratch[i] = mag[start + i];
      // 25. percentyl: w gęstym akordzie trafia w doliny między alikwotami (mediana leżałaby na nich)
      const sub = scratch.subarray(0, cnt).sort();
      medians[b] = sub[cnt >> 2];
    }
    const nb = b;
    for (let k = kMin - 3; k <= kMax + 3; k++) {
      const pos = (k - kMin) / block - 0.5;
      const i0 = Math.max(0, Math.min(nb - 1, Math.floor(pos)));
      const i1 = Math.min(nb - 1, i0 + 1);
      const fr = Math.max(0, Math.min(1, pos - i0));
      const med = medians[i0] * (1 - fr) + medians[i1] * fr;
      floor[k] = Math.max(med * 1.85, Math.sqrt(minPow[k] * 5), 1e-6);
    }
  }

  /**
   * `exclude` — przedziały częstotliwości [od, do, od, do, …] pominięte w tej ramce (alikwoty kliknięcia metronomu),
   * `weak` — przedziały, w których wystarcza SNR `snrWeak` (alikwoty dźwięku do uderzenia).
   */
  findPeaks(snrMin: number, exclude?: number[], weak?: number[], snrWeak = snrMin): void {
    const { mag, floor, kMin, kMax, binHz } = this;
    this.excluded = exclude;
    const peaks: Peak[] = [];
    const bins: number[] = [];
    for (let k = kMin; k <= kMax; k++) {
      const b = mag[k];
      if (b <= mag[k - 1] || b < mag[k + 1] || b < 2e-5) continue;
      if (exclude && inRanges(k * binHz, exclude)) continue;
      const snr = b / Math.max(floor[k], floor[k - 1], floor[k + 1]);
      if (snr < snrMin && !(weak && snr >= snrWeak && inRanges(k * binHz, weak))) continue;
      const lMin = Math.min(mag[k - 1], mag[k - 2], mag[k - 3]);
      const rMin = Math.min(mag[k + 1], mag[k + 2], mag[k + 3]);
      if (b < 1.5 * Math.min(lMin, rMin) || b < 1.08 * Math.max(lMin, rMin)) continue;
      const la = Math.log(mag[k - 1] + LOG_EPS);
      const lb = Math.log(b + LOG_EPS);
      const lc = Math.log(mag[k + 1] + LOG_EPS);
      const den = la - 2 * lb + lc;
      const p = den < 0 ? (0.5 * (la - lc)) / den : 0;
      const off = Math.max(-0.5, Math.min(0.5, p));
      const amp = Math.exp(lb - 0.25 * (la - lc) * off);
      peaks.push({ f: (k + off) * binHz, a: amp, r: amp, snr });
      bins.push(k);
    }
    // listki boczne okna Hanna (≤ −31 dB) przy silnych pikach nie są osobnymi składowymi
    const keep: Peak[] = [];
    for (let i = 0; i < peaks.length; i++) {
      let masked = false;
      for (let j = i - 1; j >= 0 && bins[i] - bins[j] <= 5 && !masked; j--) masked = peaks[j].a > peaks[i].a * 22;
      for (let j = i + 1; j < peaks.length && bins[j] - bins[i] <= 5 && !masked; j++) masked = peaks[j].a > peaks[i].a * 22;
      if (!masked) keep.push(peaks[i]);
    }
    this.peaks = keep;
  }

  /** Czy częstotliwość `f` leżała w tej ramce w przedziale pominiętym (maska kliknięcia) — pik mógł tam być. */
  hidden(f: number): boolean {
    return this.excluded !== undefined && inRanges(f, this.excluded);
  }

  resetResidual(): void {
    for (const p of this.peaks) p.r = p.a;
  }

  /** Indeks najsilniejszego (residualnie) piku w przedziale [lo, hi] Hz albo -1. */
  bestIn(lo: number, hi: number): number {
    const peaks = this.peaks;
    let a = 0;
    let b = peaks.length;
    while (a < b) {
      const mid = (a + b) >> 1;
      if (peaks[mid].f < lo) a = mid + 1;
      else b = mid;
    }
    let best = -1;
    let bestR = 0;
    for (let i = a; i < peaks.length && peaks[i].f <= hi; i++) {
      if (peaks[i].r > bestR) {
        bestR = peaks[i].r;
        best = i;
      }
    }
    return best;
  }
}

/**
 * Log-amplitudy widma z ostatnich ramek (pierścień) — do oceny, o ile wzrosły alikwoty konkretnego dźwięku przy
 * transjencie. Wartości nie schodzą poniżej szumu tła: jego wahania z ramki na ramkę nie udają uderzeń.
 */
export class LogRing {
  private readonly frames: Float32Array[] = [];
  private pos = 0;
  readonly length: number;

  constructor(frames: number, bins: number) {
    this.length = frames;
    // ln(1e-6): „cisza” — zera oznaczałyby ln 1, czyli poziom wyższy niż jakikolwiek rzeczywisty
    for (let i = 0; i < frames; i++) this.frames.push(new Float32Array(bins).fill(-13.8));
  }

  get bins(): number {
    return this.frames[0].length;
  }

  push(mag: Float64Array, noise: Float64Array): void {
    const L = this.frames[this.pos];
    for (let k = 0; k < L.length; k++) L[k] = Math.log(Math.max(mag[k], noise[k]) + 1e-6);
    this.pos = (this.pos + 1) % this.length;
  }

  /** Ramka sprzed `i` ramek (0 — ostatnia). */
  at(i: number): Float32Array {
    const n = this.length;
    return this.frames[(this.pos - 1 - i + n * 2) % n];
  }

  reset(): void {
    for (const f of this.frames) f.fill(-13.8);
    this.pos = 0;
  }
}

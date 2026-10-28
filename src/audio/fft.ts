/** FFT sygnału rzeczywistego o długości N (potęga 2) liczona przez zespoloną FFT o długości N/2. */
export class RealFFT {
  readonly n: number;
  private readonly m: number;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  /** Czynniki obrotu każdego etapu (rozmiar ≥ 4) ułożone po kolei: dla etapu o rozmiarze `size` — `size / 2` wartości. */
  private readonly twC: Float64Array;
  private readonly twS: Float64Array;
  private readonly wr: Float64Array;
  private readonly wi: Float64Array;
  private readonly rev: Uint32Array;

  constructor(n: number) {
    if (n < 4 || (n & (n - 1)) !== 0) throw new Error('FFT: N musi być potęgą 2');
    this.n = n;
    const m = n >> 1;
    this.m = m;
    this.re = new Float64Array(m);
    this.im = new Float64Array(m);
    const cosT = new Float64Array(m >> 1);
    const sinT = new Float64Array(m >> 1);
    for (let k = 0; k < m >> 1; k++) {
      cosT[k] = Math.cos((2 * Math.PI * k) / m);
      sinT[k] = Math.sin((2 * Math.PI * k) / m);
    }
    this.twC = new Float64Array(Math.max(1, m));
    this.twS = new Float64Array(Math.max(1, m));
    let o = 0;
    for (let size = 4; size <= m; size <<= 1) {
      const half = size >> 1;
      const step = m / size;
      for (let j = 0; j < half; j++) {
        this.twC[o + j] = cosT[j * step];
        this.twS[o + j] = sinT[j * step];
      }
      o += half;
    }
    this.wr = new Float64Array(m + 1);
    this.wi = new Float64Array(m + 1);
    for (let k = 0; k <= m; k++) {
      this.wr[k] = Math.cos((2 * Math.PI * k) / n);
      this.wi[k] = Math.sin((2 * Math.PI * k) / n);
    }
    this.rev = new Uint32Array(m);
    const bits = Math.log2(m);
    for (let i = 0; i < m; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.rev[i] = r;
    }
  }

  /** Zwraca widmo amplitudowe |X[k]| dla k = 0..min(N/2, maxBin) (wejście już okienkowane). */
  magnitude(input: ArrayLike<number>, out: Float64Array, maxBin = this.m): void {
    const { m, re, im, rev, twC, twS, wr, wi } = this;
    for (let i = 0; i < m; i++) {
      const j = rev[i];
      re[j] = input[2 * i];
      im[j] = input[2 * i + 1];
    }
    // etap 2: obrót o 0 (cos 1, sin 0) — te same wartości bez mnożeń
    for (let a = 0; a < m; a += 2) {
      const b = a + 1;
      const tr = re[b];
      const ti = im[b];
      re[b] = re[a] - tr;
      im[b] = im[a] - ti;
      re[a] += tr;
      im[a] += ti;
    }
    let o = 0;
    for (let size = 4; size <= m; size <<= 1) {
      const half = size >> 1;
      for (let i = 0; i < m; i += size) {
        for (let j = 0; j < half; j++) {
          const a = i + j;
          const b = a + half;
          const c = twC[o + j];
          const s = twS[o + j];
          const tr = re[b] * c + im[b] * s;
          const ti = im[b] * c - re[b] * s;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
      o += half;
    }
    const last = Math.min(m, maxBin);
    for (let k = 0; k <= last; k++) {
      const k1 = k === m ? 0 : k;
      const k2 = (m - k) % m;
      const zr = re[k1];
      const zi = im[k1];
      const cr = re[k2];
      const ci = -im[k2];
      const fer = 0.5 * (zr + cr);
      const fei = 0.5 * (zi + ci);
      const for_ = 0.5 * (zi - ci);
      const foi = -0.5 * (zr - cr);
      const xr = fer + wr[k] * for_ + wi[k] * foi;
      const xi = fei + wr[k] * foi - wi[k] * for_;
      out[k] = Math.sqrt(xr * xr + xi * xi);
    }
  }
}

export function hann(n: number): Float64Array {
  const w = new Float64Array(n);
  for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
  return w;
}

import type { ClickTracker } from './clicks';
import { LogRing, Spectrum, pow2Near } from './spectrum';
import { framesFor, type Tuning } from './config';

/**
 * Granice pasm detektora pasmowego (Hz): tercje od 400 Hz do 5 kHz, niżej szersze — prążek widma transjentów (≈21 ms)
 * ma ≈45 Hz, a pasmo musi mieć co najmniej dwa. Ten sam plan przy każdej częstotliwości próbkowania (test pokrycia
 * w tests/detectorState.test.ts).
 */
export const BAND_EDGES_HZ = [100, 200, 300, 400, 500, 630, 800, 1000, 1250, 1600, 2000, 2500, 3150, 4000, 5000] as const;

/** Transjent zapamiętany na chwilę — dźwięk wybiera ten, przy którym wzrosły jego alikwoty. */
export interface OnsetMark {
  t: number;
  /** Ostry zegar (strumień w prążkach); `any` — czuły (także pasmowy). */
  strict: boolean;
  any: boolean;
  /** W oknie przyjścia kliknięcia metronomu. */
  click: boolean;
  /** Numer ramki, w której wykryto transjent (do odczytu historii widma transjentów). */
  frame: number;
}

/** Ostatnie wartości (pierścień bez alokacji) z posortowaną kopią do median i percentyli. */
export class RollingWindow {
  private readonly buf: Float64Array;
  private readonly tmp: Float64Array;
  private n = 0;
  private pos = 0;
  readonly capacity: number;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.buf = new Float64Array(capacity);
    this.tmp = new Float64Array(capacity);
  }

  get length(): number {
    return this.n;
  }

  push(v: number): void {
    this.buf[this.pos] = v;
    this.pos = (this.pos + 1) % this.capacity;
    if (this.n < this.capacity) this.n++;
  }

  /** Wartość sprzed `i` wpisów (0 — ostatnia). */
  back(i: number): number {
    return this.buf[(this.pos - 1 - i + this.capacity * 2) % this.capacity];
  }

  /** Wartości rosnąco (widok na wewnętrzny bufor — ważny do następnego wywołania). */
  sorted(): Float64Array {
    const n = this.n;
    for (let i = 0; i < n; i++) this.tmp[i] = this.back(i);
    return this.tmp.subarray(0, n).sort();
  }

  clear(): void {
    this.n = 0;
    this.pos = 0;
  }
}

/**
 * Transjenty z krótkiego okna (≈21 ms): ostry zegar — strumień widmowy w prążkach — i czuły, który dodaje detektor
 * w pasmach tercjowych (`BAND_EDGES_HZ`, odporny na szum tła).
 */
export class OnsetDetector {
  readonly spec: Spectrum;
  /** Przyrost log-amplitudy w prążkach (bieżąca ramka względem poprzedniej). */
  readonly diff: Float64Array;
  private readonly prev: Float64Array;
  private readonly sampleRate: number;
  private readonly T: Tuning;
  /** Historie strumienia (≈0,53 s) i najmniejsza liczba ramek do progu pasmowego. */
  private readonly fluxHist: RollingWindow;
  /** Gra swobodna: strumień z ramek bez transjentu z ostatnich ~4,6 s — druga, dłuższa skala progu (`setFreePlay`). */
  private readonly fluxCalm: RollingWindow;
  private freePlay = false;
  /** Granice pasm w prążkach widma transjentów (pasmo b: prążki od `bandEdges[b]` do `bandEdges[b + 1]` − 1). */
  readonly bandEdges: number[];
  private bandCur = new Float64Array(0);
  private bandPrev1 = new Float64Array(0);
  private bandPrev2 = new Float64Array(0);
  /** Ile ramek pasm już było (strumień liczymy od trzeciej). */
  private bandFrames = 0;
  private readonly bandHist: RollingWindow;
  private readonly bandWarm: number;
  /** Mnożnik progów obu zegarów z czułości (`onsetSens`). */
  private gain = 1;
  /** Ostatni transjent ze strumienia widmowego w prążkach (zegar dla dźwięków spoza nut). */
  strict = -1;
  /** Ostatni transjent z któregokolwiek detektora, także pasmowego (zegar dla dźwięków oczekiwanych). */
  any = -1;
  /** Transjenty z ostatnich 0,6 s. */
  marks: OnsetMark[] = [];
  /** Log-amplitudy widma transjentów z ostatnich ramek — ostrość ataku konkretnego dźwięku (`jump`). */
  private readonly log: LogRing;
  private frames = 0;

  constructor(sr: number, fps: number, T: Tuning) {
    this.sampleRate = sr;
    this.T = T;
    this.fluxHist = new RollingWindow(framesFor(50, fps));
    this.fluxCalm = new RollingWindow(framesFor(400, fps));
    this.bandHist = new RollingWindow(framesFor(50, fps));
    this.bandWarm = framesFor(8, fps);
    this.spec = new Spectrum(pow2Near(sr * 0.021), sr, 100, 5000);
    this.prev = new Float64Array(this.spec.mag.length);
    this.log = new LogRing(framesFor(64, fps), this.spec.readBins + 1);
    this.diff = new Float64Array(this.spec.mag.length);
    this.bandEdges = BAND_EDGES_HZ.map((f) => Math.round(f / this.spec.binHz));
    this.bandCur = new Float64Array(this.bandEdges.length - 1);
    this.bandPrev1 = new Float64Array(this.bandCur.length);
    this.bandPrev2 = new Float64Array(this.bandCur.length);
  }

  /** Nowy strumień: zapomina historię widma, progów i transjentów. */
  reset(): void {
    this.spec.reset();
    this.prev.fill(0);
    this.diff.fill(0);
    this.fluxHist.clear();
    this.fluxCalm.clear();
    this.bandPrev1.fill(0);
    this.bandPrev2.fill(0);
    this.bandFrames = 0;
    this.bandHist.clear();
    this.strict = -1;
    this.any = -1;
    this.marks = [];
    this.log.reset();
    this.frames = 0;
  }

  /** Ostatni transjent z wybranego zegara. */
  last(sensitive: boolean): number {
    return sensitive ? this.any : this.strict;
  }

  /** Czy transjent z chwili `t` był w oknie przyjścia kliknięcia metronomu. */
  isClick(t: number): boolean {
    return this.marks.some((o) => o.t === t && o.click);
  }

  /**
   * Gra swobodna: próg ostrego zegara z mniejszej z dwóch median — ostatnich ~0,6 s i ramek bez transjentu z ~4,6 s.
   * W gęstym fragmencie krótka mediana rośnie razem z uderzeniami i gubi kolejne; w ćwiczeniu nuty podpowiadają, co
   * ma zabrzmieć, a dodatkowe transjenty dokładały zaliczeń przed czasem (ewaluacja MAESTRO: F1 wolnej gry +2 pkt).
   */
  setFreePlay(on: boolean): void {
    this.freePlay = on;
  }

  /** Czułość detektora 0…1 (0,5 — progi bez zmian). */
  setSensitivity(s: number): void {
    this.gain = Math.pow(2, (0.5 - s) * this.T.onsetSens);
  }

  update(ring: Float32Array, writePos: number, time: number, fps: number, clicks: ClickTracker): void {
    const s = this.spec;
    s.compute(ring, writePos);
    s.updateFloor(fps);
    const mag = s.mag;
    const prev = this.prev;
    const nz = s.noise;
    this.log.push(mag, nz);
    this.frames++;
    const k0 = Math.floor(100 / s.binHz);
    const k1 = Math.min(mag.length - 1, Math.ceil(5000 / s.binHz));
    let flux = 0;
    const diff = this.diff;
    for (let k = k0; k <= k1; k++) {
      // jak w historii log-amplitud: szum tła nie wnosi strumienia widmowego
      const cur = Math.max(mag[k], nz[k]);
      const d = Math.log(cur + 1e-5) - Math.log(prev[k] + 1e-5);
      diff[k] = d;
      if (d > 0) flux += d;
      prev[k] = cur;
    }
    flux /= k1 - k0 + 1;
    const hist = this.fluxHist;
    hist.push(flux);
    const sorted = hist.sorted();
    let med = sorted[sorted.length >> 1];
    if (this.freePlay) {
      const calm = this.fluxCalm;
      if (calm.length > 10) {
        const cs = calm.sorted();
        med = Math.min(med, cs[cs.length >> 1]);
      }
      if (!(flux > med * this.T.fluxK + this.T.fluxMin)) calm.push(flux);
    }
    const last = hist.length > 1 ? hist.back(1) : 0;
    const strict = flux > (med * this.T.fluxK + this.T.fluxMin) * this.gain && flux > last;
    const band = this.T.bandOnset && this.bandOnset(mag, nz);
    const at = time - (s.n * 0.5) / this.sampleRate;
    if (strict && clicks.active) clicks.hear(at, diff, s.binHz);
    const gap = this.T.onsetGap;
    const newStrict = strict && (this.strict < 0 || time - this.strict > gap);
    const newAny = (strict || band) && (this.any < 0 || time - this.any > gap);
    if (newStrict) this.strict = at;
    if (newAny) this.any = at;
    if (newStrict || newAny) {
      this.marks.push({ t: at, strict: newStrict, any: newAny, click: clicks.near(at), frame: this.frames });
      // pamięć transjentów: tyle, ile historii widma (pickOnset sięga do okna długiego i onsetLead wstecz)
      while (this.marks.length && this.marks[0].t < at - 0.6) this.marks.shift();
    }
  }

  /**
   * Skok poziomu (ln) przy transjencie `o` w prążkach wokół częstotliwości `f`: maksimum z ramki transjentu i dwóch
   * następnych ponad maksimum z trzech ramek sprzed okna, do którego wszedł atak (≈20–45 ms wcześniej). Uderzenie
   * młoteczka podnosi alikwoty struny w ciągu kilkudziesięciu milisekund, dudnienia i wybrzmiewanie — wolno.
   * NaN — częstotliwość poza widmem albo transjent starszy niż historia.
   */
  jump(o: OnsetMark, f: number): number {
    const L = this.log;
    const ago = this.frames - o.frame;
    if (ago < 0 || ago + 4 >= L.length) return NaN;
    const c = Math.round(f / this.spec.binHz);
    if (c < 2 || c + 1 >= L.bins) return NaN;
    let after = -Infinity;
    let before = -Infinity;
    for (let i = Math.max(0, ago - 2); i <= ago; i++) {
      const a = L.at(i);
      after = Math.max(after, a[c - 1], a[c], a[c + 1]);
    }
    for (let i = ago + 2; i <= ago + 4; i++) {
      const a = L.at(i);
      before = Math.max(before, a[c - 1], a[c], a[c + 1]);
    }
    return after - before;
  }

  /**
   * Transjent w pasmach tercjowych: moc pasma (suma prążków) jest wielokrotnie stabilniejsza przy szumie tła
   * niż pojedynczy prążek. Strumień = średni dodatni przyrost log-amplitudy pasm (przyciętych do szumu pasma)
   * względem maksimum z 2 poprzednich ramek; próg z mediany i rozrzutu ostatnich ~0,5 s.
   */
  private bandOnset(mag: Float64Array, nz: Float64Array): boolean {
    const edges = this.bandEdges;
    const nb = edges.length - 1;
    const cur = this.bandCur;
    for (let b = 0; b < nb; b++) {
      let p = 0;
      let q = 0;
      for (let k = edges[b]; k < edges[b + 1]; k++) {
        p += mag[k] * mag[k];
        q += nz[k] * nz[k];
      }
      cur[b] = 0.5 * Math.log(Math.max(p, q * this.T.bandNoise) + 1e-12);
    }
    let flux = 0;
    if (this.bandFrames >= 2) {
      for (let b = 0; b < nb; b++) {
        const d = cur[b] - Math.max(this.bandPrev1[b], this.bandPrev2[b]);
        if (d > 0) flux += d;
      }
      flux /= nb;
    }
    this.bandFrames++;
    const old = this.bandPrev2;
    this.bandPrev2 = this.bandPrev1;
    this.bandPrev1 = old;
    this.bandPrev1.set(cur);
    const hist = this.bandHist;
    hist.push(flux);
    const sorted = hist.sorted();
    const med = sorted[sorted.length >> 1];
    const q90 = sorted[Math.floor(sorted.length * 0.9)];
    const last = hist.length > 1 ? hist.back(1) : 0;
    const g = this.gain;
    return hist.length > this.bandWarm && flux > med + this.T.bandK * g * Math.max(q90 - med, 0.01) && flux > this.T.bandMin * g && flux > last;
  }
}

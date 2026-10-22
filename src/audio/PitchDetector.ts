import { RealFFT, hann } from './fft';

/**
 * Polifoniczny detektor dźwięków pianina.
 * Widmo z dwóch okien (≈85 ms i ≈170 ms) → piki z interpolacją → sumowanie harmonicznych
 * z modelem nieharmoniczności strun → iteracyjny wybór dźwięków z odejmowaniem wygładzonej
 * obwiedni → śledzenie w czasie (onset, offset, ponowne uderzenie). Oczekiwane dźwięki
 * (z nut ćwiczenia) mają niższe progi — to „score-informed” detekcja jak w aplikacjach do nauki.
 * Kliknięcia metronomu aplikacji (`addClick`) nie są ani uderzeniami, ani dźwiękami; przy okazji mierzą opóźnienie
 * głośnik → mikrofon.
 */

export interface DetectorOptions {
  sampleRate: number;
  a4?: number;
  minMidi?: number;
  maxMidi?: number;
  /** 0..1, domyślnie 0.5. Wyżej = czulej. */
  sensitivity?: number;
  maxPolyphony?: number;
  /** Diagnostyka: ramki zawierają dźwięki wybrane w analizie widma (przed regułami włączania). */
  debug?: boolean;
  /** Progi reguł (strojenie na nagraniach — zob. tests/eval). */
  tuning?: Partial<Tuning>;
  /** Przypuszczalne opóźnienie głośnik → mikrofon (s), zanim detektor zmierzy je na kliknięciach metronomu. */
  clickDelay?: number;
}

export interface Tuning {
  /** Minimalny przyrost (ln) energii alikwotów nowego dźwięku przy transjencie. */
  riseNew: number;
  /** To samo dla dźwięku, który niedawno brzmiał (ponowne uderzenie po wyciszeniu). */
  riseAgain: number;
  /** Mnożnik progów przyrostu dla dźwięków, które według nut mają być teraz uderzone. */
  strikeRise: number;
  /** Jak daleko przed pierwszym pojawieniem się dźwięku może leżeć jego transjent (s, ponad długość okna). */
  onsetLead: number;
  /** Przez ile pierwszych ramek dźwięk może „złapać” transjent. */
  onsetFrames: number;
  /** Dodatkowy detektor transjentów w pasmach 1/3 oktawy (odporny na szum tła). */
  bandOnset: boolean;
  /** Próg: mediana + bandK × (90. percentyl − mediana). */
  bandK: number;
  /** Minimalny strumień w pasmach (ln). */
  bandMin: number;
  /** Mnożnik mocy szumu pasma przed logarytmem. */
  bandNoise: number;
  /** Jak długo po transjencie dźwięk spoza nut czeka, aż detektor rozpozna dźwięk, który według nut jest uderzany (s). */
  strikeWait: number;
  /** Alikwot albo podharmoniczna brzmiącego dźwięku z nut musi mieć co najmniej tyle jego siły (szczytowej). */
  partialRel: number;
  /** Inny dźwięk spoza nut — co najmniej tyle siły świeżo uderzonego dźwięku z nut. */
  otherRel: number;
  /** Zejście od dźwięku z nut do niższej oktawy spoza nut wymaga tylu razy większej oceny niższej. */
  octaveDown: number;
}

/** Wartości dobrane na nagraniach MAESTRO z symulacją telefonu, pogłosu i szumu (docs/ewaluacja.md). */
export const DEFAULT_TUNING: Tuning = {
  riseNew: 0.5,
  riseAgain: 0.4,
  strikeRise: 0.4,
  onsetLead: 0.08,
  onsetFrames: 6,
  bandOnset: true,
  bandK: 0.5,
  bandMin: 0.03,
  bandNoise: 2,
  strikeWait: 0.35,
  partialRel: 1,
  otherRel: 0.3,
  octaveDown: 1,
};

export interface DetectorEvent {
  type: 'on' | 'off';
  midi: number;
  time: number;
  velocity: number;
  /** Która reguła włączyła dźwięk (diagnostyka). */
  why?: 'new' | 'again' | 'restrike' | 'masked';
}

export interface DetectorFrame {
  time: number;
  active: number[];
  levelDb: number;
  events: DetectorEvent[];
  pitch: { midi: number; cents: number; freq: number } | null;
  /** Diagnostyka: dźwięki wybrane w analizie widma tej ramki. */
  detected?: number[];
  /** Diagnostyka: ich siła (w kolejności `detected`). */
  detectedSal?: number[];
  /** Diagnostyka: dlaczego widoczny dźwięk nie został włączony. */
  rejected?: { midi: number; why: string }[];
  /** Diagnostyka: czas transjentu wykrytego w tej ramce. */
  onset?: number;
}

interface Peak {
  f: number;
  a: number;
  r: number;
  snr: number;
}

const LOG_EPS = 1e-12;

function pow2Near(x: number): number {
  return Math.pow(2, Math.round(Math.log2(x)));
}

class Spectrum {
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
  private readonly kMin: number;
  private readonly kMax: number;
  private readonly scale: number;
  private frames = 0;
  private readonly block = 24;
  private readonly medians: Float64Array;
  private readonly scratch: Float64Array;
  peaks: Peak[] = [];

  constructor(n: number, sr: number, fMin: number, fMax: number) {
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
    let s = 0;
    for (let i = 0; i < n; i++) s += this.win[i];
    this.scale = 2 / s;
    this.medians = new Float64Array(Math.ceil((this.kMax - this.kMin + 1) / this.block) + 1);
    this.scratch = new Float64Array(this.block);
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
    this.fft.magnitude(frame, mag);
    const sc = this.scale;
    for (let k = 0; k < mag.length; k++) mag[k] *= sc;
  }

  /**
   * Próg szumu = max(dolny kwartyl widma w paśmie, minimum czasowe mocy).
   * Kwartyl tłumi szum szerokopasmowy i stuk młoteczka, minimum czasowe — stałe buczenie.
   */
  updateFloor(fps: number): void {
    const { mag, pow, minPow, floor, kMin, kMax, block, medians, scratch } = this;
    const rel = Math.pow(10, 2 / 10 / fps);
    const first = this.frames === 0;
    this.frames++;
    for (let k = kMin - 3; k <= kMax + 3; k++) {
      const p = mag[k] * mag[k];
      pow[k] = first ? p : pow[k] * 0.6 + p * 0.4;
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

  /** `exclude` — przedziały częstotliwości [od, do, od, do, …] pominięte w tej ramce (alikwoty kliknięcia metronomu). */
  findPeaks(snrMin: number, exclude?: number[]): void {
    const { mag, floor, kMin, kMax, binHz } = this;
    const peaks: Peak[] = [];
    const bins: number[] = [];
    for (let k = kMin; k <= kMax; k++) {
      const b = mag[k];
      if (b <= mag[k - 1] || b < mag[k + 1] || b < 2e-5) continue;
      if (exclude && inRanges(k * binHz, exclude)) continue;
      const snr = b / Math.max(floor[k], floor[k - 1], floor[k + 1]);
      if (snr < snrMin) continue;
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

interface NoteModel {
  midi: number;
  f0: number;
  lo: Float64Array;
  hi: Float64Array;
  count: number;
  /** Rozszerzone okna alikwotów (do 30.) — do „wyjaśniania” widma i strażnika harmonicznych. */
  xlo: Float64Array;
  xhi: Float64Array;
  xcount: number;
}

interface Match {
  amps: Float64Array;
  idx: Int32Array;
  sal: number;
  present: number;
  resSnr: number;
  n: number;
}

interface NoteTrack {
  on: boolean;
  onTime: number;
  onFrame: number;
  peakSal: number;
  hits: number;
  misses: number;
  firstSeen: number;
  startSal: number;
  streakMax: number;
  onsetAtStart: boolean;
  offTime: number;
  offSal: number;
  offPending: number;
  offByDecay: boolean;
  lastSal: number;
  history: Float64Array;
  hPos: number;
}

interface Detected {
  model: NoteModel;
  sal: number;
  /** Ile z trzech pierwszych alikwotów jest w widmie: struna ma ich kilka, szelest albo gwizd — jeden. */
  support: number;
}

/** Kliknięcie metronomu aplikacji: wiadomo, kiedy i na jakiej częstotliwości zabrzmi, więc nie jest dźwiękiem pianina. */
interface Click {
  /** Zaplanowany czas (zegar detektora, s). */
  at: number;
  /** Częstotliwość fali prostokątnej (Hz) — w widmie ona i jej nieparzyste wielokrotności. */
  freq: number;
  /** Zmierzone przyjście do mikrofonu albo NaN. */
  heard: number;
  /** Wynik pomiaru już oddany (takeClicks). */
  reported: boolean;
}

/** Transjent zapamiętany na chwilę — dźwięk wybiera ten, przy którym wzrosły jego alikwoty. */
interface OnsetMark {
  t: number;
  /** Ostry zegar (strumień w prążkach); `any` — czuły (także pasmowy). */
  strict: boolean;
  any: boolean;
  /** W oknie przyjścia kliknięcia metronomu. */
  click: boolean;
}

/** Wynik pomiaru jednego kliknięcia: opóźnienie głośnik → mikrofon (s) albo null, gdy mikrofon go nie usłyszał. */
export interface ClickHeard {
  at: number;
  delay: number | null;
}

const MAX_PARTIALS = 12;
const MAX_EXT = 30;
const HISTORY = 32;
const SETTLE = 0.15;
/** Jak długo brzmi kliknięcie razem z odbiciami (s). */
const CLICK_LEN = 0.05;
/** Skok (ln) w prążku częstotliwości kliknięcia przy transjencie — +14 dB. */
const CLICK_JUMP = 1.6;
/** Ostatnie pomiary kliknięć, z których liczymy medianę opóźnienia. */
const CLICK_KEEP = 9;

export class PitchDetector {
  readonly sampleRate: number;
  readonly hop: number;
  private a4: number;
  private sensitivity: number;
  private readonly minMidi: number;
  private readonly maxMidi: number;
  private readonly maxPoly: number;
  private readonly debug: boolean;
  private readonly T: Tuning;
  private readonly ring: Float32Array;
  private writePos = 0;
  private filled = 0;
  private sinceHop = 0;
  private samplesTotal = 0;
  private frameIndex = 0;
  private readonly specs: [Spectrum, Spectrum];
  private readonly onsetSpec: Spectrum;
  private readonly prevOnsetMag: Float64Array;
  private fluxHist: number[] = [];
  private bandEdges: number[] = [];
  private bandCur = new Float64Array(0);
  private bandPrev1: Float64Array = new Float64Array(0);
  private bandPrev2: Float64Array = new Float64Array(0);
  private bandHist: number[] = [];
  /** Log-amplitudy średniego widma z ostatnich ramek (pierścień) — do wykrywania uderzeń konkretnych dźwięków. */
  private logRing: Float32Array[] = [];
  private logPos = 0;
  /** To samo dla długiego okna (lepsza rozdzielczość dla dźwięków poniżej C5). */
  private logRingLong: Float32Array[] = [];
  private logPosLong = 0;
  /** Ostatni transjent ze strumienia widmowego w prążkach (zegar dla dźwięków spoza nut). */
  private onsetStrict = -1;
  /** Ostatni transjent z któregokolwiek detektora, także pasmowego (zegar dla dźwięków oczekiwanych). */
  private onsetAny = -1;
  /** Czy reguły działają teraz dla dźwięku oczekiwanego (czulszy zegar transjentów). */
  private sensitiveOnset = false;
  private models: NoteModel[] = [];
  private tracks = new Map<number, NoteTrack>();
  private expected = new Set<number>();
  private strikes = new Set<number>();
  /** Od kiedy (zegar detektora) dźwięk jest „do uderzenia” według nut. */
  private strikeSince = new Map<number, number>();
  /** Poniżej tej wysokości (C4) używamy tylko długiego okna — krótkie nie rozdziela tonów podstawowych. */
  private readonly lowSplit = 60;
  private readonly fps: number;
  private readonly mA: Match;
  private readonly mB: Match;
  private readonly mC: Match;
  private longReady = false;
  /** Tony podstawowe oczekiwanych, jeszcze niewybranych dźwięków — chronione przy odejmowaniu. */
  private protect: number[] = [];
  /** Dźwięki widziane w ostatnich ramkach (histereza). */
  private recent = new Set<number>();
  /** Dźwięki niedawno brzmiące (ich alikwoty mogą jeszcze wybrzmiewać). */
  private lingering: Detected[] = [];
  private rejected: { midi: number; why: string }[] = [];
  private prevOnsetDbg = -1;
  private clicks: Click[] = [];
  /** Opóźnienie głośnik → mikrofon (s): mediana ostatnich pomiarów albo przypuszczenie z opcji. */
  private clickDelay: number;
  private clickDelays: number[] = [];
  private onsetMarks: OnsetMark[] = [];
  /** Przyrost log-amplitudy w prążkach widma transjentów (bieżąca ramka względem poprzedniej). */
  private readonly onsetDiff: Float64Array;
  /** Transjent wybrany dla właśnie ocenianego dźwięku; null — ostatni z zegara. */
  private noteOnset: number | null = null;
  private broadCache = new Map<string, number>();
  /** Czas ostatniej ramki (zegar detektora). */
  private lastTime = 0;

  constructor(opts: DetectorOptions) {
    this.sampleRate = opts.sampleRate;
    this.a4 = opts.a4 ?? 440;
    this.sensitivity = opts.sensitivity ?? 0.5;
    this.minMidi = opts.minMidi ?? 28;
    this.maxMidi = opts.maxMidi ?? 96;
    this.maxPoly = opts.maxPolyphony ?? 6;
    this.debug = opts.debug ?? false;
    this.T = { ...DEFAULT_TUNING, ...opts.tuning };
    const sr = this.sampleRate;
    this.hop = pow2Near(sr / 94);
    this.fps = sr / this.hop;
    const nMid = pow2Near(sr * 0.085);
    const nLong = nMid * 2;
    this.specs = [new Spectrum(nMid, sr, 120, 5200), new Spectrum(nLong, sr, 38, 2600)];
    this.onsetSpec = new Spectrum(pow2Near(sr * 0.021), sr, 100, 5000);
    this.prevOnsetMag = new Float64Array(this.onsetSpec.mag.length);
    this.onsetDiff = new Float64Array(this.onsetSpec.mag.length);
    this.clickDelay = opts.clickDelay ?? 0.05;
    // pasma 1/3 oktawy 100–5000 Hz (co najmniej 2 prążki w paśmie)
    {
      const bin = this.onsetSpec.binHz;
      let k = Math.floor(100 / bin);
      this.bandEdges.push(k);
      for (let f = 100 * Math.pow(2, 1 / 3); f <= 5000 * 1.01; f *= Math.pow(2, 1 / 3)) {
        const e = Math.max(k + 2, Math.round(f / bin));
        this.bandEdges.push(e);
        k = e;
      }
      this.bandCur = new Float64Array(this.bandEdges.length - 1);
    }
    // ~0,68 s historii: dźwięk spoza nut może czekać na rozpoznanie dźwięku z nut (strikeWait) i dalej mieć ocenę wzrostu
    for (let i = 0; i < 64; i++) {
      // ln(1e-6): „cisza” — zera oznaczałyby ln 1, czyli poziom wyższy niż jakikolwiek rzeczywisty
      this.logRing.push(new Float32Array(this.specs[0].mag.length).fill(-13.8));
      this.logRingLong.push(new Float32Array(this.specs[1].mag.length).fill(-13.8));
    }
    this.ring = new Float32Array(nLong);
    this.mA = this.newMatch();
    this.mB = this.newMatch();
    this.mC = this.newMatch();
    this.buildModels();
  }

  private newMatch(): Match {
    return { amps: new Float64Array(MAX_PARTIALS + 1), idx: new Int32Array(MAX_PARTIALS + 1), sal: 0, present: 0, resSnr: 0, n: 0 };
  }

  setA4(a4: number): void {
    this.a4 = a4;
    this.buildModels();
  }

  setSensitivity(s: number): void {
    this.sensitivity = Math.max(0, Math.min(1, s));
  }

  /**
   * Podpowiedź z nut: `midis` — dźwięki, które teraz brzmią albo zaraz zabrzmią (niższe progi),
   * `strikes` — te, które mają być właśnie uderzone (łagodniejsze reguły ponownego uderzenia).
   */
  setExpected(midis: Iterable<number>, strikes?: Iterable<number>): void {
    this.expected = new Set(midis);
    const next = new Set(strikes ?? this.expected);
    for (const m of next) if (!this.strikes.has(m)) this.strikeSince.set(m, this.lastTime);
    for (const m of this.strikeSince.keys()) if (!next.has(m)) this.strikeSince.delete(m);
    this.strikes = next;
  }

  reset(): void {
    this.tracks.clear();
  }

  /**
   * Kliknięcie metronomu zaplanowane na `at` (zegar detektora, s), fala prostokątna `freq`. Mikrofon telefonu słyszy
   * głośnik (iPhone: ok. 36 dB ponad tło w paśmie kliknięcia): jego transjent nie jest uderzeniem klawisza, a alikwoty
   * nie są dźwiękami (1175 Hz to 3. alikwot G4). Przy okazji detektor mierzy opóźnienie głośnik → mikrofon.
   */
  addClick(at: number, freq: number): void {
    this.clicks.push({ at, freq, heard: NaN, reported: false });
  }

  /** Przypuszczalne opóźnienie głośnik → mikrofon (s), dopóki detektor nie zmierzy go na kliknięciach. */
  setClickDelay(d: number): void {
    if (!this.clickDelays.length) this.clickDelay = d;
  }

  /** Zmierzone opóźnienie kliknięć: mediana i rozrzut (mediana odchyleń) w sekundach; null bez pomiarów. */
  get clickLatency(): { delay: number; count: number; spread: number } | null {
    const d = this.clickDelays;
    if (!d.length) return null;
    const m = medianOf(d);
    return { delay: m, count: d.length, spread: medianOf(d.map((x) => Math.abs(x - m))) };
  }

  /** Kliknięcia, których pomiar właśnie się rozstrzygnął (usłyszane albo nie) — każde zwracane raz. */
  takeClicks(): ClickHeard[] {
    const out: ClickHeard[] = [];
    for (const c of this.clicks) {
      if (c.reported || (Number.isNaN(c.heard) && this.lastTime <= c.at + this.clickWindow()[1] + 0.03)) continue;
      c.reported = true;
      out.push({ at: c.at, delay: Number.isNaN(c.heard) ? null : c.heard - c.at });
    }
    return out;
  }

  /** Gdzie szukać kliknięcia względem zaplanowanego czasu (s): wąsko, gdy opóźnienie jest już zmierzone. */
  private clickWindow(): [number, number] {
    return this.clickDelays.length >= 3 ? [this.clickDelay - 0.03, this.clickDelay + 0.03] : [-0.01, 0.4];
  }

  /** Przewidywane przyjście kliknięcia do mikrofonu i niepewność (s). */
  private clickArrival(c: Click): [number, number] {
    if (!Number.isNaN(c.heard)) return [c.heard, 0.006];
    return [c.at + this.clickDelay, this.clickDelays.length >= 3 ? 0.015 : 0.06];
  }

  /** Czy transjent z chwili `t` może być kliknięciem. */
  private clickNear(t: number): boolean {
    for (const c of this.clicks) {
      const [a, tol] = this.clickArrival(c);
      if (t >= a - tol - 0.01 && t <= a + tol + 0.015) return true;
    }
    return false;
  }

  /** Alikwoty kliknięć, które brzmią w oknie widma kończącym się w chwili `time` — do pominięcia przy szukaniu pików. */
  private clickBands(spec: Spectrum, time: number): number[] | undefined {
    let out: number[] | undefined;
    const start = time - spec.n / this.sampleRate;
    for (const c of this.clicks) {
      const [a, tol] = this.clickArrival(c);
      if (a - tol > time || a + CLICK_LEN + tol < start) continue;
      out ??= [];
      for (let h = 1; c.freq * h * 0.98 < spec.fMax; h += 2) out.push(c.freq * h * 0.98, c.freq * h * 1.02);
    }
    return out;
  }

  /**
   * Pomiar kliknięcia: ostry transjent w oknie oczekiwania z dużym skokiem w prążku częstotliwości kliknięcia.
   * Opóźnienie = mediana ostatnich pomiarów, więc pojedyncze uderzenie klawisza w tym oknie go nie przestawi.
   */
  private hearClick(at: number): void {
    const s = this.onsetSpec;
    const [lo, hi] = this.clickWindow();
    // jeden transjent to jedno kliknięcie: to, którego przewidywane przyjście jest najbliżej
    let best: Click | null = null;
    for (const c of this.clicks) {
      if (!Number.isNaN(c.heard) || c.reported || at < c.at + lo || at > c.at + hi) continue;
      const k = Math.round(c.freq / s.binHz);
      let jump = 0;
      for (let b = k - 1; b <= k + 1; b++) jump = Math.max(jump, this.onsetDiff[b]);
      if (jump < CLICK_JUMP) continue;
      if (!best || Math.abs(at - c.at - this.clickDelay) < Math.abs(at - best.at - this.clickDelay)) best = c;
    }
    if (!best) return;
    best.heard = at;
    this.clickDelays.push(at - best.at);
    if (this.clickDelays.length > CLICK_KEEP) this.clickDelays.shift();
    this.clickDelay = medianOf(this.clickDelays);
  }

  private inharmonicity(m: number): number {
    return m >= 48 ? 0.00015 * Math.pow(2, (m - 48) / 14) : 0.00015 * Math.pow(2, (48 - m) / 30);
  }

  private buildModels(): void {
    this.models = [];
    for (let m = this.minMidi; m <= this.maxMidi; m++) {
      const f0 = this.a4 * Math.pow(2, (m - 69) / 12);
      const B = this.inharmonicity(m);
      const lo = new Float64Array(MAX_PARTIALS + 1);
      const hi = new Float64Array(MAX_PARTIALS + 1);
      const xlo = new Float64Array(MAX_EXT + 1);
      const xhi = new Float64Array(MAX_EXT + 1);
      let count = 0;
      let xcount = 0;
      for (let k = 1; k <= MAX_EXT; k++) {
        const fk = k * f0 * Math.sqrt(1 + B * k * k);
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
      this.models.push({ midi: m, f0, lo, hi, count, xlo, xhi, xcount });
    }
  }

  process(input: Float32Array): DetectorFrame[] {
    const frames: DetectorFrame[] = [];
    const ring = this.ring;
    for (let i = 0; i < input.length; i++) {
      ring[this.writePos] = input[i];
      this.writePos++;
      if (this.writePos === ring.length) this.writePos = 0;
      this.samplesTotal++;
      if (this.filled < ring.length) this.filled++;
      this.sinceHop++;
      if (this.sinceHop >= this.hop) {
        this.sinceHop = 0;
        frames.push(this.analyze());
      }
    }
    return frames;
  }

  private match(model: NoteModel, spec: Spectrum, out: Match): Match {
    const { lo, hi } = model;
    let n = model.count;
    while (n > 0 && lo[n] > spec.fMax) n--;
    let sal = 0;
    let present = 0;
    let resSnr = 0;
    const firstK = Math.min(n, 6);
    for (let k = 1; k <= n; k++) {
      const i = spec.bestIn(lo[k], hi[k]);
      out.idx[k] = i;
      if (i < 0) {
        out.amps[k] = 0;
        continue;
      }
      const p = spec.peaks[i];
      out.amps[k] = p.r;
      if (p.r <= 0) continue;
      sal += p.r / Math.pow(k, 0.6);
      if (k <= firstK) present++;
      const rs = (p.snr * p.r) / p.a;
      if (rs > resSnr) resSnr = rs;
    }
    for (let k = n + 1; k <= model.count; k++) {
      out.amps[k] = 0;
      out.idx[k] = -1;
    }
    out.sal = sal;
    out.present = firstK > 0 ? present / firstK : 0;
    out.resSnr = resSnr;
    out.n = n;
    return out;
  }

  private scoreOf(model: NoteModel, m: Match, exp: boolean, lowRange: boolean): number {
    if (m.sal <= 0 || m.n === 0) return 0;
    const a = m.amps;
    // Bez tonu podstawowego akceptujemy tylko oczekiwany albo właśnie śledzony niski dźwięk
    // (mikrofony telefonów mocno tłumią bas).
    if (a[1] <= 0) {
      const relaxed = (exp && model.midi < 48) || (this.recent.has(model.midi) && model.midi < this.lowSplit);
      if (!(relaxed && a[2] > 0 && a[3] > 0)) return 0;
    }
    if (lowRange && m.present < 0.5) return 0;
    return m.sal * (0.35 + 0.65 * m.present);
  }

  /** Najlepsza ocena kandydata z obu widm; `out` dostaje dopasowanie z widma, które wygrało. */
  private evaluate(model: NoteModel, exp: boolean, out: Match, tmp: Match): { score: number; spec: 0 | 1 } {
    const low = model.midi < this.lowSplit;
    if (low) {
      if (!this.longReady) return { score: 0, spec: 1 };
      this.match(model, this.specs[1], out);
      return { score: this.scoreOf(model, out, exp, true), spec: 1 };
    }
    this.match(model, this.specs[0], out);
    const sMid = this.scoreOf(model, out, exp, false);
    if (!this.longReady || model.midi > 84) return { score: sMid, spec: 0 };
    this.match(model, this.specs[1], tmp);
    const sLong = this.scoreOf(model, tmp, exp, false);
    if (sLong > sMid) {
      copyMatch(tmp, out);
      return { score: sLong, spec: 1 };
    }
    return { score: sMid, spec: 0 };
  }

  private subtract(model: NoteModel, spec: Spectrum, m: Match): void {
    const n = m.n;
    for (let k = 1; k <= n; k++) {
      const i = m.idx[k];
      if (i < 0) continue;
      const ak = m.amps[k];
      if (ak <= 0) continue;
      let sum = ak;
      let cnt = 1;
      if (k > 1 && m.amps[k - 1] > 0) {
        sum += m.amps[k - 1];
        cnt++;
      }
      if (k < n && m.amps[k + 1] > 0) {
        sum += m.amps[k + 1];
        cnt++;
      }
      let env = Math.min(ak, Math.max(sum / cnt, ak * 0.55));
      const p = spec.peaks[i];
      for (const pf of this.protect) {
        if (p.f > pf * 0.975 && p.f < pf * 1.026) {
          env = Math.min(env, ak * 0.45);
          break;
        }
      }
      p.r = Math.max(0, p.r - env);
    }
    let tailAmp = 0;
    let tc = 0;
    for (let k = Math.max(1, n - 2); k <= n; k++) {
      if (m.amps[k] > 0) {
        tailAmp += m.amps[k];
        tc++;
      }
    }
    if (tc === 0) return;
    tailAmp /= tc;
    for (let k = n + 1; k <= model.xcount; k++) {
      if (model.xlo[k] > spec.fMax) break;
      const i = spec.bestIn(model.xlo[k], model.xhi[k]);
      if (i < 0) continue;
      const p = spec.peaks[i];
      p.r = Math.max(0, p.r - tailAmp * (n / k) * 2.5);
    }
  }

  /**
   * Minimalna siła kandydata, gdy jest alikwotem albo podharmoniczną już wykrytego dźwięku. `m` — dopasowanie kandydata.
   * Podharmoniczna z nut ma niższy próg, gdy ma własne alikwoty, których wyższy dźwięk nie wyjaśnia (D3 pod D4: 3. i 5.
   * alikwot) — sama składowa oktawę niżej (pianino cyfrowe przez telefon, −10 dB) ich nie ma, a dolna nuta oktawy
   * unisono przez mikrofon telefonu bywa o 15 dB słabsza od górnej.
   */
  private harmonicGuard(model: NoteModel, detected: Detected[], exp: boolean, m: Match): number {
    let req = 0;
    const f = model.f0;
    for (const d of detected.concat(this.lingering)) {
      const dm = d.model;
      if (dm.midi === model.midi) continue;
      for (let k = 2; k <= dm.xcount; k++) {
        if (f >= dm.xlo[k] && f <= dm.xhi[k]) {
          req = Math.max(req, d.sal * (exp ? 0.08 : k <= 8 ? 0.42 : 0.3));
          break;
        }
      }
      const down = dm.f0 / f;
      const kd = Math.round(down);
      if (kd >= 2 && kd <= 6 && Math.abs(down / kd - 1) < 0.03) {
        let own = 0;
        if (exp) for (let k = 3; k <= m.n; k++) if (k % kd !== 0 && m.amps[k] > 0) own += m.amps[k] / Math.pow(k, 0.6);
        req = Math.max(req, d.sal * (exp ? (own >= d.sal * 0.05 ? 0.05 : 0.2) : 0.7));
      }
    }
    return req;
  }

  private analyze(): DetectorFrame {
    const time = this.samplesTotal / this.sampleRate;
    this.frameIndex++;
    const events: DetectorEvent[] = [];
    const [sMid, sLong] = this.specs;

    let rms = 0;
    {
      const ring = this.ring;
      const len = ring.length;
      let idx = (this.writePos - this.hop + len) % len;
      for (let i = 0; i < this.hop; i++) {
        rms += ring[idx] * ring[idx];
        idx++;
        if (idx === len) idx = 0;
      }
      rms = Math.sqrt(rms / this.hop);
    }
    const levelDb = 20 * Math.log10(rms + 1e-9);

    if (this.filled < sMid.n) return { time, active: [], levelDb, events, pitch: null };

    this.lastTime = time;
    this.broadCache.clear();
    if (this.clicks.length) {
      // zgłoszone kliknięcia znikają, gdy przestają wpływać na widmo; niezgłoszone (nikt nie woła takeClicks) — po 3 s
      const keepAfter = time - 1.5 - sLong.n / this.sampleRate;
      this.clicks = this.clicks.filter((c) => c.at > keepAfter || (!c.reported && c.at > time - 3));
    }
    this.detectOnset(time);

    const snrMin = 5 - this.sensitivity * 2.5;
    sMid.compute(this.ring, this.writePos);
    sMid.updateFloor(this.fps);
    {
      // log-amplitudy nie schodzą poniżej szumu tła — jego wahania z ramki na ramkę nie udają uderzeń
      const L = this.logRing[this.logPos];
      const m = sMid.mag;
      const nz = sMid.noise;
      for (let k = 0; k < m.length; k++) L[k] = Math.log(Math.max(m[k], nz[k]) + 1e-6);
      this.logPos = (this.logPos + 1) % this.logRing.length;
    }
    sMid.findPeaks(snrMin, this.clickBands(sMid, time));
    this.longReady = this.filled >= sLong.n;
    if (this.longReady) {
      sLong.compute(this.ring, this.writePos);
      sLong.updateFloor(this.fps);
      const L = this.logRingLong[this.logPosLong];
      const m = sLong.mag;
      const nz = sLong.noise;
      for (let k = 0; k < m.length; k++) L[k] = Math.log(Math.max(m[k], nz[k]) + 1e-6);
      this.logPosLong = (this.logPosLong + 1) % this.logRingLong.length;
      sLong.findPeaks(snrMin, this.clickBands(sLong, time));
    } else sLong.peaks = [];

    this.recent.clear();
    this.lingering = [];
    for (const [midi, tr] of this.tracks) {
      if (tr.on || tr.misses < 8) this.recent.add(midi);
      if ((tr.on || time - tr.offTime < 0.35) && tr.lastSal > 0) this.lingering.push({ model: this.models[midi - this.minMidi], sal: tr.lastSal, support: 3 });
    }
    this.protect = [];
    for (const m of this.expected) if (m >= this.minMidi && m <= this.maxMidi) this.protect.push(this.models[m - this.minMidi].f0);

    const detected: Detected[] = [];
    const chosen = new Set<number>();
    let firstSal = 0;
    const snrNeeded = 10 - this.sensitivity * 6;
    const scores = new Float64Array(this.models.length);
    for (let iter = 0; iter < this.maxPoly; iter++) {
      let bestI = -1;
      let bestScore = 0;
      scores.fill(0);
      for (let mi = 0; mi < this.models.length; mi++) {
        const model = this.models[mi];
        if (chosen.has(model.midi)) continue;
        const exp = this.expected.has(model.midi);
        const ev = this.evaluate(model, exp, this.mA, this.mB);
        const raw = ev.score;
        if (raw <= 0) continue;
        if (this.mA.resSnr < (exp ? snrNeeded * 0.4 : snrNeeded)) continue;
        if (iter > 0 && raw < firstSal * (exp ? 0.05 : 0.15)) continue;
        if (raw < this.harmonicGuard(model, detected, exp, this.mA)) continue;
        scores[mi] = raw;
        const s = exp ? raw * 1.25 : raw;
        if (s > bestScore) {
          bestScore = s;
          bestI = mi;
        }
      }
      if (bestI < 0) break;
      // Oktawy: niższy dźwięk z obecnym tonem podstawowym wyjaśnia więcej — wybieramy go najpierw. Od dźwięku z nut
      // do niższej oktawy spoza nut tylko przy wyraźnie mocniejszym dowodzie: pianino cyfrowe przez mikrofon telefonu
      // daje składową oktawę niżej (FP-10: −10 dB pod E3), a niższy model zbiera wtedy wszystkie alikwoty górnego.
      while (bestI >= 12) {
        const fromExpected = this.expected.has(this.models[bestI].midi) && !this.expected.has(this.models[bestI - 12].midi);
        if (!(scores[bestI - 12] > scores[bestI] * (fromExpected ? this.T.octaveDown : 0.4))) break;
        bestI -= 12;
      }
      const best = this.models[bestI];
      const bestRaw = scores[bestI];
      if (iter === 0) firstSal = bestRaw;
      chosen.add(best.midi);
      this.evaluate(best, this.expected.has(best.midi), this.mA, this.mB);
      let support = 0;
      for (let k = 1; k <= Math.min(3, this.mA.n); k++) if (this.mA.amps[k] > 0) support++;
      detected.push({ model: best, sal: bestRaw, support });
      this.protect = [];
      for (const m of this.expected) {
        if (!chosen.has(m) && m >= this.minMidi && m <= this.maxMidi) this.protect.push(this.models[m - this.minMidi].f0);
      }
      for (const spec of this.specs) {
        if (!spec.peaks.length) continue;
        this.subtract(best, spec, this.match(best, spec, this.mC));
      }
    }

    this.track(time, detected, events);

    const active: number[] = [];
    for (const [midi, tr] of this.tracks) if (tr.on || tr.offPending >= 0) active.push(midi);
    active.sort((a, b) => a - b);
    const frame: DetectorFrame = { time, active, levelDb, events, pitch: this.finePitch(detected) };
    if (this.debug) {
      frame.detected = detected.map((d) => d.model.midi);
      frame.detectedSal = detected.map((d) => Math.round(d.sal * 1e5) / 1e5);
      frame.rejected = this.rejected;
      if (this.onsetAny !== this.prevOnsetDbg) frame.onset = this.onsetAny;
      this.prevOnsetDbg = this.onsetAny;
    }
    return frame;
  }

  private track(time: number, detected: Detected[], events: DetectorEvent[]): void {
    const salByMidi = new Map(detected.map((d) => [d.model.midi, d.sal]));
    const supportByMidi = new Map(detected.map((d) => [d.model.midi, d.support]));
    this.rejected = [];
    const reject = (midi: number, why: string) => {
      if (this.debug) this.rejected.push({ midi, why });
    };
    for (const d of detected) {
      if (!this.tracks.has(d.model.midi)) {
        this.tracks.set(d.model.midi, {
          on: false, onTime: 0, onFrame: 0, peakSal: 0, hits: 0, misses: 0, firstSeen: time, startSal: 0, streakMax: 0,
          onsetAtStart: false, offTime: -10, offSal: 0, offPending: -1, offByDecay: false, lastSal: 0, history: new Float64Array(HISTORY), hPos: 0,
        });
      }
    }
    for (const [midi, tr] of this.tracks) {
      const sal = salByMidi.get(midi) ?? 0;
      // czuły zegar dla dźwięku, który według nut ma być teraz uderzony, a nie brzmi; ponowne uderzenie brzmiącego
      // dźwięku i powrót trzymanego ocenia ostry zegar — dudnienia wybrzmiewającego akordu i wahania szumu pod
      // wybrzmiałą nutą wyzwalają detektor pasmowy, a dźwięk „do uderzenia”, który wciąż brzmi (np. powtórzona nuta
      // w trybie czekania), nie może się zaliczyć sam
      this.sensitiveOnset = this.strikes.has(midi) && !tr.on;
      this.noteOnset = null;
      const recentOnset = this.lastOnsetTime >= 0 && time - this.lastOnsetTime < 0.14;
      let minPrev = Infinity;
      for (let j = 1; j <= 10; j++) minPrev = Math.min(minPrev, tr.history[(tr.hPos - j + HISTORY * 2) % HISTORY]);
      tr.history[tr.hPos] = sal;
      tr.hPos = (tr.hPos + 1) % HISTORY;
      const exp = this.expected.has(midi);
      // według nut ten dźwięk ma teraz brzmieć, ale nie być uderzany — ponowne uderzenie wymaga mocnego dowodu
      const held = exp && !this.strikes.has(midi);
      const windowAge = (midi < this.lowSplit ? this.specs[1].n : this.specs[0].n) / this.sampleRate;
      if (sal > 0) {
        if (tr.hits === 0) {
          tr.firstSeen = time;
          tr.startSal = sal;
          tr.streakMax = sal;
          tr.onsetAtStart = false;
        }
        tr.hits++;
        tr.misses = 0;
        tr.lastSal = sal;
        if (sal > tr.streakMax) tr.streakMax = sal;
        // transjent tuż przed pierwszym pojawieniem się (szybkie okno wykrywa go wcześniej)
        if (tr.hits <= this.T.onsetFrames && this.lastOnsetTime >= 0 && this.lastOnsetTime >= tr.firstSeen - windowAge - this.T.onsetLead) tr.onsetAtStart = true;
      } else {
        tr.misses++;
        if (tr.misses >= 2) tr.hits = 0;
      }

      if (tr.offPending >= 0 && !tr.on && time - tr.offPending >= 0.08) {
        events.push({ type: 'off', midi, time: tr.offPending, velocity: 0 });
        tr.offPending = -1;
      }
      if (!tr.on) {
        if (sal <= 0) {
          if (tr.misses > 16 && time - tr.offTime > 0.5 && tr.offPending < 0) this.tracks.delete(midi);
          continue;
        }
        // transjent tego dźwięku: gdy po uderzeniu przyszedł jeszcze inny (kliknięcie metronomu, druga ręka), niski
        // dźwięk, widoczny dopiero w długim oknie, dostawałby czas i ocenę wzrostu od tamtego
        const picked = this.pickOnset(midi, tr, time, windowAge);
        this.noteOnset = picked?.t ?? null;
        const rose = tr.hits >= 3 && tr.streakMax >= tr.startSal * 1.6;
        const recentlyOff = time - tr.offTime < 0.45;
        let ok: boolean;
        if (exp) {
          // dźwięk do uderzenia rozpoznany później niż jego transjent (dolna nuta oktawy) — wystarczy transjent, zaraz po
          // którym jego alikwoty wzrosły
          ok = tr.onsetAtStart || rose || (!!picked?.fits && this.strikes.has(midi));
        } else {
          // Nieoczekiwany dźwięk ze średniego okna czeka, aż długie okno pokaże ewentualny bas,
          // którego alikwotem może być ten „dźwięk”.
          const settle = midi < this.lowSplit ? 0 : SETTLE;
          ok = tr.hits >= 2 && ((tr.onsetAtStart && time - this.lastOnsetTime >= settle) || (tr.hits >= 9 && rose));
          // struna ma kilka alikwotów; pojedynczy pik (szelest, gwizd, głos w wysokim rejestrze) to nie klawisz
          if (ok && (supportByMidi.get(midi) ?? 0) < 2) {
            ok = false;
            reject(midi, 'jeden alikwot');
          }
          const veto = ok ? this.scoreVeto(midi, sal, time) : null;
          if (veto) {
            ok = false;
            reject(midi, veto);
          }
        }
        const newStrike = this.lastOnsetTime > tr.onTime + 0.08;
        if (
          tr.offPending >= 0 &&
          !tr.offByDecay &&
          sal >= tr.offSal * 0.5 &&
          (exp || tr.hits >= 2) &&
          !(newStrike && recentOnset && sal > tr.offSal * 1.8 && this.ownRise(midi, time, true, held) > 0.4)
        ) {
          // chwilowy zanik — ten sam dźwięk trwa dalej
          tr.on = true;
          tr.offPending = -1;
          continue;
        }
        if (!ok) reject(midi, exp ? 'brak transjentu' : 'nieoczekiwany: czeka');
        if (ok && recentlyOff) {
          ok = sal > tr.offSal * 1.8 && (recentOnset || tr.onsetAtStart) && newStrike;
          if (!ok) reject(midi, 'świeżo wyłączony');
        }
        // Włączenie wymaga własnego wzrostu energii alikwotów: alikwot innego, brzmiącego dźwięku
        // (np. oktawa basu) nie „włącza się” przy okazji uderzenia innej nuty.
        if (ok) {
          const recent = time - tr.offTime < 1.5;
          // łagodniejszy próg tylko dla nowego dźwięku, który według nut ma być teraz uderzony — powrót niedawno
          // brzmiącego dźwięku (dudnienia, wybrzmiewanie akordu) wymaga pełnego dowodu
          const f = this.strikes.has(midi) ? this.T.strikeRise : 1;
          ok = this.ownRise(midi, time, recent, held || (!exp && !recent)) > (recent ? (held ? 0.75 : this.T.riseAgain) : this.T.riseNew * f) && (!recent || newStrike);
          if (!ok) reject(midi, recent ? 'wzrost (niedawny)' : 'wzrost');
          // wybrzmiała nuta trzymana albo spoza nut wraca tylko z siłą uderzenia — tuż nad szumem jej alikwoty falują
          // i każdy transjent (kliknięcie, inny klawisz) mógłby ją „uderzyć” ponownie
          if (ok && recent && tr.offByDecay && (held || !exp) && sal < tr.peakSal * 0.25) {
            ok = false;
            reject(midi, 'wybrzmiała');
          }
          // powrót dźwięku, który jest alikwotem świeżo uderzonego basu, wymaga własnej, dużej siły
          if (ok && recent) {
            const low = this.lowerStrike(midi, time, detected);
            if (low > 0 && sal < low * 0.5) {
              ok = false;
              reject(midi, 'alikwot basu');
            }
          }
        }
        if (ok) {
          if (tr.offPending >= 0) {
            events.push({ type: 'off', midi, time: tr.offPending, velocity: 0 });
            tr.offPending = -1;
          }
          tr.on = true;
          tr.onFrame = this.frameIndex;
          tr.peakSal = sal;
          tr.onTime = picked?.fits && picked.t > tr.onTime + 0.05 ? picked.t : this.onsetTimeFor(tr, windowAge, time);
          events.push({ type: 'on', midi, time: tr.onTime, velocity: this.velocity(sal), why: time - tr.offTime < 1.5 ? 'again' : 'new' });
        }
      } else {
        if (sal > 0) reject(midi, 'już brzmi');
        if (sal > tr.peakSal) tr.peakSal = sal;
        const age = (this.frameIndex - tr.onFrame) / this.fps;
        const decayed = sal > 0 && sal < tr.peakSal * 0.08;
        if (tr.misses >= 5 || decayed) {
          tr.on = false;
          tr.hits = 0;
          tr.offTime = time;
          tr.offByDecay = decayed;
          tr.offSal = decayed ? sal : tr.lastSal;
          tr.offPending = time;
        } else {
          const restrikeAt =
            sal > 0 &&
            age > Math.max(0.22, windowAge * 0.5 + 0.05) &&
            sal >= tr.peakSal * (exp ? 0.15 : 0.3) &&
            !(this.lowerStrike(midi, time, detected) > sal * 2)
              ? this.restruckAt(tr, midi, sal, time, minPrev, held)
              : -1;
          if (restrikeAt >= 0) {
            // ponowne uderzenie tego samego klawisza
            events.push({ type: 'off', midi, time, velocity: 0 });
            tr.onFrame = this.frameIndex;
            tr.peakSal = sal;
            tr.onTime = restrikeAt;
            events.push({ type: 'on', midi, time: tr.onTime, velocity: this.velocity(sal), why: 'restrike' });
          }
        }
      }
    }
    this.noteOnset = null;
    this.maskedExpected(time, detected, events);
    this.sensitiveOnset = false;
  }

  /**
   * Dźwięk spoza nut w chwili, gdy według nut uderzany jest inny. Niski dźwięk widać w długim oknie później niż jego
   * alikwoty w średnim, więc najpierw czekamy, aż detektor go rozpozna. Potem dźwięk spoza nut musi mieć własną siłę:
   * alikwot albo oktawa niżej brzmiącego dźwięku z nut — co najmniej jego siłę, inny dźwięk — część siły świeżo
   * uderzonego (pomiary: Roland FP-10 przez mikrofon iPhone'a — 7. alikwot E3 tak silny jak ton podstawowy).
   * Zwraca powód odrzucenia albo null.
   */
  private scoreVeto(midi: number, sal: number, time: number): string | null {
    if (!this.expected.size && !this.strikes.size) return null;
    const since = this.lastOnsetTime >= 0 ? time - this.lastOnsetTime : Infinity;
    let fresh = 0;
    let waiting = false;
    for (const e of new Set([...this.expected, ...this.strikes])) {
      if (e === midi || e < this.minMidi || e > this.maxMidi) continue;
      const tr = this.tracks.get(e);
      if (!tr?.on) {
        if (this.strikes.has(e) && since < this.T.strikeWait) waiting = true;
        continue;
      }
      if (this.isPartialOf(midi, e) && sal < tr.peakSal * this.T.partialRel) {
        // świeże uderzenie samego alikwotu (zła oktawa), gdy dźwięk z nut tylko wybrzmiewa: rośnie alikwot, a on nie
        const own = this.noteRise(midi, time) > this.T.riseNew && this.noteRise(e, time) < this.T.riseNew * 0.5;
        if (!own) return 'alikwot dźwięku z nut';
      }
      if (time - tr.onTime < 1) fresh = Math.max(fresh, tr.peakSal);
    }
    if (waiting) return 'czeka na dźwięk z nut';
    if (fresh > 0 && sal < fresh * this.T.otherRel) return 'słabszy od dźwięku z nut';
    return null;
  }

  /** Czy `midi` może być alikwotem (2.–30.) dźwięku `parent` albo jego składową oktawę niżej. */
  private isPartialOf(midi: number, parent: number): boolean {
    if (parent - midi === 12) return true;
    const pm = this.models[parent - this.minMidi];
    const f = this.models[midi - this.minMidi].f0;
    for (let k = 2; k <= pm.xcount; k++) if (f >= pm.xlo[k] && f <= pm.xhi[k]) return true;
    return false;
  }

  /**
   * Ponowne uderzenie brzmiącego dźwięku przy ostatnim transjencie — zwraca czas uderzenia albo −1. Najpierw ostry
   * zegar; dla dźwięku „do uderzenia” także czuły (detektor pasmowy), ale z mocniejszym dowodem, bo dudnienia
   * wybrzmiewającego akordu też go wyzwalają.
   */
  private restruckAt(tr: NoteTrack, midi: number, sal: number, time: number, minPrev: number, held: boolean): number {
    const prev = this.sensitiveOnset;
    try {
      for (const sensitive of this.strikes.has(midi) ? [false, true] : [false]) {
        this.sensitiveOnset = sensitive;
        const strong = held || sensitive;
        const onset = this.lastOnsetTime;
        if (onset < 0 || time - onset >= 0.14 || onset <= tr.onTime + 0.08) continue;
        if (sal >= minPrev * (strong ? 1.8 : 1.35) && this.ownRise(midi, time, true, held) > (strong ? 0.75 : 0.4)) return onset;
        if (!sensitive && this.strikes.has(midi) && this.releasedAndRestruck(tr, sal, time)) return onset;
      }
      return -1;
    } finally {
      this.sensitiveOnset = prev;
    }
  }

  /**
   * Oczekiwany dźwięk, którego alikwoty pokrywają się z alikwotami brzmiącego akordu (np. G4 nad C–E–G),
   * bywa „wyjaśniony” przez inne dźwięki i nie wygrywa w wyborze. Wtedy rozstrzyga własny skok energii
   * jego alikwotów przy świeżym transjencie — chyba że tłumaczy go świeżo uderzony niższy dźwięk.
   */
  private maskedExpected(time: number, detected: Detected[], events: DetectorEvent[]): void {
    for (const m of this.strikes) {
      const model = this.models[m - this.minMidi];
      if (!model) continue;
      const tr = this.tracks.get(m);
      // czuły zegar tylko dla dźwięku, który teraz nie brzmi (jak w track)
      const sensitive = !tr || !tr.on;
      this.sensitiveOnset = sensitive;
      // ostatni transjent, a gdy był nim klik metronomu — także ten tuż przed nim (klik nie zasłania uderzenia)
      let i = this.onsetMarks.length - 1;
      while (i >= 0 && !(sensitive ? this.onsetMarks[i].any : this.onsetMarks[i].strict)) i--;
      for (let tries = 0; i >= 0 && tries < 2; tries++) {
        const o = this.onsetMarks[i];
        this.noteOnset = o.t;
        if (this.tryMasked(m, model, tr, time, detected, events) || !o.click) break;
        i--;
        while (i >= 0 && !(sensitive ? this.onsetMarks[i].any : this.onsetMarks[i].strict)) i--;
      }
      this.noteOnset = null;
    }
  }

  private tryMasked(m: number, model: NoteModel, tr: NoteTrack | undefined, time: number, detected: Detected[], events: DetectorEvent[]): boolean {
    const since = time - this.lastOnsetTime;
    if (this.lastOnsetTime < 0 || since < 0.05 || since > 0.15) return false;
    if (tr && (tr.on || tr.offPending >= 0) && (this.frameIndex - tr.onFrame) / this.fps < 0.3) return false;
    if (tr && tr.on && this.lastOnsetTime <= tr.onTime + 0.08) return false;
    if (tr && !tr.on && tr.offPending < 0 && this.lastOnsetTime <= tr.onTime + 0.08) return false;
    const restrike = !!tr && (tr.on || time - tr.offTime < 1.5);
    if (this.ownRise(m, time, restrike) < 0.8) return false;
    // ton podstawowy musi być w widmie (choćby „cudzy”)
    const spec = this.specs[m < this.lowSplit && this.longReady ? 1 : 0];
    const lo = model.lo[1];
    const hi = model.hi[1];
    if (!spec.peaks.some((p) => p.f >= lo && p.f <= hi)) return false;
    // skok tłumaczy świeżo uderzony niższy dźwięk, którego alikwotem jest ten dźwięk
    if (this.lowerStrike(m, time, detected) > 0) return false;
    const t = tr ?? {
      on: false, onTime: 0, onFrame: 0, peakSal: 0, hits: 0, misses: 0, firstSeen: time, startSal: 0, streakMax: 0,
      onsetAtStart: true, offTime: -10, offSal: 0, offPending: -1, offByDecay: false, lastSal: 0, history: new Float64Array(HISTORY), hPos: 0,
    };
    if (!tr) this.tracks.set(m, t);
    if (t.on || t.offPending >= 0) events.push({ type: 'off', midi: m, time: t.offPending >= 0 ? t.offPending : time, velocity: 0 });
    t.on = true;
    t.offPending = -1;
    t.onFrame = this.frameIndex;
    t.onTime = this.lastOnsetTime;
    t.peakSal = Math.max(t.lastSal, 1e-4);
    events.push({ type: 'on', midi: m, time: t.onTime, velocity: 0.5, why: 'masked' });
    return true;
  }

  /**
   * Ponowne uderzenie z tą samą siłą po krótkim puszczeniu klawisza: siła dźwięku zaczęła wyraźnie
   * spadać jeszcze przed transjentem (tłumik), a po nim znów rośnie. Trzymany dźwięk tak się nie zachowuje.
   */
  private releasedAndRestruck(tr: NoteTrack, sal: number, time: number): boolean {
    const since = Math.round((time - this.lastOnsetTime) * this.fps);
    if (since < 3 || since + 11 >= HISTORY) return false;
    const H = (j: number) => tr.history[(tr.hPos - 1 - j + HISTORY * 2) % HISTORY];
    let preMax = 0;
    for (let j = since + 1; j <= since + 10; j++) preMax = Math.max(preMax, H(j));
    let dip = Infinity;
    for (let j = 0; j <= since; j++) dip = Math.min(dip, H(j));
    const justBefore = H(since + 1);
    return preMax > 0 && dip > 0 && justBefore < preMax * 0.92 && preMax >= dip * 1.25 && sal >= dip * 1.15;
  }

  private velocity(sal: number): number {
    const db = 20 * Math.log10(sal + 1e-9);
    return Math.max(0.05, Math.min(1, (db + 60) / 50));
  }

  /** Czas uderzenia: ostatni wykryty transjent, jeśli poprzedza pierwsze pojawienie się dźwięku. */
  private onsetTimeFor(tr: NoteTrack, windowAge: number, time: number): number {
    if (this.lastOnsetTime > tr.onTime + 0.05 && time - this.lastOnsetTime < windowAge + SETTLE + 0.05) return this.lastOnsetTime;
    const t0 = tr.firstSeen;
    if (this.lastOnsetTime >= 0 && this.lastOnsetTime <= t0 + 0.02 && t0 - this.lastOnsetTime < windowAge + 0.03) {
      return this.lastOnsetTime;
    }
    return t0 - windowAge * 0.35;
  }

  /**
   * Czy skok energii w alikwotach dźwięku `m` tłumaczy świeżo uderzony niższy dźwięk, którego `m` jest
   * harmoniczną (oktawa, duodecyma…)? Zwraca siłę tego niższego dźwięku albo 0.
   */
  private lowerStrike(m: number, time: number, detected: Detected[]): number {
    const model = this.models[m - this.minMidi];
    if (!model) return 0;
    let sal = 0;
    for (const d of detected) {
      const dm = d.model;
      if (dm.midi >= m) continue;
      const r = model.f0 / dm.f0;
      const k = Math.round(r);
      if (k < 2 || k > 8 || Math.abs(r / k - 1) > 0.03) continue;
      const tr = this.tracks.get(dm.midi);
      const struckNow = tr && tr.on && tr.onTime >= this.lastOnsetTime - 0.03;
      if (struckNow || this.noteRise(dm.midi, time) > 0.5) sal = Math.max(sal, d.sal);
    }
    return sal;
  }

  /**
   * Czas ostatniego transjentu dla bieżąco ocenianego dźwięku. Czuły detektor pasmowy pomaga przy szumie,
   * ale częstsze transjenty rozregulowałyby reguły dla dźwięków spoza nut (wolna gra) — dostają ostry zegar.
   */
  private get lastOnsetTime(): number {
    if (this.noteOnset !== null) return this.noteOnset;
    return this.sensitiveOnset ? this.onsetAny : this.onsetStrict;
  }

  /**
   * Transjent, przy którym uderzono dźwięk `midi`. Zwykle ostatni, ale gdy po uderzeniu przyszedł jeszcze inny
   * (kliknięcie metronomu, druga ręka), niski dźwięk, widoczny dopiero w długim oknie, dostawałby czas i ocenę wzrostu
   * od tamtego. Wybieramy najpóźniejszy transjent, w chwili którego alikwoty dźwięku nie przebyły jeszcze połowy
   * swojego wzrostu; `fits` — przebyły ją zaraz po nim (w 0,6 długości okna). Null — żaden nie pasuje.
   */
  private pickOnset(midi: number, tr: NoteTrack, time: number, windowAge: number): { t: number; fits: boolean } | null {
    // dźwięk, który według nut jest teraz uderzany, bywa rozpoznany później (dolna nuta oktawy) — szukamy dalej wstecz,
    // ale nie przed chwilą, w której stał się „do uderzenia” (inaczej przejąłby uderzenie niższej nuty, której jest alikwotem)
    const since = this.strikeSince.get(midi);
    const from = Math.min(tr.firstSeen - windowAge - this.T.onsetLead, since !== undefined ? Math.max(time - 0.45, since - 0.1) : Infinity);
    const sensitive = this.sensitiveOnset;
    const cands = this.onsetMarks.filter((o) => (sensitive ? o.any : o.strict) && o.t >= from);
    const long = midi < 72 && this.longReady;
    const soon = (0.6 * (long ? this.specs[1].n : this.specs[0].n)) / this.sampleRate;
    for (let i = cands.length - 1; i >= 0; i--) {
      const t = cands[i].t;
      const full = this.noteRise(midi, time, false, t);
      if (full <= 0.2) continue;
      // wzrost do 10 ms po transjencie (rozrzut czasu transjentu względem uderzenia)
      if (this.noteRise(midi, time, false, t, 0.01) >= full * 0.5) continue;
      return { t, fits: this.noteRise(midi, time, false, t, soon) >= full * 0.5 };
    }
    return null;
  }

  /**
   * Wzrost alikwotów dźwięku; z `guard` (nowy dźwięk spoza nut albo trzymany według nut) i przy kliknięciu metronomu —
   * ponad wzrost całego widma: kliknięcie, stuk czy szelest podnoszą wszystkie prążki naraz. Ponownych uderzeń
   * brzmiącego dźwięku (powtórzenia) tak nie liczymy: po dołku jego alikwoty rosną niewiele więcej niż szum młoteczka.
   */
  private ownRise(midi: number, time: number, restrike = false, guard = false): number {
    const rise = this.noteRise(midi, time, restrike);
    const onset = this.lastOnsetTime;
    if (rise <= 0 || !(guard || this.onsetMarks.some((o) => o.t === onset && o.click))) return rise;
    return rise - this.broadRise(time, onset, !restrike && midi < 72 && this.longReady, restrike);
  }

  /**
   * Wzrost całego widma przy transjencie: 25. percentyl wzrostu prążków 150–4000 Hz (co drugi prążek), liczony tak
   * samo jak w `noteRise`. Uderzony dźwięk podnosi tylko swoje alikwoty i ich otoczenie, szerokopasmowy trzask — wszystko.
   */
  private broadRise(time: number, onset: number, long: boolean, restrike: boolean): number {
    if (onset < 0) return 0;
    const key = `${onset}|${long}|${restrike}`;
    const cached = this.broadCache.get(key);
    if (cached !== undefined) return cached;
    const spec = long ? this.specs[1] : this.specs[0];
    const ring = long ? this.logRingLong : this.logRing;
    const pos = long ? this.logPosLong : this.logPos;
    const n = ring.length;
    const since = Math.round((time - onset) * this.fps);
    let res = 0;
    if (since >= 0 && since <= n - 6) {
      const at = (i: number) => ring[(pos - 1 - i + n * 2) % n];
      const rises: number[] = [];
      const k1 = Math.min(ring[0].length - 1, Math.round(4000 / spec.binHz));
      for (let b = Math.round(150 / spec.binHz); b <= k1; b += 2) rises.push(this.binRise(at, b, since, n, restrike, 0));
      rises.sort((a, b) => a - b);
      res = Math.max(0, rises[rises.length >> 2] ?? 0);
    }
    this.broadCache.set(key, res);
    return res;
  }

  /**
   * Dowód uderzenia właśnie tego klawisza przy transjencie `onset` (domyślnie ostatnim): o ile (ln) poziom w pasmach
   * trzech pierwszych alikwotów po transjencie przewyższa maksimum sprzed niego. Dudnienia brzmiących dźwięków
   * mieszczą się w swojej obwiedni, nowe uderzenie ją przekracza. Mediana, bo inna nuta podbija najwyżej jeden
   * z tych alikwotów. `span` — ile sekund po transjencie brać pod uwagę.
   */
  private noteRise(midi: number, time: number, restrike = false, onset = this.lastOnsetTime, span = Infinity): number {
    const model = this.models[midi - this.minMidi];
    if (!model || onset < 0) return 0;
    // ponowne uderzenie: krótsze okno lepiej widzi przerwę; nowy dźwięk: dłuższe lepiej oddziela sąsiednie półtony
    const long = !restrike && midi < 72 && this.longReady;
    const spec = long ? this.specs[1] : this.specs[0];
    const ring = long ? this.logRingLong : this.logRing;
    const pos = long ? this.logPosLong : this.logPos;
    const n = ring.length;
    const since = Math.round((time - onset) * this.fps);
    if (since < 0 || since > n - 6) return 0;
    const at = (i: number) => ring[(pos - 1 - i + n * 2) % n];
    const first = Number.isFinite(span) ? Math.max(0, since - Math.round(span * this.fps)) : 0;
    const rises: number[] = [];
    for (let k = 1; k <= 3; k++) {
      const f = model.f0 * k;
      if (f > spec.fMax) break;
      const c = Math.round(f / spec.binHz);
      if (c < 3 || c >= ring[0].length - 2) continue;
      let best = 0;
      for (let b = c - 1; b <= c + 1; b++) best = Math.max(best, this.binRise(at, b, since, n, restrike, first));
      rises.push(best);
    }
    if (!rises.length) return 0;
    rises.sort((a, b) => a - b);
    return rises[(rises.length - 1) >> 1];
  }

  /** Wzrost log-amplitudy prążka `b` przy transjencie sprzed `since` ramek (zob. noteRise); `first` — najnowsza ramka „po”. */
  private binRise(at: (i: number) => Float32Array, b: number, since: number, n: number, restrike: boolean, first: number): number {
    if (restrike) {
      // ponowne uderzenie: obecny poziom (średnia 3 ramek) ponad najniższą 3-ramkową średnią wokół
      // transjentu — dołek po puszczeniu klawisza bywa rozmyty i wypada już po transjencie
      const last = Math.min(n - 3, since + 6);
      let minAvg = Infinity;
      for (let i = 0; i <= last; i++) minAvg = Math.min(minAvg, (at(i)[b] + at(i + 1)[b] + at(i + 2)[b]) / 3);
      return (at(0)[b] + at(1)[b] + at(2)[b]) / 3 - minAvg;
    }
    // nowy dźwięk: ponad maksimum sprzed transjentu
    let after = -Infinity;
    for (let i = Math.min(first, since); i <= since; i++) after = Math.max(after, at(i)[b]);
    let before = -Infinity;
    for (let i = since + 2; i <= Math.min(n - 1, since + 12); i++) before = Math.max(before, at(i)[b]);
    return after - before;
  }

  private detectOnset(time: number): void {
    const s = this.onsetSpec;
    s.compute(this.ring, this.writePos);
    s.updateFloor(this.fps);
    const mag = s.mag;
    const prev = this.prevOnsetMag;
    const nz = s.noise;
    const k0 = Math.floor(100 / s.binHz);
    const k1 = Math.min(mag.length - 1, Math.ceil(5000 / s.binHz));
    let flux = 0;
    const diff = this.onsetDiff;
    for (let k = k0; k <= k1; k++) {
      // jak w logRing: szum tła nie wnosi strumienia widmowego
      const cur = Math.max(mag[k], nz[k]);
      const d = Math.log(cur + 1e-5) - Math.log(prev[k] + 1e-5);
      diff[k] = d;
      if (d > 0) flux += d;
      prev[k] = cur;
    }
    flux /= k1 - k0 + 1;
    const hist = this.fluxHist;
    hist.push(flux);
    if (hist.length > 50) hist.shift();
    const sorted = [...hist].sort((a, b) => a - b);
    const med = sorted[sorted.length >> 1];
    const last = hist.length > 1 ? hist[hist.length - 2] : 0;
    const strict = flux > med * 2.2 + 0.035 && flux > last;
    const band = this.T.bandOnset && this.bandOnset(mag, nz);
    const at = time - (s.n * 0.5) / this.sampleRate;
    if (strict && this.clicks.length) this.hearClick(at);
    const newStrict = strict && (this.onsetStrict < 0 || time - this.onsetStrict > 0.05);
    const newAny = (strict || band) && (this.onsetAny < 0 || time - this.onsetAny > 0.05);
    if (newStrict) this.onsetStrict = at;
    if (newAny) this.onsetAny = at;
    if (newStrict || newAny) {
      this.onsetMarks.push({ t: at, strict: newStrict, any: newAny, click: this.clickNear(at) });
      // pamięć transjentów: tyle, ile historii widma (pickOnset sięga do okna długiego i onsetLead wstecz)
      while (this.onsetMarks.length && this.onsetMarks[0].t < at - 0.6) this.onsetMarks.shift();
    }
  }

  /**
   * Transjent w pasmach 1/3 oktawy: moc pasma (suma prążków) jest wielokrotnie stabilniejsza przy szumie tła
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
    if (this.bandPrev2.length) {
      for (let b = 0; b < nb; b++) {
        const d = cur[b] - Math.max(this.bandPrev1[b], this.bandPrev2[b]);
        if (d > 0) flux += d;
      }
      flux /= nb;
    }
    this.bandPrev2 = this.bandPrev1.slice();
    this.bandPrev1 = cur.slice();
    const hist = this.bandHist;
    hist.push(flux);
    if (hist.length > 50) hist.shift();
    const sorted = [...hist].sort((a, b) => a - b);
    const med = sorted[sorted.length >> 1];
    const q90 = sorted[Math.floor(sorted.length * 0.9)];
    const last = hist.length > 1 ? hist[hist.length - 2] : 0;
    return hist.length > 8 && flux > med + this.T.bandK * Math.max(q90 - med, 0.01) && flux > this.T.bandMin && flux > last;
  }

  private finePitch(detected: Detected[]) {
    if (!detected.length) return null;
    const top = detected.reduce((a, b) => (b.sal > a.sal ? b : a));
    const model = top.model;
    const spec = this.specs[model.midi < this.lowSplit ? 1 : 0];
    spec.resetResidual();
    const mt = this.match(model, spec, this.mA);
    const B = this.inharmonicity(model.midi);
    let wsum = 0;
    let csum = 0;
    for (let k = 1; k <= Math.min(mt.n, 4); k++) {
      const i = mt.idx[k];
      if (i < 0) continue;
      const p = spec.peaks[i];
      const cents = 1200 * Math.log2(p.f / (k * Math.sqrt(1 + B * k * k)) / model.f0);
      wsum += p.a;
      csum += cents * p.a;
    }
    if (wsum <= 0) return null;
    const cents = csum / wsum;
    return { midi: model.midi, cents, freq: model.f0 * Math.pow(2, cents / 1200) };
  }
}

function inRanges(f: number, ranges: number[]): boolean {
  for (let i = 0; i + 1 < ranges.length; i += 2) if (f >= ranges[i] && f <= ranges[i + 1]) return true;
  return false;
}

function medianOf(v: number[]): number {
  const s = [...v].sort((a, b) => a - b);
  return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN;
}

function copyMatch(src: Match, dst: Match): void {
  dst.amps.set(src.amps);
  dst.idx.set(src.idx);
  dst.sal = src.sal;
  dst.present = src.present;
  dst.resSnr = src.resSnr;
  dst.n = src.n;
}

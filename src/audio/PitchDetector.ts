import { ClickTracker, type ClickHeard } from './detector/clicks';
import { framesFor, REF_FPS, resolveTuning, type DetectorOptions, type Tuning } from './detector/config';
import { buildModels, MAX_PARTIALS, partialFreq, type NoteModel } from './detector/models';
import { OnsetDetector, type OnsetMark } from './detector/onsets';
import { LogRing, Spectrum, pow2Near } from './detector/spectrum';

export { DEFAULT_TUNING, resolveTuning, tuningHash, type DetectorOptions, type Tuning } from './detector/config';
export type { ClickHeard } from './detector/clicks';

/**
 * Polifoniczny detektor dźwięków pianina.
 * Widmo z dwóch okien (≈85 ms i ≈170 ms) → piki z interpolacją → sumowanie harmonicznych
 * z modelem nieharmoniczności strun → iteracyjny wybór dźwięków z odejmowaniem wygładzonej
 * obwiedni → śledzenie w czasie (onset, offset, ponowne uderzenie). Oczekiwane dźwięki
 * (z nut ćwiczenia) mają niższe progi — to „score-informed” detekcja jak w aplikacjach do nauki.
 * Kliknięcia metronomu aplikacji (`addClick`) nie są ani uderzeniami, ani dźwiękami; przy okazji mierzą opóźnienie
 * głośnik → mikrofon.
 *
 * Moduły: `detector/spectrum` (widmo, piki, historia log-amplitud), `detector/models` (alikwoty strun),
 * `detector/onsets` (transjenty), `detector/clicks` (metronom), `detector/config` (progi); tu — wybór dźwięków
 * w widmie i reguły włączania.
 */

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

interface Match {
  amps: Float64Array;
  idx: Int32Array;
  sal: number;
  present: number;
  resSnr: number;
  n: number;
  /** Z którego widma: 0 — średnie okno (≈85 ms), 1 — długie (≈170 ms). */
  win: number;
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
  /** Czas ostatniego zdarzenia tego dźwięku — następne nie może być wcześniejsze. */
  evTime: number;
}

interface Detected {
  model: NoteModel;
  sal: number;
  /** Ile z trzech pierwszych alikwotów jest w widmie: struna ma ich kilka, szelest albo gwizd — jeden. */
  support: number;
  /** Ile z nich mieści się w paśmie widma (C8: tylko ton podstawowy). */
  supportMax: number;
  /** `sharedBoost` dopasowania dla k = 2…6 (indeks k) — dowód dźwięków z nut na jego alikwotach; brak — rodzic. */
  boost?: number[];
}

/**
 * Liczby ramek w regułach śledzenia (dobrane przy 44,1 kHz, `REF_FPS`) przeliczone na częstotliwość ramek detektora — reguły
 * trwają tyle samo czasu przy każdej częstotliwości próbkowania.
 */
interface Frames {
  /** Długość historii siły toru. */
  history: number;
  /** Minimum siły sprzed ponownego uderzenia. */
  minPrev: number;
  /** Tyle ramek bez dźwięku: tor gaśnie / zapomina serię / nie jest już „niedawny” / znika. */
  off: number;
  forget: number;
  recent: number;
  drop: number;
  /** Pierwsze ramki, w których dźwięk może złapać transjent (`onsetFrames`). */
  onset: number;
  /** Seria trafień: wzrost siły / potwierdzenie / długa seria bez transjentu. */
  rose: number;
  confirm: number;
  long: number;
  /** Historia log-amplitud widm, zapas na jej końcu, okno „przed” transjentem, okno dołka ponownego uderzenia. */
  ring: number;
  ringTail: number;
  beforeFrom: number;
  beforeTo: number;
  restrikeSpan: number;
  /** Nadwyżka ponad trend wybrzmiewania: najwięcej ramek trendu przed transjentem i ramek po nim. */
  excessPre: number;
  excessPost: number;
}

function framesAt(fps: number, T: Tuning): Frames {
  const f = (n: number) => framesFor(n, fps);
  return {
    history: f(32), minPrev: f(10), off: f(5), forget: f(2), recent: f(8), drop: f(16), onset: f(T.onsetFrames), rose: f(3), confirm: f(2),
    long: f(9), ring: f(64), ringTail: f(6), beforeFrom: f(2), beforeTo: f(12), restrikeSpan: f(6), excessPre: f(16), excessPost: f(3),
  };
}

/** Stan kandydata w bieżącej ramce: odpadł do końca ramki / już wybrany. */
const PRUNED = 1;
const CHOSEN = 2;
const SETTLE = 0.15;
/** Najwięcej dźwięków wybieranych w ramce, gdy brzmi i ma być uderzonych więcej niż `maxPolyphony` (gęsty akord). */
const POLY_LIMIT = 10;
/**
 * Szereg alikwotów basu bez tonu podstawowego (`bassBelow` w `Tuning`): w strunach basu ton podstawowy jest słaby,
 * a mikrofon telefonu (filtr ~180 Hz) wycina pierwsze alikwoty — bez tego 75–90 % chybionych nut basu nie było
 * w ogóle w widmie (ewaluacja MAESTRO).
 */
function bassSeries(has: (k: number) => boolean, n: number, T: Tuning, exp = true): boolean {
  let all = 0;
  let odd = 0;
  let prime = false;
  for (let k = 2; k <= Math.min(10, n); k++) {
    if (!has(k)) continue;
    all++;
    if (k % 2) {
      odd++;
      if (k === 5 || k === 7) prime = true;
    }
  }
  // bez nut (gra swobodna) — o jeden alikwot i jeden nieparzysty więcej
  const more = exp ? 0 : 1;
  return all >= T.bassPartials + more && odd >= T.bassOdd + more && (prime || T.bassOdd + more === 0);
}

/** k^0,6 — waga alikwotu k w sumie harmonicznych. */
const KPOW = Array.from({ length: 64 }, (_, k) => Math.pow(k, 0.6));

function newTrack(time: number, history: number, onsetAtStart = false): NoteTrack {
  return {
    on: false, onTime: 0, onFrame: 0, peakSal: 0, hits: 0, misses: 0, firstSeen: time, startSal: 0, streakMax: 0,
    onsetAtStart, offTime: -10, offSal: 0, offPending: -1, offByDecay: false, lastSal: 0, history: new Float64Array(history), hPos: 0, evTime: -Infinity,
  };
}

export class PitchDetector {
  readonly sampleRate: number;
  readonly hop: number;
  private a4: number;
  private sensitivity: number;
  private readonly minMidi: number;
  private readonly maxMidi: number;
  private readonly maxPoly: number;
  private readonly debug: boolean;
  private readonly exhaustive: boolean;
  private readonly T: Tuning;
  private readonly ring: Float32Array;
  private writePos = 0;
  private filled = 0;
  private sinceHop = 0;
  private samplesTotal = 0;
  private frameIndex = 0;
  private readonly specs: [Spectrum, Spectrum];
  private readonly onsets: OnsetDetector;
  private readonly clicks: ClickTracker;
  /** Przypuszczalne opóźnienie kliknięć (ostatnie ustawienie) — do niego wraca `reset`. */
  private clickGuess: number;
  /** Log-amplitudy średniego widma z ostatnich ramek — do wykrywania uderzeń konkretnych dźwięków. */
  private readonly logMid: LogRing;
  /** To samo dla długiego okna (lepsza rozdzielczość dla dźwięków poniżej C5). */
  private readonly logLong: LogRing;
  private models: NoteModel[] = [];
  private tracks = new Map<number, NoteTrack>();
  private expected = new Set<number>();
  private strikes = new Set<number>();
  /** Gra swobodna (`setFreePlay`). */
  private freePlay = false;
  /** Od kiedy (zegar detektora) dźwięk jest „do uderzenia” według nut. */
  private strikeSince = new Map<number, number>();
  /** Poniżej tej wysokości (C4) używamy tylko długiego okna — krótkie nie rozdziela tonów podstawowych. */
  private readonly lowSplit = 60;
  private readonly fps: number;
  private readonly F: Frames;
  private readonly mA: Match;
  private readonly mB: Match;
  private readonly mC: Match;
  private longReady = false;
  /** Tony podstawowe oczekiwanych, jeszcze niewybranych dźwięków — chronione przy odejmowaniu. */
  private protect: number[] = [];
  /** Dźwięki widziane w ostatnich ramkach (histereza). */
  private recent = new Set<number>();
  /** „Rodzice”: dźwięki brzmiące i niedawno wyłączone z wygasającą siłą szczytową — ich alikwoty mogą jeszcze brzmieć. */
  private parents: Detected[] = [];
  /** Dźwięki wybrane dotąd w bieżącej ramce. */
  private chosen: Detected[] = [];
  private rejected: { midi: number; why: string }[] = [];
  private prevOnsetDbg = -1;
  /** Wzrost całego widma policzony w tej ramce: [transjent, długie okno (0/1), ponowne uderzenie (0/1), wynik]. */
  private broadCache: number[] = [];
  private scores = new Float64Array(0);
  private dead = new Uint8Array(0);
  /** Czas ostatniej ramki (zegar detektora). */
  private lastTime = 0;
  private riseBuf = new Float64Array(0);
  /** Tryb oszczędny (worker nie nadąża): 1 — długie okno liczone co drugą ramkę. */
  private load = 0;

  constructor(opts: DetectorOptions) {
    this.sampleRate = opts.sampleRate;
    this.a4 = opts.a4 ?? 440;
    this.sensitivity = opts.sensitivity ?? 0.5;
    this.minMidi = opts.minMidi ?? 21;
    this.maxMidi = opts.maxMidi ?? 108;
    this.maxPoly = opts.maxPolyphony ?? 6;
    this.debug = opts.debug ?? false;
    this.exhaustive = opts.exhaustive ?? false;
    this.T = resolveTuning(opts.tuning);
    const sr = this.sampleRate;
    this.hop = pow2Near(sr / 94);
    this.fps = sr / this.hop;
    this.F = framesAt(this.fps, this.T);
    const nMid = pow2Near(sr * 0.085);
    const nLong = nMid * 2;
    // wzrost całego widma (broadRise) czyta prążki do 4 kHz także z długiego okna
    this.specs = [new Spectrum(nMid, sr, 120, 5200, 4000), new Spectrum(nLong, sr, 38, 2600, 4000)];
    this.onsets = new OnsetDetector(sr, this.fps, this.T);
    this.onsets.setSensitivity(this.sensitivity);
    this.clickGuess = opts.clickDelay ?? 0.05;
    this.clicks = new ClickTracker(this.clickGuess);
    // ~0,68 s historii: dźwięk spoza nut może czekać na rozpoznanie dźwięku z nut (strikeWait) i dalej mieć ocenę wzrostu
    this.logMid = new LogRing(this.F.ring, this.specs[0].readBins + 1);
    this.logLong = new LogRing(this.F.ring, this.specs[1].readBins + 1);
    this.ring = new Float32Array(nLong);
    this.mA = this.newMatch();
    this.mB = this.newMatch();
    this.mC = this.newMatch();
    this.models = buildModels(this.a4, this.minMidi, this.maxMidi);
    this.scores = new Float64Array(this.models.length);
    this.dead = new Uint8Array(this.models.length);
  }

  /** Progi reguł, z którymi działa ten detektor (domyślne z nadpisanymi). */
  get tuning(): Readonly<Tuning> {
    return this.T;
  }

  /** Zakres i polifonia (do raportów ewaluacji i diagnostyki). */
  get settings(): { minMidi: number; maxMidi: number; maxPolyphony: number } {
    return { minMidi: this.minMidi, maxMidi: this.maxMidi, maxPolyphony: this.maxPoly };
  }

  private newMatch(): Match {
    return { amps: new Float64Array(MAX_PARTIALS + 1), idx: new Int32Array(MAX_PARTIALS + 1), sal: 0, present: 0, resSnr: 0, n: 0, win: 0 };
  }

  setA4(a4: number): void {
    this.a4 = a4;
    this.models = buildModels(this.a4, this.minMidi, this.maxMidi);
  }

  setSensitivity(s: number): void {
    this.sensitivity = Math.max(0, Math.min(1, s));
    this.onsets.setSensitivity(this.sensitivity);
  }

  /**
   * Oszczędzanie obliczeń, gdy worker nie nadąża z analizą: 0 — pełna, 1 — długie okno (najdroższe FFT) co drugą
   * ramkę; w pozostałych zostają jego piki i historia z poprzedniej. Bas wykrywa się wtedy nieco później, ale wciąż.
   */
  setLoad(level: number): void {
    this.load = level > 0 ? 1 : 0;
  }

  /**
   * Podpowiedź z nut: `midis` — dźwięki, które teraz brzmią albo zaraz zabrzmią (niższe progi),
   * `strikes` — te, które mają być właśnie uderzone (łagodniejsze reguły ponownego uderzenia). `at` — od kiedy
   * (zegar detektora) obowiązuje; domyślnie czas ostatniej ramki — w aplikacji podpowiedź przychodzi przez kolejkę
   * wiadomości workera, więc znacznik czasu z wątku głównego jest dokładniejszy.
   */
  setExpected(midis: Iterable<number>, strikes?: Iterable<number>, at?: number): void {
    this.expected = new Set(midis);
    const next = new Set(strikes ?? this.expected);
    const since = at !== undefined && Number.isFinite(at) ? at : this.lastTime;
    for (const m of next) if (!this.strikes.has(m)) this.strikeSince.set(m, since);
    for (const m of this.strikeSince.keys()) if (!next.has(m)) this.strikeSince.delete(m);
    this.strikes = next;
  }

  /**
   * Gra swobodna — bez nut, ekran wolnej gry. Pik na alikwocie brzmiącego dźwięku liczy się wtedy do wsparcia
   * kandydata: bez nut oktawa albo duodecyma uderzona do brzmiącego dźwięku jest równie prawdopodobna jak jego alikwot,
   * a regułę alikwotu dalej pilnuje `scoreVeto` (własny wzrost). W ćwiczeniu nuty mówią, czego się spodziewać, i to
   * wsparcie tylko dokłada fałszywych dźwięków (ewaluacja MAESTRO: F1 wolnej gry 28,6 → 32,9 %, ćwiczenie bez zmian).
   * Do tego dłuższa skala progu ostrego zegara transjentów (`OnsetDetector.setFreePlay`). Tryb zostaje po `reset`.
   */
  setFreePlay(on: boolean): void {
    this.freePlay = on;
    this.onsets.setFreePlay(on);
  }

  /**
   * Nowy strumień dźwięku (krok kalibracji, ponowne uruchomienie mikrofonu): zapomina wszystko, co usłyszał — widma,
   * szum tła, transjenty, tory dźwięków, kliknięcia i ich pomiary, zegar. Zostają modele, progi, czułość i podpowiedź
   * z nut: dalej działa dokładnie jak świeżo utworzony detektor z tymi ustawieniami (test w detector.test.ts).
   */
  reset(): void {
    this.ring.fill(0);
    this.writePos = 0;
    this.filled = 0;
    this.sinceHop = 0;
    this.samplesTotal = 0;
    this.frameIndex = 0;
    for (const s of this.specs) s.reset();
    this.onsets.reset();
    this.clicks.reset(this.clickGuess);
    this.logMid.reset();
    this.logLong.reset();
    this.tracks.clear();
    this.longReady = false;
    this.protect = [];
    this.recent.clear();
    this.parents = [];
    this.rejected = [];
    this.prevOnsetDbg = -1;
    this.broadCache.length = 0;
    this.lastTime = 0;
    // podpowiedź z nut zostaje, ale zegar zaczyna od zera — jak `setExpected` zaraz po utworzeniu
    this.strikeSince.clear();
    for (const m of this.strikes) this.strikeSince.set(m, 0);
  }

  /**
   * Kliknięcie metronomu zaplanowane na `at` (zegar detektora, s), fala prostokątna `freq`. Mikrofon telefonu słyszy
   * głośnik (iPhone: ok. 36 dB ponad tło w paśmie kliknięcia): jego transjent nie jest uderzeniem klawisza, a alikwoty
   * nie są dźwiękami (1175 Hz to 3. alikwot G4). Przy okazji detektor mierzy opóźnienie głośnik → mikrofon.
   */
  addClick(at: number, freq: number): void {
    this.clicks.add(at, freq);
  }

  /** Przypuszczalne opóźnienie głośnik → mikrofon (s), dopóki detektor nie zmierzy go na kliknięciach. */
  setClickDelay(d: number): void {
    this.clickGuess = d;
    this.clicks.setGuess(d);
  }

  /** Zmierzone opóźnienie kliknięć: mediana i rozrzut (mediana odchyleń) w sekundach; null bez pomiarów. */
  get clickLatency(): { delay: number; count: number; spread: number } | null {
    return this.clicks.latency;
  }

  /** Kliknięcia, których pomiar właśnie się rozstrzygnął (usłyszane albo nie) — każde zwracane raz. */
  takeClicks(): ClickHeard[] {
    return this.clicks.take(this.lastTime);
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
      sal += p.r / KPOW[k];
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
    out.win = spec === this.specs[1] ? 1 : 0;
    return out;
  }

  private scoreOf(model: NoteModel, m: Match, exp: boolean, lowRange: boolean): number {
    if (m.sal <= 0 || m.n === 0) return 0;
    const a = m.amps;
    // Bez tonu podstawowego akceptujemy tylko oczekiwany albo właśnie śledzony niski dźwięk
    // (mikrofony telefonów mocno tłumią bas) i dźwięk, którego ton podstawowy zasłania maska kliknięcia (D6, A6)
    if (a[1] <= 0) {
      const relaxed = (exp && model.midi < this.T.bassRelaxed) || (this.recent.has(model.midi) && model.midi < this.lowSplit);
      const masked = this.specs[m.win].hidden(model.f0) && (a[2] > 0 || a[3] > 0);
      if (!masked && !(relaxed && a[2] > 0 && a[3] > 0) && !((exp || (this.freePlay && this.T.bassFree)) && model.midi < this.T.bassBelow && bassSeries((k) => a[k] > 0 && this.own(model, m, k), m.n, this.T, exp))) return 0;
    }
    if (lowRange && m.present < this.T.lowPresent) return 0;
    return m.sal * (this.T.presentBase + this.T.presentGain * m.present);
  }

  /**
   * Czy alikwot `k` dopasowania basu jest jego własny: po odjęciu wybranych w tej ramce dźwięków zostało co najmniej
   * `bassOwn` amplitudy i nie leży na alikwocie brzmiącego dźwięku (rodzica) — inaczej akord uderzony przed basem
   * (A3, E4, A4, C♯5) układa się w szereg A2.
   */
  private own(model: NoteModel, m: Match, k: number): boolean {
    const p = this.specs[m.win].peaks[m.idx[k]];
    return p.r >= p.a * this.T.bassOwn && !(this.T.bassParents && this.explainedByParent(model.midi, p.f, this.chosen));
  }

  /**
   * Czy ocena w tym widmie na pewno wyjdzie 0 (`scoreOf`: brak tonu podstawowego i brak wyjątku dla basu) — dwa, trzy
   * wyszukiwania pików zamiast pełnego dopasowania; większość modeli w każdej ramce kończy tutaj.
   */
  private surelyZero(model: NoteModel, spec: Spectrum, exp: boolean): boolean {
    let n = model.count;
    while (n > 0 && model.lo[n] > spec.fMax) n--;
    if (n === 0) return true;
    if (spec.bestIn(model.lo[1], model.hi[1]) >= 0) return false;
    if (spec.hidden(model.f0) && n >= 2 && (spec.bestIn(model.lo[2], model.hi[2]) >= 0 || (n >= 3 && spec.bestIn(model.lo[3], model.hi[3]) >= 0))) return false;
    const relaxed = (exp && model.midi < this.T.bassRelaxed) || (this.recent.has(model.midi) && model.midi < this.lowSplit);
    if (relaxed && n >= 3 && spec.bestIn(model.lo[2], model.hi[2]) >= 0 && spec.bestIn(model.lo[3], model.hi[3]) >= 0) return false;
    return !((exp || (this.freePlay && this.T.bassFree)) && model.midi < this.T.bassBelow && bassSeries((k) => spec.bestIn(model.lo[k], model.hi[k]) >= 0, n, this.T, exp));
  }

  /**
   * Najlepsza ocena kandydata z obu widm; `out` dostaje dopasowanie z widma, które wygrało (przy ocenie 0 — nieokreślone).
   */
  private evaluate(model: NoteModel, exp: boolean, out: Match, tmp: Match): number {
    const low = model.midi < this.lowSplit;
    if (low) {
      if (!this.longReady || (!this.exhaustive && this.surelyZero(model, this.specs[1], exp))) return 0;
      this.match(model, this.specs[1], out);
      return this.scoreOf(model, out, exp, true);
    }
    let sMid = 0;
    if (this.exhaustive || !this.surelyZero(model, this.specs[0], exp)) {
      this.match(model, this.specs[0], out);
      sMid = this.scoreOf(model, out, exp, false);
    }
    if (!this.longReady || model.midi > 84 || (!this.exhaustive && this.surelyZero(model, this.specs[1], exp))) return sMid;
    this.match(model, this.specs[1], tmp);
    const sLong = this.scoreOf(model, tmp, exp, false);
    if (sLong > sMid) {
      copyMatch(tmp, out);
      return sLong;
    }
    return sMid;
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
          if (k === 1 || this.sharedBoost(m, k) >= this.T.sharedEvidence) env = Math.min(env, ak * 0.45);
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
   * O ile (log2, średnio) alikwoty k, 2k, … dopasowania `m` (do 5k) wystają ponad średnią geometryczną sąsiednich
   * alikwotów — dźwięk k razy wyższy dodaje się tylko do nich (oktawa: do parzystych). Pojedynczy dźwięk ma obwiednię
   * gładką (mediana ≈ 0), oktawa uderzona razem — ok. +0,9 (MAESTRO, AUC 0,83 dla oktawy przeciw pojedynczemu dźwiękowi).
   */
  private sharedBoost(m: Match, k: number): number {
    const a = m.amps;
    let sum = 0;
    let cnt = 0;
    for (let q = k; q <= Math.min(m.n - 1, 5 * k); q += k) {
      const lo = a[q - 1];
      const hi = a[q + 1];
      if (lo <= 0 && hi <= 0) continue;
      const ref = lo > 0 && hi > 0 ? Math.sqrt(lo * hi) : Math.max(lo, hi);
      sum += a[q] > 0 ? Math.max(-3, Math.min(3, Math.log2(a[q] / ref))) : -3;
      cnt++;
    }
    return cnt ? sum / cnt : 0;
  }

  /**
   * Siła toru jako „rodzica” (zob. `parentHold`): szczytowa, wygasająca od uderzenia i — po wyłączeniu — szybciej;
   * brzmiący nie mniej niż jego bieżąca siła. 0 — tor nie jest rodzicem.
   */
  private parentSal(tr: NoteTrack, time: number): number {
    const T = this.T;
    if (!tr.on && !(time - tr.offTime < T.parentHold)) return 0;
    let s = tr.peakSal * Math.pow(0.5, Math.max(0, time - tr.onTime) / T.parentHalf);
    if (!tr.on) s *= Math.pow(0.5, (time - tr.offTime) / T.parentOffHalf);
    return tr.on ? Math.max(s, tr.lastSal) : s;
  }

  /** Czy pik `f` (Hz) leży na alikwocie rodzica innego niż `midi`, którego nie wybrano w tej ramce (`detected`). */
  private explainedByParent(midi: number, f: number, detected: Detected[]): boolean {
    for (const p of this.parents) {
      const pm = p.model;
      if (pm.midi === midi || detected.some((d) => d.model === pm)) continue;
      for (let k = 1; k <= pm.xcount; k++) {
        if (pm.xlo[k] > f) break;
        if (f <= pm.xhi[k]) return true;
      }
    }
    return false;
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
    const nd = detected.length;
    for (let i = 0; i < nd + this.parents.length; i++) {
      const d = i < nd ? detected[i] : this.parents[i - nd];
      const dm = d.model;
      if (dm.midi === model.midi) continue;
      for (let k = 2; k <= dm.xcount; k++) {
        if (f >= dm.xlo[k] && f <= dm.xhi[k]) {
          // dźwięk z nut na alikwocie wybranego w tej ramce — niski próg tylko z dowodem (`sharedEvidence`), inaczej jak
          // dla dźwięku spoza nut; wobec rodzica (bez widma z tej ramki) zawsze niski
          const evidence = !d.boost || k > 6 || d.boost[k] >= this.T.sharedEvidence;
          // w grze swobodnej (bez nut) oktawa albo duodecyma uderzona razem z wybranym ma ten sam dowód we wzmocnieniu
          // jego alikwotów k, 2k, … — wtedy próg `freeShared` zamiast progu alikwotu
          const shared = this.freePlay && !!d.boost && k <= 6 && d.boost[k] >= this.T.sharedEvidence;
          req = Math.max(req, d.sal * (exp && evidence ? 0.08 : shared ? this.T.freeShared : k <= 8 ? 0.42 : 0.3));
          break;
        }
      }
      // kandydat jako podharmoniczna: jego alikwot kd (z nieharmonicznością struny) trafia w ton podstawowy wykrytego
      const kd = Math.round(dm.f0 / f);
      if (kd >= 2 && kd <= 6 && Math.abs(dm.f0 / partialFreq(f, kd, model.B) - 1) < 0.03) {
        let own = 0;
        if (exp) for (let k = 3; k <= m.n; k++) if (k % kd !== 0 && m.amps[k] > 0) own += m.amps[k] / KPOW[k];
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
    this.broadCache.length = 0;
    this.clicks.prune(time, time - 1.5 - sLong.n / this.sampleRate);
    this.onsets.update(this.ring, this.writePos, time, this.fps, this.clicks);

    const T = this.T;
    const snrMin = T.peakSnr - this.sensitivity * T.peakSnrSens;
    sMid.compute(this.ring, this.writePos);
    sMid.updateFloor(this.fps);
    this.logMid.push(sMid.mag, sMid.noise);
    // słabe piki w oknach pierwszych alikwotów dźwięków do uderzenia (zob. `weakSnr`)
    let weak: number[] | undefined;
    for (const m of this.strikes) {
      const wt = this.tracks.get(m);
      if (m < this.minMidi || m > this.maxMidi || wt?.on || (wt && time - wt.offTime < T.weakAfterOff)) continue;
      const md = this.models[m - this.minMidi];
      for (let k = 1; k <= Math.min(md.count, m < T.bassBelow ? Math.max(T.weakPartials, T.bassWeak) : T.weakPartials); k++) (weak ??= []).push(md.lo[k], md.hi[k]);
    }
    const snrWeak = snrMin * T.weakSnr;
    sMid.findPeaks(snrMin, this.clicks.bands(time - sMid.n / this.sampleRate, time, sMid.fMax), weak, snrWeak);
    const longWas = this.longReady;
    this.longReady = this.filled >= sLong.n;
    if (this.longReady && longWas && this.load > 0 && (this.frameIndex & 1) === 1) {
      // tryb oszczędny: piki z poprzedniej ramki (bez odejmowania z tamtej), historia powtarza jej widmo
      sLong.resetResidual();
      this.logLong.push(sLong.mag, sLong.noise);
    } else if (this.longReady) {
      sLong.compute(this.ring, this.writePos);
      sLong.updateFloor(this.fps);
      this.logLong.push(sLong.mag, sLong.noise);
      sLong.findPeaks(snrMin, this.clicks.bands(time - sLong.n / this.sampleRate, time, sLong.fMax), weak, snrWeak);
    } else sLong.peaks = [];

    this.recent.clear();
    this.parents = [];
    for (const [midi, tr] of this.tracks) {
      if (tr.on || tr.misses < this.F.recent) this.recent.add(midi);
      const ps = this.parentSal(tr, time);
      if (ps > 0) this.parents.push({ model: this.models[midi - this.minMidi], sal: ps, support: 3, supportMax: 3 });
    }
    this.protect = [];
    for (const m of this.expected) if (m >= this.minMidi && m <= this.maxMidi) this.protect.push(this.models[m - this.minMidi].f0);

    const detected: Detected[] = [];
    this.chosen = detected;
    let firstSal = 0;
    const snrNeeded = T.resSnr - this.sensitivity * T.resSnrSens;
    const scores = this.scores;
    // Odejmowanie wybranych dźwięków tylko zmniejsza piki, więc ocena modelu w kolejnych iteracjach nie rośnie: model
    // z oceną 0 albo poniżej progu względem pierwszego dźwięku odpada do końca ramki (wynik taki sam jak bez przycinania
    // — `exhaustive`). Progi `resSnr` i `harmonicGuard` nie są monotoniczne (zwycięskie okno może się zmienić).
    const dead = this.dead;
    dead.fill(0);
    // budżet wyboru: zwykle `maxPolyphony`, a gdy brzmi i ma być uderzonych więcej — tyle (najwyżej POLY_LIMIT): świeży
    // atak dostaje miejsce obok wybrzmiewających głosów, a zwykłe ramki nie płacą za dodatkowe iteracje
    let sounding = 0;
    for (const tr of this.tracks.values()) if (tr.on) sounding++;
    for (const m of this.strikes) if (!this.tracks.get(m)?.on) sounding++;
    const budget = Math.max(this.maxPoly, Math.min(POLY_LIMIT, sounding));
    for (let iter = 0; iter < budget; iter++) {
      let bestI = -1;
      let bestScore = 0;
      scores.fill(0);
      for (let mi = 0; mi < this.models.length; mi++) {
        if (dead[mi] === CHOSEN || (dead[mi] && !this.exhaustive)) continue;
        const model = this.models[mi];
        const exp = this.expected.has(model.midi);
        const raw = this.evaluate(model, exp, this.mA, this.mB);
        if (raw <= 0 || (iter > 0 && raw < firstSal * (exp ? T.relFirstExp : T.relFirst))) {
          dead[mi] = PRUNED;
          continue;
        }
        if (this.mA.resSnr < (exp ? snrNeeded * T.resSnrExp : snrNeeded)) continue;
        if (raw < this.harmonicGuard(model, detected, exp, this.mA)) continue;
        scores[mi] = raw;
        const s = exp ? raw * T.expBonus : raw;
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
      dead[bestI] = CHOSEN;
      this.evaluate(best, this.expected.has(best.midi), this.mA, this.mB);
      // support: alikwoty w widmie, których nie tłumaczy rodzic niewybrany w tej ramce (wybranych już odjęto) — G4
      // tuż po wyłączeniu C3 ma w widmie 3., 6. i 9. alikwot C3, nie własne; w wolnej grze każdy (zob. `setFreePlay`)
      let support = 0;
      const supportMax = Math.min(3, this.mA.n);
      for (let k = 1; k <= supportMax; k++) {
        const i = this.mA.idx[k];
        if (this.mA.amps[k] > 0 && (this.freePlay || !this.explainedByParent(best.midi, this.specs[this.mA.win].peaks[i].f, detected))) support++;
      }
      const boost = [0, 0, 0, 0, 0, 0, 0];
      for (let k = 2; k <= 6; k++) boost[k] = this.sharedBoost(this.mA, k);
      detected.push({ model: best, sal: bestRaw, support, supportMax, boost });
      this.protect = [];
      for (const m of this.expected) {
        if (m >= this.minMidi && m <= this.maxMidi && !detected.some((d) => d.model.midi === m)) this.protect.push(this.models[m - this.minMidi].f0);
      }
      for (const spec of this.specs) {
        if (!spec.peaks.length) continue;
        this.subtract(best, spec, this.match(best, spec, this.mC));
      }
    }

    this.track(time, detected, events);
    if (this.debug) this.explainMissing(detected, snrNeeded);

    const active: number[] = [];
    for (const [midi, tr] of this.tracks) if (tr.on || tr.offPending >= 0) active.push(midi);
    active.sort((a, b) => a - b);
    const frame: DetectorFrame = { time, active, levelDb, events, pitch: this.finePitch(detected) };
    if (this.debug) {
      frame.detected = detected.map((d) => d.model.midi);
      frame.detectedSal = detected.map((d) => Math.round(d.sal * 1e5) / 1e5);
      frame.rejected = this.rejected;
      if (this.onsets.any !== this.prevOnsetDbg) frame.onset = this.onsets.any;
      this.prevOnsetDbg = this.onsets.any;
    }
    return frame;
  }

  /**
   * Diagnostyka: dlaczego dźwięk do uderzenia nie został wybrany w widmie tej ramki — ocena na pełnych pikach (bez
   * odejmowania): `sel:f0` brak tonu podstawowego, `sel:present` za mało pierwszych alikwotów, `sel:snr` za słaby,
   * `sel:inne` — przegrał w wyborze (odejmowanie, strażnik harmonicznych, próg względem pierwszego, budżet).
   */
  private explainMissing(detected: Detected[], snrNeeded: number): void {
    for (const m of this.strikes) {
      if (m < this.minMidi || m > this.maxMidi || detected.some((d) => d.model.midi === m)) continue;
      for (const s of this.specs) s.resetResidual();
      const model = this.models[m - this.minMidi];
      const raw = this.evaluate(model, true, this.mA, this.mB);
      let why = 'sel:inne';
      if (raw <= 0) {
        const spec = this.specs[m < this.lowSplit ? 1 : 0];
        const mm = this.match(model, spec, this.mC);
        why = mm.n === 0 ? 'sel:pasmo' : mm.amps[1] <= 0 ? 'sel:f0' : mm.present < this.T.lowPresent ? 'sel:present' : 'sel:zero';
      } else if (this.mA.resSnr < snrNeeded * this.T.resSnrExp) why = 'sel:snr';
      this.rejected.push({ midi: m, why });
    }
  }

  private track(time: number, detected: Detected[], events: DetectorEvent[]): void {
    const find = (midi: number) => {
      for (const d of detected) if (d.model.midi === midi) return d;
      return null;
    };
    this.rejected = [];
    const reject = (midi: number, why: string) => {
      if (this.debug) this.rejected.push({ midi, why });
    };
    const F = this.F;
    const H = F.history;
    for (const d of detected) if (!this.tracks.has(d.model.midi)) this.tracks.set(d.model.midi, newTrack(time, H));
    for (const [midi, tr] of this.tracks) {
      const sal = find(midi)?.sal ?? 0;
      // czuły zegar dla dźwięku, który według nut ma być teraz uderzony, a nie brzmi; ponowne uderzenie brzmiącego
      // dźwięku i powrót trzymanego ocenia ostry zegar — dudnienia wybrzmiewającego akordu i wahania szumu pod
      // wybrzmiałą nutą wyzwalają detektor pasmowy, a dźwięk „do uderzenia”, który wciąż brzmi (np. powtórzona nuta
      // w trybie czekania), nie może się zaliczyć sam
      const sensitive = this.strikes.has(midi) && !tr.on;
      const clock = this.onsets.last(sensitive);
      const recentOnset = clock >= 0 && time - clock < 0.14;
      tr.history[tr.hPos] = sal;
      tr.hPos = (tr.hPos + 1) % H;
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
        if (tr.hits <= F.onset && clock >= 0 && clock >= tr.firstSeen - windowAge - this.T.onsetLead) tr.onsetAtStart = true;
      } else {
        tr.misses++;
        if (tr.misses >= F.forget) tr.hits = 0;
      }

      if (tr.offPending >= 0 && !tr.on && time - tr.offPending >= 0.08) {
        this.emit(events, tr, 'off', midi, tr.offPending);
        tr.offPending = -1;
      }
      if (!tr.on) {
        if (sal <= 0) {
          if (tr.misses > F.drop && time - tr.offTime > 0.5 && tr.offPending < 0) this.tracks.delete(midi);
          continue;
        }
        // transjent tego dźwięku: gdy po uderzeniu przyszedł jeszcze inny (kliknięcie metronomu, druga ręka), niski
        // dźwięk, widoczny dopiero w długim oknie, dostawałby czas i ocenę wzrostu od tamtego
        const picked = this.pickOnset(midi, tr, time, windowAge, sensitive);
        const onset = picked?.t ?? clock;
        const rose = tr.hits >= F.rose && tr.streakMax >= tr.startSal * 1.6;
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
          ok = tr.hits >= F.confirm && ((tr.onsetAtStart && time - onset >= settle) || (tr.hits >= F.long && rose));
          // struna ma kilka alikwotów; pojedynczy pik (szelest, gwizd, głos w wysokim rejestrze) to nie klawisz — chyba
          // że w paśmie widma jest tylko jeden (najwyższe dźwięki: alikwoty powyżej 5,2 kHz)
          const d = find(midi);
          if (ok && (!d || d.support < Math.min(2, d.supportMax))) {
            ok = false;
            reject(midi, 'jeden alikwot');
          }
          const veto = ok ? this.scoreVeto(midi, sal, time, onset) : null;
          if (veto) {
            ok = false;
            reject(midi, veto);
          }
        }
        const newStrike = onset > tr.onTime + 0.08;
        if (
          tr.offPending >= 0 &&
          !tr.offByDecay &&
          sal >= tr.offSal * 0.5 &&
          (exp || tr.hits >= F.confirm) &&
          !(newStrike && recentOnset && sal > tr.offSal * 1.8 && this.ownRise(midi, time, onset, true, held) > 0.4)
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
          ok = this.ownRise(midi, time, onset, recent, held || (!exp && !recent)) > (recent ? (held ? 0.75 : this.T.riseAgain) : this.T.riseNew * f) && (!recent || newStrike);
          if (!ok) reject(midi, recent ? 'wzrost (niedawny)' : 'wzrost');
          // wybrzmiała nuta trzymana albo spoza nut wraca tylko z siłą uderzenia — tuż nad szumem jej alikwoty falują
          // i każdy transjent (kliknięcie, inny klawisz) mógłby ją „uderzyć” ponownie
          if (ok && recent && tr.offByDecay && (held || !exp) && sal < tr.peakSal * 0.25) {
            ok = false;
            reject(midi, 'wybrzmiała');
          }
          // powrót dźwięku, który jest alikwotem świeżo uderzonego basu, wymaga własnej, dużej siły
          if (ok && recent) {
            const low = this.lowerStrike(midi, time, detected, onset);
            if (low > 0 && sal < low * 0.5) {
              ok = false;
              reject(midi, 'alikwot basu');
            }
          }
        }
        if (ok) {
          const at = picked?.fits && picked.t > tr.onTime + 0.05 ? picked.t : this.onsetTimeFor(tr, windowAge, time, onset);
          // wyłączenie poprzedniego brzmienia najpóźniej w chwili nowego uderzenia
          if (tr.offPending >= 0) this.emit(events, tr, 'off', midi, Math.min(tr.offPending, at));
          tr.offPending = -1;
          tr.on = true;
          tr.onFrame = this.frameIndex;
          tr.peakSal = sal;
          tr.onTime = this.emit(events, tr, 'on', midi, at, this.velocity(sal), time - tr.offTime < 1.5 ? 'again' : 'new');
        }
      } else {
        if (sal > 0) reject(midi, 'już brzmi');
        if (sal > tr.peakSal) tr.peakSal = sal;
        const decayed = sal > 0 && sal < tr.peakSal * 0.08;
        if (tr.misses >= F.off || decayed) {
          tr.on = false;
          tr.hits = 0;
          tr.offTime = time;
          tr.offByDecay = decayed;
          tr.offSal = decayed ? sal : tr.lastSal;
          tr.offPending = time;
        } else {
          const restrikeAt =
            sal > 0 && sal >= tr.peakSal * (exp ? this.T.restrikePeakExp : this.T.restrikePeak) ? this.restruckAt(tr, midi, sal, time, detected, held, windowAge) : -1;
          if (restrikeAt >= 0) {
            // ponowne uderzenie tego samego klawisza: poprzednie brzmienie kończy się w chwili uderzenia
            this.emit(events, tr, 'off', midi, restrikeAt);
            tr.onFrame = this.frameIndex;
            tr.peakSal = sal;
            tr.onTime = this.emit(events, tr, 'on', midi, restrikeAt, this.velocity(sal), 'restrike');
          }
        }
      }
    }
    this.maskedExpected(time, detected, events);
  }

  /**
   * Dźwięk spoza nut w chwili, gdy według nut uderzany jest inny. Niski dźwięk widać w długim oknie później niż jego
   * alikwoty w średnim, więc najpierw czekamy, aż detektor go rozpozna. Potem dźwięk spoza nut musi mieć własną siłę:
   * alikwot albo oktawa niżej brzmiącego dźwięku z nut — co najmniej jego siłę, inny dźwięk — część siły świeżo
   * uderzonego (pomiary: Roland FP-10 przez mikrofon iPhone'a — 7. alikwot E3 tak silny jak ton podstawowy).
   * `onset` — transjent ocenianego dźwięku. Zwraca powód odrzucenia albo null. Bez nut (wolna gra, pauza w ćwiczeniu)
   * działa tylko reguła alikwotu — wobec każdego rodzica.
   */
  private scoreVeto(midi: number, sal: number, time: number, onset: number): string | null {
    const free = this.freePlay || (!this.expected.size && !this.strikes.size);
    // alikwot rodzica — dźwięku brzmiącego albo przed chwilą wyłączonego (jego alikwoty jeszcze brzmią): bez własnego
    // świeżego wzrostu to jego alikwot, nie klawisz. W ćwiczeniu — rodzice z nut, a wzrost liczy się tylko przy
    // wybrzmiewającym rodzicu (zła oktawa); w wolnej grze wystarcza własny wzrost (oktawa uderzona razem z rodzicem)
    for (const [e, tr] of this.tracks) {
      if (e === midi || (!free && !this.expected.has(e) && !this.strikes.has(e))) continue;
      const ps = this.parentSal(tr, time);
      if (ps <= 0 || sal >= ps * this.T.partialRel || !this.isPartialOf(midi, e)) continue;
      const rises = this.noteRise(midi, time, onset) > this.T.riseNew;
      const own = free ? rises : rises && this.noteRise(e, time, onset) < this.T.riseNew * 0.5;
      if (!own) return free ? 'alikwot brzmiącego' : 'alikwot dźwięku z nut';
    }
    if (free) return null;
    const since = onset >= 0 ? time - onset : Infinity;
    let fresh = 0;
    let waiting = false;
    for (const e of new Set([...this.expected, ...this.strikes])) {
      if (e === midi || e < this.minMidi || e > this.maxMidi) continue;
      const tr = this.tracks.get(e);
      if (!tr?.on) {
        if (this.strikes.has(e) && since < this.T.strikeWait) waiting = true;
        continue;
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
   * Ponowne uderzenie brzmiącego dźwięku przy jednym z ostatnich transjentów — zwraca czas uderzenia albo −1. Ostry
   * zegar; dla dźwięku „do uderzenia” także czuły (detektor pasmowy), ale z mocniejszym dowodem, bo dudnienia
   * wybrzmiewającego akordu też go wyzwalają. Odstęp liczony od poprzedniego uderzenia (nie od decyzji o nim), siła —
   * względem minimum sprzed transjentu (późniejsze ramki obejmują już atak). Ostry atak (skok alikwotów w widmie
   * ≈21 ms) wystarcza przy sile, która nie maleje: szybkie repetycje i legato nie zdążą zrobić dołka w oknie 85 ms.
   * `windowAge` — długość okna analizy dźwięku: tyle po poprzednim uderzeniu siła jeszcze narasta.
   */
  private restruckAt(tr: NoteTrack, midi: number, sal: number, time: number, detected: Detected[], held: boolean, windowAge: number): number {
    const T = this.T;
    const strike = this.strikes.has(midi);
    const marks = this.onsets.marks;
    const H = this.F.history;
    // ramki, w których okno analizy wypełnia się jeszcze poprzednim uderzeniem, nie są „poziomem sprzed” nowego (ani
    // podstawą wzrostu) — wtedy rozstrzyga tylko ostry atak, i tylko dla dźwięku do uderzenia według nut
    const settled = Math.floor((time - tr.onTime - windowAge) * this.fps);
    for (let i = marks.length - 1; i >= 0; i--) {
      const o = marks[i];
      if (time - o.t >= T.restrikeRecent) break;
      const sensitive = !o.strict;
      if (sensitive && !strike) continue;
      if (o.t - tr.onTime < (strike ? T.restrikeAgeStrike : T.restrikeAge)) break;
      // skok tłumaczy świeżo uderzony niższy dźwięk, którego alikwotem jest ten dźwięk
      if (this.lowerStrike(midi, time, detected, o.t) > sal * 2) continue;
      if (o.t < tr.onTime + windowAge) {
        if (strike && this.sharpAttack(midi, o)) return o.t;
        continue;
      }
      // dołek: najmniejsza siła od ≈0,1 s przed transjentem do poprzedniej ramki — w oknie 85 ms dołek po puszczeniu
      // klawisza pojawia się często dopiero po transjencie
      const since = Math.round((time - o.t) * this.fps);
      let dip = Infinity;
      for (let j = 1; j <= Math.min(H - 1, since + this.F.minPrev, settled); j++) dip = Math.min(dip, tr.history[(tr.hPos - 1 - j + H * 2) % H]);
      if (!Number.isFinite(dip)) continue;
      const rise = this.ownRise(midi, time, o.t, true, held, settled);
      // transjent w oknie kliknięcia metronomu — każdą ścieżką tylko z nadwyżką ponad wybrzmiewanie: kliknięcie podbija
      // na chwilę alikwoty brzmiącego dźwięku, także tego, który nuty każą właśnie powtórzyć (bez trendu — bez zmian)
      if (o.click && this.decayExcess(midi, time, o.t, tr) < T.restrikeExcess) continue;
      if (sal >= dip * (strike ? T.restrikeSharpSalStrike : T.restrikeSharpSal) && rise > (strike ? T.restrikeSharpRiseStrike : T.restrikeSharpRise) && this.sharpAttack(midi, o)) {
        // niższe progi dźwięku do uderzenia — tylko z nadwyżką ponad trend wybrzmiewania: cudzy transjent (inny
        // klawisz, kliknięcie metronomu) podbija alikwoty brzmiącego dźwięku na chwilę, nie ponad jego zanik
        const full = sal >= dip * T.restrikeSharpSal && rise > T.restrikeSharpRise;
        if (!strike || full || !(this.decayExcess(midi, time, o.t, tr) < T.restrikeExcess)) return o.t;
      }
      // transjent tylko z detektora pasmowego: dudnienia brzmiących dźwięków też go wyzwalają — bez ostrego ataku nie
      if (sensitive) continue;
      if (sal >= dip * (held ? T.restrikeSalStrong : T.restrikeSal) && rise > (held ? T.restrikeRiseStrong : T.restrikeRise)) return o.t;
    }
    return -1;
  }

  /**
   * Nadwyżka siły alikwotów dźwięku `midi` ponad trend jego wybrzmiewania sprzed transjentu `onset` (ln, mediana
   * alikwotów): trend liniowy w log-amplitudach średniego widma z ramek, których okno nie obejmuje ani transjentu, ani
   * poprzedniego uderzenia; nadwyżka — średnia z ostatnich ramek. Ponowne uderzenie podnosi alikwoty ponad zanik.
   * Pomija alikwoty spoza 150 Hz – 4,9 kHz, alikwoty dźwięków uderzonych razem z transjentem (≤ 35 ms) i pasma kliknięć
   * metronomu brzmiących przy nim — one rosną same. NaN, gdy trendu nie ma z czego policzyć (dźwięk za młody, transjent
   * za świeży).
   */
  private decayExcess(midi: number, time: number, onset: number, tr: NoteTrack): number {
    const model = this.models[midi - this.minMidi];
    const ring = this.logMid;
    const spec = this.specs[0];
    const F = this.F;
    const wFrames = Math.ceil((spec.n / this.sampleRate) * this.fps);
    const since = Math.round((time - onset) * this.fps);
    const age = Math.round((onset - tr.onTime) * this.fps);
    const preFrom = since + 1;
    const preTo = Math.min(ring.length - 1, since + age - wFrames - 2, since + F.excessPre);
    const postTo = Math.min(F.excessPost - 1, since - 1);
    if (preTo - preFrom < 3 || postTo < 0) return NaN;
    const others: number[] = [];
    for (const [m, t] of this.tracks) {
      if (m === midi || !t.on || Math.abs(t.onTime - onset) > 0.035) continue;
      const om = this.models[m - this.minMidi];
      for (let k = 1; k <= 12; k++) others.push(partialFreq(om.f0, k, om.B));
    }
    const clickBands = this.clicks.bands(onset - 0.03, time, 4900) ?? [];
    // najszybszy zanik, jaki uznajemy za wybrzmiewanie (ln na ramkę przy REF_FPS ≈ 8,7 dB na 11,6 ms)
    const steepest = -0.1 * (REF_FPS / this.fps);
    const excess: number[] = [];
    for (let k = 1; k <= model.xcount && excess.length < 6; k++) {
      const f = partialFreq(model.f0, k, model.B);
      if (f < 150) continue;
      if (f > 4900) break;
      if (others.some((g) => Math.abs(f / g - 1) < 0.03)) continue;
      let inClick = false;
      for (let j = 0; j + 1 < clickBands.length && !inClick; j += 2) inClick = f >= clickBands[j] && f <= clickBands[j + 1];
      if (inClick) continue;
      const c = Math.round(f / spec.binHz);
      if (c < 2 || c + 1 >= ring.bins) continue;
      const at = (i: number) => {
        const a = ring.at(i);
        return Math.max(a[c - 1], a[c], a[c + 1]);
      };
      // regresja log-amplitudy względem czasu (x = −i: starsze ramki mają większe i)
      let n = 0;
      let sx = 0;
      let sy = 0;
      let sxx = 0;
      let sxy = 0;
      for (let i = preFrom; i <= preTo; i++) {
        const y = at(i);
        n++;
        sx -= i;
        sy += y;
        sxx += i * i;
        sxy -= i * y;
      }
      const slope = Math.max(steepest, Math.min(0, (n * sxy - sx * sy) / (n * sxx - sx * sx)));
      const icpt = (sy - slope * sx) / n;
      let e = 0;
      for (let i = 0; i <= postTo; i++) e += at(i) - (icpt - slope * i);
      excess.push(e / (postTo + 1));
    }
    if (!excess.length) return NaN;
    excess.sort((a, b) => a - b);
    return excess[(excess.length - 1) >> 1];
  }

  /**
   * Ostry atak dźwięku `midi` przy transjencie `o`: w widmie transjentów skoczyły co najmniej 2 z 3 pierwszych alikwotów
   * w paśmie 150 Hz – 4,9 kHz (albo jedyny, gdy wyżej nie ma żadnego). Inny dźwięk podbija zwykle jeden z nich.
   */
  private sharpAttack(midi: number, o: OnsetMark): boolean {
    const model = this.models[midi - this.minMidi];
    let jumped = 0;
    let usable = 0;
    for (let k = 1; k <= model.xcount && usable < 3; k++) {
      const f = partialFreq(model.f0, k, model.B);
      if (f < 150) continue;
      if (f > 4900) break;
      const j = this.onsets.jump(o, f);
      if (Number.isNaN(j)) continue;
      usable++;
      if (j > this.T.restrikeJump) jumped++;
    }
    return usable > 0 && jumped >= Math.min(2, usable);
  }

  /**
   * Oczekiwany dźwięk, którego alikwoty pokrywają się z alikwotami brzmiącego akordu (np. G4 nad C–E–G),
   * bywa „wyjaśniony” przez inne dźwięki i nie wygrywa w wyborze. Wtedy rozstrzyga własny skok energii
   * jego alikwotów przy świeżym transjencie — chyba że tłumaczy go świeżo uderzony niższy dźwięk.
   */
  private maskedExpected(time: number, detected: Detected[], events: DetectorEvent[]): void {
    const marks = this.onsets.marks;
    for (const m of this.strikes) {
      const model = this.models[m - this.minMidi];
      if (!model) continue;
      const tr = this.tracks.get(m);
      // czuły zegar tylko dla dźwięku, który teraz nie brzmi (jak w track)
      const sensitive = !tr || !tr.on;
      // ostatni transjent, a gdy był nim klik metronomu — także ten tuż przed nim (klik nie zasłania uderzenia)
      let i = marks.length - 1;
      while (i >= 0 && !(sensitive ? marks[i].any : marks[i].strict)) i--;
      for (let tries = 0; i >= 0 && tries < 2; tries++) {
        const o = marks[i];
        if (this.tryMasked(m, model, tr, time, detected, events, o.t) || !o.click) break;
        i--;
        while (i >= 0 && !(sensitive ? marks[i].any : marks[i].strict)) i--;
      }
    }
  }

  private tryMasked(m: number, model: NoteModel, tr: NoteTrack | undefined, time: number, detected: Detected[], events: DetectorEvent[], onset: number): boolean {
    const since = time - onset;
    if (onset < 0 || since < this.T.maskedFrom || since > this.T.maskedTo) return false;
    if (tr && (tr.on || tr.offPending >= 0) && (this.frameIndex - tr.onFrame) / this.fps < 0.3) return false;
    if (tr && tr.on && onset <= tr.onTime + 0.08) return false;
    if (tr && !tr.on && tr.offPending < 0 && onset <= tr.onTime + 0.08) return false;
    const restrike = !!tr && (tr.on || time - tr.offTime < 1.5);
    if (this.ownRise(m, time, onset, restrike) < this.T.maskedRise) return false;
    // ton podstawowy musi być w widmie (choćby „cudzy”)
    const spec = this.specs[m < this.lowSplit && this.longReady ? 1 : 0];
    const lo = model.lo[1];
    const hi = model.hi[1];
    if (!spec.peaks.some((p) => p.f >= lo && p.f <= hi)) return false;
    // skok tłumaczy świeżo uderzony niższy dźwięk, którego alikwotem jest ten dźwięk
    if (this.lowerStrike(m, time, detected, onset) > 0) return false;
    const t = tr ?? newTrack(time, this.F.history, true);
    if (!tr) this.tracks.set(m, t);
    if (t.on || t.offPending >= 0) this.emit(events, t, 'off', m, Math.min(t.offPending >= 0 ? t.offPending : time, onset));
    t.on = true;
    t.offPending = -1;
    t.onFrame = this.frameIndex;
    t.peakSal = Math.max(t.lastSal, 1e-4);
    t.onTime = this.emit(events, t, 'on', m, onset, 0.5, 'masked');
    return true;
  }

  /**
   * Zdarzenie dźwięku z toru `tr`. Czasy zdarzeń jednego dźwięku nie maleją (włączenie ma czas transjentu, często
   * wcześniejszy niż ramka, w której zapada decyzja) — zwraca czas zdarzenia.
   */
  private emit(events: DetectorEvent[], tr: NoteTrack, type: 'on' | 'off', midi: number, time: number, velocity = 0, why?: DetectorEvent['why']): number {
    const t = Math.max(time, tr.evTime);
    tr.evTime = t;
    events.push(why ? { type, midi, time: t, velocity, why } : { type, midi, time: t, velocity });
    return t;
  }

  private velocity(sal: number): number {
    const db = 20 * Math.log10(sal + 1e-9);
    return Math.max(0.05, Math.min(1, (db + 60) / 50));
  }

  /** Czas uderzenia: transjent `onset`, jeśli poprzedza pierwsze pojawienie się dźwięku. */
  private onsetTimeFor(tr: NoteTrack, windowAge: number, time: number, onset: number): number {
    if (onset > tr.onTime + 0.05 && time - onset < windowAge + SETTLE + 0.05) return onset;
    const t0 = tr.firstSeen;
    if (onset >= 0 && onset <= t0 + 0.02 && t0 - onset < windowAge + 0.03) return onset;
    return t0 - windowAge * 0.35;
  }

  /**
   * Czy skok energii w alikwotach dźwięku `m` przy transjencie `onset` tłumaczy świeżo uderzony niższy dźwięk, którego
   * `m` jest harmoniczną (oktawa, duodecyma…)? Zwraca siłę tego niższego dźwięku albo 0.
   */
  private lowerStrike(m: number, time: number, detected: Detected[], onset: number): number {
    const model = this.models[m - this.minMidi];
    if (!model) return 0;
    let sal = 0;
    for (const d of detected) {
      const dm = d.model;
      if (dm.midi >= m) continue;
      const k = Math.round(model.f0 / dm.f0);
      if (k < 2 || k > 8 || Math.abs(model.f0 / partialFreq(dm.f0, k, dm.B) - 1) > 0.03) continue;
      const tr = this.tracks.get(dm.midi);
      const struckNow = tr && tr.on && tr.onTime >= onset - 0.03;
      if (struckNow || this.noteRise(dm.midi, time, onset) > 0.5) sal = Math.max(sal, d.sal);
    }
    return sal;
  }

  /**
   * Transjent, przy którym uderzono dźwięk `midi`. Zwykle ostatni, ale gdy po uderzeniu przyszedł jeszcze inny
   * (kliknięcie metronomu, druga ręka), niski dźwięk, widoczny dopiero w długim oknie, dostawałby czas i ocenę wzrostu
   * od tamtego. Wybieramy najpóźniejszy transjent, w chwili którego alikwoty dźwięku nie przebyły jeszcze połowy
   * swojego wzrostu; `fits` — przebyły ją zaraz po nim (w 0,6 długości okna). Null — żaden nie pasuje. `sensitive` —
   * czuły zegar (z detektorem pasmowym).
   */
  private pickOnset(midi: number, tr: NoteTrack, time: number, windowAge: number, sensitive: boolean): { t: number; fits: boolean } | null {
    // dźwięk, który według nut jest teraz uderzany, bywa rozpoznany później (dolna nuta oktawy) — szukamy dalej wstecz,
    // ale nie przed chwilą, w której stał się „do uderzenia” (inaczej przejąłby uderzenie niższej nuty, której jest alikwotem)
    const since = this.strikeSince.get(midi);
    const from = Math.min(tr.firstSeen - windowAge - this.T.onsetLead, since !== undefined ? Math.max(time - 0.45, since - 0.1) : Infinity);
    const marks = this.onsets.marks;
    const long = midi < 72 && this.longReady;
    const soon = (0.6 * (long ? this.specs[1].n : this.specs[0].n)) / this.sampleRate;
    for (let i = marks.length - 1; i >= 0; i--) {
      const o = marks[i];
      if (!(sensitive ? o.any : o.strict) || o.t < from) continue;
      const t = o.t;
      const full = this.noteRise(midi, time, t);
      if (full <= 0.2) continue;
      // wzrost do 10 ms po transjencie (rozrzut czasu transjentu względem uderzenia)
      if (this.noteRise(midi, time, t, false, 0.01) >= full * 0.5) continue;
      return { t, fits: this.noteRise(midi, time, t, false, soon) >= full * 0.5 };
    }
    return null;
  }

  /**
   * Wzrost alikwotów dźwięku przy transjencie `onset`; z `guard` (nowy dźwięk spoza nut albo trzymany według nut) i przy
   * kliknięciu metronomu — ponad wzrost całego widma: kliknięcie, stuk czy szelest podnoszą wszystkie prążki naraz.
   * Ponownych uderzeń brzmiącego dźwięku (powtórzenia) tak nie liczymy: po dołku jego alikwoty rosną niewiele więcej
   * niż szum młoteczka.
   */
  private ownRise(midi: number, time: number, onset: number, restrike = false, guard = false, maxBack = Infinity): number {
    const rise = this.noteRise(midi, time, onset, restrike, Infinity, maxBack);
    if (rise <= 0 || !(guard || this.onsets.isClick(onset))) return rise;
    return rise - this.broadRise(time, onset, !restrike && midi < 72 && this.longReady, restrike);
  }

  /**
   * Wzrost całego widma przy transjencie: 25. percentyl wzrostu prążków 150–4000 Hz (co drugi prążek), liczony tak
   * samo jak w `noteRise`. Uderzony dźwięk podnosi tylko swoje alikwoty i ich otoczenie, szerokopasmowy trzask — wszystko.
   */
  private broadRise(time: number, onset: number, long: boolean, restrike: boolean): number {
    if (onset < 0) return 0;
    const c = this.broadCache;
    for (let i = 0; i < c.length; i += 4) if (c[i] === onset && c[i + 1] === +long && c[i + 2] === +restrike) return c[i + 3];
    const spec = long ? this.specs[1] : this.specs[0];
    const ring = long ? this.logLong : this.logMid;
    const n = ring.length;
    const since = Math.round((time - onset) * this.fps);
    let res = 0;
    if (since >= 0 && since <= n - this.F.ringTail) {
      const k1 = Math.min(ring.bins - 1, Math.round(4000 / spec.binHz));
      const k0 = Math.round(150 / spec.binHz);
      const cnt = k1 >= k0 ? Math.floor((k1 - k0) / 2) + 1 : 0;
      if (this.riseBuf.length < cnt) this.riseBuf = new Float64Array(cnt);
      const rises = this.riseBuf.subarray(0, cnt);
      for (let b = k0, j = 0; b <= k1; b += 2, j++) rises[j] = this.binRise(ring, b, since, restrike, 0);
      rises.sort();
      res = Math.max(0, cnt ? rises[cnt >> 2] : 0);
    }
    c.push(onset, +long, +restrike, res);
    return res;
  }

  /**
   * Dowód uderzenia właśnie tego klawisza przy transjencie `onset`: o ile (ln) poziom w pasmach trzech pierwszych
   * alikwotów po transjencie przewyższa maksimum sprzed niego. Dudnienia brzmiących dźwięków mieszczą się w swojej
   * obwiedni, nowe uderzenie ją przekracza. Mediana, bo inna nuta podbija najwyżej jeden z tych alikwotów. `span` — ile
   * sekund po transjencie brać pod uwagę; `maxBack` — ponowne uderzenie: najstarsza ramka, z której wolno brać dołek.
   */
  private noteRise(midi: number, time: number, onset: number, restrike = false, span = Infinity, maxBack = Infinity): number {
    const model = this.models[midi - this.minMidi];
    if (!model || onset < 0) return 0;
    // ponowne uderzenie: krótsze okno lepiej widzi przerwę; nowy dźwięk: dłuższe lepiej oddziela sąsiednie półtony
    const long = !restrike && midi < 72 && this.longReady;
    const spec = long ? this.specs[1] : this.specs[0];
    const ring = long ? this.logLong : this.logMid;
    const n = ring.length;
    const since = Math.round((time - onset) * this.fps);
    if (since < 0 || since > n - this.F.ringTail) return 0;
    const first = Number.isFinite(span) ? Math.max(0, since - Math.round(span * this.fps)) : 0;
    // mediana z najwyżej trzech wartości (przy dwóch — mniejsza)
    let r0 = 0;
    let r1 = 0;
    let r2 = 0;
    let cnt = 0;
    for (let k = 1; k <= 3; k++) {
      const f = partialFreq(model.f0, k, model.B);
      if (f > spec.fMax) break;
      const c = Math.round(f / spec.binHz);
      if (c < 3 || c >= ring.bins - 2) continue;
      let best = 0;
      for (let b = c - 1; b <= c + 1; b++) best = Math.max(best, this.binRise(ring, b, since, restrike, first, maxBack));
      if (cnt === 0) r0 = best;
      else if (cnt === 1) r1 = best;
      else r2 = best;
      cnt++;
    }
    if (cnt === 0) return 0;
    if (cnt === 1) return r0;
    if (cnt === 2) return Math.min(r0, r1);
    return Math.max(Math.min(r0, r1), Math.min(Math.max(r0, r1), r2));
  }

  /**
   * Wzrost log-amplitudy prążka `b` przy transjencie sprzed `since` ramek (zob. noteRise); `first` — najnowsza ramka „po”,
   * `maxBack` — najstarsza ramka dołka ponownego uderzenia.
   */
  private binRise(ring: LogRing, b: number, since: number, restrike: boolean, first: number, maxBack = Infinity): number {
    const n = ring.length;
    if (restrike) {
      // ponowne uderzenie: obecny poziom (średnia 3 ramek) ponad najniższą 3-ramkową średnią wokół
      // transjentu — dołek po puszczeniu klawisza bywa rozmyty i wypada już po transjencie
      const last = Math.min(n - 3, since + this.F.restrikeSpan, maxBack - 2);
      let minAvg = Infinity;
      for (let i = 0; i <= last; i++) minAvg = Math.min(minAvg, (ring.at(i)[b] + ring.at(i + 1)[b] + ring.at(i + 2)[b]) / 3);
      return (ring.at(0)[b] + ring.at(1)[b] + ring.at(2)[b]) / 3 - minAvg;
    }
    // nowy dźwięk: ponad maksimum sprzed transjentu
    let after = -Infinity;
    for (let i = Math.min(first, since); i <= since; i++) after = Math.max(after, ring.at(i)[b]);
    let before = -Infinity;
    for (let i = since + this.F.beforeFrom; i <= Math.min(n - 1, since + this.F.beforeTo); i++) before = Math.max(before, ring.at(i)[b]);
    return after - before;
  }

  private finePitch(detected: Detected[]) {
    if (!detected.length) return null;
    const top = detected.reduce((a, b) => (b.sal > a.sal ? b : a));
    const model = top.model;
    const spec = this.specs[model.midi < this.lowSplit ? 1 : 0];
    spec.resetResidual();
    const mt = this.match(model, spec, this.mA);
    let wsum = 0;
    let csum = 0;
    for (let k = 1; k <= Math.min(mt.n, 4); k++) {
      const i = mt.idx[k];
      if (i < 0) continue;
      const p = spec.peaks[i];
      const cents = 1200 * Math.log2(p.f / partialFreq(model.f0, k, model.B));
      wsum += p.a;
      csum += cents * p.a;
    }
    if (wsum <= 0) return null;
    const cents = csum / wsum;
    return { midi: model.midi, cents, freq: model.f0 * Math.pow(2, cents / 1200) };
  }
}

function copyMatch(src: Match, dst: Match): void {
  dst.amps.set(src.amps);
  dst.idx.set(src.idx);
  dst.sal = src.sal;
  dst.present = src.present;
  dst.resSnr = src.resSnr;
  dst.n = src.n;
  dst.win = src.win;
}

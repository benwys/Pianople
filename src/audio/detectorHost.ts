/**
 * Detektor po stronie workera: zegar paczek dźwięku, kompensacja opóźnienia głośnik → mikrofon, nagranie
 * diagnostyczne, przerzedzanie ramek, pomiar spóźnienia analizy i odporność na błędy. Czysta klasa bez `self` —
 * worker tylko przekazuje jej wiadomości, a odtwarzanie nagrań (tests/helpers/diagReplay.ts) i testy używają jej
 * wprost, więc offline działa ten sam kod co w aplikacji.
 */
import { latencyFromClicks, type LatencyEstimate } from './calibration';
import { DiagRecorder, type DiagInit } from './diag';
import { PitchDetector, resolveTuning, tuningHash, type DetectorEvent, type DetectorFrame, type DetectorOptions, type Tuning } from './PitchDetector';
import type { FromWorker, ToWorker } from './protocol';

export interface HostOptions {
  /** Ramki z diagnostyką detektora (odtwarzanie offline). */
  debug?: boolean;
  /** Każda ramka detektora (przed przerzedzeniem) z czasem i zdarzeniami w zegarze AudioContext. */
  onFrame?: (t: number, f: DetectorFrame, events: DetectorEvent[]) => void;
  /**
   * Zegar ścienny (ms, jak `performance.now`) do pomiaru spóźnienia analizy; bez niego worker nie mierzy spóźnienia
   * i nie przechodzi sam w tryb oszczędny (odtwarzanie offline odtwarza tryb z nagrania).
   */
  now?: () => number;
  /**
   * false — czasy zdarzeń przesuwa zawsze ustawiona kompensacja, nie zmierzona (wierne odtworzenie nagrań sprzed
   * stosowania pomiaru w workerze).
   */
  followLatency?: boolean;
  /** Dodatkowe ustawienia detektora (ewaluacja offline, np. inna polifonia); aplikacja ich nie podaje. */
  detector?: Partial<DetectorOptions>;
}

/** Ile ostatnich kliknięć metronomu bierze pomiar opóźnienia (ten sam w workerze i w ustawieniach). */
const CLICKS_KEPT = 12;
/** Jak szybko kompensacja może dojść do zmierzonego opóźnienia (s na sekundę dźwięku): czasy zdarzeń nie skaczą. */
const LATENCY_RATE = 0.04;
/** Ramki bez zdarzeń wysyłamy co tyle sekund (podgląd poziomu i aktywnych klawiszy). */
const FRAME_EVERY = 0.03;
/** Spóźnienie analizy (ms), od którego długie okno liczy się co drugą ramkę, i od którego zaległość się porzuca. */
const LAG_CHEAP = 250;
const LAG_DROP = 1500;
/** Powtarzające się błędy analizy: tyle w ciągu 10 s — worker prosi o uruchomienie od nowa. */
const MAX_ERRORS = 5;

export class DetectorHost {
  private det: PitchDetector | null = null;
  private sampleRate = 48000;
  /** Czas pierwszej próbki strumienia detektora (zegar AudioContext); null — do ustalenia z najbliższej paczki. */
  private base: number | null = null;
  private consumed = 0;
  private lastPost = -Infinity;
  private a4 = 440;
  private sensitivity = 0.5;
  /** Ustawiona kompensacja opóźnienia (s) — dopóki pomiar kliknięć nie jest pewny. */
  private latency = 0.04;
  /** Kompensacja stosowana do czasów zdarzeń (s): idzie do zmierzonej z ograniczoną szybkością. */
  private applied = 0.04;
  private estimate: LatencyEstimate | null = null;
  private clickDelays: (number | null)[] = [];
  private tuning: Partial<Tuning> = {};
  private expected: number[] = [];
  private strikes: number[] = [];
  /**
   * Podpowiedzi z nut czekające na swoją chwilę w zegarze detektora: wątek główny wysyła podpowiedź dla bieżącego czasu
   * nut, a dźwięk zagrany w tej chwili dociera do analizy dopiero po opóźnieniu głośnik → mikrofon.
   */
  private hints: { at: number; midis: number[]; strikes: number[] }[] = [];
  private rec: DiagRecorder | null = null;
  private level = 0;
  private freePlay = false;
  /** Najmniejsza różnica zegar ścienny − zegar dźwięku (ms): punkt odniesienia spóźnienia. */
  private minOffset = Infinity;
  private lastAudioTime = -Infinity;
  private lagMs = 0;
  /** Porzucanie zaległości: paczki są pomijane, aż analiza dogoni napływ dźwięku. */
  private dropping = false;
  private procMs = 0;
  private procAudio = 0;
  private lastStats = -Infinity;
  private errors: number[] = [];
  private readonly post: (m: FromWorker, transfer?: Transferable[]) => void;
  private readonly opts: HostOptions;

  constructor(post: (m: FromWorker, transfer?: Transferable[]) => void, opts: HostOptions = {}) {
    this.post = post;
    this.opts = opts;
  }

  /** Detektor bieżącego strumienia (testy, odtwarzanie). */
  get detector(): PitchDetector | null {
    return this.det;
  }

  /** Kompensacja opóźnienia stosowana teraz do czasów zdarzeń (s). */
  get appliedLatency(): number {
    return this.applied;
  }

  /** Tryb oszczędny wymuszony z zewnątrz (odtwarzanie nagrania: tak, jak był na żywo). */
  setLoad(level: number): void {
    this.level = level;
    this.det?.setLoad(level);
  }

  handle(msg: ToWorker): void {
    try {
      this.dispatch(msg);
    } catch (err) {
      this.post({ type: 'error', message: String(err) });
    }
  }

  private dispatch(msg: ToWorker): void {
    switch (msg.type) {
      case 'init': {
        this.sampleRate = msg.sampleRate;
        this.latency = msg.latency;
        this.applied = msg.latency;
        this.a4 = msg.a4;
        this.sensitivity = msg.sensitivity;
        this.tuning = this.validTuning(msg.tuning);
        this.freePlay = msg.freePlay ?? false;
        this.expected = [];
        this.strikes = [];
        // nowy strumień (może z innym wyjściem dźwięku): pomiar opóźnienia i spóźnienia od nowa
        this.clickDelays = [];
        this.estimate = null;
        this.minOffset = Infinity;
        this.lastAudioTime = -Infinity;
        this.dropping = false;
        this.level = 0;
        // ponowne uruchomienie mikrofonu w trakcie nagrania: nagrywamy dalej z nowym detektorem; inna częstotliwość
        // próbkowania nie zmieści się w jednym pliku WAV — wtedy nagranie się kończy
        if (this.rec && this.rec.sampleRate !== this.sampleRate) this.finishDiag();
        this.fresh();
        this.rec?.reset(this.init(), 'init');
        this.post({ type: 'ready' });
        this.post({ type: 'latency', estimate: null, applied: this.applied });
        break;
      }
      case 'audio':
        this.audio(msg.samples, msg.time);
        break;
      case 'expected': {
        // podpowiedź w tempie stosowana od razu obniżałaby progi nuty „do uderzenia” o całe opóźnienie mikrofonu za wcześnie
        const at = msg.at !== undefined && this.base !== null ? msg.at + this.applied - this.base : undefined;
        const last = this.hints[this.hints.length - 1];
        if (msg.timed && at !== undefined && this.det && (last || at > this.consumed / this.sampleRate)) this.hints.push({ at: Math.max(at, last?.at ?? at), midis: msg.midis, strikes: msg.strikes });
        else {
          this.hints = [];
          this.applyHint(msg.midis, msg.strikes, at);
        }
        break;
      }
      case 'config': {
        if (msg.a4 !== undefined) {
          this.a4 = msg.a4;
          this.det?.setA4(msg.a4);
        }
        if (msg.sensitivity !== undefined) {
          this.sensitivity = msg.sensitivity;
          this.det?.setSensitivity(msg.sensitivity);
        }
        if (msg.latency !== undefined) {
          this.latency = msg.latency;
          if (!this.estimate || this.opts.followLatency === false) {
            this.applied = msg.latency;
            this.det?.setClickDelay(msg.latency);
          }
        }
        if (msg.a4 !== undefined || msg.sensitivity !== undefined || msg.latency !== undefined) {
          this.rec?.config({ a4: msg.a4, sensitivity: msg.sensitivity, latency: msg.latency });
        }
        if (msg.freePlay !== undefined && msg.freePlay !== this.freePlay) {
          this.freePlay = msg.freePlay;
          this.det?.setFreePlay(msg.freePlay);
          this.rec?.config({ freePlay: msg.freePlay });
        }
        if (msg.tuning !== undefined) {
          const t = this.validTuning(msg.tuning);
          if (tuningHash(resolveTuning(t)) !== tuningHash(resolveTuning(this.tuning))) {
            this.tuning = t;
            if (this.det) this.restart();
          }
        }
        break;
      }
      case 'reset':
        if (this.det) this.restart();
        break;
      case 'click':
        // przed pierwszą paczką próbek zegar detektora nie jest jeszcze związany z zegarem AudioContext
        if (this.det && this.base !== null) this.det.addClick(msg.when - this.base, msg.freq);
        break;
      case 'diag-start':
        this.finishDiag();
        if (!this.det) break;
        this.fresh();
        this.rec = new DiagRecorder(this.sampleRate, msg.maxSeconds, this.init(), { midis: this.expected, strikes: this.strikes });
        if (this.level) this.rec.config({ load: this.level });
        break;
      case 'diag-stop':
        if (this.rec) this.finishDiag();
        else this.post({ type: 'diag', capture: this.emptyMeta(), samples: new Int16Array(0) });
        break;
    }
  }

  /** Paczka próbek z wejścia; `time` — czas pierwszej próbki w zegarze AudioContext. */
  audio(samples: Float32Array, time: number): void {
    const det = this.det;
    if (!det) return;
    try {
      if (this.opts.now && this.overloaded(time, samples.length)) return;
      const t0 = this.opts.now?.() ?? 0;
      const sr = this.sampleRate;
      const expectedBase = time - this.consumed / sr;
      // pierwsza paczka albo utracone próbki → ponowna synchronizacja zegara
      if (this.base === null || Math.abs(expectedBase - this.base) > 0.05) this.base = expectedBase;
      const base = this.base;
      if (this.rec && !this.rec.push(samples, base)) this.finishDiag();
      // paczka dzielona w chwilach oczekujących podpowiedzi
      let frames: DetectorFrame[] = [];
      let from = 0;
      // pozycje podpowiedzi względem początku paczki (`consumed` rośnie w trakcie jej dzielenia)
      const first = this.consumed;
      while (this.hints.length) {
        const h = this.hints[0];
        const at = Math.max(from, Math.ceil(h.at * sr) - first);
        if (at >= samples.length) break;
        if (at > from) frames = frames.concat(det.process(samples.subarray(from, at)));
        this.consumed += at - from;
        from = at;
        this.hints.shift();
        this.applyHint(h.midis, h.strikes, h.at, samples.length - at);
      }
      if (from < samples.length) frames = frames.concat(det.process(from ? samples.subarray(from) : samples));
      this.consumed += samples.length - from;
      for (const c of det.takeClicks()) this.onClick(c.at + base, c.delay);
      const hop = det.hop / sr;
      for (const f of frames) {
        this.follow(hop);
        const shift = base - this.applied;
        const t = f.time + shift;
        const events = f.events.map((e) => ({ ...e, time: e.time + shift }));
        this.rec?.frame(t, events, f.levelDb);
        this.opts.onFrame?.(t, f, events);
        // ramki bez zdarzeń co ~30 ms; zegar, który się cofnął (nowy kontekst audio, nowy strumień), też wysyła
        if (!f.events.length && t - this.lastPost < FRAME_EVERY && t >= this.lastPost) continue;
        this.lastPost = t;
        this.post({ type: 'frame', time: t, active: f.active, levelDb: f.levelDb, events, pitch: f.pitch });
      }
      if (this.opts.now) this.account(time, samples.length, this.opts.now() - t0);
    } catch (err) {
      this.failed(err);
    }
  }

  /** Kompensacja idzie do zmierzonego opóźnienia najwyżej `LATENCY_RATE` s na sekundę dźwięku. */
  private follow(hop: number): void {
    const target = this.estimate && this.opts.followLatency !== false ? this.estimate.latencyMs / 1000 : this.latency;
    if (this.applied === target) return;
    const step = LATENCY_RATE * hop;
    this.applied = Math.abs(target - this.applied) <= step ? target : this.applied + Math.sign(target - this.applied) * step;
  }

  private onClick(when: number, delay: number | null): void {
    this.clickDelays.push(delay);
    if (this.clickDelays.length > CLICKS_KEPT) this.clickDelays.shift();
    const est = latencyFromClicks(this.clickDelays);
    this.estimate = est;
    // detektor szuka kliknięć tam, gdzie je zmierzono — także po nowym detektorze (`fresh`)
    if (est) this.det?.setClickDelay(est.latencyMs / 1000);
    // najpierw pomiar: słuchacze kliknięcia w wątku głównym czytają już nowy
    this.post({ type: 'latency', estimate: est, applied: this.applied });
    this.post({ type: 'click', when, delay });
  }

  /**
   * Spóźnienie analizy: o ile bardziej niż najlepsza paczka ta przychodzi po czasie (zegar ścienny względem zegara
   * dźwięku). Punkt odniesienia rośnie powoli (0,5 ms/s), żeby dryf zegarów nie udawał spóźnienia. Przy dużym
   * spóźnieniu długie okno liczy się co drugą ramkę, a przy bardzo dużym zaległość się porzuca (true — pominąć paczkę).
   */
  private overloaded(time: number, n: number): boolean {
    const wall = this.opts.now!();
    if (time < this.lastAudioTime) this.minOffset = Infinity;
    if (Number.isFinite(this.lastAudioTime) && time > this.lastAudioTime) this.minOffset += (time - this.lastAudioTime) * 0.5;
    this.lastAudioTime = time;
    const offset = wall - time * 1000;
    this.minOffset = Math.min(this.minOffset, offset);
    this.lagMs = offset - this.minOffset;
    if (this.dropping) {
      if (this.lagMs > 100) return true;
      // dogoniliśmy: strumień od nowa (luka w dźwięku), nagranie ma tu restart detektora
      this.dropping = false;
      this.restart();
    } else if (this.lagMs > LAG_DROP) {
      this.dropping = true;
      this.post({ type: 'error', message: `analiza spóźniona o ${Math.round(this.lagMs)} ms — pomijam zaległe ${n} próbek i kolejne` });
      return true;
    }
    const level = this.lagMs > LAG_CHEAP ? 1 : this.lagMs < LAG_CHEAP / 3 ? 0 : this.level;
    if (level !== this.level) {
      this.setLoad(level);
      this.rec?.config({ load: level });
    }
    return false;
  }

  private account(time: number, n: number, ms: number): void {
    this.procMs += ms;
    this.procAudio += n / this.sampleRate;
    if (time - this.lastStats < 1) return;
    const loadPct = this.procAudio > 0 ? (this.procMs / (this.procAudio * 1000)) * 100 : 0;
    this.lastStats = time;
    this.procMs = 0;
    this.procAudio = 0;
    this.post({ type: 'stats', lagMs: Math.round(this.lagMs), loadPct: Math.round(loadPct), level: this.level });
    if (this.base !== null) this.rec?.stats(time - this.applied, this.lagMs, loadPct);
  }

  /** Błąd analizy jednej paczki: zgłoszenie i nowy detektor; seria błędów — prośba o nowy worker. */
  private failed(err: unknown): void {
    const now = this.opts.now?.() ?? Date.now();
    this.errors = this.errors.filter((t) => now - t < 10000);
    this.errors.push(now);
    const fatal = this.errors.length >= MAX_ERRORS;
    this.post({ type: 'error', message: `analiza: ${String(err)}`, ...(fatal ? { fatal } : {}) });
    try {
      this.restart();
    } catch {
      this.det = null;
    }
  }

  private validTuning(t: Partial<Tuning> | undefined): Partial<Tuning> {
    if (!t) return {};
    try {
      resolveTuning(t);
      return { ...t };
    } catch (err) {
      this.post({ type: 'error', message: `progi: ${String(err)} — zostają domyślne` });
      return {};
    }
  }

  private init(): DiagInit {
    const init: DiagInit = { a4: this.a4, sensitivity: this.sensitivity, latency: this.latency };
    if (Object.keys(this.tuning).length) init.tuning = { ...this.tuning };
    init.tuningHash = tuningHash(resolveTuning(this.tuning));
    if (this.freePlay) init.freePlay = true;
    return init;
  }

  /** Podpowiedź z nut dla detektora; `ahead` — ile próbek już nagranej paczki leży za jej chwilą. */
  private applyHint(midis: number[], strikes: number[], at?: number, ahead = 0): void {
    this.expected = midis;
    this.strikes = strikes;
    this.det?.setExpected(midis, strikes, at);
    this.rec?.expected(midis, strikes, ahead);
  }

  private fresh(): void {
    // nowy detektor ma nowy zegar: oczekujące podpowiedzi obowiązują od razu (najnowsza)
    const last = this.hints[this.hints.length - 1];
    if (last) {
      this.expected = last.midis;
      this.strikes = last.strikes;
    }
    this.hints = [];
    // zanim detektor zmierzy kliknięcia, szuka ich tam, gdzie wskazuje stosowana kompensacja
    const det = new PitchDetector({
      ...this.opts.detector,
      sampleRate: this.sampleRate,
      a4: this.a4,
      sensitivity: this.sensitivity,
      clickDelay: this.estimate ? this.estimate.latencyMs / 1000 : this.applied,
      tuning: this.tuning,
      debug: this.opts.debug,
    });
    det.setLoad(this.level);
    det.setFreePlay(this.freePlay);
    det.setExpected(this.expected, this.strikes);
    this.det = det;
    this.base = null;
    this.consumed = 0;
    this.lastPost = -Infinity;
  }

  /** Nowy detektor w tym samym strumieniu; nagranie zaznacza restart i bieżącą podpowiedź. */
  private restart(): void {
    this.fresh();
    if (this.rec) {
      this.rec.reset(this.init(), 'reset');
      this.rec.expected(this.expected, this.strikes);
    }
  }

  private finishDiag(): void {
    if (!this.rec) return;
    const { meta, samples } = this.rec.finish();
    this.rec = null;
    this.post({ type: 'diag', capture: meta, samples }, [samples.buffer]);
  }

  private emptyMeta() {
    return new DiagRecorder(this.sampleRate, 1, this.init(), { midis: this.expected, strikes: this.strikes }).finish().meta;
  }
}

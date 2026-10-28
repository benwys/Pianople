import workletUrl from './mic-processor.js?url';
import type { LatencyEstimate } from './calibration';
import type { DiagCapture, DiagMark } from './diag';
import type { Tuning } from './PitchDetector';
import { PianoSynth } from './Synth';
import type { FrameMessage, FromWorker, ToWorker } from './protocol';

/** `paused` — mikrofon był włączony, ale system przerwał dźwięk (inna aplikacja, blokada ekranu); wraca po dotknięciu. */
export type MicState = 'off' | 'starting' | 'on' | 'paused' | 'denied' | 'error' | 'unsupported' | 'insecure';

export type DiagState = 'off' | 'recording' | 'ready';

export interface AnalysisConfig {
  a4: number;
  sensitivity: number;
  latencyMs: number;
  /** Progi detektora różne od domyślnych (strojenie na nagraniach; zwykle puste). */
  tuning?: Partial<Tuning>;
}

/** Spóźnienie analizy i obciążenie workera (co ~1 s). */
export interface DetectorStats {
  lagMs: number;
  loadPct: number;
  /** 1 — tryb oszczędny (długie okno co drugą ramkę). */
  level: number;
}

type Listener = (f: FrameMessage) => void;
type StateListener = () => void;
/** Pomiar kliknięcia metronomu: zaplanowany czas (zegar AudioContext) i opóźnienie głośnik → mikrofon (s) albo null. */
export interface ClickHeard {
  when: number;
  delay: number | null;
}

const Ctx: typeof AudioContext | undefined =
  typeof window !== 'undefined' ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext : undefined;

/** Wpisy dziennika stanu zapamiętywane zawsze (ostatnie 200), nie tylko podczas nagrania diagnostycznego. */
const HEALTH = new Set(['mic', 'ctx', 'track', 'vis', 'page', 'device', 'stall', 'recover', 'error', 'lag']);
/** Bez ramek z workera tak długo (przy widocznej stronie i działającym kontekście) = strumień stanął. */
const STALL_MS = 2500;
const RESUME_TIMEOUT_MS = 1500;
const MAX_MARKS = 30000;
/** Tak długo wyciszona ścieżka mikrofonu (iOS po połączeniu, Siri, zmianie trasy) = jedna próba odzyskania. */
const MUTED_MS = 5000;
/** Tyle ponownych uruchomień workera w minucie — potem błąd zamiast pętli. */
const MAX_WORKER_RESTARTS = 3;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const round = (t: number) => Math.round(t * 10000) / 10000;

/** Kontekst audio, syntezator, wejście mikrofonu i worker detektora. */
class AudioEngine {
  ctx: AudioContext | null = null;
  synth: PianoSynth | null = null;
  micState: MicState = 'off';
  /** Tryb pokazowy: detektor słucha syntezatora zamiast mikrofonu. */
  loopback = false;
  errorText = '';
  lastFrame: FrameMessage | null = null;
  diagState: DiagState = 'off';
  /** Początek nagrania diagnostycznego (zegar AudioContext). */
  diagStartedAt = 0;
  diagMaxSeconds = 120;
  /** Nagranie zaczęte automatycznie przy ćwiczeniu (src/ui/autoDiag.ts) — wysyła się samo. */
  diagAuto = false;
  /** Dziennik stanu mikrofonu i kontekstu (ostatnie wpisy). */
  readonly health: DiagMark[] = [];
  private worker: Worker | null = null;
  private stream: MediaStream | null = null;
  private source: AudioNode | null = null;
  private capture: AudioNode | null = null;
  private sink: GainNode | null = null;
  private listeners = new Set<Listener>();
  private stateListeners = new Set<StateListener>();
  private clickListeners = new Set<(c: ClickHeard) => void>();
  /** Pewny pomiar opóźnienia z kliknięć (liczy go worker — ten sam stosuje do czasów zdarzeń). */
  private latencyEstimate: LatencyEstimate | null = null;
  /** Kompensacja, którą worker stosuje teraz (s). */
  appliedLatency = 0;
  /** Ostatnie statystyki workera. */
  stats: DetectorStats | null = null;
  private lastLagMark = 0;
  /** Ostatnia podpowiedź z nut — wraca do nowego workera. */
  private expectedMsg: Extract<ToWorker, { type: 'expected' }> | null = null;
  /** Numer uruchomienia mikrofonu: `stopMic` albo nowe uruchomienie w trakcie `await` unieważnia poprzednie. */
  private session = 0;
  private workerRestarts: number[] = [];
  /** Od kiedy ścieżka mikrofonu jest wyciszona (performance.now) i czy była już próba odzyskania. */
  private mutedSince: number | null = null;
  private mutedRecovered = false;
  private clockListeners = new Set<(delta: number) => void>();
  /** Czas porzuconego kontekstu — nowy zaczyna od zera, słuchacze dostają różnicę. */
  private droppedAt: number | null = null;
  private lastExpected = '';
  /** Gra swobodna — zostaje dla kolejnych workerów. */
  private freePlay = false;
  private config: AnalysisConfig = { a4: 440, sensitivity: 0.5, latencyMs: 40 };
  private lastFrameWall = 0;
  /** Od tej chwili liczymy brak ramek (podłączenie, powrót na stronę, wznowienie kontekstu). */
  private stallBase = 0;
  private watchdog = 0;
  private recovering: Promise<void> | null = null;
  private recoveries: number[] = [];
  private gestureArmed = false;
  private globalsBound = false;
  private diagMarks: DiagMark[] | null = null;
  private diagContext: Record<string, unknown> = {};
  private diagWaiters: ((c: DiagCapture | null) => void)[] = [];
  private pendingCapture: DiagCapture | null = null;
  /** Odpowiedź workera na „Przerwij” — do wyrzucenia. */
  private discardNext = false;

  get supported(): boolean {
    return !!Ctx;
  }

  async ensure(): Promise<AudioContext> {
    if (!Ctx) throw new Error('Brak Web Audio API');
    if (this.ctx?.state === 'closed') this.dropContext();
    if (!this.ctx) this.createContext();
    const ctx = this.ctx!;
    if (ctx.state !== 'running') await this.resume(ctx);
    return ctx;
  }

  private createContext(): void {
    const ctx = new Ctx!({ latencyHint: 'interactive' });
    this.ctx = ctx;
    this.synth = new PianoSynth(ctx);
    this.synth.setA4(this.config.a4);
    this.synth.listener = (e) => {
      if (this.diagMarks) this.mark('synth', e);
      // detektor wie o kliknięciach metronomu: nie bierze ich za uderzenia i mierzy, kiedy mikrofon je słyszy
      if (e.kind === 'click') this.post({ type: 'click', when: Number(e.when), freq: Number(e.freq) });
    };
    ctx.onstatechange = () => this.onCtxState(ctx);
    this.mark('ctx', { state: ctx.state, created: true, sampleRate: ctx.sampleRate });
    this.bindGlobals();
    if (this.droppedAt !== null) {
      // zegar nowego kontekstu zaczyna od zera: ćwiczenia i nagranie przesuwają swoje czasy o skok
      const delta = ctx.currentTime - this.droppedAt;
      this.droppedAt = null;
      this.diagStartedAt += delta;
      this.mark('ctx', { clockShift: round(delta) });
      for (const l of this.clockListeners) l(delta);
    }
  }

  /** Skok zegara po utworzeniu nowego kontekstu audio (przesunięcie w sekundach). */
  onClock(l: (delta: number) => void): () => void {
    this.clockListeners.add(l);
    return () => this.clockListeners.delete(l);
  }

  private dropContext(): void {
    const ctx = this.ctx;
    if (ctx) this.droppedAt = ctx.currentTime;
    this.ctx = null;
    this.synth = null;
    if (ctx) {
      ctx.onstatechange = null;
      if (ctx.state !== 'closed') void ctx.close().catch(() => undefined);
    }
  }

  /** `resume()` w Safari potrafi czekać bez końca, gdy dźwięk przejęła inna aplikacja — nie czekamy dłużej niż chwilę. */
  private async resume(ctx: AudioContext): Promise<boolean> {
    if (ctx.state === 'running') return true;
    const ok = await Promise.race([
      ctx.resume().then(
        () => true,
        () => false,
      ),
      sleep(RESUME_TIMEOUT_MS).then(() => false),
    ]);
    // stan zmienia się w trakcie czekania — TypeScript zawęziłby go po pierwszym sprawdzeniu
    const state = ctx.state as AudioContextState;
    if (!ok || state !== 'running') this.mark('ctx', { state, resumeFailed: true });
    return state === 'running';
  }

  now(): number {
    return this.ctx ? this.ctx.currentTime : performance.now() / 1000;
  }

  onFrame(l: Listener): () => void {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  }

  onState(l: StateListener): () => void {
    this.stateListeners.add(l);
    return () => this.stateListeners.delete(l);
  }

  /** Każde kliknięcie metronomu, którego pomiar się rozstrzygnął (prawdziwy mikrofon). */
  onClickHeard(l: (c: ClickHeard) => void): () => void {
    this.clickListeners.add(l);
    return () => this.clickListeners.delete(l);
  }

  /**
   * Opóźnienie głośnik → mikrofon zmierzone na ostatnich kliknięciach metronomu albo null (za mało, niespójne).
   * Liczy je worker (`latencyFromClicks` na ostatnich 12 kliknięciach) i od razu stosuje do czasów zdarzeń.
   */
  get measuredLatency(): LatencyEstimate | null {
    // tryb pokazowy: detektor słucha syntezatora bez głośnika — to nie jest opóźnienie mikrofonu
    return this.loopback ? null : this.latencyEstimate;
  }

  private onClick(c: ClickHeard): void {
    if (this.loopback) return;
    this.mark('heard', { when: round(c.when), delay: c.delay === null ? null : round(c.delay) });
    for (const l of this.clickListeners) l(c);
  }

  private onStats(st: DetectorStats): void {
    const prev = this.stats;
    this.stats = st;
    const wall = performance.now();
    if (st.level !== (prev?.level ?? 0) || (st.lagMs >= 300 && wall - this.lastLagMark > 10000)) {
      this.lastLagMark = wall;
      this.mark('lag', { ...st });
    }
  }

  private notify(): void {
    for (const l of this.stateListeners) l();
  }

  private setState(s: MicState, err = ''): void {
    if (s !== this.micState || err !== this.errorText) this.mark('mic', { state: s, ...(err ? { error: err } : {}) });
    this.micState = s;
    this.errorText = err;
    this.notify();
  }

  /** Wpis do dziennika: stan mikrofonu zawsze (ostatnie 200), reszta tylko podczas nagrania diagnostycznego. */
  mark(kind: string, data?: Record<string, unknown>): void {
    if (!HEALTH.has(kind) && !this.diagMarks) return;
    const m: DiagMark = { t: round(this.now()), wall: Date.now(), kind, ...(data ? { data } : {}) };
    if (HEALTH.has(kind)) {
      this.health.push(m);
      if (this.health.length > 200) this.health.shift();
    }
    if (this.diagMarks && this.diagMarks.length < MAX_MARKS) this.diagMarks.push(m);
  }

  configure(c: Partial<AnalysisConfig>): void {
    this.config = { ...this.config, ...c };
    this.synth?.setA4(this.config.a4);
    this.post({ type: 'config', a4: this.config.a4, sensitivity: this.config.sensitivity, latency: this.config.latencyMs / 1000, tuning: this.config.tuning ?? {} });
  }

  /**
   * Podpowiedź z nut; znacznik czasu (zegar AudioContext) mówi workerowi, od kiedy obowiązuje. `timed` — dotyczy chwili
   * z nut (tryb w tempie): worker zastosuje ją, gdy dotrze dźwięk zagrany w tej chwili.
   */
  setExpected(midis: number[], strikes: number[] = midis, timed = false): void {
    const key = midis.slice().sort((a, b) => a - b).join(',') + '|' + strikes.slice().sort((a, b) => a - b).join(',');
    if (key === this.lastExpected) return;
    this.lastExpected = key;
    this.expectedMsg = { type: 'expected', midis, strikes, ...(this.ctx ? { at: this.ctx.currentTime } : {}), ...(timed ? { timed } : {}) };
    this.post(this.expectedMsg);
  }

  /** Gra swobodna, bez nut (ekran wolnej gry): detektor nie odbiera wsparcia dźwiękom na alikwotach brzmiących. */
  setFreePlay(on: boolean): void {
    if (on === this.freePlay) return;
    this.freePlay = on;
    this.post({ type: 'config', freePlay: on });
  }

  /** Nowy strumień dla detektora (np. kolejny krok kalibracji): zapomina, co usłyszał; ustawienia zostają. */
  resetDetector(): void {
    this.post({ type: 'reset' });
  }

  private post(m: ToWorker, transfer: Transferable[] = []): void {
    this.worker?.postMessage(m, transfer);
  }

  async startMic(config?: Partial<AnalysisConfig>): Promise<void> {
    if (config) this.config = { ...this.config, ...config };
    this.synth?.setA4(this.config.a4);
    if (this.micState === 'paused') return this.recover('start');
    if ((this.micState === 'on' || this.micState === 'starting') && !this.loopback) return;
    if (!window.isSecureContext) return this.setState('insecure', 'Mikrofon wymaga HTTPS albo localhost.');
    if (!navigator.mediaDevices?.getUserMedia || !Ctx) return this.setState('unsupported', 'Ta przeglądarka nie udostępnia mikrofonu.');
    const session = ++this.session;
    this.setState('starting');
    let stream: MediaStream | null = null;
    try {
      const ctx = await this.ensure();
      if (session !== this.session) return;
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
      // `stopMic` (albo nowe uruchomienie) w trakcie pytania o zgodę: ten strumień nie jest już potrzebny
      if (session !== this.session) {
        stopTracks(stream);
        return;
      }
      this.detach();
      this.stream = stream;
      this.loopback = false;
      this.watchTrack(stream);
      this.source = ctx.createMediaStreamSource(stream);
      if (!(await this.attach(this.source, session))) return;
      this.setState(ctx.state === 'running' ? 'on' : 'paused');
      if (ctx.state !== 'running') this.armGesture();
      this.startWatchdog();
    } catch (e) {
      if (session !== this.session) {
        if (stream && stream !== this.stream) stopTracks(stream);
        return;
      }
      // błąd po przypisaniu strumienia (np. w `attach`) — mikrofon nie może zostać włączony bez detektora
      this.detach();
      if (stream) stopTracks(stream);
      const name = (e as DOMException)?.name;
      this.mark('error', { where: 'startMic', name, message: String((e as Error)?.message ?? e) });
      if (name === 'NotAllowedError' || name === 'SecurityError') this.setState('denied', 'Brak zgody na użycie mikrofonu.');
      else if (name === 'NotFoundError') this.setState('error', 'Nie znaleziono mikrofonu.');
      else if (name === 'NotReadableError' || name === 'AbortError') this.setState('error', 'Mikrofon jest zajęty przez inną aplikację. Zamknij ją i dotknij przycisku mikrofonu.');
      else this.setState('error', String((e as Error)?.message ?? e));
    }
  }

  /** Demo bez pianina: detektor analizuje dźwięk z syntezatora. */
  async startLoopback(config?: Partial<AnalysisConfig>): Promise<void> {
    if (config) this.config = { ...this.config, ...config };
    this.synth?.setA4(this.config.a4);
    const session = ++this.session;
    await this.ensure();
    if (session !== this.session) return;
    this.detach();
    this.loopback = true;
    this.source = this.synth!.output;
    if (!(await this.attach(this.source, session))) return;
    this.stopWatchdog();
    this.setState('on');
  }

  stopMic(): void {
    this.session++;
    this.detach();
    this.loopback = false;
    this.stopWatchdog();
    this.setState('off');
  }

  /**
   * Przywraca mikrofon po przerwaniu: wznawia kontekst, a gdy to nie działa (Safari po przejęciu dźwięku przez inną
   * aplikację), tworzy nowy kontekst i strumień — to samo, co robiło przeładowanie strony.
   */
  recover(reason: string): Promise<void> {
    this.recovering ??= (async () => {
      const wasLoopback = this.loopback;
      this.mark('recover', { reason, ctx: this.ctx?.state ?? 'none', track: this.track()?.readyState ?? 'none', muted: this.track()?.muted ?? null });
      const now = performance.now();
      this.recoveries = this.recoveries.filter((t) => now - t < 60000);
      this.recoveries.push(now);
      const ctx = this.ctx;
      const ctxOk = !!ctx && (ctx.state === 'running' || (await this.resume(ctx)));
      const track = this.track();
      const streamOk = wasLoopback || (!!track && track.readyState === 'live' && !track.muted);
      const flowing = performance.now() - this.lastFrameWall < STALL_MS;
      if (ctxOk && streamOk && flowing) {
        this.setState('on');
        return;
      }
      // pełny restart: nowy kontekst, gdy stary nie wstaje, i zawsze nowy strumień; worker, z którego nie płyną
      // ramki, mógł się zawiesić — też nowy
      this.detach();
      if (!flowing && ctxOk && streamOk) this.killWorker();
      if (!ctxOk || this.recoveries.length > 2) this.dropContext();
      this.micState = 'off';
      if (wasLoopback) await this.startLoopback();
      else await this.startMic();
      this.mark('recover', { reason, done: this.micState, ctx: this.ctx?.state ?? 'none' });
    })().finally(() => {
      this.recovering = null;
    });
    return this.recovering;
  }

  private track(): MediaStreamTrack | null {
    return this.stream?.getAudioTracks()[0] ?? null;
  }

  private watchTrack(stream: MediaStream): void {
    const track = stream.getAudioTracks()[0];
    if (!track) return;
    const s = track.getSettings?.() ?? {};
    this.mark('track', { event: 'start', label: track.label, sampleRate: s.sampleRate, channelCount: s.channelCount, muted: track.muted });
    this.mutedSince = null;
    track.onmute = () => {
      if (this.stream !== stream) return;
      this.mark('track', { event: 'mute' });
      if (this.micState === 'on') this.setState('paused');
    };
    track.onunmute = () => {
      if (this.stream !== stream) return;
      this.mark('track', { event: 'unmute' });
      if (this.micState === 'paused' && this.ctx?.state === 'running') this.setState('on');
    };
    track.onended = () => {
      if (this.stream !== stream) return;
      this.mark('track', { event: 'ended' });
      if (this.micState !== 'on' && this.micState !== 'paused') return;
      // w tle nowy strumień i tak nie ruszy — wraca przy powrocie na stronę (check)
      if (document.visibilityState === 'visible') void this.recover('track-ended');
      else this.setState('paused');
    };
  }

  private onCtxState(ctx: AudioContext): void {
    if (ctx !== this.ctx) return;
    this.mark('ctx', { state: ctx.state });
    if (this.loopback || (this.micState !== 'on' && this.micState !== 'paused')) return;
    if (ctx.state === 'running') {
      this.stallBase = performance.now();
      const t = this.track();
      if (this.micState === 'paused' && t && t.readyState === 'live' && !t.muted) this.setState('on');
    } else if (ctx.state !== 'closed') {
      this.setState('paused');
      this.armGesture();
    }
  }

  private waitForGesture(): void {
    if (this.micState !== 'paused') this.setState('paused');
    this.armGesture();
  }

  /** Wznowienie wymaga gestu w Safari — pierwsze dotknięcie gdziekolwiek przywraca mikrofon. */
  private armGesture(): void {
    if (this.gestureArmed) return;
    this.gestureArmed = true;
    const handler = () => {
      window.removeEventListener('pointerdown', handler, true);
      window.removeEventListener('keydown', handler, true);
      this.gestureArmed = false;
      if (this.micState === 'paused') void this.recover('gesture');
    };
    window.addEventListener('pointerdown', handler, true);
    window.addEventListener('keydown', handler, true);
  }

  private bindGlobals(): void {
    if (this.globalsBound || typeof document === 'undefined') return;
    this.globalsBound = true;
    document.addEventListener('visibilitychange', () => {
      this.mark('vis', { state: document.visibilityState });
      if (document.visibilityState === 'visible') {
        this.stallBase = performance.now();
        this.check('visible');
      }
    });
    window.addEventListener('pagehide', (e) => this.mark('page', { event: 'hide', persisted: e.persisted }));
    window.addEventListener('pageshow', (e) => {
      this.mark('page', { event: 'show', persisted: e.persisted });
      if (e.persisted) this.check('pageshow');
    });
    navigator.mediaDevices?.addEventListener?.('devicechange', () => this.mark('device', { event: 'change' }));
  }

  private startWatchdog(): void {
    if (this.watchdog) return;
    this.watchdog = window.setInterval(() => this.check('watchdog'), 1000);
  }

  private stopWatchdog(): void {
    window.clearInterval(this.watchdog);
    this.watchdog = 0;
  }

  /** Czy mikrofon naprawdę działa: kontekst, ścieżka i napływ ramek z workera. */
  private check(why: string): void {
    if (this.loopback || this.recovering || (this.micState !== 'on' && this.micState !== 'paused')) return;
    if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
    const ctx = this.ctx;
    const track = this.track();
    const wall = performance.now();
    // za dużo prób w ostatniej minucie — czekamy na dotknięcie zamiast kręcić się w kółko
    const tooMany = this.recoveries.filter((t) => wall - t < 60000).length >= 4;
    if (!ctx || ctx.state === 'closed' || !track || track.readyState === 'ended') {
      if (tooMany) this.waitForGesture();
      else void this.recover(`${why}:gone`);
      return;
    }
    if (ctx.state !== 'running') {
      if (this.micState === 'on') this.setState('paused');
      this.armGesture();
      // po powrocie na stronę Safari często pozwala wznowić bez gestu
      if (why !== 'watchdog') void this.resume(ctx).then((ok) => ok && this.check('resumed'));
      return;
    }
    if (track.muted) {
      // iOS po przerwaniu (połączenie, Siri, zmiana trasy) nie zawsze wysyła `unmute`: po kilku sekundach wyciszenia
      // przy widocznej stronie jedna próba z nowym strumieniem, potem czekamy na dotknięcie
      this.mutedSince ??= wall;
      if (wall - this.mutedSince < MUTED_MS) return;
      if (this.mutedRecovered || tooMany) this.waitForGesture();
      else {
        this.mutedRecovered = true;
        void this.recover(`${why}:muted`);
      }
      return;
    }
    this.mutedSince = null;
    this.mutedRecovered = false;
    if (wall - Math.max(this.lastFrameWall, this.stallBase) > STALL_MS) {
      this.mark('stall', { why, sinceFrameMs: Math.round(wall - this.lastFrameWall) });
      if (tooMany) this.waitForGesture();
      else void this.recover(`${why}:stall`);
      return;
    }
    if (this.micState === 'paused') this.setState('on');
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('./detector.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      if (this.worker !== w) return;
      const m = e.data;
      if (m.type === 'frame') {
        // worker mógł mieć w drodze ramkę sprzed wyłączenia mikrofonu — nie trafia już do słuchaczy (worker zostaje:
        // trwające nagranie diagnostyczne kończy się normalnie)
        if (this.micState !== 'on' && this.micState !== 'starting') return;
        this.lastFrame = m;
        this.lastFrameWall = performance.now();
        for (const l of this.listeners) l(m);
      } else if (m.type === 'diag') {
        this.onDiag(m.capture, m.samples);
      } else if (m.type === 'click') {
        this.onClick(m);
      } else if (m.type === 'latency') {
        this.latencyEstimate = m.estimate;
        this.appliedLatency = m.applied;
      } else if (m.type === 'stats') {
        this.onStats(m);
      } else if (m.type === 'error') {
        this.mark('error', { where: 'worker', message: m.message, ...(m.fatal ? { fatal: true } : {}) });
        console.error('Detektor:', m.message);
        if (m.fatal) this.restartWorker('fatal');
      }
    };
    // nieobsłużony wyjątek w workerze: dalej by „słuchał”, ale nie wysłał już żadnej nuty
    w.onerror = (e) => {
      if (this.worker !== w) return;
      e.preventDefault?.();
      this.mark('error', { where: 'worker', message: e.message });
      this.restartWorker('onerror');
    };
    this.worker = w;
    return w;
  }

  private killWorker(): void {
    const w = this.worker;
    this.worker = null;
    w?.terminate();
    // nagranie diagnostyczne ginie razem z workerem
    if (this.diagState === 'recording') {
      this.mark('diag', { event: 'lost' });
      this.diagMarks = null;
      this.diagState = this.pendingCapture ? 'ready' : 'off';
      for (const done of this.diagWaiters.splice(0)) done(this.pendingCapture);
      this.notify();
    }
  }

  /**
   * Nowy worker na tym samym strumieniu (worklet dostaje nowy port, ScriptProcessor wysyła do nowego workera): ustawienia
   * i podpowiedź z nut wracają. Zbyt wiele restartów w minucie — błąd zamiast pętli.
   */
  private restartWorker(reason: string): void {
    const now = performance.now();
    this.workerRestarts = this.workerRestarts.filter((t) => now - t < 60000);
    this.killWorker();
    if (this.workerRestarts.length >= MAX_WORKER_RESTARTS) {
      this.mark('error', { where: 'worker', gaveUp: reason });
      this.session++;
      this.detach();
      this.stopWatchdog();
      this.setState('error', 'Detektor dźwięku przestał działać. Odśwież stronę.');
      return;
    }
    this.workerRestarts.push(now);
    this.mark('recover', { reason: `worker:${reason}` });
    if (this.capture && this.ctx) {
      this.connectWorker(this.ctx, this.capture);
      this.stallBase = performance.now();
    }
  }

  /** Wysyła workerowi ustawienia i źródło próbek (port workletu albo wiadomości ze ScriptProcessora). */
  private connectWorker(ctx: AudioContext, capture: AudioNode): void {
    const worker = this.ensureWorker();
    this.latencyEstimate = null;
    const init: Extract<ToWorker, { type: 'init' }> = {
      type: 'init',
      sampleRate: ctx.sampleRate,
      a4: this.config.a4,
      sensitivity: this.config.sensitivity,
      latency: this.loopback ? 0 : this.config.latencyMs / 1000,
      tuning: this.config.tuning ?? {},
      ...(this.freePlay ? { freePlay: true } : {}),
    };
    if (typeof AudioWorkletNode !== 'undefined' && capture instanceof AudioWorkletNode) {
      const ch = new MessageChannel();
      capture.port.postMessage({ port: ch.port1 }, [ch.port1]);
      worker.postMessage({ ...init, port: ch.port2 }, [ch.port2]);
    } else worker.postMessage(init);
    // ekran wciąż czeka na te same dźwięki (bez znacznika czasu — mógł być z poprzedniego zegara)
    const exp = this.expectedMsg;
    if (exp) worker.postMessage({ type: 'expected', midis: exp.midis, strikes: exp.strikes } satisfies ToWorker);
  }

  /** Podłącza `node` do detektora; false — w trakcie uruchomienie zostało unieważnione (`session`). */
  private async attach(node: AudioNode, session: number): Promise<boolean> {
    const ctx = this.ctx!;
    if (ctx.audioWorklet) await ctx.audioWorklet.addModule(workletUrl);
    if (session !== this.session || this.ctx !== ctx) return false;
    const sink = ctx.createGain();
    sink.gain.value = 0;
    sink.connect(ctx.destination);
    this.sink = sink;
    let capture: AudioNode;
    if (ctx.audioWorklet) {
      const node = new AudioWorkletNode(ctx, 'mic-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      node.onprocessorerror = () => {
        this.mark('error', { where: 'worklet' });
        void this.recover('worklet-error');
      };
      capture = node;
    } else {
      const sp = ctx.createScriptProcessor(1024, 1, 1);
      sp.onaudioprocess = (e) => {
        const data = new Float32Array(e.inputBuffer.getChannelData(0));
        // czas przechwycenia pierwszej próbki (nie `playbackTime` — to czas wyjścia, który leży w przyszłości)
        this.post({ type: 'audio', samples: data, time: ctx.currentTime - data.length / ctx.sampleRate }, [data.buffer]);
      };
      capture = sp;
    }
    this.capture = capture;
    this.connectWorker(ctx, capture);
    node.connect(capture);
    capture.connect(sink);
    this.stallBase = performance.now();
    return true;
  }

  private detach(): void {
    // każdy krok osobno: błąd jednego nie może zostawić włączonego mikrofonu
    const step = (f: () => void) => {
      try {
        f();
      } catch {
        /* nic */
      }
    };
    const capture = this.capture;
    // stary węzeł przestaje przetwarzać (inaczej żyłby do zamknięcia kontekstu)
    if (typeof AudioWorkletNode !== 'undefined' && capture instanceof AudioWorkletNode) step(() => capture.port.postMessage({ stop: true }));
    if (this.source && capture) step(() => this.source!.disconnect(capture));
    if (capture) step(() => capture.disconnect());
    if (this.sink) step(() => this.sink!.disconnect());
    if (this.stream) stopTracks(this.stream);
    this.stream = null;
    this.source = null;
    this.capture = null;
    this.sink = null;
    this.lastFrame = null;
  }

  /* ───────── nagranie diagnostyczne ───────── */

  /** Zaczyna nagranie (wymaga prawdziwego mikrofonu). `context` — dodatkowe dane do pliku (np. ustawienia). */
  startDiagnostics(maxSeconds = 120, context: Record<string, unknown> = {}, auto = false): boolean {
    if (this.micState !== 'on' || this.loopback || !this.worker) return false;
    this.pendingCapture = null;
    this.discardNext = false;
    const ctx = this.ctx!;
    const c = ctx as AudioContext & { outputLatency?: number };
    const t = this.track();
    this.diagMarks = [];
    this.diagStartedAt = this.now();
    this.diagMaxSeconds = maxSeconds;
    this.diagAuto = auto;
    this.diagContext = {
      ...context,
      startedAt: new Date().toISOString(),
      userAgent: navigator.userAgent,
      ctxSampleRate: ctx.sampleRate,
      baseLatency: ctx.baseLatency,
      outputLatency: c.outputLatency,
      track: t ? { label: t.label, settings: t.getSettings?.() } : null,
      analysis: { ...this.config },
      healthBefore: this.health.slice(-60),
    };
    this.post({ type: 'diag-start', maxSeconds });
    this.diagState = 'recording';
    this.mark('diag', { event: 'start', maxSeconds, ...(auto ? { auto } : {}) });
    this.notify();
    return true;
  }

  /** Kończy nagranie; plik zostaje w pamięci (stan `ready`) do usunięcia albo nowego nagrania. */
  stopDiagnostics(): Promise<DiagCapture | null> {
    if (this.diagState === 'ready') return Promise.resolve(this.pendingCapture);
    if (this.diagState !== 'recording') return Promise.resolve(null);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        // worker nie odpowiedział — stan wraca do spoczynku; spóźniona odpowiedź i tak trafi do `pendingCapture`
        this.diagWaiters = this.diagWaiters.filter((w) => w !== done);
        this.diagMarks = null;
        this.diagState = this.pendingCapture ? 'ready' : 'off';
        this.notify();
        resolve(this.pendingCapture);
      }, 4000);
      const done = (c: DiagCapture | null) => {
        clearTimeout(timer);
        resolve(c);
      };
      this.diagWaiters.push(done);
      this.mark('diag', { event: 'stop' });
      this.post({ type: 'diag-stop' });
    });
  }

  /** Porzuca nagranie (trwające albo gotowe). */
  discardDiagnostics(): void {
    if (this.diagState === 'recording') {
      this.discardNext = true;
      this.post({ type: 'diag-stop' });
    }
    this.pendingCapture = null;
    this.diagMarks = null;
    this.diagState = 'off';
    this.notify();
  }

  /** Gotowe nagranie (zostaje w pamięci). */
  peekCapture(): DiagCapture | null {
    return this.pendingCapture;
  }

  /** Nagranie wysłane — kropka REC znika, plik zostaje do zapisania aż do nowego nagrania. */
  markCaptureSent(): void {
    if (this.diagState !== 'ready') return;
    this.diagState = 'off';
    this.notify();
  }

  private onDiag(meta: Omit<DiagCapture['meta'], 'marks' | 'context'>, samples: Int16Array): void {
    const marks = this.diagMarks ?? [];
    this.diagMarks = null;
    if (this.discardNext) {
      this.discardNext = false;
      return;
    }
    const capture: DiagCapture | null = samples.length
      ? { meta: { ...meta, marks, context: { ...this.diagContext, healthDuring: this.health.filter((h) => h.t >= this.diagStartedAt) } }, samples }
      : null;
    // gotowe nagranie (zatrzymane, po limicie albo po zmianie źródła dźwięku) czeka w pamięci na zapis
    this.pendingCapture = capture;
    this.diagState = capture ? 'ready' : 'off';
    this.notify();
    this.diagWaiters.shift()?.(capture);
  }

}

/** Zatrzymuje ścieżki strumienia (każdą osobno — błąd jednej nie zostawia włączonego mikrofonu). */
function stopTracks(stream: MediaStream): void {
  for (const t of stream.getTracks()) {
    try {
      t.onended = t.onmute = t.onunmute = null;
      t.stop();
    } catch {
      /* nic */
    }
  }
}

export const audio = new AudioEngine();

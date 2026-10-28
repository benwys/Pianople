/**
 * Atrapy przeglądarki dla testów `AudioEngine` i `InputHub` w Node: kontekst audio, węzły, worklet, worker, ścieżka
 * mikrofonu, `getUserMedia` z odpowiedzią na żądanie testu, `document` ze zdarzeniami i opcjonalna lista MIDI.
 */

type Fn = (...a: unknown[]) => unknown;

/** Obietnica rozstrzygana przez test (np. `getUserMedia`, które czeka na zgodę użytkownika). */
export class Deferred<T> {
  promise: Promise<T>;
  resolve!: (v: T) => void;
  reject!: (e: unknown) => void;
  constructor() {
    this.promise = new Promise<T>((res, rej) => {
      this.resolve = res;
      this.reject = rej;
    });
  }
}

/** Węzeł audio: łączenie, rozłączanie i dowolne parametry (`gain.value`, `threshold.value`…). */
export function fakeNode(extra: Record<string, unknown> = {}): Record<string, unknown> {
  const params = new Map<string | symbol, unknown>();
  const base: Record<string, unknown> = {
    connected: [] as unknown[],
    connect(target: unknown) {
      (base.connected as unknown[]).push(target);
      return target;
    },
    disconnect() {
      base.connected = [];
    },
    ...extra,
  };
  return new Proxy(base, {
    get(t, k) {
      if (k in t) return t[k as string];
      if (typeof k === 'symbol') return undefined;
      if (!params.has(k)) params.set(k, { value: 0, setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined });
      return params.get(k);
    },
  });
}

export class FakeTrack {
  muted = false;
  readyState: 'live' | 'ended' = 'live';
  label = 'Mikrofon (atrapa)';
  stopped = false;
  onmute: Fn | null = null;
  onunmute: Fn | null = null;
  onended: Fn | null = null;
  getSettings() {
    return { sampleRate: 48000, channelCount: 1 };
  }
  stop() {
    this.stopped = true;
    this.readyState = 'ended';
  }
}

export class FakeStream {
  readonly track = new FakeTrack();
  getAudioTracks() {
    return [this.track];
  }
  getTracks() {
    return [this.track];
  }
}

export class FakeWorker {
  static all: FakeWorker[] = [];
  received: unknown[] = [];
  terminated = false;
  onmessage: ((e: { data: unknown }) => void) | null = null;
  onerror: ((e: { message: string; preventDefault?: () => void }) => void) | null = null;
  constructor() {
    FakeWorker.all.push(this);
  }
  postMessage(m: unknown) {
    this.received.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  /** Wiadomość z workera do wątku głównego. */
  emit(data: unknown) {
    this.onmessage?.({ data });
  }
  ofType(type: string) {
    return this.received.filter((m) => (m as { type?: string }).type === type) as Record<string, unknown>[];
  }
}

export class FakeWorkletNode {
  static all: FakeWorkletNode[] = [];
  messages: unknown[] = [];
  onprocessorerror: Fn | null = null;
  connected: unknown[] = [];
  port = { postMessage: (m: unknown) => this.messages.push(m) };
  constructor() {
    FakeWorkletNode.all.push(this);
  }
  connect(t: unknown) {
    this.connected.push(t);
    return t;
  }
  disconnect() {
    this.connected = [];
  }
}

/** Minimalny `document`: mutowalna widoczność i rejestr nasłuchów (bez DOM). */
export class FakeDocument {
  visibilityState: 'visible' | 'hidden' = 'visible';
  readonly documentElement = { classList: { add: () => undefined }, dataset: {} as Record<string, string> };
  private readonly listeners = new Map<string, Fn[]>();
  addEventListener(type: string, f: Fn): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), f]);
  }
  removeEventListener(type: string, f: Fn): void {
    this.listeners.set(type, (this.listeners.get(type) ?? []).filter((g) => g !== f));
  }
  listenerCount(type: string): number {
    return this.listeners.get(type)?.length ?? 0;
  }
  fire(type: string, event: unknown = { type }): void {
    for (const f of [...(this.listeners.get(type) ?? [])]) f(event);
  }
}

/** Wejście MIDI z możliwością wysłania wiadomości (atrapa Web MIDI). */
export class FakeMidiInput {
  onmidimessage: ((e: { data: Uint8Array; timeStamp: number }) => void) | null = null;
  constructor(
    readonly id: string,
    readonly name: string,
  ) {}
  emit(data: number[] | Uint8Array, timeStamp = performance.now()): void {
    this.onmidimessage?.({ data: new Uint8Array(data), timeStamp });
  }
}

/** Lista urządzeń MIDI — `connect`/`disconnect` wołają `onstatechange` jak przeglądarka. */
export class FakeMidiAccess {
  readonly inputs = new Map<string, FakeMidiInput>();
  onstatechange: (() => void) | null = null;
  connect(input: FakeMidiInput): void {
    this.inputs.set(input.id, input);
    this.onstatechange?.();
  }
  disconnect(id: string): void {
    this.inputs.delete(id);
    this.onstatechange?.();
  }
}

export interface FakeEnv {
  ctxs: FakeAudioContext[];
  gum: Deferred<FakeStream>[];
  /** Kolejne `addModule` — domyślnie od razu rozstrzygane; test może podmienić na odrzucenie. */
  addModule: () => Promise<void>;
  worklet: boolean;
  /** Callback watchdoga (`setInterval`) i nasłuchy `window`. */
  intervals: Fn[];
  /** Id przekazane do `clearInterval` (np. żeby sprawdzić, czy watchdog został zatrzymany). */
  clearedIntervals: number[];
  listeners: Map<string, Fn[]>;
  doc: FakeDocument;
  /** Lista MIDI — tylko gdy `installFakeBrowser({ midi: true })`. */
  midi?: FakeMidiAccess;
  setVisibility(state: 'visible' | 'hidden'): void;
  /** Zdarzenie dla `document` i `window` (nasłuchy z `addEventListener`). */
  fire(type: string, event?: unknown): void;
  now: number;
}

export class FakeAudioContext {
  static env: FakeEnv;
  state: 'running' | 'suspended' | 'closed' = 'running';
  sampleRate = 48000;
  currentTime = 0;
  baseLatency = 0.01;
  destination = fakeNode();
  onstatechange: Fn | null = null;
  audioWorklet: { addModule: () => Promise<void> } | undefined;
  scriptProcessors: Record<string, unknown>[] = [];
  constructor() {
    const env = FakeAudioContext.env;
    env.ctxs.push(this);
    this.audioWorklet = env.worklet ? { addModule: () => env.addModule() } : undefined;
  }
  resume() {
    // przeglądarka odrzuca wznowienie zamkniętego kontekstu — bez tego `recover` uznałby go za zdrowy
    if (this.state === 'closed') return Promise.reject(new Error('Cannot resume a closed AudioContext'));
    this.state = 'running';
    return Promise.resolve();
  }
  close() {
    this.state = 'closed';
    return Promise.resolve();
  }
  createGain() {
    return fakeNode();
  }
  createDynamicsCompressor() {
    return fakeNode();
  }
  createBuffer(_c: number, len: number) {
    const d = new Float32Array(len);
    return { getChannelData: () => d };
  }
  createMediaStreamSource(stream: FakeStream) {
    return fakeNode({ stream });
  }
  createScriptProcessor() {
    const sp = fakeNode({ onaudioprocess: null });
    this.scriptProcessors.push(sp);
    return sp;
  }
}

/** Instaluje atrapy jako globalne obiekty; zwraca stan do sterowania w teście. */
export function installFakeBrowser(opts: { worklet?: boolean; midi?: boolean } = {}): FakeEnv {
  const doc = new FakeDocument();
  const midi = opts.midi ? new FakeMidiAccess() : undefined;
  const env: FakeEnv = {
    ctxs: [],
    gum: [],
    addModule: () => Promise.resolve(),
    worklet: opts.worklet ?? true,
    intervals: [],
    clearedIntervals: [],
    listeners: new Map(),
    doc,
    midi,
    setVisibility(state) {
      doc.visibilityState = state;
    },
    fire(type, event = { type }) {
      doc.fire(type, event);
      for (const f of [...(env.listeners.get(type) ?? [])]) f(event);
    },
    now: 1000,
  };
  FakeAudioContext.env = env;
  FakeWorker.all = [];
  FakeWorkletNode.all = [];
  const on = (type: string, f: Fn) => env.listeners.set(type, [...(env.listeners.get(type) ?? []), f]);
  const off = (type: string, f: Fn) => env.listeners.set(type, (env.listeners.get(type) ?? []).filter((g) => g !== f));
  const win = {
    AudioContext: FakeAudioContext,
    isSecureContext: true,
    addEventListener: on,
    removeEventListener: off,
    setInterval: (f: Fn) => env.intervals.push(f),
    clearInterval: (id: number) => {
      env.clearedIntervals.push(id);
      if (id > 0) env.intervals[id - 1] = () => undefined;
    },
  };
  const define = (k: string, v: unknown) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  define('window', win);
  define('document', doc);
  define('navigator', {
    userAgent: 'atrapa',
    mediaDevices: {
      getUserMedia: () => {
        const d = new Deferred<FakeStream>();
        env.gum.push(d);
        return d.promise;
      },
      addEventListener: () => undefined,
    },
    ...(midi ? { requestMIDIAccess: () => Promise.resolve(midi) } : {}),
  });
  define('Worker', FakeWorker);
  define('AudioWorkletNode', FakeWorkletNode);
  define('performance', { now: () => env.now });
  return env;
}

/** Pozwala dokończyć oczekujące `await` (mikrozadania). */
export const flush = async (n = 10) => {
  for (let i = 0; i < n; i++) await Promise.resolve();
};

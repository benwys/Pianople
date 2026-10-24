/**
 * Atrapy przeglądarki dla testów `AudioEngine` w Node: kontekst audio, węzły, worklet, worker, ścieżka mikrofonu,
 * `getUserMedia` z odpowiedzią na żądanie testu. Tylko to, czego używa src/audio/AudioEngine.ts i Synth.ts.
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

export interface FakeEnv {
  ctxs: FakeAudioContext[];
  gum: Deferred<FakeStream>[];
  /** Kolejne `addModule` — domyślnie od razu rozstrzygane; test może podmienić na odrzucenie. */
  addModule: () => Promise<void>;
  worklet: boolean;
  /** Callback watchdoga (`setInterval`) i nasłuchy `window`. */
  intervals: Fn[];
  listeners: Map<string, Fn[]>;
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
export function installFakeBrowser(opts: { worklet?: boolean } = {}): FakeEnv {
  const env: FakeEnv = {
    ctxs: [],
    gum: [],
    addModule: () => Promise.resolve(),
    worklet: opts.worklet ?? true,
    intervals: [],
    listeners: new Map(),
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
    clearInterval: () => undefined,
  };
  const define = (k: string, v: unknown) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  define('window', win);
  define('document', { visibilityState: 'visible', addEventListener: () => undefined });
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

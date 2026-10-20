import workletUrl from './mic-processor.js?url';
import { PianoSynth } from './Synth';
import type { FrameMessage, FromWorker, ToWorker } from './protocol';

export type MicState = 'off' | 'starting' | 'on' | 'denied' | 'error' | 'unsupported' | 'insecure';

export interface AnalysisConfig {
  a4: number;
  sensitivity: number;
  latencyMs: number;
}

type Listener = (f: FrameMessage) => void;
type StateListener = () => void;

const Ctx: typeof AudioContext | undefined =
  typeof window !== 'undefined' ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext : undefined;

/** Kontekst audio, syntezator, wejście mikrofonu i worker detektora. */
class AudioEngine {
  ctx: AudioContext | null = null;
  synth: PianoSynth | null = null;
  micState: MicState = 'off';
  /** Tryb pokazowy: detektor słucha syntezatora zamiast mikrofonu. */
  loopback = false;
  errorText = '';
  lastFrame: FrameMessage | null = null;
  private worker: Worker | null = null;
  private stream: MediaStream | null = null;
  private source: AudioNode | null = null;
  private capture: AudioNode | null = null;
  private sink: GainNode | null = null;
  private listeners = new Set<Listener>();
  private stateListeners = new Set<StateListener>();
  private lastExpected = '';
  private config: AnalysisConfig = { a4: 440, sensitivity: 0.5, latencyMs: 40 };

  get supported(): boolean {
    return !!Ctx;
  }

  async ensure(): Promise<AudioContext> {
    if (!Ctx) throw new Error('Brak Web Audio API');
    if (!this.ctx) {
      this.ctx = new Ctx({ latencyHint: 'interactive' });
      this.synth = new PianoSynth(this.ctx);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume().catch(() => undefined);
    return this.ctx;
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

  private setState(s: MicState, err = ''): void {
    this.micState = s;
    this.errorText = err;
    for (const l of this.stateListeners) l();
  }

  configure(c: Partial<AnalysisConfig>): void {
    this.config = { ...this.config, ...c };
    this.post({ type: 'config', a4: this.config.a4, sensitivity: this.config.sensitivity, latency: this.config.latencyMs / 1000 });
  }

  setExpected(midis: number[], strikes: number[] = midis): void {
    const key = midis.slice().sort((a, b) => a - b).join(',') + '|' + strikes.slice().sort((a, b) => a - b).join(',');
    if (key === this.lastExpected) return;
    this.lastExpected = key;
    this.post({ type: 'expected', midis, strikes });
  }

  private post(m: ToWorker, transfer: Transferable[] = []): void {
    this.worker?.postMessage(m, transfer);
  }

  async startMic(config?: Partial<AnalysisConfig>): Promise<void> {
    if (config) this.config = { ...this.config, ...config };
    if (this.micState === 'on' && !this.loopback) return;
    if (!window.isSecureContext) return this.setState('insecure', 'Mikrofon wymaga HTTPS albo localhost.');
    if (!navigator.mediaDevices?.getUserMedia || !Ctx) return this.setState('unsupported', 'Ta przeglądarka nie udostępnia mikrofonu.');
    this.setState('starting');
    try {
      const ctx = await this.ensure();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
      });
      this.detach();
      this.stream = stream;
      this.loopback = false;
      this.source = ctx.createMediaStreamSource(stream);
      await this.attach(this.source);
      this.setState('on');
    } catch (e) {
      const name = (e as DOMException)?.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') this.setState('denied', 'Brak zgody na użycie mikrofonu.');
      else if (name === 'NotFoundError') this.setState('error', 'Nie znaleziono mikrofonu.');
      else this.setState('error', String((e as Error)?.message ?? e));
    }
  }

  /** Demo bez pianina: detektor analizuje dźwięk z syntezatora. */
  async startLoopback(config?: Partial<AnalysisConfig>): Promise<void> {
    if (config) this.config = { ...this.config, ...config };
    const ctx = await this.ensure();
    this.detach();
    this.loopback = true;
    this.source = this.synth!.output;
    await this.attach(this.source);
    this.setState('on');
    void ctx;
  }

  stopMic(): void {
    this.detach();
    this.loopback = false;
    this.setState('off');
  }

  private ensureWorker(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('./detector.worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<FromWorker>) => {
      const m = e.data;
      if (m.type === 'frame') {
        this.lastFrame = m;
        for (const l of this.listeners) l(m);
      } else if (m.type === 'error') {
        console.error('Detektor:', m.message);
      }
    };
    this.worker = w;
    return w;
  }

  private async attach(node: AudioNode): Promise<void> {
    const ctx = this.ctx!;
    const worker = this.ensureWorker();
    this.lastExpected = '';
    const init = {
      type: 'init' as const,
      sampleRate: ctx.sampleRate,
      a4: this.config.a4,
      sensitivity: this.config.sensitivity,
      latency: this.loopback ? 0 : this.config.latencyMs / 1000,
    };
    this.sink = ctx.createGain();
    this.sink.gain.value = 0;
    this.sink.connect(ctx.destination);
    if (ctx.audioWorklet) {
      await ctx.audioWorklet.addModule(workletUrl);
      const capture = new AudioWorkletNode(ctx, 'mic-capture', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
      const ch = new MessageChannel();
      capture.port.postMessage({ port: ch.port1 }, [ch.port1]);
      worker.postMessage({ ...init, port: ch.port2 }, [ch.port2]);
      this.capture = capture;
    } else {
      worker.postMessage(init);
      const sp = ctx.createScriptProcessor(1024, 1, 1);
      sp.onaudioprocess = (e) => {
        const data = new Float32Array(e.inputBuffer.getChannelData(0));
        this.post({ type: 'audio', samples: data, time: e.playbackTime ?? ctx.currentTime }, [data.buffer]);
      };
      this.capture = sp;
    }
    node.connect(this.capture);
    this.capture.connect(this.sink);
  }

  private detach(): void {
    try {
      if (this.source && this.capture) this.source.disconnect(this.capture);
    } catch {
      /* nic */
    }
    this.capture?.disconnect();
    this.sink?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.source = null;
    this.capture = null;
    this.sink = null;
    this.lastFrame = null;
  }
}

export const audio = new AudioEngine();

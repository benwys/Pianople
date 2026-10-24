/** Prosty syntezator „pianina” w Web Audio: fala z harmonicznymi, zanik zależny od wysokości, stuk młoteczka. */

interface Voice {
  release: GainNode;
  stopAt: number;
  nodes: AudioScheduledSourceNode[];
}

export class PianoSynth {
  readonly ctx: AudioContext;
  /** Wyjście pianina (to słyszy detektor w trybie pokazu). */
  readonly output: GainNode;
  /** Metronom omija `output`, żeby kliknięcia nie trafiały do detektora w trybie pokazu. */
  private readonly clickOut: GainNode;
  private waves = new Map<number, PeriodicWave>();
  private held = new Map<number, Voice>();
  private noise: AudioBuffer;
  private scheduled = new Set<Voice>();
  /** Podgląd wszystkiego, co gra syntezator (nagranie diagnostyczne: czy mikrofon słyszy aplikację). */
  listener: ((e: Record<string, unknown>) => void) | null = null;
  /** Strój (Hz): ten sam co pianina po kalibracji — „Posłuchaj” i pokaz brzmią jak instrument ucznia. */
  private a4 = 440;

  constructor(ctx: AudioContext) {
    this.ctx = ctx;
    this.output = ctx.createGain();
    this.output.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.output.connect(comp);
    comp.connect(ctx.destination);
    this.clickOut = ctx.createGain();
    this.clickOut.connect(comp);
    const len = Math.floor(ctx.sampleRate * 0.06);
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  }

  /** Strój pianina (kliknięcia metronomu mają stałe częstotliwości — detektor je zna). */
  setA4(a4: number): void {
    this.a4 = Number.isFinite(a4) && a4 >= 400 && a4 <= 480 ? a4 : 440;
  }

  get tuning(): number {
    return this.a4;
  }

  private wave(midi: number): PeriodicWave {
    const bucket = midi < 45 ? 0 : midi < 57 ? 1 : midi < 72 ? 2 : 3;
    let w = this.waves.get(bucket);
    if (w) return w;
    const n = 24;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      let a = 1 / Math.pow(k, 1.15 + bucket * 0.25);
      a *= Math.abs(Math.sin((Math.PI * k) / 7.5)) * 0.8 + 0.2;
      if (bucket === 0 && k <= 3) a *= [0, 0.55, 0.9, 1][k];
      imag[k] = a;
    }
    w = this.ctx.createPeriodicWave(real, imag);
    this.waves.set(bucket, w);
    return w;
  }

  private voice(midi: number, when: number, vel: number, dur: number | null): Voice {
    const ctx = this.ctx;
    const f0 = this.a4 * Math.pow(2, (midi - 69) / 12);
    const tau = Math.max(0.5, Math.min(6, 2.6 * Math.pow(2, (60 - midi) / 22)));
    const peak = 0.22 * (0.35 + 0.65 * vel);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(peak, when + 0.004);
    env.gain.setTargetAtTime(0, when + 0.004, tau / 2.3);

    const release = ctx.createGain();
    release.gain.value = 1;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 0.6;
    filter.frequency.setValueAtTime(Math.min(14000, f0 * (10 + vel * 10)), when);
    filter.frequency.setTargetAtTime(Math.min(9000, f0 * 3.5), when + 0.02, 0.5);

    const o1 = ctx.createOscillator();
    o1.setPeriodicWave(this.wave(midi));
    o1.frequency.value = f0;
    const o2 = ctx.createOscillator();
    o2.setPeriodicWave(this.wave(midi));
    o2.frequency.value = f0 * Math.pow(2, 1.2 / 1200);
    const mix2 = ctx.createGain();
    mix2.gain.value = 0.6;
    o1.connect(filter);
    o2.connect(mix2).connect(filter);
    filter.connect(env).connect(release).connect(this.output);

    const hammer = ctx.createBufferSource();
    hammer.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(8000, f0 * 5);
    bp.Q.value = 0.8;
    const hg = ctx.createGain();
    hg.gain.setValueAtTime(0.05 * vel, when);
    hg.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
    hammer.connect(bp).connect(hg).connect(release);

    o1.start(when);
    o2.start(when);
    hammer.start(when);
    const v: Voice = { release, stopAt: Infinity, nodes: [o1, o2, hammer] };
    if (dur !== null) this.releaseVoice(v, when + dur);
    o1.onended = () => {
      release.disconnect();
      this.scheduled.delete(v);
    };
    return v;
  }

  private releaseVoice(v: Voice, at: number): void {
    if (v.stopAt !== Infinity && at >= v.stopAt - 0.6) return;
    v.release.gain.cancelScheduledValues(at);
    v.release.gain.setValueAtTime(1, at);
    v.release.gain.setTargetAtTime(0, at, 0.07);
    v.stopAt = at + 0.6;
    for (const n of v.nodes) {
      try {
        n.stop(v.stopAt);
      } catch {
        /* już zatrzymany */
      }
    }
  }

  /** Dźwięk zaplanowany na konkretny czas (odsłuch utworu). */
  play(midi: number, when: number, dur: number, vel = 0.7): void {
    this.listener?.({ kind: 'note', midi, when: Math.max(when, this.ctx.currentTime), dur, vel });
    const v = this.voice(midi, Math.max(when, this.ctx.currentTime), vel, Math.max(0.08, dur));
    this.scheduled.add(v);
  }

  noteOn(midi: number, vel = 0.75): void {
    this.listener?.({ kind: 'on', midi, when: this.ctx.currentTime, vel });
    this.noteOff(midi);
    this.held.set(midi, this.voice(midi, this.ctx.currentTime, vel, null));
  }

  noteOff(midi: number): void {
    const v = this.held.get(midi);
    if (!v) return;
    this.held.delete(midi);
    this.releaseVoice(v, this.ctx.currentTime);
  }

  click(when: number, accent: boolean, volume = 0.5): void {
    const freq = accent ? 1760 : 1175;
    this.listener?.({ kind: 'click', when, accent, volume, freq });
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(0.12 * volume * (accent ? 1.4 : 1), when + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.035);
    o.connect(g).connect(this.clickOut);
    o.start(when);
    o.stop(when + 0.05);
  }

  stopAll(): void {
    const now = this.ctx.currentTime;
    for (const v of this.scheduled) this.releaseVoice(v, now);
    this.scheduled.clear();
    for (const midi of [...this.held.keys()]) this.noteOff(midi);
  }
}

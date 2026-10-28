/** Syntetyczne, możliwie realistyczne dźwięki pianina do testów detektora (offline). */

export interface SynthNote {
  midi: number;
  start: number;
  dur: number;
  vel?: number;
}

export interface RenderOptions {
  sampleRate?: number;
  seed?: number;
  /** Poziom szumu tła względem pełnej skali (dBFS). */
  noiseDb?: number;
  /** Symulacja mikrofonu telefonu: filtr górnoprzepustowy (Hz). */
  highpass?: number;
  reverb?: number;
  detuneCents?: number;
  tail?: number;
  /** Idealnie harmoniczne alikwoty (jak syntezator Web Audio). */
  harmonic?: boolean;
  /** Mnożnik nieharmoniczności strun (1 — typowe pianino; małe pianino ok. 2, fortepian koncertowy ok. 0,5). */
  inharmonicity?: number;
}

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296);
  };
}

export function render(notes: SynthNote[], o: RenderOptions = {}): Float32Array {
  const sr = o.sampleRate ?? 48000;
  const rand = rng(o.seed ?? 7);
  const end = Math.max(...notes.map((n) => n.start + n.dur)) + (o.tail ?? 0.6);
  const len = Math.ceil(end * sr);
  const out = new Float64Array(len);
  const detune = o.detuneCents ?? 0;

  for (const n of notes) {
    const f0 = 440 * Math.pow(2, (n.midi - 69 + detune / 100) / 12);
    const vel = n.vel ?? 0.7;
    const B = o.harmonic ? 0 : (o.inharmonicity ?? 1) * (n.midi >= 48 ? 0.00018 * Math.pow(2, (n.midi - 48) / 13) : 0.00018 * Math.pow(2, (48 - n.midi) / 28));
    const tau1 = Math.max(0.5, Math.min(9, 3.2 * Math.pow(261.6 / f0, 0.65)));
    const i0 = Math.floor(n.start * sr);
    const iOff = Math.floor((n.start + n.dur) * sr);
    const iEnd = Math.min(len, iOff + Math.floor(0.5 * sr));
    const strike = 1 / (7 + rand() * 2);
    for (let k = 1; k <= 30; k++) {
      const fk = k * f0 * Math.sqrt(1 + B * k * k);
      if (fk > sr * 0.45) break;
      let amp = vel / Math.pow(k, 0.9 + (1 - vel) * 0.5);
      if (f0 < 140) amp *= k === 1 ? 0.35 : k === 2 ? 0.7 : 1;
      amp *= Math.abs(Math.sin(Math.PI * k * strike)) * (0.75 + rand() * 0.5);
      const tau = tau1 / (1 + 0.18 * (k - 1));
      const beat = (rand() - 0.5) * 1.2;
      const fkb = fk * Math.pow(2, beat / 1200);
      const ph1 = rand() * 2 * Math.PI;
      const ph2 = rand() * 2 * Math.PI;
      const w1 = (2 * Math.PI * fk) / sr;
      const w2 = (2 * Math.PI * fkb) / sr;
      const dec = Math.exp(-1 / (tau * sr));
      const decOff = Math.exp(-1 / (0.07 * sr));
      let env = amp * 0.5;
      for (let i = i0; i < iEnd; i++) {
        const t = i - i0;
        const att = t < sr * 0.003 ? t / (sr * 0.003) : 1;
        out[i] += env * att * (Math.sin(w1 * t + ph1) + Math.sin(w2 * t + ph2));
        env *= i < iOff ? dec : decOff;
      }
    }
    // stuk młoteczka
    const nLen = Math.floor(0.012 * sr);
    let lp = 0;
    for (let i = 0; i < nLen && i0 + i < len; i++) {
      lp += 0.25 * ((rand() * 2 - 1) - lp);
      out[i0 + i] += lp * vel * 0.12 * (1 - i / nLen);
    }
  }

  if (o.reverb) {
    const delays = [1557, 1617, 1491, 1422].map((d) => Math.floor((d * sr) / 44100));
    const wet = new Float64Array(len);
    for (const d of delays) {
      const buf = new Float64Array(d);
      let p = 0;
      for (let i = 0; i < len; i++) {
        const y = buf[p];
        buf[p] = out[i] + y * 0.78;
        p = (p + 1) % d;
        wet[i] += y / delays.length;
      }
    }
    for (let i = 0; i < len; i++) out[i] += wet[i] * o.reverb;
  }

  if (o.highpass) {
    const rc = 1 / (2 * Math.PI * o.highpass);
    const a = rc / (rc + 1 / sr);
    for (let pass = 0; pass < 2; pass++) {
      let px = 0;
      let py = 0;
      for (let i = 0; i < len; i++) {
        const x = out[i];
        const y = a * (py + x - px);
        px = x;
        py = y;
        out[i] = y;
      }
    }
  }

  if (o.noiseDb !== undefined) {
    const g = Math.pow(10, o.noiseDb / 20);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = rand() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099046;
      b1 = 0.963 * b1 + w * 0.2965164;
      b2 = 0.57 * b2 + w * 1.0526913;
      out[i] += (b0 + b1 + b2 + w * 0.1848) * g * 0.25;
    }
  }

  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(out[i]));
  const norm = peak > 0.9 ? 0.9 / peak : 1;
  const res = new Float32Array(len);
  for (let i = 0; i < len; i++) res[i] = out[i] * norm;
  return res;
}

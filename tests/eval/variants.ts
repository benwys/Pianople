/** Warunki nagrania symulujące telefon na pulpicie pianina (filtry ffmpeg + szum o zadanym SNR). */
export const VARIANTS: Record<string, { filter?: string; snr?: number; detune?: number; hum?: number }> = {
  czyste: {},
  telefon: { filter: 'highpass=f=180,lowpass=f=7000,volume=0.5' },
  pogłos: { filter: 'aecho=0.8:0.7:40|75|130:0.35|0.25|0.15,highpass=f=150' },
  'szum SNR 30 dB': { snr: 30 },
  'szum SNR 20 dB': { snr: 20 },
  'szum SNR 12 dB': { snr: 12 },
  'telefon+pogłos+szum 20 dB': { filter: 'aecho=0.8:0.7:40|75|130:0.35|0.25|0.15,highpass=f=180,lowpass=f=7000', snr: 20 },
  // asetrate zakłada 44,1 kHz — źródło 48 kHz (część nagrań walidacyjnych) bez pierwszego aresample wychodziło o 117 c niżej
  // stały ton tła: brum sieci 50 Hz z harmonicznymi i ton wentylatora (370 Hz, między F♯4 a G4) — `hum` dB poniżej RMS nagrania
  'brum i wentylator': { hum: 20 },
  'rozstrojone +30c': { filter: 'aresample=44100,asetrate=44100*1.0175,aresample=44100,atempo=0.98280', detune: 30 },
};

/** Szum tła (różowy, jak wentylator albo ulica za oknem) o zadanym stosunku sygnału do szumu (dB, RMS). */
export function addNoise(sig: Float32Array, snr: number): Float32Array {
  let e = 0;
  for (const x of sig) e += x * x;
  const rms = Math.sqrt(e / sig.length);
  // RMS szumu poniżej = 0,427·g (zmierzone), więc g dobieramy tak, by wyszło rms·10^(−SNR/20)
  const g = (rms * Math.pow(10, -snr / 20)) / 0.427;
  let seed = 9;
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  const out = sig.slice();
  for (let i = 0; i < out.length; i++) {
    const w = ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    b0 = 0.99765 * b0 + w * 0.099046;
    b1 = 0.963 * b1 + w * 0.2965164;
    b2 = 0.57 * b2 + w * 1.0526913;
    out[i] += (b0 + b1 + b2 + w * 0.1848) * g * 0.25;
  }
  return out;
}


/**
 * Stały ton tła (`hum` dB poniżej RMS sygnału): harmoniczne 50 Hz (100–400 Hz, jak brum zasilacza) i ton wentylatora
 * 370 Hz z lekką modulacją — nie wybrzmiewa jak struna, trwa przez całe nagranie.
 */
export function addHum(sig: Float32Array, hum: number, sr: number): Float32Array {
  let e = 0;
  for (const x of sig) e += x * x;
  const rms = Math.sqrt(e / sig.length);
  const tones: [number, number][] = [[100, 1], [150, 0.5], [200, 0.7], [250, 0.3], [300, 0.4], [400, 0.2], [370, 1]];
  const norm = Math.sqrt(tones.reduce((s, [, a]) => s + (a * a) / 2, 0));
  const g = (rms * Math.pow(10, -hum / 20)) / norm;
  const out = sig.slice();
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    let v = 0;
    for (const [f, a] of tones) v += a * Math.sin(2 * Math.PI * f * t * (f === 370 ? 1 + 0.002 * Math.sin(2 * Math.PI * 0.3 * t) : 1));
    out[i] += v * g;
  }
  return out;
}

/** Szum i stały ton tła z wariantu (po filtrach ffmpeg, które działają już przy dekodowaniu). */
export function applyVariant(raw: Float32Array, cfg: (typeof VARIANTS)[string], sr: number): Float32Array {
  const sig = cfg.snr !== undefined ? addNoise(raw, cfg.snr) : raw;
  return cfg.hum !== undefined ? addHum(sig, cfg.hum, sr) : sig;
}

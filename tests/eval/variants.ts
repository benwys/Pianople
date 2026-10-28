/** Warunki nagrania symulujące telefon na pulpicie pianina (filtry ffmpeg + szum o zadanym SNR). */
export const VARIANTS: Record<string, { filter?: string; snr?: number; detune?: number }> = {
  czyste: {},
  telefon: { filter: 'highpass=f=180,lowpass=f=7000,volume=0.5' },
  pogłos: { filter: 'aecho=0.8:0.7:40|75|130:0.35|0.25|0.15,highpass=f=150' },
  'szum SNR 30 dB': { snr: 30 },
  'szum SNR 20 dB': { snr: 20 },
  'szum SNR 12 dB': { snr: 12 },
  'telefon+pogłos+szum 20 dB': { filter: 'aecho=0.8:0.7:40|75|130:0.35|0.25|0.15,highpass=f=180,lowpass=f=7000', snr: 20 },
  // asetrate zakłada 44,1 kHz — źródło 48 kHz (część nagrań walidacyjnych) bez pierwszego aresample wychodziło o 117 c niżej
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


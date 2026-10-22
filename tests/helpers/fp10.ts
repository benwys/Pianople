/**
 * Pianino cyfrowe przez mikrofon telefonu: widmo zmierzone na nagraniu diagnostycznym (Roland FP-10, iPhone 14 na
 * pulpicie, E3): 7. alikwot tak silny jak ton podstawowy, 5. i 6. tylko 5–6 dB słabsze, składowa oktawę niżej −10 dB,
 * bardzo cichy sygnał (nuty ok. −55 dBFS, tło −80 dBFS).
 */
export const SR = 48000;
const PARTIAL_DB = [0, -9, -9, -13, -6, -5, 0, -34, -25, -21, -22, -27];
const SUB_DB = -10;

export function rng(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Nuty jak z FP-10 przez telefon: `notes` — [midi, początek s, długość s]; `seconds` — najkrótsze nagranie. */
export function renderFp10(notes: [number, number, number][], level = -62, seconds = 0): Float32Array {
  const end = Math.max(seconds, ...notes.map(([, t, d]) => t + d + 1));
  const out = new Float32Array(Math.ceil(end * SR));
  const rand = rng(7);
  const amp0 = Math.pow(10, level / 20) * 0.9;
  for (const [midi, t0, dur] of notes) {
    const f0 = 440 * Math.pow(2, (midi - 69) / 12);
    const comps: [number, number, number][] = PARTIAL_DB.map((db, i) => {
      const k = i + 1;
      return [k * f0 * Math.sqrt(1 + 0.0002 * k * k), Math.pow(10, db / 20), 1.6 / (1 + 0.25 * i)];
    });
    comps.push([f0 / 2, Math.pow(10, SUB_DB / 20), 0.5]);
    const i0 = Math.round(t0 * SR);
    const iOff = Math.round((t0 + dur) * SR);
    for (const [f, a, tau] of comps) {
      const w = (2 * Math.PI * f) / SR;
      const ph = rand() * 2 * Math.PI;
      let env = a * amp0;
      const dec = Math.exp(-1 / (tau * SR));
      const decOff = Math.exp(-1 / (0.08 * SR));
      for (let i = i0; i < Math.min(out.length, iOff + SR * 0.6); i++) {
        const t = i - i0;
        const att = t < SR * 0.004 ? t / (SR * 0.004) : 1;
        // głośny atak i szybki spadek o ok. 8 dB w pierwszych 100 ms (jak na nagraniu), potem wolne wybrzmiewanie
        const burst = 0.4 + 0.6 * Math.exp(-t / (SR * 0.04));
        out[i] += env * att * burst * Math.sin(w * t + ph);
        env *= i < iOff ? dec : decOff;
      }
    }
  }
  // tło jak w pokoju z nagrania: dudnienie basu (−6 dB na oktawę, pasmo 40–80 Hz najgłośniejsze) i szum −85 dBFS
  const noise = rng(3);
  const gw = Math.pow(10, -85 / 20) * 1.7;
  const gb = Math.pow(10, -66 / 20) * 0.08;
  let brown = 0;
  for (let i = 0; i < out.length; i++) {
    const wv = noise() * 2 - 1;
    brown = brown * 0.996 + wv;
    out[i] += wv * gw + brown * gb;
  }
  return out;
}

/**
 * Kliknięcia metronomu aplikacji usłyszane przez mikrofon `delay` s po zaplanowaniu: fala prostokątna 1175 Hz
 * (akcent 1760 Hz) z obwiednią jak w Synth.click i krótki trzask głośnika — na nagraniach z iPhone'a strumień widmowy
 * kliknięcia poza jego alikwotami był niewiele mniejszy niż w nich. `peakDb` — szczyt kliknięcia (dBFS).
 */
export function addClicks(sig: Float32Array, clicks: { when: number; accent: boolean }[], delay: number, peakDb = -46): void {
  const rand = rng(11);
  const peak = Math.pow(10, peakDb / 20);
  for (const c of clicks) {
    const f = c.accent ? 1760 : 1175;
    const i0 = Math.round((c.when + delay) * SR);
    const n = Math.round(0.05 * SR);
    for (let i = 0; i < n && i0 + i < sig.length; i++) {
      const t = i / SR;
      const env = t < 0.002 ? 0.0001 * Math.pow(peak / 0.0001, t / 0.002) : t < 0.035 ? peak * Math.pow(0.0001 / peak, (t - 0.002) / 0.033) : 0;
      let sq = 0;
      for (let h = 1; h * f < 7000; h += 2) sq += Math.sin(2 * Math.PI * h * f * t) / h;
      const tick = t < 0.0008 ? (rand() * 2 - 1) * peak * 0.6 * (1 - t / 0.0008) : 0;
      sig[i0 + i] += env * sq * (4 / Math.PI) + tick;
    }
  }
}

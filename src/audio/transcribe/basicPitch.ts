/*
 * Uruchamianie sieci Basic Pitch (Spotify) na nagraniu. Na podstawie basic-pitch-ts:
 * Copyright 2022 Spotify AB, Apache License 2.0 (public/models/basic-pitch/LICENSE.txt).
 * Zmiany w Pianople: tfjs-core/converter 4 zamiast pełnego tfjs 3, wyjście jako płaskie tablice,
 * postęp i przerwanie, okna liczone partiami (mniejszy szczyt pamięci), zamiana na nuty we własnym module (notes.ts).
 */
import * as tf from '@tensorflow/tfjs-core';
import { loadGraphModel, type GraphModel } from '@tensorflow/tfjs-converter';
import { PITCHES, type Posteriorgram } from './notes';

export const MODEL_SAMPLE_RATE = 22050;
const FFT_HOP = 256;
const AUDIO_N_SAMPLES = MODEL_SAMPLE_RATE * 2 - FFT_HOP;
const N_OVERLAPPING_FRAMES = 30;
const N_OVERLAP_OVER_2 = N_OVERLAPPING_FRAMES / 2;
const OVERLAP_LENGTH = N_OVERLAPPING_FRAMES * FFT_HOP;
const HOP_SIZE = AUDIO_N_SAMPLES - OVERLAP_LENGTH;
/** Ile okien sieci liczymy naraz — jeden tensor na całe nagranie to kilkadziesiąt MB. */
const WINDOW_BATCH = 4;

const OUTPUTS = { frames: 'Identity_1', onsets: 'Identity_2', contours: 'Identity' };

let modelPromise: Promise<GraphModel> | null = null;

/** Błąd przerwania w stylu fetch/AbortController. */
export function abortError(): DOMException {
  return new DOMException('Przerwano', 'AbortError');
}

/** Rzuca AbortError, gdy użytkownik przerwał — sprawdzaj przed i po każdym await. */
export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

/**
 * Ładuje model raz (z adresu albo z gotowych plików — w testach). Odrzucona obietnica nie zostaje
 * zapamiętana: następna próba po błędzie sieci albo WebGL ładuje model od nowa.
 */
export function loadModel(source: string | Parameters<typeof loadGraphModel>[0], opts: { signal?: AbortSignal } = {}): Promise<GraphModel> {
  const signal = opts.signal;
  if (signal?.aborted) return Promise.reject(abortError());
  if (!modelPromise) {
    modelPromise = loadGraphModel(source).catch((e: unknown) => {
      modelPromise = null;
      throw e;
    });
  }
  const pending = modelPromise;
  if (!signal) return pending;
  // Samego ładowania nie da się przerwać, ale czekający na nie może zrezygnować od razu.
  return new Promise((resolve, reject) => {
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    pending.then(
      (model) => {
        signal.removeEventListener('abort', onAbort);
        resolve(model);
      },
      (e) => {
        signal.removeEventListener('abort', onAbort);
        reject(e);
      },
    );
  });
}

export interface RunOptions {
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Mono 22 050 Hz → posteriorgram (prawdopodobieństwa brzmienia i początku dla 88 klawiszy). */
export async function runModel(model: GraphModel, audio: Float32Array, opts: RunOptions = {}): Promise<Posteriorgram> {
  throwIfAborted(opts.signal);
  const nOut = Math.floor(audio.length / FFT_HOP) + 1;
  // Okna tak jak tf.signal.frame (padEnd): początek co HOP_SIZE, ostatnie dopełnione zerami.
  const lead = OVERLAP_LENGTH / 2;
  const windows = Math.max(1, Math.ceil((audio.length + lead) / HOP_SIZE));
  const paddedLength = (windows - 1) * HOP_SIZE + AUDIO_N_SAMPLES;
  const tail = Math.max(0, paddedLength - lead - audio.length);
  const wav = tf.tidy(() => tf.concat1d([tf.zeros([lead], 'float32'), tf.tensor1d(audio), tf.zeros([tail], 'float32')]));
  const times = new Float64Array(nOut);
  const frames = new Float32Array(nOut * PITCHES);
  const onsets = new Float32Array(nOut * PITCHES);
  let written = 0;
  try {
    for (let first = 0; first < windows && written < nOut; first += WINDOW_BATCH) {
      throwIfAborted(opts.signal);
      const count = Math.min(WINDOW_BATCH, windows - first);
      // Wejście i wyjście jednej partii zwalnia tidy; poza nim zostają tylko dwa tensory do data().
      const [f, o] = tf.tidy(() => {
        const parts: tf.Tensor1D[] = [];
        for (let b = 0; b < count; b++) parts.push(tf.slice(wav, [first * HOP_SIZE + b * HOP_SIZE], [AUDIO_N_SAMPLES]) as tf.Tensor1D);
        const input = tf.expandDims(tf.stack(parts), -1) as tf.Tensor3D;
        const out = model.execute(input, [OUTPUTS.frames, OUTPUTS.onsets]) as tf.Tensor3D[];
        return out.map((r) => tf.slice(r, [0, N_OVERLAP_OVER_2, 0], [-1, r.shape[1] - 2 * N_OVERLAP_OVER_2, -1]) as tf.Tensor3D);
      });
      try {
        const [fd, od] = await Promise.all([f.data(), o.data()]);
        throwIfAborted(opts.signal);
        const perWindow = f.shape[1];
        for (let b = 0; b < count && written < nOut; b++) {
          const i = first + b;
          // ramka j okna i leży w próbce i·HOP_SIZE + j·FFT_HOP; okno daje o ~0,7 ramki więcej, niż przesuwa się
          // nagranie — ramki zachodzące na następne okno pomijamy, żeby czas rósł monotonicznie
          for (let j = 0; j < perWindow && written < nOut; j++) {
            const sample = i * HOP_SIZE + j * FFT_HOP;
            if (i + 1 < windows && sample >= (i + 1) * HOP_SIZE) break;
            const from = (b * perWindow + j) * PITCHES;
            times[written] = sample / MODEL_SAMPLE_RATE;
            frames.set(fd.subarray(from, from + PITCHES), written * PITCHES);
            onsets.set(od.subarray(from, from + PITCHES), written * PITCHES);
            written++;
          }
        }
      } finally {
        // Utrata kontekstu WebGL potrafi wywalić data() — tensory i tak muszą wrócić do puli.
        f.dispose();
        o.dispose();
      }
      opts.onProgress?.(Math.min(1, (first + count) / windows));
      // oddajemy wątek przeglądarce (pasek postępu, przycisk „Przerwij”)
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    wav.dispose();
  }
  throwIfAborted(opts.signal);
  return {
    T: written,
    frameSec: FFT_HOP / MODEL_SAMPLE_RATE,
    times: times.subarray(0, written),
    frames: frames.subarray(0, written * PITCHES),
    onsets: onsets.subarray(0, written * PITCHES),
  };
}

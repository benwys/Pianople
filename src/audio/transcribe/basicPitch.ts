/*
 * Uruchamianie sieci Basic Pitch (Spotify) na nagraniu. Na podstawie basic-pitch-ts:
 * Copyright 2022 Spotify AB, Apache License 2.0 (public/models/basic-pitch/LICENSE.txt).
 * Zmiany w Pianople: tfjs-core/converter 4 zamiast pełnego tfjs 3, wyjście jako płaskie tablice,
 * postęp i przerwanie, zamiana na nuty we własnym module (notes.ts).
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

const OUTPUTS = { frames: 'Identity_1', onsets: 'Identity_2', contours: 'Identity' };

let modelPromise: Promise<GraphModel> | null = null;

/** Ładuje model raz (z adresu albo z gotowych plików — w testach). */
export function loadModel(source: string | Parameters<typeof loadGraphModel>[0]): Promise<GraphModel> {
  modelPromise ??= loadGraphModel(source);
  return modelPromise;
}

export interface RunOptions {
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

/** Mono 22 050 Hz → posteriorgram (prawdopodobieństwa brzmienia i początku dla 88 klawiszy). */
export async function runModel(model: GraphModel, audio: Float32Array, opts: RunOptions = {}): Promise<Posteriorgram> {
  const nOut = Math.floor(audio.length / FFT_HOP) + 1;
  const input = tf.tidy(() => {
    const wav = tf.concat1d([tf.zeros([OVERLAP_LENGTH / 2], 'float32'), tf.tensor1d(audio)]);
    return tf.expandDims(tf.signal.frame(wav, AUDIO_N_SAMPLES, HOP_SIZE, true, 0), -1) as tf.Tensor3D;
  });
  const batches = input.shape[0];
  const times = new Float64Array(nOut);
  const frames = new Float32Array(nOut * PITCHES);
  const onsets = new Float32Array(nOut * PITCHES);
  let written = 0;
  try {
    for (let i = 0; i < batches && written < nOut; i++) {
      if (opts.signal?.aborted) throw new DOMException('Przerwano', 'AbortError');
      const [f, o] = tf.tidy(() => {
        const out = model.execute(tf.slice(input, i, 1), [OUTPUTS.frames, OUTPUTS.onsets]) as tf.Tensor3D[];
        return out.map((r) => {
          const inner = tf.slice(r, [0, N_OVERLAP_OVER_2, 0], [-1, r.shape[1] - 2 * N_OVERLAP_OVER_2, -1]);
          return tf.reshape(inner, [inner.shape[1], inner.shape[2]]);
        });
      });
      const [fd, od] = await Promise.all([f.data(), o.data()]);
      f.dispose();
      o.dispose();
      // ramka j okna i leży w próbce i·HOP_SIZE + j·FFT_HOP; okno daje o ~0,7 ramki więcej, niż przesuwa się
      // nagranie — ramki zachodzące na następne okno pomijamy, żeby czas rósł monotonicznie
      const perChunk = fd.length / PITCHES;
      for (let j = 0; j < perChunk && written < nOut; j++) {
        const sample = i * HOP_SIZE + j * FFT_HOP;
        if (i + 1 < batches && sample >= (i + 1) * HOP_SIZE) break;
        times[written] = sample / MODEL_SAMPLE_RATE;
        frames.set(fd.subarray(j * PITCHES, (j + 1) * PITCHES), written * PITCHES);
        onsets.set(od.subarray(j * PITCHES, (j + 1) * PITCHES), written * PITCHES);
        written++;
      }
      opts.onProgress?.((i + 1) / batches);
      // oddajemy wątek przeglądarce (pasek postępu, przycisk „Przerwij”)
      await new Promise((r) => setTimeout(r, 0));
    }
  } finally {
    input.dispose();
  }
  return {
    T: written,
    frameSec: FFT_HOP / MODEL_SAMPLE_RATE,
    times: times.subarray(0, written),
    frames: frames.subarray(0, written * PITCHES),
    onsets: onsets.subarray(0, written * PITCHES),
  };
}

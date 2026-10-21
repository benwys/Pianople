import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-backend-webgl';
import { loadModel, MODEL_SAMPLE_RATE, runModel } from './basicPitch';
import { posteriorToNotes, type TranscribedNote } from './notes';
import { TUNED_NOTE_PARAMS } from './params';

/**
 * Transkrypcja nagrania fortepianu w przeglądarce (ładowana dopiero przy imporcie, razem z TensorFlow.js).
 * Dekodowanie i przepróbkowanie robi Web Audio, sieć liczy na WebGL (zapasowo CPU).
 */

export const MAX_AUDIO_SECONDS = 15 * 60;

export interface TranscribeProgress {
  stage: 'decode' | 'model' | 'notes';
  fraction: number;
}

export interface TranscribeResult {
  notes: TranscribedNote[];
  duration: number;
  backend: string;
}

/** Dowolny format obsługiwany przez przeglądarkę (MP3, WAV, OGG, M4A/AAC, FLAC) → mono 22 050 Hz. */
export async function decodeAudioFile(data: ArrayBuffer): Promise<Float32Array> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(data.slice(0));
  } catch {
    throw new Error('Nie udało się odczytać nagrania — obsługiwane są pliki MP3, WAV, OGG, M4A i FLAC.');
  } finally {
    void ctx.close();
  }
  if (decoded.duration > MAX_AUDIO_SECONDS) throw new Error(`Nagranie jest za długie (${Math.round(decoded.duration / 60)} min) — limit to ${MAX_AUDIO_SECONDS / 60} minut.`);
  const length = Math.ceil(decoded.duration * MODEL_SAMPLE_RATE);
  const off = new OfflineAudioContext(1, length, MODEL_SAMPLE_RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  // kanały sumuje sam kontekst (mono), przepróbkowanie przez renderowanie offline
  src.connect(off.destination);
  src.start();
  const out = await off.startRendering();
  return out.getChannelData(0);
}

async function initBackend(): Promise<string> {
  for (const name of ['webgl', 'cpu']) {
    try {
      if (await tf.setBackend(name)) {
        await tf.ready();
        return name;
      }
    } catch {
      /* następny backend */
    }
  }
  throw new Error('Ta przeglądarka nie obsługuje obliczeń potrzebnych do rozpoznania nut.');
}

export async function transcribeAudio(data: ArrayBuffer, opts: { onProgress?: (p: TranscribeProgress) => void; signal?: AbortSignal } = {}): Promise<TranscribeResult> {
  opts.onProgress?.({ stage: 'decode', fraction: 0 });
  const audio = await decodeAudioFile(data);
  const backend = await initBackend();
  const model = await loadModel(`${import.meta.env.BASE_URL}models/basic-pitch/model.json`);
  const post = await runModel(model, audio, { signal: opts.signal, onProgress: (fraction) => opts.onProgress?.({ stage: 'model', fraction }) });
  opts.onProgress?.({ stage: 'notes', fraction: 1 });
  return { notes: posteriorToNotes(post, TUNED_NOTE_PARAMS), duration: audio.length / MODEL_SAMPLE_RATE, backend };
}

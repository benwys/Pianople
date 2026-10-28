import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-backend-webgl';
import { loadModel, MODEL_SAMPLE_RATE, runModel, throwIfAborted } from './basicPitch';
import { posteriorToNotes, type TranscribedNote } from './notes';
import { TUNED_NOTE_PARAMS } from './params';

/**
 * Transkrypcja nagrania fortepianu w przeglądarce (ładowana dopiero przy imporcie, razem z TensorFlow.js).
 * Dekodowanie i przepróbkowanie robi Web Audio, sieć liczy na WebGL (zapasowo CPU).
 * Najpierw dekodujemy całość, potem użytkownik wybiera fragment, a sieć liczy tylko ten fragment.
 */

export const MAX_AUDIO_SECONDS = 15 * 60;
const MODEL_URL = `${import.meta.env.BASE_URL}models/basic-pitch/model.json`;

export interface TranscribeProgress {
  stage: 'decode' | 'model' | 'notes';
  fraction: number;
}

export interface TranscribeResult {
  notes: TranscribedNote[];
  /** Długość całego nagrania (s) — nuty mają czasy od jego początku. */
  duration: number;
  backend: string;
}

export interface DecodedRecording {
  /** Mono 22 050 Hz. */
  audio: Float32Array;
  duration: number;
}

export interface DecodeOptions {
  signal?: AbortSignal;
  onProgress?: (p: TranscribeProgress) => void;
}

export interface TranscribeSamplesOptions {
  /** Początek fragmentu (s) od początku nagrania. */
  from?: number;
  /** Koniec fragmentu (s) od początku nagrania. */
  to?: number;
  signal?: AbortSignal;
  onProgress?: (p: TranscribeProgress) => void;
}

/**
 * Plik audio → mono 22 050 Hz. Bufor w natywnej częstotliwości żyje tylko przez przepróbkowanie:
 * wynik jest widokiem na bufor offline (bez kopii), a bufor natywny zwalniamy przed powrotem.
 */
export async function decodeRecording(data: ArrayBuffer, opts: DecodeOptions = {}): Promise<DecodedRecording> {
  throwIfAborted(opts.signal);
  opts.onProgress?.({ stage: 'decode', fraction: 0 });
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  let decoded: AudioBuffer | null = null;
  try {
    // decodeAudioData może przejąć bufor — kopia data.slice(0) nie jest potrzebna, bo plik nie jest już potrzebny.
    decoded = await ctx.decodeAudioData(data);
  } catch {
    throwIfAborted(opts.signal);
    throw new Error('Nie udało się odczytać nagrania — obsługiwane są pliki MP3, MP4, WAV, OGG, M4A i FLAC.');
  } finally {
    void ctx.close();
  }
  throwIfAborted(opts.signal);
  if (!decoded) throw new Error('Nie udało się odczytać nagrania.');
  if (decoded.duration > MAX_AUDIO_SECONDS) {
    throw new Error(`Nagranie jest za długie (${Math.round(decoded.duration / 60)} min) — limit to ${MAX_AUDIO_SECONDS / 60} minut.`);
  }
  opts.onProgress?.({ stage: 'decode', fraction: 0.5 });

  const duration = decoded.duration;
  const length = Math.max(1, Math.ceil(duration * MODEL_SAMPLE_RATE));
  const off = new OfflineAudioContext(1, length, MODEL_SAMPLE_RATE);
  const src = off.createBufferSource();
  src.buffer = decoded;
  // kanały sumuje sam kontekst (mono), przepróbkowanie przez renderowanie offline
  src.connect(off.destination);
  src.start();
  decoded = null;
  throwIfAborted(opts.signal);
  const rendered = await off.startRendering();
  // bufor w natywnej częstotliwości nie jest już potrzebny — zwalniamy go przed dalszą pracą
  src.disconnect();
  src.buffer = null;
  throwIfAborted(opts.signal);
  // wynik zostaje widokiem na bufor offline (bez kopii) — to i tak jedyny sygnał, którego dalej używamy
  const audio = rendered.getChannelData(0);
  opts.onProgress?.({ stage: 'decode', fraction: 1 });
  return { audio, duration };
}

/** Zgodność ze starym API: sam wydekodowany sygnał 22 050 Hz. */
export async function decodeAudioFile(data: ArrayBuffer, opts: DecodeOptions = {}): Promise<Float32Array> {
  return (await decodeRecording(data, opts)).audio;
}

async function initBackend(signal?: AbortSignal): Promise<string> {
  for (const name of ['webgl', 'cpu']) {
    throwIfAborted(signal);
    try {
      if (await tf.setBackend(name)) {
        throwIfAborted(signal);
        await tf.ready();
        throwIfAborted(signal);
        return name;
      }
    } catch {
      throwIfAborted(signal);
      /* następny backend */
    }
  }
  throw new Error('Ta przeglądarka nie obsługuje obliczeń potrzebnych do rozpoznania nut.');
}

/**
 * Rozpoznaje nuty tylko we fragmencie [from, to] (s). Czasy zwróconych nut są względem początku
 * nagrania, nie fragmentu — dzięki temu dalsze zawężanie i podgląd działają na tych samych liczbach.
 */
export async function transcribeSamples(audio: Float32Array, opts: TranscribeSamplesOptions = {}): Promise<TranscribeResult> {
  throwIfAborted(opts.signal);
  const duration = audio.length / MODEL_SAMPLE_RATE;
  const from = Math.max(0, Math.min(opts.from ?? 0, duration));
  const to = Math.max(from, Math.min(opts.to ?? duration, duration));
  if (to - from <= 0) throw new Error('Wybrany fragment jest pusty — wybierz dłuższy fragment nagrania.');
  const start = Math.min(audio.length, Math.floor(from * MODEL_SAMPLE_RATE));
  const end = Math.min(audio.length, Math.ceil(to * MODEL_SAMPLE_RATE));
  const samples = audio.subarray(start, end);

  opts.onProgress?.({ stage: 'model', fraction: 0 });
  const backend = await initBackend(opts.signal);
  throwIfAborted(opts.signal);
  const model = await loadModel(MODEL_URL, { signal: opts.signal });
  throwIfAborted(opts.signal);
  const post = await runModel(model, samples, {
    signal: opts.signal,
    onProgress: (fraction) => opts.onProgress?.({ stage: 'model', fraction }),
  });
  throwIfAborted(opts.signal);
  opts.onProgress?.({ stage: 'notes', fraction: 1 });
  const notes = posteriorToNotes(post, TUNED_NOTE_PARAMS)
    .map((n) => ({
      ...n,
      start: Math.max(from, n.start + from),
      end: Math.min(to, n.end + from),
    }))
    .filter((n) => n.end > n.start && n.start < to);
  return { notes, duration, backend };
}

/** Złożenie starego API: dekodowanie całego pliku i rozpoznanie całego nagrania. */
export async function transcribeAudio(data: ArrayBuffer, opts: { onProgress?: (p: TranscribeProgress) => void; signal?: AbortSignal } = {}): Promise<TranscribeResult> {
  const decoded = await decodeRecording(data, { signal: opts.signal, onProgress: opts.onProgress });
  throwIfAborted(opts.signal);
  return transcribeSamples(decoded.audio, { from: 0, to: decoded.duration, signal: opts.signal, onProgress: opts.onProgress });
}

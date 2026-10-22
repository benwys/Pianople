import type { DiagCapture } from './diag';
import type { DetectorEvent } from './PitchDetector';

export type ToWorker =
  | { type: 'init'; sampleRate: number; a4: number; sensitivity: number; latency: number; port?: MessagePort }
  | { type: 'audio'; samples: Float32Array; time: number }
  | { type: 'expected'; midis: number[]; strikes: number[] }
  | { type: 'config'; a4?: number; sensitivity?: number; latency?: number }
  | { type: 'reset' }
  /** Nagranie diagnostyczne: świeży detektor (odtworzenie offline daje wtedy te same zdarzenia) i zbieranie próbek. */
  | { type: 'diag-start'; maxSeconds: number }
  | { type: 'diag-stop' };

export interface FrameMessage {
  type: 'frame';
  /** Czas w zegarze AudioContext (s). */
  time: number;
  active: number[];
  levelDb: number;
  events: DetectorEvent[];
  pitch: { midi: number; cents: number; freq: number } | null;
}

export type FromWorker =
  | FrameMessage
  | { type: 'ready' }
  | { type: 'error'; message: string }
  /** Koniec nagrania diagnostycznego (na żądanie albo po limicie); `marks` i `context` dopisuje wątek główny. */
  | { type: 'diag'; capture: Omit<DiagCapture['meta'], 'marks' | 'context'>; samples: Int16Array };

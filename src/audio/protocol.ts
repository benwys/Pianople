import type { LatencyEstimate } from './calibration';
import type { DiagCapture } from './diag';
import type { DetectorEvent, Tuning } from './PitchDetector';

export type ToWorker =
  /** `freePlay` — gra swobodna, bez nut (`PitchDetector.setFreePlay`). */
  | {
      type: 'init';
      sampleRate: number;
      a4: number;
      sensitivity: number;
      latency: number;
      tuning?: Partial<Tuning>;
      freePlay?: boolean;
      port?: MessagePort;
    }
  | { type: 'audio'; samples: Float32Array; time: number }
  /**
   * `at` — od kiedy podpowiedź obowiązuje (zegar AudioContext). `timed` — podpowiedź dla chwili z nut (tryb w tempie):
   * worker stosuje ją, gdy dociera dźwięk zagrany w chwili `at` (po opóźnieniu mikrofonu); bez tego — od razu (zmiana
   * stanu po trafieniu w trybie czekania, pytanie w ćwiczeniu słuchu).
   */
  | { type: 'expected'; midis: number[]; strikes: number[]; at?: number; timed?: boolean }
  /** `tuning` — progi różne od domyślnych (zmiana tworzy nowy detektor). */
  | { type: 'config'; a4?: number; sensitivity?: number; latency?: number; tuning?: Partial<Tuning>; freePlay?: boolean }
  /** Nowy strumień (np. krok kalibracji): detektor zapomina, co usłyszał; ustawienia i podpowiedź zostają. */
  | { type: 'reset' }
  /** Nagranie diagnostyczne: świeży detektor (odtworzenie offline daje wtedy te same zdarzenia) i zbieranie próbek. */
  | { type: 'diag-start'; maxSeconds: number }
  | { type: 'diag-stop' }
  /** Kliknięcie metronomu zaplanowane na `when` (zegar AudioContext) — detektor pomija je i mierzy jego przyjście. */
  | { type: 'click'; when: number; freq: number };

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
  /** `fatal` — worker nie radzi sobie sam (powtarzające się błędy): trzeba go uruchomić od nowa. */
  | { type: 'error'; message: string; fatal?: boolean }
  /** Koniec nagrania diagnostycznego (na żądanie albo po limicie); `marks` i `context` dopisuje wątek główny. */
  | { type: 'diag'; capture: Omit<DiagCapture['meta'], 'marks' | 'context'>; samples: Int16Array }
  /** Pomiar kliknięcia: opóźnienie głośnik → mikrofon (s) albo null, gdy mikrofon go nie usłyszał. */
  | { type: 'click'; when: number; delay: number | null }
  /**
   * Opóźnienie głośnik → mikrofon: pewny pomiar z ostatnich kliknięć (albo null) i kompensacja, którą worker właśnie
   * stosuje do czasów zdarzeń (s) — zmierzona, gdy pomiar jest pewny, inaczej ustawienie.
   */
  | { type: 'latency'; estimate: LatencyEstimate | null; applied: number }
  /** Co ~1 s: o ile analiza spóźnia się względem napływu dźwięku (ms), obciążenie (% czasu) i tryb oszczędny. */
  | { type: 'stats'; lagMs: number; loadPct: number; level: number };

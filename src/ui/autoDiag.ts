/**
 * Automatyczne nagrania diagnostyczne: każde ćwiczenie z prawdziwym mikrofonem nagrywa się samo, a gotowy plik trafia
 * na serwer aplikacji (Ustawienia → Mikrofon → „Wysyłaj nagrania ćwiczeń do diagnostyki”, domyślnie włączone).
 * Nieudana wysyłka zostawia nagranie w pamięci i ponawia ją przy następnym ćwiczeniu albo po powrocie sieci.
 * Dla wszystkich naraz wyłącza to `AUTO_DIAG_AVAILABLE = false` (znika też przełącznik).
 */
import { useEffect } from 'react';
import { audio, type DiagState } from '../audio/AudioEngine';
import type { DiagCapture } from '../audio/diag';
import { settingsStore } from '../store/settings';
import { diagContext, diagFile, uploadDiag } from './diagSend';
import { toast } from './toast';

export const AUTO_DIAG_AVAILABLE = true;

/** Najdłuższy pojedynczy plik (~29 MB przy 48 kHz); dłuższe ćwiczenie dzieli się na kolejne pliki. */
const MAX_SECONDS = 300;

/** Poziom uznawany za sygnał (dBFS) i czas, po którym cisza przestaje być ciszą. */
export const SIGNAL_DB = -60;
export const SIGNAL_SECONDS = 1;
/** `DiagRecorder.frame` dopisuje poziom co ~50 ms. */
const LEVEL_SECONDS = 0.05;

/** Ćwiczenie na ekranie (identyfikator do pliku). */
let exercise: string | null = null;
/** Ćwiczenie, którego dotyczy trwające nagranie. */
let recordingFor: string | null = null;
/** Użytkownik przerwał nagranie w oknie diagnostyki — do końca tego ćwiczenia nie nagrywamy. */
let suppressed: string | null = null;
let stopping = false;
let sending = false;
let scheduled = false;
let bound = false;
/** Gotowe nagranie, dla którego automatyczna wysyłka już się nie udała — czeka na następną okazję. */
let attempted: DiagCapture | null = null;
/** Nagranie, o którego nieudanej wysyłce już powiadomiliśmy (jedno ostrzeżenie na plik). */
let warnedFor: DiagCapture | null = null;

/**
 * Czysta decyzja automatu — bez `AudioEngine`, sieci i timera, więc testowalna w całości.
 * `keep` — gotowe nagranie ma sygnał (`shouldKeepCapture`), `online` — przeglądarka zgłasza sieć.
 */
export type AutoDiagAction = 'idle' | 'start' | 'stop' | 'send' | 'discard';

export interface AutoDiagState {
  /** Ćwiczenie na ekranie. */
  exercise: string | null;
  /** Ćwiczenie, którego dotyczy trwające nagranie. */
  recordingFor: string | null;
  /** Ćwiczenie wyciszone przyciskiem „Przerwij”. */
  suppressed: string | null;
  diag: DiagState;
  /** Nagranie zaczęte automatycznie (a nie ręcznie z okna diagnostyki). */
  diagAuto: boolean;
  stopping: boolean;
  /** Automatyczna wysyłka już próbowana dla tego gotowego nagrania. */
  attempted: boolean;
  mic: boolean;
  loopback: boolean;
  enabled: boolean;
}

export function decide(s: AutoDiagState, input: { keep: boolean; online: boolean }): AutoDiagAction {
  const want = s.enabled && s.exercise !== null && s.exercise !== s.suppressed && s.mic && !s.loopback;
  if (s.diag === 'recording' && s.diagAuto && !s.stopping && (!want || s.recordingFor !== s.exercise)) return 'stop';
  if (!s.enabled) {
    // wyłączenie w Ustawieniach odrzuca też czekające nagranie — nie wysyłamy go wbrew decyzji użytkownika
    if (s.diag === 'ready' && s.diagAuto) return 'discard';
    return 'idle';
  }
  if (s.diag === 'ready' && s.diagAuto) {
    if (!input.keep) return 'discard';
    if (s.attempted) return 'idle';
    return input.online ? 'send' : 'idle';
  }
  if (want && s.diag === 'off' && !s.stopping) return 'start';
  return 'idle';
}

/** Łączny czas poziomów powyżej progu sygnału (poziomy są zapisywane co ~50 ms). */
export function signalSeconds(levels: readonly (readonly [number, number])[]): number {
  let n = 0;
  for (const [, db] of levels) if (Number.isFinite(db) && db > SIGNAL_DB) n++;
  return n * LEVEL_SECONDS;
}

/**
 * Czy nagranie warto wysłać: zdarzenia `on` albo słyszalny sygnał. Sesja „detektor nic nie usłyszał, ale mikrofon
 * zbierał dźwięk” jest najcenniejsza, więc nie wolno jej wyrzucać tylko dlatego, że brak zdarzeń.
 */
export function shouldKeepCapture(capture: DiagCapture): boolean {
  if (capture.meta.events.some((e) => e.type === 'on')) return true;
  return signalSeconds(capture.meta.levels) >= SIGNAL_SECONDS;
}

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(tick);
}

function isOnline(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false;
}

function snapshot(capture: DiagCapture | null): AutoDiagState {
  return {
    exercise,
    recordingFor,
    suppressed,
    diag: audio.diagState,
    diagAuto: audio.diagAuto,
    stopping,
    attempted: attempted !== null && attempted === capture,
    mic: audio.micState === 'on',
    loopback: audio.loopback,
    enabled: AUTO_DIAG_AVAILABLE && settingsStore.get().autoDiag,
  };
}

function tick(): void {
  scheduled = false;
  if (sending) return;
  const capture = audio.diagState === 'ready' ? audio.peekCapture() : null;
  // porzucone/nadpisane nagranie nie może trzymać 29 MB w pamięci przez `attempted`/`warnedFor`
  if (attempted !== null && attempted !== capture) attempted = null;
  if (warnedFor !== null && warnedFor !== capture) warnedFor = null;
  const action = decide(snapshot(capture), {
    keep: capture !== null && shouldKeepCapture(capture),
    online: isOnline(),
  });
  if (action === 'stop') {
    stopping = true;
    void audio.stopDiagnostics().finally(() => {
      stopping = false;
      schedule();
    });
  } else if (action === 'discard') {
    attempted = null;
    audio.discardDiagnostics();
    schedule();
  } else if (action === 'send') {
    if (capture) void send(capture);
  } else if (action === 'start' && exercise !== null) {
    if (audio.startDiagnostics(MAX_SECONDS, { ...diagContext(), auto: true, exercise }, true)) recordingFor = exercise;
  }
}

async function send(capture: DiagCapture): Promise<void> {
  sending = true;
  attempted = capture;
  try {
    await uploadDiag(diagFile(capture));
    // nagranie mogło zniknąć („Usuń”) albo zostać zastąpione ręcznym, gdy wysyłka trwała
    if (audio.diagState === 'ready' && audio.peekCapture() === capture) {
      audio.markCaptureSent();
      // automat nie potrzebuje kopii do ręcznego zapisu — zwalniamy ~29 MB od razu
      audio.discardDiagnostics();
    }
    attempted = null;
  } catch (e) {
    // `retry` mógł w trakcie wysyłki wyzerować `attempted` (nowe ćwiczenie, powrót sieci) — bez tego
    // nieudana wysyłka wracałaby w pętli natychmiast, zamiast czekać na następną okazję
    attempted = capture;
    const why = (e as Error).message;
    audio.mark('error', { where: 'auto-diag', message: why });
    if (warnedFor !== capture) {
      warnedFor = capture;
      toast(`Nie wysłałem nagrania ćwiczenia. ${why} Spróbuję ponownie przy następnym ćwiczeniu albo po powrocie sieci.`);
    }
  } finally {
    sending = false;
    schedule();
  }
}

/** Wywoływane przez okno diagnostyki po „Przerwij”: do końca tego ćwiczenia nie nagrywamy. */
export function suppressAutoDiag(): void {
  suppressed = recordingFor ?? exercise;
  schedule();
}

/** Nowa okazja (wejście w ćwiczenie, powrót sieci): ponów nieudaną wysyłkę. */
function retry(): void {
  attempted = null;
  schedule();
}

/** Nagrywa ćwiczenie, dopóki komponent jest na ekranie. `name` — co jest ćwiczone (np. id utworu). */
export function useAutoDiag(name: string): void {
  useEffect(() => {
    if (!AUTO_DIAG_AVAILABLE) return;
    if (!bound) {
      bound = true;
      audio.onState(schedule);
      settingsStore.subscribe(schedule);
      if (typeof window !== 'undefined') window.addEventListener('online', retry);
    }
    exercise = name;
    retry();
    return () => {
      if (exercise === name) exercise = null;
      suppressed = null;
      schedule();
    };
  }, [name]);
}

/**
 * Automatyczne nagrania diagnostyczne: każde ćwiczenie z prawdziwym mikrofonem nagrywa się samo i po wyjściu z ćwiczenia
 * (albo po limicie długości pliku) trafia na serwer aplikacji. Wyłączenie: przełącznik „Nagrywaj ćwiczenia”
 * w Ustawieniach → Mikrofon, a dla wszystkich naraz `AUTO_DIAG_AVAILABLE = false` (znika też przełącznik).
 */
import { useEffect } from 'react';
import { audio } from '../audio/AudioEngine';
import type { DiagCapture } from '../audio/diag';
import { settingsStore } from '../store/settings';
import { diagContext, diagFile, uploadDiag } from './diagSend';
import { toast } from './toast';

export const AUTO_DIAG_AVAILABLE = true;

/** Najdłuższy pojedynczy plik (~29 MB przy 48 kHz); dłuższe ćwiczenie dzieli się na kolejne pliki. */
const MAX_SECONDS = 300;

/** Ćwiczenie na ekranie (identyfikator do pliku). */
let exercise: string | null = null;
/** Ćwiczenie, którego dotyczy trwające nagranie. */
let recordingFor: string | null = null;
/** Użytkownik przerwał nagranie w oknie diagnostyki — do końca tego ćwiczenia nie nagrywamy. */
let suppressed: string | null = null;
let stopping = false;
let wasRecording = false;
let scheduled = false;
let bound = false;
let warned = false;

function schedule(): void {
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(tick);
}

function tick(): void {
  scheduled = false;
  if (audio.diagState === 'ready' && audio.diagAuto) {
    const capture = audio.peekCapture();
    audio.discardDiagnostics();
    if (capture?.meta.events.some((e) => e.type === 'on')) void send(capture);
  } else if (wasRecording && audio.diagState === 'off' && !stopping) {
    suppressed = recordingFor;
  }
  const want = settingsStore.get().autoDiag && exercise !== null && exercise !== suppressed && audio.micState === 'on' && !audio.loopback;
  if (audio.diagState === 'recording' && audio.diagAuto) {
    if (!stopping && (!want || recordingFor !== exercise)) {
      stopping = true;
      void audio.stopDiagnostics().finally(() => {
        stopping = false;
        schedule();
      });
    }
  } else if (want && audio.diagState === 'off' && !stopping) {
    if (audio.startDiagnostics(MAX_SECONDS, { ...diagContext(), auto: true, exercise }, true)) recordingFor = exercise;
  }
  wasRecording = audio.diagState === 'recording' && audio.diagAuto;
}

async function send(capture: DiagCapture): Promise<void> {
  try {
    await uploadDiag(diagFile(capture));
  } catch (e) {
    const why = (e as Error).message;
    audio.mark('error', { where: 'auto-diag', message: why });
    if (!warned) {
      warned = true;
      toast(`Nie wysłałem nagrania ćwiczenia. ${why}`);
    }
  }
}

/** Nagrywa ćwiczenie, dopóki komponent jest na ekranie. `name` — co jest ćwiczone (np. id utworu). */
export function useAutoDiag(name: string): void {
  useEffect(() => {
    if (!AUTO_DIAG_AVAILABLE) return;
    if (!bound) {
      bound = true;
      audio.onState(schedule);
      settingsStore.subscribe(schedule);
    }
    exercise = name;
    schedule();
    return () => {
      if (exercise === name) exercise = null;
      suppressed = null;
      schedule();
    };
  }, [name]);
}

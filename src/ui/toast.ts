import type { Mood } from './pixel/mascot';

export interface ToastMsg {
  text: string;
  mood?: Mood;
  id: number;
  /** Dotknięcie toastu (np. „Nowa wersja — odśwież”); bez akcji toast jest tylko komunikatem. */
  action?: () => void;
}

type Listener = (msg: ToastMsg | null) => void;

const listeners = new Set<Listener>();
let timer: ReturnType<typeof setTimeout> | undefined;
let seq = 0;

/** Krótki komunikat na dole ekranu; `mood` pokazuje obok ananasa (np. przy odznace), `action` czyni go dotykalnym. */
export function toast(text: string, ms = 3800, mood?: Mood, action?: () => void): void {
  const msg = { text, mood, id: ++seq, action };
  for (const l of listeners) l(msg);
  clearTimeout(timer);
  timer = setTimeout(() => {
    for (const l of listeners) l(null);
  }, ms);
}

export function onToast(l: Listener): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

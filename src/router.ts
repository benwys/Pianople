import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

type Dir = 'forward' | 'back';

/** Kolejność sekcji (jak w szynie nawigacji) — przejście „w dół listy” jedzie w prawo. */
const ORDER = ['', 'sciezka', 'lekcja', 'biblioteka', 'utwor', 'plan', 'trening', 'cwiczenie', 'wolna-gra', 'statystyki', 'ustawienia', 'kalibracja'];

type ViewTransitionDoc = Document & { startViewTransition?: (cb: () => void) => { finished: Promise<void> } };
const doc = typeof document !== 'undefined' ? (document as ViewTransitionDoc) : null;
const hasVT = !!doc?.startViewTransition;
if (hasVT) doc!.documentElement.classList.add('has-vt');

let pending: Dir | null = null;

function current(): string {
  const h = location.hash.replace(/^#/, '');
  return h.startsWith('/') ? h : '/';
}

function parts(path: string): string[] {
  return path.split('/').filter(Boolean).map(decodeURIComponent);
}

function direction(from: string, to: string): Dir {
  const a = parts(from);
  const b = parts(to);
  if (b.length !== a.length) return b.length > a.length ? 'forward' : 'back';
  return ORDER.indexOf(b[0] ?? '') >= ORDER.indexOf(a[0] ?? '') ? 'forward' : 'back';
}

export function useRoute(): string[] {
  const [path, setPath] = useState(current);
  useEffect(() => {
    let shown = current();
    const on = () => {
      const next = current();
      if (next === shown) return;
      const dir = pending ?? direction(shown, next);
      pending = null;
      shown = next;
      const apply = () => flushSync(() => setPath(next));
      if (hasVT && document.visibilityState === 'visible') {
        document.documentElement.dataset.nav = dir;
        doc!.startViewTransition!(apply);
      } else apply();
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts(path);
}

export function go(path: string, replace = false): void {
  const url = '#' + path;
  if (current() === path) {
    pending = null;
    return;
  }
  if (pending === null) pending = direction(current(), path);
  if (replace) {
    history.replaceState(null, '', url);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else location.hash = url;
}

/** Strzałka „wstecz” w aplikacji prowadzi do ekranu nadrzędnego (bez puchnięcia historii). */
export function goUp(parent: string): void {
  pending = 'back';
  go(parent, true);
}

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

/** Elementy ścieżki z hasha; zły procent zostaje dosłowny — uszkodzony link nie może wywrócić nawigacji. */
export function decodePath(path: string): string[] {
  return path
    .split('/')
    .filter(Boolean)
    .map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
}

function parts(path: string): string[] {
  return decodePath(path);
}

export function direction(from: string, to: string): Dir {
  const a = parts(from);
  const b = parts(to);
  if (b.length !== a.length) return b.length > a.length ? 'forward' : 'back';
  return ORDER.indexOf(b[0] ?? '') >= ORDER.indexOf(a[0] ?? '') ? 'forward' : 'back';
}

/** Nazwy ekranów w tytule karty przeglądarki (2.4.2). */
const SCREEN_TITLES: Record<string, string> = {
  '': 'Start',
  sciezka: 'Ścieżka',
  lekcja: 'Lekcja',
  biblioteka: 'Biblioteka',
  utwor: 'Utwór',
  plan: 'Plan',
  trening: 'Trening',
  cwiczenie: 'Ćwiczenie',
  'wolna-gra': 'Wolna gra',
  statystyki: 'Postępy',
  ustawienia: 'Ustawienia',
  kalibracja: 'Kalibracja',
  dev: 'Kit',
};

const SUBTITLES: Record<string, Record<string, string>> = {
  trening: {
    nuty: 'Czytanie nut',
    sluch: 'Trening słuchu',
    technika: 'Technika',
    'a-vista': 'Czytanie a vista',
    slowniczek: 'Słowniczek',
  },
};

/** Tytuł dokumentu dla trasy — „Ekran — Pianople”; nieznana trasa pokazuje Start (jak router). */
export function routeTitle(path: readonly string[]): string {
  const [first = '', second = ''] = path;
  const name = SUBTITLES[first]?.[second] ?? SCREEN_TITLES[first] ?? 'Start';
  return `${name} — Pianople`;
}

function setDocumentTitle(path: string): void {
  if (typeof document !== 'undefined') document.title = routeTitle(parts(path));
}

export function useRoute(): string[] {
  const [path, setPath] = useState(current);
  useEffect(() => {
    let shown = current();
    setDocumentTitle(shown);
    const on = () => {
      const next = current();
      if (next === shown) return;
      const dir = pending ?? direction(shown, next);
      pending = null;
      shown = next;
      setDocumentTitle(next);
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

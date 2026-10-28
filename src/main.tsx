import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/tiny5/latin-400.css';
import '@fontsource/tiny5/latin-ext-400.css';
import '@fontsource/sometype-mono/latin-400.css';
import '@fontsource/sometype-mono/latin-ext-400.css';
import '@fontsource/sometype-mono/latin-600.css';
import '@fontsource/sometype-mono/latin-ext-600.css';
import '@fontsource-variable/doto/index.css';
import { audio } from './audio/AudioEngine';
import { loadPacks, setPacks } from './data/packs';
import { SONG_MAP } from './data/songs';
import { consumeBackupNotice } from './store/backup';
import { allowsUpdatePrompt, startUpdateWatch } from './pwa/update';
import { onStoreProblem, type StoreProblem } from './store/schema';
import { toast } from './ui/toast';
import { input } from './input/InputHub';
import { settingsStore } from './store/settings';
import './styles.css';
// ekrany importują własne arkusze — muszą dojść po globalnym, żeby go nadpisywać
import { App } from './App';

// Kolejka problemów sklepów z importu modułów (migracja, rescue, nowsza wersja) — musi powstać przed renderem.
const storeProblems: StoreProblem[] = [];
onStoreProblem((problem) => storeProblems.push(problem));

input.start();
// Kontekst audio powstaje przy pierwszym geście (wymóg przeglądarek), zanim zacznie się ćwiczenie. Safari na iPhonie
// nie zawsze uznaje `pointerdown` za gest odblokowujący dźwięk (kontekst zostaje wstrzymany) — próbujemy też przy
// `touchend` i `click`, aż dźwięk ruszy.
const UNLOCK = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;
const unlock = () => {
  void audio
    .ensure()
    .then((ctx) => {
      if (ctx.state === 'running') for (const ev of UNLOCK) window.removeEventListener(ev, unlock, true);
    })
    .catch(() => undefined);
};
for (const ev of UNLOCK) window.addEventListener(ev, unlock, true);
// iOS Safari włącza :active (wciśnięcie przycisków) tylko przy nasłuchu dotyku
document.addEventListener('touchstart', () => undefined, { passive: true });
// kroje używane też w canvasach — rysowanie po załadowaniu nie skacze
void document.fonts?.load('16px Tiny5').catch(() => undefined);
if (import.meta.env.DEV) Object.assign(window, { __input: input, __audio: audio });
const s = settingsStore.get();
audio.configure({ a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs });

// Prywatne pakiety utworów z serwera (packs/index.json, docs/pakiety.md) — biblioteka działa bez nich, dochodzą po wczytaniu.
void loadPacks(document.baseURI, new Set(SONG_MAP.keys()), (url) => fetch(url, { cache: 'no-cache' }))
  .then(({ songs, packs, warnings }) => {
    setPacks({ status: 'ready', songs, packs });
    if (!warnings.length) return;
    console.warn(`Pakiety utworów:\n${warnings.join('\n')}`);
    setTimeout(() => toast(`Pakiety utworów: ${warnings[0]}${warnings.length > 1 ? ` (i ${warnings.length - 1} więcej w konsoli)` : ''}`, 8000), 900);
  })
  .catch((e) => {
    console.error('Pakiety utworów:', e);
    setPacks({ status: 'ready', songs: [], packs: [] });
  });

// komunikat po wczytaniu kopii (strona przeładowała się zaraz po imporcie)
const backupNotice = consumeBackupNotice();
if (backupNotice) setTimeout(() => toast(backupNotice, 5000), 600);

// Problemy sklepów pokazujemy po pierwszym renderze (ToastHost musi już słuchać). Maks. dwa komunikaty,
// bo `toast()` wyświetla jedną wiadomość naraz.
const writeBlocked = storeProblems.some((p) => p.kind === 'newer-schema' || p.kind === 'rescue-failed');
const damaged = storeProblems.some((p) => p.kind === 'unreadable' || p.kind === 'migration-failed' || p.kind === 'repaired');
const storeMessages: string[] = [];
if (writeBlocked) storeMessages.push('Nie zapisuję nowych sesji: dane są z nowszej wersji albo zabrakło miejsca. Odśwież stronę z internetem i zrób kopię.');
if (damaged) storeMessages.push('Część danych była uszkodzona — poprzednia wersja jest w kopii ratunkowej, aplikacja działa na odczytanych wartościach.');
if (storeMessages.length > 0) setTimeout(() => toast(storeMessages[0], 12000), 700);
if (storeMessages.length > 1) setTimeout(() => toast(storeMessages[1], 12000), 13000);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    const registered = navigator.serviceWorker.register('./sw.js').catch(() => undefined);
    // nowa wersja w otwartej PWA: pytamy version.json przy powrocie do aplikacji, ale nie w trakcie ćwiczenia
    const canPrompt = () => document.visibilityState === 'visible' && allowsUpdatePrompt(location.hash);
    void registered
      .then(() => startUpdateWatch(__APP_VERSION__, canPrompt))
      .catch(() => undefined);
  });
}

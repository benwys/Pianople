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
import { consumeBackupNotice } from './store/backup';
import { toast } from './ui/toast';
import { input } from './input/InputHub';
import { settingsStore } from './store/settings';
import './styles.css';
// ekrany importują własne arkusze — muszą dojść po globalnym, żeby go nadpisywać
import { App } from './App';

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

// komunikat po wczytaniu kopii (strona przeładowała się zaraz po imporcie)
const backupNotice = consumeBackupNotice();
if (backupNotice) setTimeout(() => toast(backupNotice, 5000), 600);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => undefined);
  });
}

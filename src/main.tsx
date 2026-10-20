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
import { input } from './input/InputHub';
import { settingsStore } from './store/settings';
import './styles.css';
// ekrany importują własne arkusze — muszą dojść po globalnym, żeby go nadpisywać
import { App } from './App';

input.start();
// Kontekst audio powstaje przy pierwszym geście (wymóg przeglądarek), zanim zacznie się ćwiczenie.
const unlock = () => {
  void audio.ensure().catch(() => undefined);
  window.removeEventListener('pointerdown', unlock);
  window.removeEventListener('keydown', unlock);
};
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);
// iOS Safari włącza :active (wciśnięcie przycisków) tylko przy nasłuchu dotyku
document.addEventListener('touchstart', () => undefined, { passive: true });
// kroje używane też w canvasach — rysowanie po załadowaniu nie skacze
void document.fonts?.load('16px Tiny5').catch(() => undefined);
if (import.meta.env.DEV) Object.assign(window, { __input: input, __audio: audio });
const s = settingsStore.get();
audio.configure({ a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs });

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

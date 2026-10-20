import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { audio } from './audio/AudioEngine';
import { input } from './input/InputHub';
import { settingsStore } from './store/settings';
import './styles.css';

input.start();
// Kontekst audio powstaje przy pierwszym geście (wymóg przeglądarek), zanim zacznie się ćwiczenie.
const unlock = () => {
  void audio.ensure().catch(() => undefined);
  window.removeEventListener('pointerdown', unlock);
  window.removeEventListener('keydown', unlock);
};
window.addEventListener('pointerdown', unlock);
window.addEventListener('keydown', unlock);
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

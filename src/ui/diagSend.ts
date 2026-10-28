import { diagFileName, encodeDiagWav, type DiagCapture } from '../audio/diag';
import { settingsStore } from '../store/settings';

/** Dane aplikacji dopisywane do każdego nagrania diagnostycznego (ręcznego i automatycznego). */
export function diagContext(): Record<string, unknown> {
  const s = settingsStore.get();
  return {
    appVersion: __APP_VERSION__,
    route: location.hash,
    settings: { sensitivity: s.sensitivity, a4: s.a4, latencyMs: s.latencyMs, metronome: s.metronome, metronomeVolume: s.metronomeVolume, synthForMidi: s.synthForMidi },
    screen: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
  };
}

export function diagFile(capture: DiagCapture): File {
  const name = diagFileName(new Date(String(capture.meta.context.startedAt ?? Date.now())));
  return new File([encodeDiagWav(capture) as BlobPart], name, { type: 'audio/wav' });
}

/** Wysyła plik na serwer, z którego działa aplikacja (scripts/diag-server.py); zwraca nazwę nadaną przez serwer. */
export function uploadDiag(f: File, onProgress?: (p: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', new URL('diag/upload', location.href).href);
    xhr.setRequestHeader('Content-Type', 'audio/wav');
    xhr.setRequestHeader('X-Pianople-Name', f.name);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        let name = f.name;
        try {
          name = (JSON.parse(xhr.responseText) as { name?: string }).name ?? name;
        } catch {
          /* odpowiedź bez JSON-a */
        }
        resolve(name);
      } else {
        reject(new Error(xhr.status === 404 || xhr.status === 405 ? 'Serwer nie przyjmuje nagrań — zapisz plik.' : `Błąd serwera (${xhr.status}).`));
      }
    };
    xhr.onerror = () => reject(new Error('Brak połączenia z serwerem — zapisz plik.'));
    xhr.send(f);
  });
}

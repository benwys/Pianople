import { lazy, Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { audio } from '../audio/AudioEngine';
import { useDiagState } from './MicChip';
import { toast } from './toast';

const DiagnosticsSheet = lazy(() => import('./DiagnosticsSheet'));

let open = false;
const listeners = new Set<() => void>();
const setOpen = (v: boolean) => {
  open = v;
  for (const l of listeners) l();
};

/** Okno nagrania diagnostycznego (Ustawienia → Mikrofon albo kropka REC w rogu). */
export function openDiagnostics(): void {
  setOpen(true);
}

/** Kropka REC w rogu ekranu, gdy trwa albo czeka nagranie diagnostyczne, i samo okno (ładowane przy otwarciu). */
export function DiagHost() {
  const isOpen = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => open,
    () => false,
  );
  const diag = useDiagState();
  const [secs, setSecs] = useState(0);

  useEffect(() => {
    if (diag !== 'recording') return;
    const tick = () => setSecs(Math.max(0, audio.now() - audio.diagStartedAt));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [diag]);

  // nagranie skończyło się samo (limit długości), gdy okno było zamknięte
  useEffect(() => {
    if (diag === 'ready' && !open && !audio.diagAuto) toast('Nagranie diagnostyczne gotowe — dotknij REC w rogu, żeby je wysłać.');
  }, [diag]);

  return (
    <>
      {diag !== 'off' && !(diag === 'ready' && audio.diagAuto) && !isOpen && (
        <button className="dg-pill" onClick={openDiagnostics} title="Nagranie diagnostyczne" aria-label="Nagranie diagnostyczne">
          <span className={`led ${diag === 'recording' ? 'rec' : 'bad'}`} aria-hidden="true" />
          {diag === 'recording' ? <span className="dg-pill-time">
              {audio.diagAuto ? 'AUTO' : 'REC'} {clock(secs)}
            </span> : <span>Nagranie gotowe</span>}
        </button>
      )}
      {isOpen && (
        <Suspense fallback={null}>
          <DiagnosticsSheet onClose={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}

export function clock(s: number): string {
  const t = Math.floor(s);
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
}

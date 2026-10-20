import { useEffect, useRef, useSyncExternalStore } from 'react';
import { audio, type MicState } from '../audio/AudioEngine';
import { settingsStore } from '../store/settings';
import { Icon } from './Icons';
import { toast } from './toast';

export function useMicState(): MicState {
  return useSyncExternalStore(
    (l) => audio.onState(l),
    () => audio.micState,
    () => audio.micState,
  );
}

const LABEL: Record<MicState, string> = {
  off: 'Mikrofon',
  starting: 'Włączam…',
  on: 'Słucham',
  denied: 'Brak zgody',
  error: 'Błąd',
  unsupported: 'Brak mikr.',
  insecure: 'Wymaga HTTPS',
};

export async function toggleMic(): Promise<void> {
  const s = settingsStore.get();
  if (audio.micState === 'on') {
    audio.stopMic();
    settingsStore.set({ micWanted: false });
    return;
  }
  settingsStore.set({ micWanted: true });
  await audio.startMic({ a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs });
  const after = (audio as { micState: MicState }).micState;
  if (after !== 'on' && audio.errorText) toast(audio.errorText);
}

/** Poziom sygnału 0…1 z ostatniej ramki detektora. */
export function micLevel(): number {
  const f = audio.lastFrame;
  const db = f && audio.now() - f.time < 0.5 ? f.levelDb : -90;
  return Math.max(0, Math.min(1, (db + 70) / 60));
}

/** Przycisk mikrofonu z diodą i wskaźnikiem poziomu. `compact` — sama ikona. */
export function MicChip({ compact = false }: { compact?: boolean }) {
  const state = useMicState();
  const meter = useRef<HTMLElement>(null);

  useEffect(() => {
    if (state !== 'on') return;
    let raf = 0;
    let shown = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const v = micLevel();
      // szybki atak, wolniejsze opadanie — jak wskaźnik wychyłowy
      shown = v > shown ? v : shown * 0.9 + v * 0.1;
      if (meter.current) meter.current.style.transform = `scaleX(${shown.toFixed(3)})`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [state]);

  const cls = state === 'on' ? 'on' : state === 'off' || state === 'starting' ? '' : 'bad';
  const label = state === 'on' && audio.loopback ? 'Pokaz' : LABEL[state];
  const led = state === 'on' ? 'on' : state === 'starting' ? 'wait' : state === 'off' ? '' : 'bad';
  const title = state === 'on' ? 'Wyłącz mikrofon' : 'Włącz mikrofon';
  return (
    <button className={`mic-chip ${cls} ${compact ? 'icon-only' : ''}`} onClick={() => void toggleMic()} title={title} aria-label={title}>
      <span className={`led ${led}`} />
      <Icon name={state === 'on' ? 'mic' : 'micOff'} />
      {!compact && <span>{label}</span>}
      {state === 'on' && <i ref={meter} className="mic-meter" />}
    </button>
  );
}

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
  error: 'Błąd mikrofonu',
  unsupported: 'Brak mikrofonu',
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

export function MicChip({ compact = false }: { compact?: boolean }) {
  const state = useMicState();
  const meter = useRef<HTMLElement>(null);

  useEffect(() => {
    if (state !== 'on') return;
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const f = audio.lastFrame;
      const db = f && audio.now() - f.time < 0.5 ? f.levelDb : -90;
      const pct = Math.max(0, Math.min(1, (db + 70) / 60));
      if (meter.current) meter.current.style.transform = `scaleX(${pct})`;
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [state]);

  const cls = state === 'on' ? 'on' : state === 'off' || state === 'starting' ? '' : 'bad';
  const label = state === 'on' && audio.loopback ? 'Demo' : LABEL[state];
  return (
    <button
      className={`mic-chip ${cls}`}
      onClick={() => void toggleMic()}
      title={state === 'on' ? 'Wyłącz mikrofon' : 'Włącz mikrofon'}
      aria-label={state === 'on' ? 'Wyłącz mikrofon' : 'Włącz mikrofon'}
      style={{ position: 'relative', overflow: 'hidden' }}
    >
      <span className="led" />
      <Icon name={state === 'on' ? 'mic' : 'micOff'} />
      {!compact && <span>{label}</span>}
      {compact && <span className="hide-narrow">{label}</span>}
      {state === 'on' && (
        <i
          ref={meter}
          style={{
            position: 'absolute',
            left: 0,
            bottom: 0,
            height: 3,
            width: '100%',
            transformOrigin: 'left',
            transform: 'scaleX(0)',
            background: 'linear-gradient(90deg, var(--teal), var(--star), var(--bad))',
          }}
        />
      )}
    </button>
  );
}

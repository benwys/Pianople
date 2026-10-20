import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { audio } from '../../audio/AudioEngine';
import { estimateA4, median } from '../../audio/calibration';
import { input } from '../../input/InputHub';
import { noteName, type NamingSystem } from '../../music/theory';
import { go, goUp } from '../../router';
import { resetProgress } from '../../store/progress';
import { settingsStore, type Settings } from '../../store/settings';
import { useStore } from '../../store/store';
import { Icon } from '../Icons';
import { toggleMic, useMicState } from '../MicChip';
import { toast } from '../toast';

function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

const NAMINGS: { v: NamingSystem; label: string }[] = [
  { v: 'pl', label: 'C D E F G A H' },
  { v: 'intl', label: 'C D E F G A B' },
  { v: 'solfege', label: 'Do Re Mi' },
];

export function SettingsScreen() {
  const s = useStore(settingsStore);
  const mic = useMicState();
  const midiNames = useSyncExternalStore(
    (l) => input.onMidiChange(l),
    () => input.midiInputs.join(', '),
    () => '',
  );
  const set = (patch: Partial<Settings>) => {
    settingsStore.set(patch);
    if ('a4' in patch || 'sensitivity' in patch || 'latencyMs' in patch) {
      const n = settingsStore.get();
      audio.configure({ a4: n.a4, sensitivity: n.sensitivity, latencyMs: n.latencyMs });
    }
  };

  return (
    <div className="screen">
      <div className="topbar">
        <button className="icon-btn" onClick={() => goUp('/')} aria-label="Wróć">
          <Icon name="back" />
        </button>
        <div className="titles">
          <h1>Ustawienia</h1>
          <div className="sub">Mikrofon, strojenie, wyświetlanie i postępy</div>
        </div>
      </div>
      <div className="scroll" style={{ flex: 1 }}>
        <div className="settings">
          <section className="card">
            <h3>Mikrofon</h3>
            <div className="set-row">
              <div className="lbl">
                <span>Słuchaj pianina przez mikrofon</span>
                <small>{mic === 'on' ? (audio.loopback ? 'tryb demo (syntezator)' : 'aktywny') : audio.errorText || 'wyłączony'}</small>
              </div>
              <Switch on={mic === 'on' && !audio.loopback} onChange={() => void toggleMic()} label="Mikrofon" />
            </div>
            <div className="set-row">
              <div className="lbl">
                <span>Kreator kalibracji</span>
                <small>Szum tła, strój, akordy i opóźnienie — krok po kroku, z pianinem</small>
              </div>
              <button className="btn" onClick={() => go('/kalibracja')}>
                Uruchom
              </button>
            </div>
            <MicTest />
            <div className="set-row">
              <div className="lbl">
                <span>Czułość</span>
                <small>Wyżej w cichym pokoju lub przy cichym pianinie</small>
              </div>
              <input type="range" min={0} max={1} step={0.05} value={s.sensitivity} onChange={(e) => set({ sensitivity: Number(e.target.value) })} aria-label="Czułość" />
            </div>
            <div className="set-row">
              <div className="lbl">
                <span>Kompensacja opóźnienia: {s.latencyMs} ms</span>
                <small>Wpływa na ocenę rytmu w trybie „w tempie”</small>
              </div>
              <input type="range" min={0} max={200} step={10} value={s.latencyMs} onChange={(e) => set({ latencyMs: Number(e.target.value) })} aria-label="Opóźnienie" />
            </div>
            <Tuning a4={s.a4} onApply={(a4) => set({ a4 })} />
          </section>

          <section className="card">
            <h3>Inne wejścia</h3>
            <div className="set-row">
              <div className="lbl">
                <span>Pianino cyfrowe (USB-MIDI)</span>
                <small>{midiNames || 'nie wykryto — podłącz kabel i odśwież (Chrome/Edge/Android)'}</small>
              </div>
            </div>
            <div className="set-row">
              <div className="lbl">
                <span>Dźwięk syntezatora dla MIDI</span>
                <small>Gdy pianino cyfrowe ma wyciszone głośniki</small>
              </div>
              <Switch on={s.synthForMidi} onChange={(v) => set({ synthForMidi: v })} label="Syntezator dla MIDI" />
            </div>
            <div className="set-row">
              <div className="lbl">
                <span>Tryb pokazowy bez pianina</span>
                <small>Detektor słucha wbudowanego syntezatora — w ćwiczeniu użyj przycisku „Pokaz”</small>
              </div>
              <Switch
                on={mic === 'on' && audio.loopback}
                onChange={(v) => {
                  if (v) void audio.startLoopback({ a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs });
                  else audio.stopMic();
                }}
                label="Tryb pokazowy"
              />
            </div>
            <p className="faint" style={{ fontSize: '0.8rem' }}>
              Klawiatura komputera: dolny rząd Z–M (C3–H3, czarne S D G H J), górny rząd Q–U (od C4, czarne 2 3 5 6 7). Klawisze − i = zmieniają oktawę.
            </p>
          </section>

          <section className="card">
            <h3>Wyświetlanie</h3>
            <div className="set-row">
              <div className="lbl">
                <span>Nazwy dźwięków</span>
                <small>Po polsku dźwięk między A i C to H</small>
              </div>
              <div className="seg">
                {NAMINGS.map((n) => (
                  <button key={n.v} className={s.naming === n.v ? 'on' : ''} onClick={() => set({ naming: n.v })}>
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="set-row">
              <span>Podpisy na klawiszach i nutach</span>
              <Switch on={s.showLabels} onChange={(v) => set({ showLabels: v })} label="Podpisy" />
            </div>
            <div className="set-row">
              <span>Numery palców</span>
              <Switch on={s.showFingers} onChange={(v) => set({ showFingers: v })} label="Palcowanie" />
            </div>
            <div className="set-row">
              <span>Metronom w trybie „w tempie”</span>
              <Switch on={s.metronome} onChange={(v) => set({ metronome: v })} label="Metronom" />
            </div>
            <div className="set-row">
              <span>Głośność metronomu</span>
              <input type="range" min={0.1} max={1} step={0.05} value={s.metronomeVolume} onChange={(e) => set({ metronomeVolume: Number(e.target.value) })} aria-label="Głośność metronomu" />
            </div>
          </section>

          <section className="card">
            <h3>Postępy</h3>
            <div className="set-row">
              <div className="lbl">
                <span>Odblokuj wszystkie lekcje</span>
                <small>Przydatne na pokazie albo gdy już umiesz grać</small>
              </div>
              <Switch on={s.unlockAll} onChange={(v) => set({ unlockAll: v })} label="Odblokuj wszystko" />
            </div>
            <button
              className="btn ghost"
              onClick={() => {
                if (confirm('Usunąć wszystkie gwiazdki i statystyki?')) {
                  resetProgress();
                  toast('Postępy wyzerowane.');
                }
              }}
            >
              Wyzeruj postępy
            </button>
            <p className="faint" style={{ fontSize: '0.8rem' }}>
              Wszystko zostaje na tym urządzeniu. Dźwięk z mikrofonu jest analizowany lokalnie i nigdzie nie jest wysyłany. Aplikację można zainstalować z menu przeglądarki („Dodaj do ekranu głównego”) i używać offline.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function MicTest() {
  const s = useStore(settingsStore);
  const mic = useMicState();
  const [last, setLast] = useState<string>('—');
  const bar = useRef<HTMLElement>(null);
  useEffect(() => {
    input.start();
    const off = input.subscribe((e) => {
      if (e.type === 'on' && e.source === 'mic') setLast(noteName(e.midi, { system: settingsStore.get().naming, octave: true }));
    });
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const f = audio.lastFrame;
      const db = f && audio.now() - f.time < 0.5 ? f.levelDb : -90;
      if (bar.current) bar.current.style.width = `${Math.max(0, Math.min(100, ((db + 70) / 60) * 100))}%`;
    };
    raf = requestAnimationFrame(loop);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, []);
  if (mic !== 'on') return <p className="faint" style={{ fontSize: '0.85rem' }}>Włącz mikrofon, żeby zobaczyć poziom sygnału i rozpoznawane dźwięki.</p>;
  return (
    <div className="set-row">
      <div className="lbl">
        <span>
          Ostatni dźwięk: <b>{last}</b>
        </span>
        <small>Zagraj kilka klawiszy — pasek powinien wyraźnie drgać ({s.naming === 'pl' ? 'np. C4 = środkowe C' : 'e.g. C4 = middle C'})</small>
      </div>
      <div className="meter">
        <i ref={bar} />
      </div>
    </div>
  );
}

function Tuning({ a4, onApply }: { a4: number; onApply: (a4: number) => void }) {
  const mic = useMicState();
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');

  const calibrate = () => {
    if (mic !== 'on') {
      toast('Najpierw włącz mikrofon.');
      return;
    }
    setBusy(true);
    setInfo('Zagraj i przytrzymaj kilka pojedynczych dźwięków ze środka klawiatury…');
    const samples: number[] = [];
    const off = audio.onFrame((f) => {
      if (f.pitch && f.active.length === 1 && Math.abs(f.pitch.cents) < 60) samples.push(f.pitch.cents);
    });
    setTimeout(() => {
      off();
      setBusy(false);
      const next = estimateA4(samples, a4);
      if (next === null) {
        setInfo('Za mało danych — spróbuj jeszcze raz, grając głośniej.');
        return;
      }
      const med = median(samples);
      onApply(next);
      setInfo(`Pianino jest strojone o ${med > 0 ? '+' : ''}${med.toFixed(0)} centów względem A4 = ${a4} Hz. Ustawiono A4 = ${next} Hz.`);
    }, 5000);
  };

  return (
    <>
      <div className="set-row">
        <div className="lbl">
          <span>Strój: A4 = {a4} Hz</span>
          <small>Starsze pianina bywają rozstrojone — dopasuj automatycznie</small>
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          <button className="btn" onClick={calibrate} disabled={busy}>
            {busy ? 'Słucham…' : 'Dopasuj'}
          </button>
          {a4 !== 440 && (
            <button className="btn ghost" onClick={() => onApply(440)}>
              440
            </button>
          )}
        </div>
      </div>
      {info && <p className="muted" style={{ fontSize: '0.85rem' }}>{info}</p>}
    </>
  );
}

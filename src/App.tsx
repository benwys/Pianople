import { useEffect, useRef, useState } from 'react';
import { go, useRoute } from './router';
import { settingsStore } from './store/settings';
import { useStore } from './store/store';
import { Icon, type IconName } from './ui/Icons';
import { Logo, Mascot } from './ui/kit';
import { MicChip, toggleMic } from './ui/MicChip';
import { onToast, type ToastMsg } from './ui/toast';
import { CalibrationScreen } from './ui/screens/CalibrationScreen';
import { DrillScreen } from './ui/screens/DrillScreen';
import { EarTrainingScreen } from './ui/screens/EarTrainingScreen';
import { FreePlay } from './ui/screens/FreePlay';
import { GlossaryScreen } from './ui/screens/GlossaryScreen';
import { Home } from './ui/screens/Home';
import { LessonScreen } from './ui/screens/LessonScreen';
import { LibraryScreen } from './ui/screens/LibraryScreen';
import { NoteQuizScreen } from './ui/screens/NoteQuizScreen';
import { PathScreen } from './ui/screens/PathScreen';
import { SightReadingScreen } from './ui/screens/SightReadingScreen';
import { SettingsScreen } from './ui/screens/SettingsScreen';
import { SongScreen } from './ui/screens/SongScreen';
import { StatsScreen } from './ui/screens/StatsScreen';
import { TechniqueScreen } from './ui/screens/TechniqueScreen';
import { TrainingScreen } from './ui/screens/TrainingScreen';
import { KitScreen } from './ui/screens/KitScreen';

function Screen({ first, second }: { first?: string; second?: string }) {
  switch (first) {
    case 'sciezka':
      return <PathScreen />;
    case 'lekcja':
      return <LessonScreen id={second ?? ''} />;
    case 'biblioteka':
      return <LibraryScreen />;
    case 'utwor':
      return <SongScreen id={second ?? ''} />;
    case 'wolna-gra':
      return <FreePlay />;
    case 'ustawienia':
      return <SettingsScreen />;
    case 'kalibracja':
      return <CalibrationScreen />;
    case 'statystyki':
      return <StatsScreen />;
    case 'trening':
      if (second === 'nuty') return <NoteQuizScreen />;
      if (second === 'sluch') return <EarTrainingScreen />;
      if (second === 'technika') return <TechniqueScreen />;
      if (second === 'a-vista') return <SightReadingScreen />;
      if (second === 'slowniczek') return <GlossaryScreen />;
      return <TrainingScreen />;
    case 'cwiczenie':
      return <DrillScreen id={second ?? ''} />;
    case 'dev':
      return import.meta.env.DEV ? <KitScreen /> : <Home />;
    default:
      return <Home />;
  }
}

const RAIL: { section: string; path: string; label: string; icon: IconName }[] = [
  { section: 'sciezka', path: '/sciezka', label: 'Ścieżka', icon: 'path' },
  { section: 'biblioteka', path: '/biblioteka', label: 'Utwory', icon: 'library' },
  { section: 'trening', path: '/trening', label: 'Trening', icon: 'target' },
  { section: 'wolna-gra', path: '/wolna-gra', label: 'Graj', icon: 'keys' },
  { section: 'statystyki', path: '/statystyki', label: 'Postępy', icon: 'stats' },
  { section: 'ustawienia', path: '/ustawienia', label: 'Opcje', icon: 'settings' },
];

/** Ekrany „menu” mają szynę nawigacji; ćwiczenia i gry dostają cały ekran. */
function hasRail(first?: string, second?: string): boolean {
  if (!first) return true;
  if (first === 'trening') return !second;
  return first === 'sciezka' || first === 'biblioteka' || first === 'statystyki' || first === 'ustawienia';
}

function Rail({ section }: { section: string }) {
  return (
    <nav className="rail" aria-label="Nawigacja">
      <button className={`rail-logo ${section === '' ? 'on' : ''}`} onClick={() => go('/')} aria-label="Start" title="Start">
        <Logo />
      </button>
      <div className="rail-nav">
        {RAIL.map((r) => (
          <button
            key={r.section}
            className={`rail-item ${section === r.section ? 'on' : ''}`}
            onClick={() => go(r.path)}
            aria-current={section === r.section ? 'page' : undefined}
          >
            <Icon name={r.icon} />
            <span>{r.label}</span>
          </button>
        ))}
      </div>
      <div className="rail-foot">
        <MicChip compact />
      </div>
    </nav>
  );
}

function Onboarding() {
  const s = useStore(settingsStore);
  if (s.onboarded) return null;
  const done = () => settingsStore.set({ onboarded: true });
  return (
    <div className="overlay fixed onboard-overlay">
      <div className="dialog onboard" role="dialog" aria-modal="true" aria-labelledby="onboard-title">
        <div className="onboard-hero">
          <Mascot mood="wave" className="onboard-mascot" />
        </div>
        <div className="onboard-body">
          <span className="badge">Cześć, jestem Pino!</span>
          <h2 id="onboard-title">Witaj w Pianople</h2>
          <ol className="onboard-steps">
            <li>
              <b>1</b>
              <span>Postaw telefon poziomo na pulpicie pianina, mikrofonem w stronę instrumentu.</span>
            </li>
            <li>
              <b>2</b>
              <span>Włącz mikrofon — usłyszę, które klawisze naciskasz. Dźwięk zostaje na tym urządzeniu.</span>
            </li>
            <li>
              <b>3</b>
              <span>Bez pianina? Graj na ekranie, klawiaturze komputera albo przez USB-MIDI.</span>
            </li>
          </ol>
          <div className="row">
            <button
              className="btn primary big"
              onClick={() => {
                done();
                void toggleMic();
              }}
            >
              <Icon name="mic" /> Włącz mikrofon
            </button>
            <button
              className="btn ghost"
              onClick={() => {
                settingsStore.set({ micWanted: false });
                done();
              }}
            >
              Na razie bez
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ToastHost() {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(
    () =>
      onToast((m) => {
        clearTimeout(timer.current);
        if (m) {
          setLeaving(false);
          setMsg(m);
        } else {
          setLeaving(true);
          timer.current = setTimeout(() => setMsg(null), 260);
        }
      }),
    [],
  );
  if (!msg) return null;
  return (
    <div key={msg.id} className={`toast ${leaving ? 'out' : ''}`} role="status">
      {msg.mood && <Mascot mood={msg.mood} className="toast-mascot" />}
      <span>{msg.text}</span>
    </div>
  );
}

export function App() {
  const [first, second] = useRoute();
  const rail = hasRail(first, second);
  const section = first === 'lekcja' ? 'sciezka' : first === 'utwor' ? 'biblioteka' : first === 'kalibracja' ? 'ustawienia' : first === 'cwiczenie' ? 'trening' : (first ?? '');
  return (
    <div className={`app ${rail ? 'has-rail' : ''}`}>
      {rail && <Rail section={section} />}
      <main className="main">
        <Screen key={`${first ?? ''}/${second ?? ''}`} first={first} second={second} />
      </main>
      <Onboarding />
      <ToastHost />
      <div className="rotate-hint" aria-hidden="true">
        <div className="rotate-phone">
          <Mascot mood="wow" className="rotate-mascot" />
        </div>
        <h2>Obróć telefon</h2>
        <p>Pianople działa poziomo — wtedy cała klawiatura mieści się na ekranie.</p>
      </div>
    </div>
  );
}

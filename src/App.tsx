import { useEffect, useState } from 'react';
import { useRoute } from './router';
import { settingsStore } from './store/settings';
import { useStore } from './store/store';
import { Icon } from './ui/Icons';
import { toggleMic } from './ui/MicChip';
import { onToast } from './ui/toast';
import { CalibrationScreen } from './ui/screens/CalibrationScreen';
import { EarTrainingScreen } from './ui/screens/EarTrainingScreen';
import { FreePlay } from './ui/screens/FreePlay';
import { Home } from './ui/screens/Home';
import { LessonScreen } from './ui/screens/LessonScreen';
import { LibraryScreen } from './ui/screens/LibraryScreen';
import { NoteQuizScreen } from './ui/screens/NoteQuizScreen';
import { PathScreen } from './ui/screens/PathScreen';
import { SettingsScreen } from './ui/screens/SettingsScreen';
import { SongScreen } from './ui/screens/SongScreen';
import { StatsScreen } from './ui/screens/StatsScreen';
import { TrainingScreen } from './ui/screens/TrainingScreen';

function Screen() {
  const [first, second] = useRoute();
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
      return <TrainingScreen />;
    default:
      return <Home />;
  }
}

function Onboarding() {
  const s = useStore(settingsStore);
  if (s.onboarded) return null;
  const done = () => settingsStore.set({ onboarded: true });
  return (
    <div className="overlay" style={{ position: 'fixed', zIndex: 60 }}>
      <div className="dialog">
        <h2>Witaj w Pianople!</h2>
        <ol className="muted" style={{ margin: 0, paddingLeft: 20, display: 'grid', gap: 6 }}>
          <li>Postaw telefon poziomo na pulpicie nutowym pianina, mikrofonem w stronę instrumentu.</li>
          <li>Włącz mikrofon — dzięki temu aplikacja słyszy, które klawisze naciskasz. Dźwięk jest analizowany tylko na tym urządzeniu.</li>
          <li>Nie masz pianina pod ręką? Graj na klawiaturze ekranowej, na klawiaturze komputera albo podłącz pianino cyfrowe przez USB-MIDI.</li>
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
            className="btn big"
            onClick={() => {
              settingsStore.set({ micWanted: false });
              done();
            }}
          >
            Na razie bez mikrofonu
          </button>
        </div>
      </div>
    </div>
  );
}

function ToastHost() {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => onToast(setMsg), []);
  return msg ? (
    <div className="toast" role="status">
      {msg}
    </div>
  ) : null;
}

export function App() {
  return (
    <div className="app">
      <Screen />
      <Onboarding />
      <ToastHost />
      <div className="rotate-hint" aria-hidden="true">
        <Icon name="rotate" />
        <h2>Obróć telefon</h2>
        <p>Pianople działa w orientacji poziomej — wtedy klawiatura mieści się na ekranie.</p>
      </div>
    </div>
  );
}

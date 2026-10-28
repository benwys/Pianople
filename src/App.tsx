import { useEffect, useRef, useState } from 'react';
import { audio } from './audio/AudioEngine';
import { compareVersions } from './data/changelog';
import { go, useRoute } from './router';
import { watchDayRollover } from './store/daily';
import { progressStore } from './store/progress';
import { settingsStore } from './store/settings';
import { requestPersistence } from './store/storage';
import { onPersistError, useStore } from './store/store';
import { Icon, type IconName } from './ui/Icons';
import { Logo, Mascot, Switch } from './ui/kit';
import { DiagHost } from './ui/DiagHost';
import { AUTO_DIAG_AVAILABLE } from './ui/autoDiag';
import { MicChip, toggleMic } from './ui/MicChip';
import { onToast, toast, type ToastMsg } from './ui/toast';
import { WhatsNew } from './ui/WhatsNew';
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
import { PlanScreen } from './ui/screens/PlanScreen';
import { SightReadingScreen } from './ui/screens/SightReadingScreen';
import { SettingsScreen } from './ui/screens/SettingsScreen';
import { SongScreen } from './ui/screens/SongScreen';
import { StatsScreen } from './ui/screens/StatsScreen';
import { TechniqueScreen } from './ui/screens/TechniqueScreen';
import { TrainingScreen } from './ui/screens/TrainingScreen';
import { KitScreen } from './ui/screens/KitScreen';

function Screen({ first, second, third }: { first?: string; second?: string; third?: string }) {
  switch (first) {
    case 'sciezka':
      return <PathScreen />;
    case 'lekcja':
      return <LessonScreen id={second ?? ''} />;
    case 'biblioteka':
      return <LibraryScreen />;
    case 'utwor':
      return <SongScreen id={second ?? ''} />;
    case 'plan':
      return <PlanScreen id={second ?? ''} step={third} />;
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

function Rail({ section, inert }: { section: string; inert?: boolean }) {
  return (
    <nav className="rail" aria-label="Nawigacja" inert={inert || undefined}>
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
  const dialog = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!s.onboarded) dialog.current?.focus({ preventScroll: true });
  }, [s.onboarded]);
  if (s.onboarded) return null;
  const done = () => settingsStore.set({ onboarded: true, seenVersion: __APP_VERSION__ });
  return (
    <div className="overlay fixed onboard-overlay">
      <div className="dialog onboard" role="dialog" aria-modal="true" aria-labelledby="onboard-title" tabIndex={-1} ref={dialog}>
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
              <span>Włącz mikrofon — usłyszę, które klawisze naciskasz. Dźwięk z mikrofonu jest analizowany na tym urządzeniu.</span>
            </li>
            <li>
              <b>3</b>
              <span>Bez pianina? Graj na ekranie, klawiaturze komputera albo przez USB-MIDI.</span>
            </li>
          </ol>
          {AUTO_DIAG_AVAILABLE && (
            <div className="set-row">
              <div className="lbl">
                <span>Wysyłaj nagrania ćwiczeń do diagnostyki</span>
                <small>
                  Dźwięk z mikrofonu, dane detektora, model urządzenia i nazwa mikrofonu trafiają na serwer autora aplikacji, żeby ulepszać
                  rozpoznawanie dźwięku. Domyślnie włączone; wyłączysz to też w Ustawieniach → Mikrofon.
                </small>
              </div>
              <Switch on={s.autoDiag} onChange={(v) => settingsStore.set({ autoDiag: v })} label="Wysyłaj nagrania ćwiczeń do diagnostyki" />
            </div>
          )}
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
      {msg.action ? (
        <button type="button" onClick={msg.action}>
          {msg.text}
        </button>
      ) : (
        <span>{msg.text}</span>
      )}
    </div>
  );
}

export function App() {
  const [first, second, third] = useRoute();
  const rail = hasRail(first, second);
  const section = first === 'lekcja' ? 'sciezka' : first === 'utwor' ? 'biblioteka' : first === 'kalibracja' ? 'ustawienia' : first === 'cwiczenie' ? 'trening' : (first ?? '');
  const s = useStore(settingsStore);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const routeRef = useRef(first);
  routeRef.current = first;

  // Opóźnienie mikrofonu mierzy się samo na kliknięciach metronomu (mikrofon słyszy głośnik). Pewny pomiar, który
  // różni się od ustawienia, poprawia kompensację; w kreatorze kalibracji decyduje kreator.
  useEffect(
    () =>
      audio.onClickHeard(() => {
        const m = audio.measuredLatency;
        if (!m || m.pairs < 8 || routeRef.current === 'kalibracja') return;
        const cur = settingsStore.get().latencyMs;
        if (Math.abs(m.latencyMs - cur) < 20) return;
        settingsStore.set({ latencyMs: m.latencyMs });
        audio.configure({ latencyMs: m.latencyMs });
        toast(`Opóźnienie mikrofonu: ${m.latencyMs} ms (było ${cur} ms) — zmierzone na kliknięciach metronomu.`, 6000);
      }),
    [],
  );

  // Zapis się nie udał (pełna pamięć, tryb prywatny) — jedna rada na sesję, żeby nie zasypać toastami.
  useEffect(() => watchDayRollover(), []);

  useEffect(() => {
    let warned = false;
    return onPersistError(() => {
      if (warned) return;
      warned = true;
      toast('Nie mogę zapisać postępów — pamięć przeglądarki jest pełna albo zablokowana. Zrób kopię: Postępy → Kopia.', 10000);
    });
  }, []);

  // Trwałą pamięć prosimy dopiero, gdy jest co chronić — od razu albo po pierwszej sesji w historii.
  useEffect(() => {
    if (progressStore.get().history.length > 0) {
      void requestPersistence();
      return;
    }
    const off = progressStore.subscribe(() => {
      if (progressStore.get().history.length === 0) return;
      off();
      void requestPersistence();
    });
    return off;
  }, []);

  // „Co nowego” raz na wersję, tylko na ekranach z szyną (nie w środku ćwiczenia).
  useEffect(() => {
    if (!rail || !s.onboarded) return;
    if (s.seenVersion && compareVersions(s.seenVersion, __APP_VERSION__) >= 0) return;
    setWhatsNewOpen(true);
  }, [rail, s.onboarded, s.seenVersion]);

  return (
    <div className={`app ${rail ? 'has-rail' : ''}`}>
      <a
        className="skip-link"
        href="#main"
        inert={!s.onboarded || undefined}
        onClick={(e) => {
          // trasa żyje w hashu — nie pozwalamy, żeby #main podmienił adres ekranu
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        Przejdź do treści
      </a>
      {rail && <Rail section={section} inert={!s.onboarded} />}
      <main className="main" id="main" tabIndex={-1} inert={!s.onboarded || undefined}>
        <Screen key={`${first ?? ''}/${second ?? ''}${third ? `/${third}` : ''}`} first={first} second={second} third={third} />
      </main>
      <Onboarding />
      <WhatsNew open={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} />
      <DiagHost />
      <ToastHost />
      <div className="rotate-hint" role="alert">
        <div className="rotate-phone">
          <Mascot mood="wow" className="rotate-mascot" />
        </div>
        <h2>Obróć telefon</h2>
        <p>Pianople działa poziomo — wtedy cała klawiatura mieści się na ekranie.</p>
      </div>
    </div>
  );
}

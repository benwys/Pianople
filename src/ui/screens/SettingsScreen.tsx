import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { audio } from '../../audio/AudioEngine';
import { estimateA4, TUNING_MIN_NOTES, TUNING_SPREAD_WARN, type TuningSample } from '../../audio/calibration';
import { input } from '../../input/InputHub';
import { noteName, type NamingSystem } from '../../music/theory';
import { go } from '../../router';
import { dailyStore } from '../../store/daily';
import { plansStore } from '../../store/plans';
import { resetProgress } from '../../store/progress';
import { STORE_REGISTRY } from '../../store/registry';
import { settingsStore, type Settings } from '../../store/settings';
import { formatBytes, storageInfo, type StorageInfo } from '../../store/storage';
import { useStore } from '../../store/store';
import { AUTO_DIAG_AVAILABLE } from '../autoDiag';
import { openDiagnostics } from '../DiagHost';
import { Icon, type IconName } from '../Icons';
import { Group, Knob, Mascot, Seg, Sheet, Stepper, Switch, Tabs, Toggle, TopBar } from '../kit';
import { MicChip, micLevel, toggleMic, useMicState } from '../MicChip';
import { toast } from '../toast';
import { WhatsNew } from '../WhatsNew';
import './settings.css';

type TabId = 'mikrofon' | 'wejscia' | 'widok' | 'postepy';

const TABS: { v: TabId; label: string; icon: IconName }[] = [
  { v: 'mikrofon', label: 'Mikrofon', icon: 'mic' },
  { v: 'wejscia', label: 'Wejścia', icon: 'plug' },
  { v: 'widok', label: 'Widok', icon: 'eye' },
  { v: 'postepy', label: 'Postępy', icon: 'trophy' },
];

const NAMINGS: { v: NamingSystem; label: string; title: string }[] = [
  { v: 'pl', label: 'C D E F G A H', title: 'Polskie nazwy — H zamiast B' },
  { v: 'intl', label: 'C D E F G A B', title: 'Nazwy międzynarodowe' },
  { v: 'solfege', label: 'Do Re Mi', title: 'Solfège — Do, Re, Mi…' },
];

const GOAL_OPTIONS = [5, 10, 15, 20, 30].map((v) => ({ v, label: String(v), title: `${v} minut` }));

// Diagnostyka w Postępach: wersje schematów i sklepy wczytane awaryjnie (health nie zmienia się po starcie).
const STORE_VERSIONS = [...new Set(STORE_REGISTRY.map((entry) => entry.schema.version))].join(', ');
const STORE_BLOCKED = STORE_REGISTRY.filter((entry) => entry.store.health.blocked).length;
const STORE_REPAIRED = STORE_REGISTRY.filter((entry) => entry.store.health.status === 'repaired').length;

const KEY_ROWS: { label: string; keys: string[]; black: number[] }[] = [
  { label: 'C3', keys: ['Z', 'S', 'X', 'D', 'C', 'V', 'G', 'B', 'H', 'N', 'J', 'M'], black: [1, 3, 6, 8, 10] },
  { label: 'C4', keys: ['Q', '2', 'W', '3', 'E', 'R', '5', 'T', '6', 'Y', '7', 'U'], black: [1, 3, 6, 8, 10] },
];

export function SettingsScreen() {
  const s = useStore(settingsStore);
  const autoDiag = AUTO_DIAG_AVAILABLE && s.autoDiag;
  const mic = useMicState();
  const [demo, setDemo] = useState(audio.loopback);
  const [tab, setTab] = useState<TabId>('mikrofon');
  const [resetOpen, setResetOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [storage, setStorage] = useState<StorageInfo | null>(null);
  const midiNames = useSyncExternalStore(
    (l) => input.onMidiChange(l),
    () => input.midiInputs.join('\n'),
    () => '',
  );
  const midiDevices = midiNames ? midiNames.split('\n') : [];
  const set = (patch: Partial<Settings>) => {
    settingsStore.set(patch);
    if ('a4' in patch || 'sensitivity' in patch || 'latencyMs' in patch) {
      const n = settingsStore.get();
      audio.configure({ a4: n.a4, sensitivity: n.sensitivity, latencyMs: n.latencyMs });
    }
  };
  const confirmReset = () => {
    resetProgress();
    // wyniki kroków „Krok po kroku” i zapamiętany plan dnia wynikają z postępów — znikają razem z nimi
    plansStore.replace({ songs: {} });
    dailyStore.replace({});
    setResetOpen(false);
    toast('Postępy wyzerowane.');
  };

  useEffect(() => {
    // Mikrofon, klawiatura i MIDI mają być gotowe także wtedy, gdy zakładka
    // „Mikrofon” nie jest otwarta (np. lista urządzeń w „Wejściach”).
    input.start();
  }, []);

  // Stan pamięci i rozmiar danych odświeżamy przy wejściu w „Postępy” (mógł właśnie zadziałać requestPersistence).
  useEffect(() => {
    if (tab !== 'postepy') return;
    let live = true;
    void storageInfo().then((info) => {
      if (live) setStorage(info);
    });
    return () => {
      live = false;
    };
  }, [tab]);

  // audio.loopback zmienia się razem ze stanem mikrofonu. Trzymamy go też lokalnie,
  // żeby przełączenie trybu pokazowego przy działającym mikrofonie od razu odświeżyło UI.
  useEffect(() => {
    setDemo(audio.loopback);
  }, [mic]);

  const activeTab = TABS.find((t) => t.v === tab) ?? TABS[0];

  return (
    <div className="screen se-screen">
      <TopBar title="Ustawienia" sub="Mikrofon, wejścia, widok i postępy">
        <MicChip />
      </TopBar>

      <Tabs tabs={TABS} value={tab} onChange={setTab} label="Ustawienia" />

      <div className="panel tab-panel se-panel" role="tabpanel" aria-label={activeTab.label}>
        {tab === 'mikrofon' && (
          <div className="se-tab-grid se-mic-grid">
            <Group label="Wejście" className="se-group se-mic-left">
              <div className="set-row enter" style={{ ['--i' as string]: 0 }}>
                <div className="lbl">
                  <span>Mikrofon</span>
                  <small className="se-status" role="status" aria-live="polite">
                    <span className={`led ${mic === 'on' ? (demo ? 'wait' : 'on') : mic === 'starting' ? 'wait' : mic === 'off' ? '' : 'bad'}`} aria-hidden="true" />
                    <span className="se-status-text clamp-2" title={micStatus(mic, demo)}>
                      {micStatus(mic, demo)}
                    </span>
                  </small>
                </div>
                <Switch on={mic === 'on' && !demo} onChange={() => void toggleMic()} label="Mikrofon" disabled={mic === 'starting'} />
              </div>

              <MicTest naming={s.naming} />

              <p className="se-hint se-wide">
                Wskaźnik pokazuje poziom z ostatniej chwili. Dźwięk jest analizowany lokalnie na żywo;{' '}
                {autoDiag
                  ? 'nagrania ćwiczeń (dźwięk, dane detektora, model urządzenia, nazwa mikrofonu) trafiają na serwer autora aplikacji, dopóki włączone jest „Wysyłaj nagrania ćwiczeń do diagnostyki”.'
                  : 'nagranie diagnostyczne wysyłasz tylko sam, przyciskiem w oknie diagnostyki.'}
              </p>

              <div className="row se-cal-row enter" style={{ ['--i' as string]: 2 }}>
                <button className="btn primary se-cal" onClick={() => go('/kalibracja')}>
                  <Icon name="sliders" /> Kreator kalibracji
                </button>
                <button className="btn ghost se-diag" onClick={openDiagnostics} title="Nagranie diagnostyczne">
                  <span className="led rec" aria-hidden="true" /> Diagnostyka
                </button>
              </div>

              {AUTO_DIAG_AVAILABLE && (
                <div className="set-row enter" style={{ ['--i' as string]: 3 }}>
                  <div className="lbl">
                    <span>Wysyłaj nagrania ćwiczeń do diagnostyki</span>
                    <small className="se-desc">
                      Dźwięk z mikrofonu, dane detektora, model urządzenia i nazwa mikrofonu trafiają na serwer autora aplikacji, żeby ulepszać
                      rozpoznawanie dźwięku. Domyślnie włączone; nieudaną wysyłkę ponawiamy.
                    </small>
                  </div>
                  <Switch on={s.autoDiag} onChange={(v) => set({ autoDiag: v })} label="Wysyłaj nagrania ćwiczeń do diagnostyki" />
                </div>
              )}
            </Group>

            <Group label="Strojenie" className="se-group se-tuning-group">
              <div className="se-tuning enter" style={{ ['--i' as string]: 0 }}>
                <Knob
                  label="Czułość"
                  value={s.sensitivity}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => set({ sensitivity: v })}
                  format={(v) => String(Math.round(v * 100))}
                />
                <div className="se-latency">
                  <Stepper
                    label="Opóźnienie"
                    value={s.latencyMs}
                    min={0}
                    max={200}
                    step={10}
                    onChange={(v) => set({ latencyMs: v })}
                    format={(v) => `${v} ms`}
                    ariaLabel="Kompensacja opóźnienia w milisekundach"
                  />
                </div>
              </div>

              <Tuning a4={s.a4} onApply={(a4) => set({ a4 })} />
            </Group>
          </div>
        )}

        {tab === 'wejscia' && (
          <div className="se-tab-grid se-inputs-grid">
            <div className="se-col">
              <Group label="USB-MIDI" className="se-group">
                <div className="se-midi enter" style={{ ['--i' as string]: 0 }}>
                  <span className="se-midi-ico" aria-hidden="true">
                    <Icon name="usb" />
                  </span>
                  <div className="se-midi-txt">
                    <span className="label se-midi-label">Urządzenia</span>
                    {midiDevices.length > 0 ? (
                      <ul className="se-midi-list">
                        {midiDevices.map((name, i) => (
                          <li key={`${name}-${i}`} className="se-midi-device" title={name}>
                            {name}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="se-midi-empty" title="nie wykryto — podłącz kabel i odśwież (Chrome/Edge/Android)">
                        nie wykryto — podłącz kabel i odśwież (Chrome/Edge/Android)
                      </p>
                    )}
                  </div>
                </div>
                <div className="set-row enter" style={{ ['--i' as string]: 1 }}>
                  <div className="lbl">
                    <span>Syntezator dla MIDI</span>
                    <small className="se-desc">Gdy pianino cyfrowe ma wyciszone głośniki</small>
                  </div>
                  <Switch on={s.synthForMidi} onChange={(v) => set({ synthForMidi: v })} label="Syntezator dla MIDI" />
                </div>
              </Group>

              <Group label="Bez pianina" className="se-group">
                <div className="set-row enter" style={{ ['--i' as string]: 2 }}>
                  <div className="lbl">
                    <span>Tryb pokazowy</span>
                    <small className="se-desc">Detektor słucha wbudowanego syntezatora — w ćwiczeniu użyj przycisku „Pokaz”</small>
                  </div>
                  <Switch
                    on={mic === 'on' && demo}
                    onChange={(v) => {
                      setDemo(v);
                      if (v) {
                        void audio.startLoopback({ a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs }).catch(() => {
                          setDemo(false);
                          toast('Nie udało się włączyć trybu pokazowego.');
                        });
                      } else {
                        audio.stopMic();
                      }
                    }}
                    label="Tryb pokazowy"
                  />
                </div>
              </Group>
            </div>

            <Group label="Klawiatura komputera" className="se-group se-keyboard-group">
              <div className="se-kbd enter" style={{ ['--i' as string]: 0 }} role="group" aria-label="Mapa klawiatury komputera">
                {KEY_ROWS.map((row) => (
                  <div className="se-kbd-row" key={row.label}>
                    <span className="se-kbd-oct">{row.label}</span>
                    <span className="se-keys">
                      {row.keys.map((key, i) => (
                        <kbd key={key} className={`se-key ${row.black.includes(i) ? 'is-black' : ''}`}>
                          {key}
                        </kbd>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
              <p className="se-kbd-foot">
                <kbd className="se-key se-key-mini">−</kbd>
                <span> i </span>
                <kbd className="se-key se-key-mini">=</kbd>
                <span> zmieniają oktawę</span>
              </p>
              <p className="se-hint se-wide">Górny rząd gra od C4, dolny od C3. Czarne kapsle to czarne klawisze — nie musisz nic klikać, graj od razu.</p>
            </Group>
          </div>
        )}

        {tab === 'widok' && (
          <div className="se-tab-grid se-view-grid">
            <Group label="Nazwy i podpisy" className="se-group se-view-group">
              <div className="se-field enter" style={{ ['--i' as string]: 0 }}>
                <div className="lbl">
                  <span>Nazwy dźwięków</span>
                  <small className="se-desc">Po polsku dźwięk między A i C to H</small>
                </div>
                <Seg<NamingSystem> value={s.naming} options={NAMINGS} onChange={(v) => set({ naming: v })} size="sm" full label="Nazwy dźwięków" className="se-naming" />
                <p className="se-hint se-wide">H to polskie B. Solfège (Do, Re, Mi) pomaga śpiewać melodie.</p>
              </div>
              <div className="set-row enter" style={{ ['--i' as string]: 1 }}>
                <div className="lbl">
                  <span>Podpisy na klawiszach</span>
                  <small className="se-desc">Nazwy dźwięków na klawiszach i nutach</small>
                </div>
                <Toggle on={s.showLabels} onChange={(v) => set({ showLabels: v })} label="Podpisy" title="Podpisy na klawiszach" />
              </div>
              <div className="set-row enter" style={{ ['--i' as string]: 2 }}>
                <div className="lbl">
                  <span>Numery palców</span>
                  <small className="se-desc">Podpowiedzi, którym palcem zagrać</small>
                </div>
                <Toggle on={s.showFingers} onChange={(v) => set({ showFingers: v })} label="Palce" title="Numery palców" />
              </div>
            </Group>

            <Group label="Metronom i cel" className="se-group se-view-group">
              <div className="set-row enter" style={{ ['--i' as string]: 3 }}>
                <div className="lbl">
                  <span>Metronom w tempie</span>
                  <small className="se-desc">Klik w trybie „w tempie”</small>
                </div>
                <Toggle on={s.metronome} onChange={(v) => set({ metronome: v })} label="Metronom" title="Metronom w tempie" />
              </div>
              <div className="set-row se-metro-row enter" style={{ ['--i' as string]: 4 }}>
                <div className="lbl">
                  <span>Głośność metronomu</span>
                  <small className="se-desc">0,1–1, domyślnie 0,6</small>
                </div>
                <Knob
                  label="Głośność"
                  value={s.metronomeVolume}
                  min={0.1}
                  max={1}
                  step={0.05}
                  onChange={(v) => set({ metronomeVolume: v })}
                  format={(v) => String(Math.round(v * 100))}
                />
              </div>
              <div className="set-row enter" style={{ ['--i' as string]: 5 }}>
                <div className="lbl">
                  <span>Dzienny cel</span>
                  <small className="se-desc">Ile minut chcesz ćwiczyć każdego dnia</small>
                </div>
                <div className="se-goal">
                  <Seg<number> value={s.dailyGoalMin} options={GOAL_OPTIONS} onChange={(v) => set({ dailyGoalMin: v })} size="sm" label="Dzienny cel w minutach" />
                  <span className="se-unit">min</span>
                </div>
              </div>
            </Group>
          </div>
        )}

        {tab === 'postepy' && (
          <div className="se-tab-grid se-progress-grid">
            <Group label="Lekcje" className="se-group se-progress-group">
              <div className="set-row enter" style={{ ['--i' as string]: 0 }}>
                <div className="lbl">
                  <span>Odblokuj wszystkie lekcje</span>
                  <small className="se-desc">Przydatne na pokazie albo gdy już umiesz grać</small>
                </div>
                <Switch on={s.unlockAll} onChange={(v) => set({ unlockAll: v })} label="Odblokuj wszystkie lekcje" />
              </div>
              <div className="set-row se-version-row enter" style={{ ['--i' as string]: 1 }}>
                <div className="lbl">
                  <span>Wersja {__APP_VERSION__}</span>
                  <small className="se-desc">Sprawdź, co nowego w Pianople</small>
                </div>
                <button className="btn sm ghost se-whats-new" onClick={() => setWhatsNewOpen(true)}>
                  <Icon name="sparkle" /> Co nowego
                </button>
              </div>
              <div className="se-reset-wrap enter" style={{ ['--i' as string]: 2 }}>
                <button className="btn ghost se-reset" onClick={() => setResetOpen(true)}>
                  <Icon name="trash" /> Wyzeruj postępy
                </button>
              </div>
            </Group>

            <Group label="Prywatność i instalacja" className="se-group se-privacy-group">
              <div className="well se-privacy">
                <p className="se-privacy-text">
                  Postępy i ustawienia zostają w pamięci tej przeglądarki. Dźwięk z mikrofonu jest analizowany lokalnie na żywo, ale{' '}
                  {autoDiag
                    ? 'nagrania ćwiczeń (dźwięk, dane detektora, model urządzenia, nazwa mikrofonu) są wysyłane na serwer autora aplikacji, dopóki włączone jest „Wysyłaj nagrania ćwiczeń do diagnostyki”.'
                    : 'nagranie diagnostyczne wysyłasz tylko sam, z okna diagnostyki.'}{' '}
                  Aplikację możesz zainstalować z menu przeglądarki („Dodaj do ekranu głównego”) i używać offline.
                </p>
                <p className="se-privacy-text se-privacy-more se-wide">
                  Postępy zapisują się w pamięci przeglądarki. Wyczyszczenie danych strony usunie je tak samo jak przycisk „Wyzeruj postępy”.
                </p>
              </div>
              <div className="se-storage enter" style={{ ['--i' as string]: 1 }} role="status" aria-live="polite">
                <div className="se-storage-state">
                  <span className={`led ${storage?.persisted === true ? 'on' : 'wait'}`} aria-hidden="true" />
                  <span className="se-storage-text">
                    {storage?.persisted === true
                      ? 'Pamięć trwała'
                      : 'Przeglądarka może usunąć dane (Safari po 7 dniach bez otwierania, chyba że aplikacja jest na ekranie głównym)'}
                  </span>
                </div>
                <div className="se-storage-size">
                  Dane Pianople: {storage ? formatBytes(storage.appBytes) : '—'}
                  {storage && storage.rescueBytes > 0 ? ` (+ ${formatBytes(storage.rescueBytes)} w kopiach ratunkowych)` : ''}
                </div>
                <div className="se-storage-size">
                  Schematy sklepów: {STORE_VERSIONS}
                  {STORE_BLOCKED > 0
                    ? ` · zapis wstrzymany w ${STORE_BLOCKED}`
                    : STORE_REPAIRED > 0
                      ? ` · naprawione przy wczytaniu: ${STORE_REPAIRED}`
                      : ' · bez błędów'}
                </div>
              </div>
            </Group>
          </div>
        )}
      </div>

      {resetOpen && (
        <Sheet title="Wyzerować postępy?" onClose={() => setResetOpen(false)}>
          <div className="se-sheet">
            <Mascot mood="sad" className="se-sheet-pino" />
            <p className="se-sheet-text">Usuniesz wszystkie gwiazdki, wyniki utworów i statystyki z tego urządzenia. Tej operacji nie można cofnąć.</p>
          </div>
          <div className="row se-sheet-actions">
            <button className="btn danger" onClick={confirmReset}>
              Tak, wyzeruj
            </button>
            <button className="btn ghost" onClick={() => setResetOpen(false)}>
              Anuluj
            </button>
          </div>
        </Sheet>
      )}

      <WhatsNew open={whatsNewOpen} onClose={() => setWhatsNewOpen(false)} />
    </div>
  );
}

function micStatus(mic: ReturnType<typeof useMicState>, demo: boolean): string {
  if (mic === 'on') return demo ? 'tryb pokazowy (syntezator)' : 'nasłuchuje';
  if (mic === 'starting') return 'włączam mikrofon…';
  if (mic === 'paused') return 'wstrzymany — dotknij, żeby wznowić';
  return audio.errorText || 'wyłączony';
}

/** Poziom sygnału na żywo (bez renderów Reacta) i ostatnio rozpoznany dźwięk. */
function MicTest({ naming }: { naming: NamingSystem }) {
  const mic = useMicState();
  const [lastMidi, setLastMidi] = useState<number | null>(null);
  const vu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const off = input.subscribe((e) => {
      if (e.type === 'on' && e.source === 'mic') setLastMidi(e.midi);
    });
    let raf = 0;
    let shown = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const v = micLevel();
      // szybki atak, spokojniejsze opadanie — jak wychył miernika
      shown = v > shown ? v : shown * 0.88 + v * 0.12;
      vu.current?.style.setProperty('--v', shown.toFixed(3));
    };
    raf = requestAnimationFrame(loop);
    return () => {
      off();
      cancelAnimationFrame(raf);
    };
  }, []);

  const last = lastMidi === null ? '—' : noteName(lastMidi, { system: naming, octave: true });

  return (
    <>
      <div className="se-meter-row enter" style={{ ['--i' as string]: 1 }}>
        <div className="vu se-vu" ref={vu} aria-hidden="true">
          <i />
          {mic !== 'on' && <span className="se-vu-off">mikrofon wyłączony</span>}
        </div>
        <div className="se-last" aria-label={`Ostatnio rozpoznany dźwięk: ${last}`}>
          <span className="lcd se-last-lcd">{last}</span>
          <span className="label">Ostatni</span>
        </div>
      </div>
      <p className="se-hint se-desc">
        {mic === 'on' ? 'Zagraj kilka klawiszy — pasek powinien wyraźnie drgać.' : 'Włącz mikrofon, żeby zobaczyć poziom sygnału i rozpoznawane dźwięki.'}
      </p>
    </>
  );
}

/** Strój A4: 8 s nasłuchu, mediana każdego dźwięku, potem mediana dźwięków i automatyczne dopasowanie. */
function Tuning({ a4, onApply }: { a4: number; onApply: (a4: number) => void }) {
  const mic = useMicState();
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState('');
  const offRef = useRef<null | (() => void)>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      offRef.current?.();
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const calibrate = () => {
    if (mic !== 'on') {
      toast('Najpierw włącz mikrofon.');
      return;
    }
    if (timerRef.current) return;
    setBusy(true);
    setInfo(`Zagraj po kolei co najmniej ${TUNING_MIN_NOTES} różne dźwięki ze środka klawiatury, każdy przytrzymaj chwilę…`);
    const samples: TuningSample[] = [];
    offRef.current = audio.onFrame((f) => {
      if (f.pitch && f.active.length === 1 && f.active[0] === f.pitch.midi && Math.abs(f.pitch.cents) < 60) samples.push({ midi: f.pitch.midi, cents: f.pitch.cents });
    });
    timerRef.current = setTimeout(() => {
      offRef.current?.();
      offRef.current = null;
      timerRef.current = null;
      setBusy(false);
      const next = estimateA4(samples, a4);
      if (next === null) {
        setInfo(`Za mało danych — zagraj co najmniej ${TUNING_MIN_NOTES} różne dźwięki, każdy dłużej i głośniej.`);
        return;
      }
      const med = next.cents;
      onApply(next.a4);
      const uneven = next.spread >= TUNING_SPREAD_WARN ? ` Strój jest nierówny (rozrzut ${Math.round(next.spread)} centów) — to jego środek.` : '';
      setInfo(`Pianino jest strojone o ${med > 0 ? '+' : ''}${med.toFixed(0)} centów względem A4 = ${a4} Hz (${next.notes.length} dźwięków). Ustawiono A4 = ${next.a4} Hz.${uneven}`);
    }, 8000);
  };

  return (
    <>
      <div className="se-tune enter" style={{ ['--i' as string]: 1 }}>
        <span className="lcd se-a4">A4 {a4} Hz</span>
        <div className="se-tune-btns">
          <button className="btn sm" onClick={calibrate} disabled={busy}>
            {busy ? (
              <>
                <span className="led rec" aria-hidden="true" /> Słucham…
              </>
            ) : (
              'Dopasuj'
            )}
          </button>
          {a4 !== 440 && (
            <button className="btn sm ghost" onClick={() => onApply(440)} disabled={busy}>
              440
            </button>
          )}
        </div>
      </div>
      <p className="se-tune-info muted clamp-2" aria-live="polite">
        {info}
      </p>
    </>
  );
}

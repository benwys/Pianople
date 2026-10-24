import { useEffect, useRef, useState, type ReactNode } from 'react';
import { audio, type ClickHeard, type MicState } from '../../audio/AudioEngine';
import {
  centsFrom,
  checkChord,
  estimateA4,
  estimateLatency,
  latencyFromClicks,
  median,
  percentile,
  recommendSensitivity,
  tuningByNote,
  TUNING_MIN_NOTES,
  TUNING_SPREAD_WARN,
  type ChordCheck,
  type LatencyEstimate,
  type TuningSample,
} from '../../audio/calibration';
import type { FrameMessage } from '../../audio/protocol';
import { noteName } from '../../music/theory';
import { goUp } from '../../router';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { Icon } from '../Icons';
import { Group, Mascot, TopBar, type Mood } from '../kit';
import { MicChip, useMicState } from '../MicChip';
import { toast } from '../toast';
import '../calibration.css';

const STEPS = [
  {
    label: 'Mikrofon',
    short: 'Ustawienie i zgoda',
    title: 'Ustaw mikrofon',
    instruction: 'Połóż telefon poziomo na pulpicie nutowym, mikrofonem w stronę strun. Kreator potrzebuje prawdziwego mikrofonu — tryb pokazowy nie wystarczy.',
  },
  {
    label: 'Cisza',
    short: 'Szum tła',
    title: 'Zmierz szum tła',
    instruction: 'Przez 4 sekundy nie graj, nie mów i nie dotykaj telefonu. Zmierzymy rozkład poziomu tła i policzymy fałszywe dźwięki.',
  },
  {
    label: 'Dźwięki',
    short: 'Trzy pojedyncze nuty',
    title: 'Zagraj trzy pojedyncze dźwięki',
    instruction: 'Zagraj pojedynczo C4, G4 i C5. Na każdy dźwięk czekamy do 8 sekund i sprawdzamy wysokość oraz poziom.',
  },
  {
    label: 'Akord',
    short: 'C-dur jednym ruchem',
    title: 'Zagraj akord C-dur',
    instruction: 'Zagraj razem C4, E4 i G4. Akord przejdzie, jeśli detektor usłyszy wszystkie trzy dźwięki jednocześnie w ciągu 1,5 s.',
  },
  {
    label: 'Rytm',
    short: 'Opóźnienie klik–dźwięk',
    title: 'Zmierz opóźnienie',
    instruction: 'Mikrofon zmierzy, kiedy słyszy 8 kliknięć z głośnika — wtedy nie graj. Na słuchawkach zagrasz razem z nimi.',
  },
  {
    label: 'Wynik',
    short: 'Nowe ustawienia detektora',
    title: 'Podsumowanie kalibracji',
    instruction: 'Porównaj propozycje z obecnymi ustawieniami. Zastosuj zmiany, gdy pasują, albo powtórz pomiar.',
  },
] as const;

const CHORD = [60, 64, 67];
const NOTE_TARGETS = [60, 67, 72];
const NOISE_SECONDS = 4;
const NOTE_WAIT = 8;
const NOTE_HOLD = 1.2;
const BPM = 80;
const BEAT = 60 / BPM;
const COUNT_IN = 4;
const PLAY_CLICKS = 8;
/** Pomiar kliknięć mikrofonem: 8 kliknięć co 0,6 s, a po ostatnim chwila na wynik z workera. */
const PROBE_CLICKS = 8;
const PROBE_GAP = 0.6;
const PROBE_TAIL = 0.8;
// Kliknięcia planujemy z wyprzedzeniem, ale tylko na najbliższy takt. Dzięki temu
// wyjście z ekranu nie zostawia całej sekwencji zaplanowanej w syntezatorze.
const LOOKAHEAD = 0.03;
const VU_SEGMENTS = 12;
const PROGRESS_SEGMENTS = 16;

interface NoteAttempt {
  midi: number;
  ok: boolean;
  peakDb: number | null;
}

interface NoiseResult {
  medianDb: number;
  p90Db: number;
  falseEvents: number;
  frames: number;
}

interface Session {
  noise: NoiseResult | null;
  notes: NoteAttempt[];
  /** Ramki stroju z kroku „Dźwięki” — odchyłki od celu, który wtedy brzmiał. */
  tuning: TuningSample[];
  notesDone: boolean;
  /** Strój, względem którego zebrano centy (ważne po zastosowaniu nowego A4). */
  a4Base: number | null;
  /** Czułość obowiązująca w chwili pomiaru — punkt startowy rekomendacji. */
  sensitivityBase: number | null;
  chord: ChordCheck | null;
  chordDone: boolean;
  latency: LatencyEstimate | null;
  latencyDone: boolean;
}

interface RhythmInfo {
  phase: 'probe' | 'count' | 'play';
  step: number;
}

interface NoiseRun {
  kind: 'noise';
  start: number;
  levels: number[];
  falseEvents: number;
  timer: ReturnType<typeof setTimeout> | null;
  tick: ReturnType<typeof setInterval> | null;
  done: boolean;
}

interface NotesRun {
  kind: 'notes';
  /** Strój, względem którego detektor podaje wysokość (A4 z chwili pomiaru). */
  a4: number;
  index: number;
  start: number;
  success: boolean;
  hits: number;
  /** Detektor zgłosił uderzenie celu. */
  struck: boolean;
  /** Cel był najsilniejszym dźwiękiem ramki — dowód niezależny od podpowiedzi z nut. */
  confirmed: boolean;
  peakDb: number | null;
  tuning: TuningSample[];
  results: NoteAttempt[];
  deadline: ReturnType<typeof setTimeout> | null;
  hold: ReturnType<typeof setTimeout> | null;
  tick: ReturnType<typeof setInterval> | null;
  done: boolean;
}

interface ChordRun {
  kind: 'chord';
  start: number;
  firstHeard: number | null;
  heard: Set<number>;
  sets: number[][];
  overall: ReturnType<typeof setTimeout> | null;
  window: ReturnType<typeof setTimeout> | null;
  done: boolean;
}

interface RhythmRun {
  kind: 'rhythm';
  /** `probe` — mikrofon słucha samych kliknięć; `play` — uczeń gra razem z nimi (gdy kliknięć nie słychać). */
  phase: 'probe' | 'play';
  start: number;
  totalTimes: number[];
  playTimes: number[];
  events: number[];
  /** Pomiary kliknięć z fazy `probe` (opóźnienie w s albo null — nieusłyszane). */
  heard: (number | null)[];
  next: number;
  timers: ReturnType<typeof setTimeout>[];
  finish: ReturnType<typeof setTimeout> | null;
  tick: ReturnType<typeof setInterval> | null;
  currentLatencyMs: number;
  done: boolean;
}

type Run = NoiseRun | NotesRun | ChordRun | RhythmRun;

function emptySession(): Session {
  return {
    noise: null,
    notes: [],
    tuning: [],
    notesDone: false,
    a4Base: null,
    sensitivityBase: null,
    chord: null,
    chordDone: false,
    latency: null,
    latencyDone: false,
  };
}

function formatDb(v: number): string {
  return Number.isFinite(v) ? `${Math.max(-90, v).toFixed(0)} dB` : '—';
}

function micHint(mic: MicState, loopback: boolean, errorText: string): string {
  if (mic === 'on') {
    return loopback
      ? 'Trwa tryb pokazowy (analiza syntezatora). Kreator wymaga prawdziwego mikrofonu — kliknij „Włącz mikrofon”.'
      : 'Słucham pianina. Możesz przejść dalej.';
  }
  if (mic === 'starting') return 'Przeglądarka czeka na zgodę na dostęp do mikrofonu…';
  if (mic === 'paused') return 'Mikrofon wstrzymany przez system. Dotknij ekranu, żeby go wznowić.';
  if (mic === 'denied') return 'Brak zgody na mikrofon. Zezwól na dostęp w ustawieniach przeglądarki i spróbuj ponownie.';
  if (mic === 'insecure') return 'Mikrofon wymaga HTTPS albo localhost. Otwórz aplikację przez bezpieczny adres.';
  if (mic === 'unsupported') return 'Ta przeglądarka nie udostępnia mikrofonu.';
  if (mic === 'error') return errorText || 'Nie udało się uruchomić mikrofonu.';
  return 'Kliknij „Włącz mikrofon” i zezwól na dostęp.';
}

function noiseComment(n: NoiseResult): string {
  if (n.falseEvents >= 2) return 'W tle pojawiają się dźwięki — w podsumowaniu obniżymy czułość.';
  if (n.p90Db > -35) return 'Tło jest dość głośne. Zamknij okno lub wyłącz wentylator, żeby poprawić detekcję.';
  return 'Tło jest ciche — to dobre warunki do dalszych pomiarów.';
}

function outputLatencySeconds(): number {
  const ctx = audio.ctx;
  if (!ctx) return 0;
  const c = ctx as AudioContext & { outputLatency?: number; baseLatency?: number };
  const out = c.outputLatency;
  if (typeof out === 'number' && Number.isFinite(out) && out > 0) return out;
  const base = c.baseLatency;
  return typeof base === 'number' && Number.isFinite(base) && base > 0 ? base : 0;
}

/* ───────── panel „na żywo” ───────── */
function LiveMonitor({ ready, outcome }: { ready: boolean; outcome: Mood | null }) {
  const s = useStore(settingsStore);
  const [db, setDb] = useState(-90);
  const [active, setActive] = useState<number[]>([]);
  const vu = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const meter = vu.current;
    if (!ready) {
      meter?.style.setProperty('--v', '0');
      setDb(-90);
      setActive([]);
      return;
    }
    let raf = 0;
    let last = 0;
    let shown = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const f = audio.lastFrame;
      const fresh = !!f && audio.now() - f.time < 0.5;
      const level = fresh && f ? Math.max(0, Math.min(1, (Math.max(-90, f.levelDb) + 70) / 60)) : 0;
      // szybki atak, wolniejsze opadanie — wskazówka nie miga przy każdej ramce
      shown = level > shown ? level : shown * 0.9 + level * 0.1;
      meter?.style.setProperty('--v', shown.toFixed(3));
      const wall = performance.now();
      if (wall - last < 100) return;
      last = wall;
      if (!fresh || !f) {
        setDb(-90);
        setActive((prev) => (prev.length ? [] : prev));
        return;
      }
      setDb(Math.max(-90, f.levelDb));
      const next = f.active.slice(0, 6);
      setActive((prev) => (prev.length === next.length && prev.every((v, i) => v === next[i]) ? prev : next));
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      meter?.style.setProperty('--v', '0');
    };
  }, [ready]);

  const pct = Math.max(0, Math.min(100, ((db + 70) / 60) * 100));
  const notes = active.map((m) => noteName(m, { system: s.naming, octave: true }));
  const heard = active.length > 0;
  const mood: Mood = outcome ?? (heard ? 'listen' : 'idle');

  return (
    <Group label="NA ŻYWO" className="cal-monitor">
      <div className="cal-mon-top">
        <span className="cal-db">
          {ready ? Math.max(-90, Math.round(db)) : '—'}
          <small>dB</small>
        </span>
        <span className={`led ${ready ? 'on' : ''}`} aria-hidden="true" />
      </div>
      <div className="cal-mon-main">
        <span
          className="cal-vu"
          ref={vu}
          role="meter"
          aria-label="Poziom mikrofonu"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(pct)}
        >
          <i className="cal-vu-fill" />
          {Array.from({ length: VU_SEGMENTS - 1 }, (_, i) => (
            <i key={i} className="cal-vu-sep" style={{ bottom: `${((i + 1) * 100) / VU_SEGMENTS}%` }} />
          ))}
        </span>
        <div className="cal-mon-side">
          <span className="label">Słyszę</span>
          <div className="cal-keys-live" aria-label={notes.length ? `Słyszane dźwięki: ${notes.join(', ')}` : 'Cisza'}>
            {notes.length ? (
              notes.map((n, i) => (
                <span key={active[i]} className="tag ink">
                  {n}
                </span>
              ))
            ) : (
              <span className="cal-quiet">{ready ? 'cisza' : 'mikrofon wyłączony'}</span>
            )}
          </div>
        </div>
      </div>
      <div className="cal-pino">
        <Mascot mood={mood} className="cal-pino-art" />
      </div>
    </Group>
  );
}

/* ───────── drobne przyrządy ───────── */
type KeyState = 'idle' | 'now' | 'ok' | 'bad';

function NoteKey({ label, state, i, detail }: { label: string; state: KeyState; i: number; detail?: string }) {
  const status = detail ?? (state === 'now' ? 'teraz' : state === 'ok' ? '✓' : state === 'bad' ? '×' : '');
  return (
    <span
      className={`cal-key ${state === 'idle' ? '' : state} enter`}
      style={{ ['--i' as string]: i }}
      aria-label={`${label}: ${state === 'now' ? 'bieżący cel' : state === 'ok' ? 'usłyszany' : state === 'bad' ? 'nie usłyszany' : 'czeka'}${detail ? `, ${detail}` : ''}`}
    >
      <span className="cal-key-name">{label}</span>
      <small className="cal-key-status">{status}</small>
    </span>
  );
}

function SegmentBar({ value, label }: { value: number; label: string }) {
  const v = Math.max(0, Math.min(1, value));
  const on = Math.round(v * PROGRESS_SEGMENTS);
  return (
    <div className="cal-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v * 100)}>
      {Array.from({ length: PROGRESS_SEGMENTS }, (_, i) => (
        <i key={i} className={i < on ? 'on' : ''} />
      ))}
    </div>
  );
}

export function CalibrationScreen() {
  const settings = useStore(settingsStore);
  const mic = useMicState();
  const micReady = mic === 'on' && !audio.loopback;

  const [step, setStep] = useState(0);
  const [maxStep, setMaxStep] = useState(0);
  const [session, setSession] = useState<Session>(() => emptySession());
  const [applied, setApplied] = useState(false);

  const [noiseRunning, setNoiseRunning] = useState(false);
  const [noiseLeft, setNoiseLeft] = useState(0);
  const [notesRunning, setNotesRunning] = useState(false);
  const [noteIndex, setNoteIndex] = useState(0);
  const [noteLeft, setNoteLeft] = useState(0);
  const [noteHit, setNoteHit] = useState(false);
  const [chordListening, setChordListening] = useState(false);
  const [chordHeard, setChordHeard] = useState<number[]>([]);
  const [rhythmRunning, setRhythmRunning] = useState(false);
  const [rhythmInfo, setRhythmInfo] = useState<RhythmInfo | null>(null);

  const runRef = useRef<Run | null>(null);
  const frameRef = useRef<(f: FrameMessage) => void>(() => {});
  const clickRef = useRef<(c: ClickHeard) => void>(() => {});
  const cancelRef = useRef<() => void>(() => {});

  function cancelRun(updateUi = true): void {
    const run = runRef.current;
    runRef.current = null;
    if (run && !run.done) {
      run.done = true;
      if (run.kind === 'noise') {
        if (run.timer) clearTimeout(run.timer);
        if (run.tick) clearInterval(run.tick);
      } else if (run.kind === 'notes') {
        if (run.deadline) clearTimeout(run.deadline);
        if (run.hold) clearTimeout(run.hold);
        if (run.tick) clearInterval(run.tick);
      } else if (run.kind === 'chord') {
        if (run.overall) clearTimeout(run.overall);
        if (run.window) clearTimeout(run.window);
      } else {
        for (const id of run.timers) clearTimeout(id);
        if (run.finish) clearTimeout(run.finish);
        if (run.tick) clearInterval(run.tick);
      }
    }
    if (updateUi) {
      setNoiseRunning(false);
      setNoiseLeft(0);
      setNotesRunning(false);
      setNoteHit(false);
      setNoteLeft(0);
      setChordListening(false);
      setChordHeard([]);
      setRhythmRunning(false);
      setRhythmInfo(null);
    }
    audio.setExpected([]);
  }
  cancelRef.current = () => cancelRun(false);

  async function startRealMic(): Promise<void> {
    const wasLoopback = audio.loopback;
    const s = settingsStore.get();
    settingsStore.set({ micWanted: true });
    await audio.startMic({ a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs });
    if (audio.micState !== 'on') toast(audio.errorText || 'Nie udało się włączyć mikrofonu.');
    else if (wasLoopback) toast('Tryb pokazowy wyłączony — kreator słucha mikrofonu.');
  }

  function finishNoise(run: NoiseRun): void {
    if (runRef.current !== run || run.done) return;
    run.done = true;
    if (run.timer) clearTimeout(run.timer);
    if (run.tick) clearInterval(run.tick);
    runRef.current = null;
    setNoiseRunning(false);
    setNoiseLeft(0);
    if (run.levels.length < 10) {
      toast('Brak danych z mikrofonu — spróbuj jeszcze raz.');
      return;
    }
    const result: NoiseResult = {
      medianDb: median(run.levels),
      p90Db: percentile(run.levels, 0.9),
      falseEvents: run.falseEvents,
      frames: run.levels.length,
    };
    setSession((s) => ({ ...s, noise: result }));
  }

  function startNoise(): void {
    if (!micReady) {
      toast('Najpierw włącz mikrofon.');
      return;
    }
    setApplied(false);
    cancelRun(true);
    audio.resetDetector();
    setSession((s) => ({ ...s, noise: null, sensitivityBase: settingsStore.get().sensitivity }));
    const start = audio.now();
    const run: NoiseRun = { kind: 'noise', start, levels: [], falseEvents: 0, timer: null, tick: null, done: false };
    runRef.current = run;
    setNoiseRunning(true);
    setNoiseLeft(NOISE_SECONDS);
    run.timer = setTimeout(() => finishNoise(run), NOISE_SECONDS * 1000);
    run.tick = setInterval(() => {
      if (runRef.current !== run || run.done) return;
      setNoiseLeft(Math.max(0, NOISE_SECONDS - (audio.now() - start)));
    }, 100);
  }

  function markNoteHeard(f: FrameMessage): void {
    const run = runRef.current;
    if (!run || run.kind !== 'notes' || run.done || run.success) return;
    run.success = true;
    run.peakDb = Math.max(run.peakDb ?? -Infinity, f.levelDb);
    if (run.deadline) {
      clearTimeout(run.deadline);
      run.deadline = null;
    }
    setNoteHit(true);
    setNoteLeft(0);
    run.hold = setTimeout(() => finishTarget(run, true), NOTE_HOLD * 1000);
  }

  function armTarget(run: NotesRun, index: number): void {
    // jak w ćwiczeniu w trybie czekania: detektor wie, który dźwięk ma zabrzmieć
    audio.setExpected([NOTE_TARGETS[index]]);
    run.index = index;
    run.start = audio.now();
    run.success = false;
    run.hits = 0;
    run.struck = false;
    run.confirmed = false;
    run.peakDb = null;
    setNoteIndex(index);
    setNoteHit(false);
    setNoteLeft(NOTE_WAIT);
    run.deadline = setTimeout(() => finishTarget(run, false), NOTE_WAIT * 1000);
  }

  function finishTarget(run: NotesRun, ok: boolean): void {
    if (runRef.current !== run || run.done) return;
    if (run.deadline) {
      clearTimeout(run.deadline);
      run.deadline = null;
    }
    if (run.hold) {
      clearTimeout(run.hold);
      run.hold = null;
    }
    const result: NoteAttempt = { midi: NOTE_TARGETS[run.index], ok, peakDb: run.peakDb };
    const results = [...run.results, result];
    run.results = results;
    setSession((s) => ({ ...s, notes: results, tuning: run.tuning.slice() }));
    if (run.index + 1 < NOTE_TARGETS.length) {
      armTarget(run, run.index + 1);
      return;
    }
    run.done = true;
    runRef.current = null;
    if (run.tick) clearInterval(run.tick);
    audio.setExpected([]);
    setNotesRunning(false);
    setNoteHit(false);
    setNoteLeft(0);
    setSession((s) => ({ ...s, notes: results, tuning: run.tuning.slice(), notesDone: true }));
  }

  function startNotes(): void {
    if (!micReady) {
      toast('Najpierw włącz mikrofon.');
      return;
    }
    setApplied(false);
    cancelRun(true);
    audio.resetDetector();
    setSession((s) => ({
      ...s,
      notes: [],
      tuning: [],
      notesDone: false,
      a4Base: settingsStore.get().a4,
      sensitivityBase: settingsStore.get().sensitivity,
    }));
    const run: NotesRun = {
      kind: 'notes',
      a4: settingsStore.get().a4,
      index: 0,
      start: 0,
      success: false,
      hits: 0,
      struck: false,
      confirmed: false,
      peakDb: null,
      tuning: [],
      results: [],
      deadline: null,
      hold: null,
      tick: null,
      done: false,
    };
    runRef.current = run;
    setNotesRunning(true);
    armTarget(run, 0);
    run.tick = setInterval(() => {
      if (runRef.current !== run || run.done || run.success) return;
      setNoteLeft(Math.max(0, NOTE_WAIT - (audio.now() - run.start)));
    }, 100);
  }

  function finishChord(run: ChordRun, explicitOk = false): void {
    if (runRef.current !== run || run.done) return;
    run.done = true;
    if (run.overall) clearTimeout(run.overall);
    if (run.window) clearTimeout(run.window);
    runRef.current = null;
    const result = checkChord(CHORD, run.sets);
    const final: ChordCheck = { ok: result.ok || explicitOk, heard: result.heard, missing: result.missing };
    setChordListening(false);
    setChordHeard(final.heard);
    setSession((s) => ({ ...s, chord: final, chordDone: true }));
    audio.setExpected([]);
  }

  function startChord(): void {
    if (!micReady) {
      toast('Najpierw włącz mikrofon.');
      return;
    }
    setApplied(false);
    cancelRun(true);
    audio.resetDetector();
    const run: ChordRun = {
      kind: 'chord',
      start: audio.now(),
      firstHeard: null,
      heard: new Set<number>(),
      sets: [],
      overall: null,
      window: null,
      done: false,
    };
    runRef.current = run;
    setSession((s) => ({ ...s, chord: null, chordDone: false, sensitivityBase: settingsStore.get().sensitivity }));
    setChordListening(true);
    setChordHeard([]);
    audio.setExpected(CHORD);
    run.overall = setTimeout(() => finishChord(run, false), 8000);
  }

  function scheduleNext(run: RhythmRun): void {
    if (runRef.current !== run || run.done) return;
    const now = audio.now();
    while (run.next < run.totalTimes.length && run.totalTimes[run.next] - now <= LOOKAHEAD) {
      const i = run.next++;
      const when = run.totalTimes[i];
      const accent = i === 0 || (run.phase === 'play' && (i === COUNT_IN || i === COUNT_IN + 4));
      audio.synth?.click(Math.max(when, now), accent, Math.max(0.55, settingsStore.get().metronomeVolume));
    }
    if (run.next >= run.totalTimes.length) return;
    const delay = Math.max(0, (run.totalTimes[run.next] - audio.now() - LOOKAHEAD) * 1000);
    run.timers.push(setTimeout(() => scheduleNext(run), delay));
  }

  function updateRhythmInfo(run: RhythmRun): void {
    if (runRef.current !== run || run.done) return;
    const now = audio.now();
    if (run.phase === 'probe') {
      setRhythmInfo({ phase: 'probe', step: Math.max(0, Math.min(PROBE_CLICKS, Math.floor((now - run.start) / PROBE_GAP) + 1)) });
      return;
    }
    if (now < run.start) {
      setRhythmInfo({ phase: 'count', step: 0 });
      return;
    }
    const firstPlay = run.playTimes[0];
    if (now < firstPlay) {
      setRhythmInfo({ phase: 'count', step: Math.min(COUNT_IN, Math.floor((now - run.start) / BEAT) + 1) });
      return;
    }
    setRhythmInfo({ phase: 'play', step: Math.min(PLAY_CLICKS, Math.floor((now - firstPlay) / BEAT) + 1) });
  }

  /** Planuje serię kliknięć bieżącej fazy i jej koniec (`tail` s po ostatnim kliknięciu). */
  function runClicks(run: RhythmRun, start: number, count: number, gap: number, tail: number): void {
    run.start = start;
    run.totalTimes = Array.from({ length: count }, (_, i) => start + i * gap);
    run.next = 0;
    if (run.finish) clearTimeout(run.finish);
    scheduleNext(run);
    const last = run.totalTimes[run.totalTimes.length - 1];
    run.finish = setTimeout(() => finishRhythm(run), Math.max(0, (last - audio.now() + tail) * 1000));
  }

  function finishRhythm(run: RhythmRun): void {
    if (runRef.current !== run || run.done) return;
    if (run.phase === 'probe') {
      const probe = latencyFromClicks(run.heard);
      if (!probe) {
        // mikrofon nie słyszy głośnika (słuchawki, cichy głośnik) — pomiar z gry razem z kliknięciami
        toast('Mikrofon nie słyszy kliknięć — zagraj razem z nimi.');
        run.phase = 'play';
        run.events = [];
        setRhythmInfo({ phase: 'count', step: 0 });
        runClicks(run, audio.now() + 1.2, COUNT_IN + PLAY_CLICKS, BEAT, 1.3);
        run.playTimes = run.totalTimes.slice(COUNT_IN);
        return;
      }
      endRhythm(run, probe);
      toast(`Opóźnienie: ${probe.latencyMs} ms (${probe.pairs} kliknięć usłyszanych przez mikrofon).`);
      return;
    }
    const result = estimateLatency({
      clickTimes: run.playTimes,
      eventTimes: run.events,
      outputLatency: outputLatencySeconds(),
      currentLatencyMs: run.currentLatencyMs,
    });
    endRhythm(run, result);
    if (!result) toast('Za mało par klik–dźwięk. Powtórz krok, grając równo z kliknięciami.');
    else toast(`Opóźnienie: ${result.latencyMs} ms (${result.pairs} par).`);
  }

  function endRhythm(run: RhythmRun, result: LatencyEstimate | null): void {
    run.done = true;
    if (run.finish) clearTimeout(run.finish);
    if (run.tick) clearInterval(run.tick);
    for (const id of run.timers) clearTimeout(id);
    runRef.current = null;
    setRhythmRunning(false);
    setRhythmInfo(null);
    setSession((s) => ({ ...s, latency: result, latencyDone: true }));
  }

  function startRhythm(): void {
    if (!micReady) {
      toast('Najpierw włącz mikrofon.');
      return;
    }
    setApplied(false);
    cancelRun(true);
    audio.resetDetector();
    const run: RhythmRun = {
      kind: 'rhythm',
      phase: 'probe',
      start: 0,
      totalTimes: [],
      playTimes: [],
      events: [],
      heard: [],
      next: 0,
      timers: [],
      finish: null,
      tick: null,
      currentLatencyMs: settingsStore.get().latencyMs,
      done: false,
    };
    runRef.current = run;
    setSession((state) => ({ ...state, latency: null, latencyDone: false }));
    setRhythmRunning(true);
    setRhythmInfo({ phase: 'probe', step: 0 });
    runClicks(run, audio.now() + 0.4, PROBE_CLICKS, PROBE_GAP, PROBE_TAIL);
    run.tick = setInterval(() => updateRhythmInfo(run), 100);
  }

  clickRef.current = (c) => {
    const run = runRef.current;
    if (!run || run.done || run.kind !== 'rhythm' || run.phase !== 'probe') return;
    const first = run.totalTimes[0];
    const last = run.totalTimes[run.totalTimes.length - 1];
    if (c.when >= first - 0.01 && c.when <= last + 0.01) run.heard.push(c.delay);
  };

  frameRef.current = (f) => {
    const run = runRef.current;
    if (!run || run.done) return;

    if (run.kind === 'noise') {
      if (f.time >= run.start && f.time <= run.start + NOISE_SECONDS) {
        // Cyfrowa cisza daje -180 dBFS; pokazujemy i liczymy sensowne minimum -90 dBFS.
        run.levels.push(Math.max(-90, f.levelDb));
        for (const e of f.events) {
          if (e.type === 'on' && e.time >= run.start && e.time <= run.start + NOISE_SECONDS) run.falseEvents++;
        }
      }
      return;
    }

    if (run.kind === 'notes') {
      if (f.time < run.start - 0.1) return;
      const target = NOTE_TARGETS[run.index];
      // strój: odchyłka od dźwięku, który ma zabrzmieć — także gdy pianino jest rozstrojone w stronę sąsiedniego klawisza
      if (f.pitch && Math.abs(f.pitch.midi - target) <= 1 && f.active.every((m) => Math.abs(m - target) <= 1)) {
        const cents = centsFrom(f.pitch.freq, target, run.a4);
        if (Math.abs(cents) < 70) run.tuning.push({ midi: target, cents });
      }
      // podpowiedź pomaga usłyszeć cel, ale nie może go stworzyć (np. z 2. alikwotu dźwięku oktawę niżej)
      if (f.pitch?.midi === target) run.confirmed = true;
      if (f.active.includes(target)) {
        run.peakDb = Math.max(run.peakDb ?? -Infinity, f.levelDb);
        if (!run.success) run.hits++;
      }
      if (f.events.some((e) => e.type === 'on' && e.midi === target)) run.struck = true;
      if (!run.success && run.confirmed && (run.struck || run.hits >= 3)) markNoteHeard(f);
      return;
    }

    if (run.kind === 'chord') {
      const active = CHORD.filter((m) => f.active.includes(m));
      if (!active.length) return;
      run.sets.push(active);
      const before = run.heard.size;
      for (const m of active) run.heard.add(m);
      if (run.heard.size !== before) setChordHeard([...run.heard].sort((a, b) => a - b));
      if (run.firstHeard === null) {
        run.firstHeard = f.time;
        if (run.overall) {
          clearTimeout(run.overall);
          run.overall = null;
        }
        run.window = setTimeout(() => finishChord(run, false), 1500);
      }
      if (CHORD.every((m) => f.active.includes(m))) finishChord(run, true);
      return;
    }

    if (run.phase !== 'play') return;
    const first = run.playTimes[0];
    const last = run.playTimes[run.playTimes.length - 1];
    for (const e of f.events) {
      if (e.type === 'on' && e.time >= first - 0.25 && e.time <= last + 0.25) run.events.push(e.time);
    }
  };

  useEffect(() => {
    const off = audio.onFrame((f) => frameRef.current(f));
    const offClicks = audio.onClickHeard((c) => clickRef.current(c));
    return () => {
      off();
      offClicks();
      cancelRef.current();
      audio.setExpected([]);
    };
  }, []);

  useEffect(() => {
    if (step === 3 && micReady) audio.setExpected(CHORD);
    else audio.setExpected([]);
    return () => audio.setExpected([]);
  }, [step, micReady]);

  useEffect(() => {
    if (!micReady) cancelRun(true);
  }, [micReady]);

  function cancelAndGo(to: number): void {
    if (to < 0 || to >= STEPS.length || to === step) return;
    cancelRun(true);
    setStep(to);
    setMaxStep((m) => Math.max(m, to));
  }

  function next(): void {
    cancelAndGo(Math.min(STEPS.length - 1, step + 1));
  }

  function skip(): void {
    if (step < STEPS.length - 1) cancelAndGo(step + 1);
  }

  function goTo(i: number): void {
    if (i === step || i > maxStep) return;
    cancelRun(true);
    setStep(i);
  }

  function restart(): void {
    cancelRun(true);
    setSession(emptySession());
    setApplied(false);
    setStep(0);
    setMaxStep(0);
  }

  const noteLevels = session.notes.flatMap((n) => (n.ok && n.peakDb !== null ? [n.peakDb] : []));
  const chordMisses = session.chordDone && session.chord && !session.chord.ok ? Math.max(1, session.chord.missing.length) : 0;
  const misses = session.notes.filter((n) => !n.ok).length + chordMisses;
  // A4 liczymy względem stroju z chwili pomiaru, a czułość od wartości obowiązującej
  // wtedy, gdy zbieraliśmy dane. Dzięki temu „Zastosuj” nie zmienia propozycji.
  const a4Estimate = estimateA4(session.tuning, session.a4Base ?? settings.a4);
  const tunedNotes = tuningByNote(session.tuning);
  const recommendedSensitivity = recommendSensitivity({
    noiseMedianDb: session.noise?.medianDb ?? NaN,
    noiseP90Db: session.noise?.p90Db ?? NaN,
    noteLevelsDb: noteLevels,
    falseEvents: session.noise?.falseEvents ?? 0,
    misses,
    current: session.sensitivityBase ?? settings.sensitivity,
  });
  const recommendedA4 = a4Estimate?.a4 ?? settings.a4;
  const recommendedLatency = session.latency?.latencyMs ?? settings.latencyMs;

  function apply(): void {
    settingsStore.set({ sensitivity: recommendedSensitivity, a4: recommendedA4, latencyMs: recommendedLatency });
    audio.configure({ a4: recommendedA4, sensitivity: recommendedSensitivity, latencyMs: recommendedLatency });
    setApplied(true);
    toast(`Zapisano: czułość ${recommendedSensitivity.toFixed(2)}, A4 ${recommendedA4.toFixed(1)} Hz, opóźnienie ${recommendedLatency} ms.`);
  }

  const sensitivityReason = (() => {
    const parts: string[] = [];
    if (session.noise) {
      parts.push(`tło: mediana ${session.noise.medianDb.toFixed(0)} dB, P90 ${session.noise.p90Db.toFixed(0)} dB`);
      parts.push(`${session.noise.falseEvents} fałszywych dźwięków`);
      if (noteLevels.length) parts.push(`zapas ${Math.round(median(noteLevels) - session.noise.p90Db)} dB`);
    } else if (noteLevels.length) {
      parts.push('brak pomiaru tła');
    }
    if (misses) parts.push(`pominięte: ${misses}`);
    return parts.length ? parts.join(' · ') : 'za mało danych — zostaje bieżąca wartość';
  })();

  const signedCents = (c: number): string => `${c > 0.5 ? '+' : c < -0.5 ? '−' : '±'}${Math.abs(Math.round(c))} c`;
  const a4Reason =
    a4Estimate === null
      ? `za mało dźwięków do stroju (${tunedNotes.length}/${TUNING_MIN_NOTES}) — zostaje bieżące A4`
      : `mediana ${signedCents(a4Estimate.cents)} z ${a4Estimate.notes.length} dźwięków (` +
        a4Estimate.notes.map((n) => `${noteName(n.midi, { system: settings.naming, octave: true })} ${signedCents(n.cents)}`).join(', ') +
        ')' +
        (a4Estimate.spread >= TUNING_SPREAD_WARN ? ` · strój nierówny (rozrzut ${Math.round(a4Estimate.spread)} c), A4 to jego środek` : '');

  const latencyReason = session.latency
    ? session.latency.source === 'clicks'
      ? `mikrofon usłyszał ${session.latency.pairs} kliknięć · rozrzut ${session.latency.spreadMs.toFixed(0)} ms`
      : `${session.latency.pairs} par · rozrzut ${session.latency.spreadMs.toFixed(0)} ms`
    : session.latencyDone
      ? 'za mało par (minimum 5) — zostaje bieżąca wartość'
      : 'pominięto pomiar — zostaje bieżąca wartość';

  const recRows = [
    {
      label: 'Czułość',
      now: settings.sensitivity.toFixed(2),
      next: recommendedSensitivity.toFixed(2),
      reason: sensitivityReason,
      changed: Math.abs(recommendedSensitivity - settings.sensitivity) >= 0.001,
    },
    {
      label: 'A4',
      now: `${settings.a4.toFixed(1)} Hz`,
      next: a4Estimate === null ? 'bez zmian' : `${a4Estimate.a4.toFixed(1)} Hz`,
      reason: a4Reason,
      changed: a4Estimate !== null && Math.abs(a4Estimate.a4 - settings.a4) >= 0.05,
    },
    {
      label: 'Opóźnienie',
      now: `${settings.latencyMs} ms`,
      next: session.latency ? `${session.latency.latencyMs} ms` : 'bez zmian',
      reason: latencyReason,
      changed: session.latency !== null && session.latency.latencyMs !== settings.latencyMs,
    },
  ];

  const doneFlags = [micReady, session.noise !== null, session.notesDone, session.chordDone, session.latencyDone, applied];
  const runningFlags = [false, noiseRunning, notesRunning, chordListening, rhythmRunning, false];

  function outcomeMood(): Mood | null {
    if (step === 0) {
      if (micReady) return 'happy';
      if (mic === 'denied' || mic === 'error' || mic === 'insecure' || mic === 'unsupported') return 'sad';
      return null;
    }
    if (step === 1) return session.noise ? 'happy' : null;
    if (step === 2) return session.notesDone ? (session.notes.every((n) => n.ok) ? 'happy' : 'sad') : null;
    if (step === 3) return session.chordDone ? (session.chord?.ok ? 'happy' : 'sad') : null;
    if (step === 4) return session.latencyDone ? (session.latency ? 'happy' : 'sad') : null;
    return applied ? 'happy' : null;
  }
  const liveMood = outcomeMood();

  const notesAllOk = session.notes.length === NOTE_TARGETS.length && session.notes.every((n) => n.ok);
  const missedNotes = session.notes.filter((n) => !n.ok).map((n) => noteName(n.midi, { system: settings.naming, octave: true }));
  const targetLabel = session.notesDone
    ? notesAllOk
      ? 'OK'
      : noteName(session.notes.find((n) => !n.ok)?.midi ?? NOTE_TARGETS[0], { system: settings.naming, octave: true })
    : noteName(notesRunning ? NOTE_TARGETS[noteIndex] : NOTE_TARGETS[0], { system: settings.naming, octave: true });
  const noiseProgress = noiseRunning ? (NOISE_SECONDS - noiseLeft) / NOISE_SECONDS : session.noise ? 1 : 0;
  const countLit = rhythmInfo ? (rhythmInfo.phase === 'play' ? COUNT_IN : Math.min(COUNT_IN, rhythmInfo.step)) : 0;
  const playLit = rhythmInfo?.phase === 'play' ? Math.min(PLAY_CLICKS, rhythmInfo.step) : 0;

  let content: ReactNode;
  if (step === 0) {
    content = (
      <>
        <div className={`cal-mic enter ${micReady ? 'ok' : mic === 'starting' ? 'wait' : 'bad'}`} style={{ ['--i' as string]: 0 }}>
          <span className={`led ${micReady ? 'on' : mic === 'starting' ? 'wait' : 'bad'}`} aria-hidden="true" />
          <div className="cal-mic-copy">
            <b>{micReady ? 'Mikrofon aktywny' : mic === 'starting' ? 'Włączam mikrofon…' : 'Mikrofon nieaktywny'}</b>
            <span className="cal-muted clamp-2">{micHint(mic, audio.loopback, audio.errorText)}</span>
          </div>
        </div>
        <ul className="cal-tips">
          <li className="cal-tip enter" style={{ ['--i' as string]: 1 }}>
            <Icon name="phone" />
            <span className="clamp-2">Połóż telefon poziomo na pulpicie nutowym, mikrofonem w stronę strun.</span>
          </li>
          <li className="cal-tip enter" style={{ ['--i' as string]: 2 }}>
            <Icon name="volume" />
            <span className="clamp-2">Odsuń telefon od głośników, wentylatora i okna — liczy się cichy, stabilny sygnał.</span>
          </li>
          <li className="cal-tip enter" style={{ ['--i' as string]: 3 }}>
            <Icon name="hand" />
            <span className="clamp-2">Nie dotykaj telefonu w trakcie pomiarów; do tego kroku możesz wrócić w każdej chwili.</span>
          </li>
        </ul>
      </>
    );
  } else if (step === 1) {
    content = noiseRunning ? (
      <>
        <div className="cal-readout enter" style={{ ['--i' as string]: 0 }}>
          <span className="lcd big">
            {Math.ceil(noiseLeft)}
            <small className="cal-unit">s</small>
          </span>
        </div>
        <SegmentBar value={noiseProgress} label="Postęp pomiaru ciszy" />
        <p className="cal-muted cal-center clamp-2" aria-live="polite">
          Nie graj, nie mów i nie dotykaj telefonu.
        </p>
      </>
    ) : session.noise ? (
      <>
        <div className="cal-readout enter" style={{ ['--i' as string]: 0 }}>
          <span className="lcd big">
            {NOISE_SECONDS}
            <small className="cal-unit">s</small>
          </span>
        </div>
        <SegmentBar value={1} label="Pomiar ciszy zakończony" />
        <div className="cal-stats enter" style={{ ['--i' as string]: 1 }}>
          <div className="stat">
            <span>Mediana</span>
            <b>{formatDb(session.noise.medianDb)}</b>
          </div>
          <div className="stat">
            <span>90. percentyl</span>
            <b>{formatDb(session.noise.p90Db)}</b>
          </div>
          <div className="stat">
            <span>Fałszywe dźwięki</span>
            <b className={session.noise.falseEvents >= 2 ? 'cal-bad' : 'cal-ok'}>{session.noise.falseEvents}</b>
          </div>
        </div>
        <p className="cal-muted cal-center clamp-2">{noiseComment(session.noise)}</p>
        <p className="cal-faint cal-center cal-frames">Zebrano {session.noise.frames} ramek.</p>
      </>
    ) : (
      <>
        <div className="cal-readout enter" style={{ ['--i' as string]: 0 }}>
          <span className="lcd big">
            {NOISE_SECONDS}
            <small className="cal-unit">s</small>
          </span>
        </div>
        <SegmentBar value={0} label="Postęp pomiaru ciszy" />
        <p className="cal-muted cal-center clamp-2">Naciśnij „Zacznij pomiar” i odłóż ręce od klawiszy. Zmierzymy poziom tła i policzymy fałszywe dźwięki.</p>
      </>
    );
  } else if (step === 2) {
    const noteHeadline = notesRunning
      ? noteHit
        ? 'Usłyszałem!'
        : 'Nasłuchuję…'
      : session.notesDone
        ? notesAllOk
          ? 'Wszystkie trzy dźwięki'
          : 'Nie wszystko wyszło'
        : 'C4 → G4 → C5';
    const noteHint = notesRunning
      ? noteHit
        ? 'Przytrzymaj dźwięk jeszcze chwilę.'
        : `Zagraj ten dźwięk — pozostało ${Math.ceil(noteLeft)} s.`
      : session.notesDone
        ? missedNotes.length
          ? `Spróbuj jeszcze raz: ${missedNotes.join(', ')}.`
          : 'Możesz przejść dalej.'
        : 'Zagraj pojedynczo trzy dźwięki. Na każdy czekamy do 8 sekund; liczy się poprawna wysokość i oktawa.';
    content = (
      <>
        <div className="cal-keys">
          {NOTE_TARGETS.map((m, i) => {
            const r = session.notes[i];
            const state: KeyState = notesRunning && i === noteIndex ? (noteHit ? 'ok' : 'now') : r ? (r.ok ? 'ok' : 'bad') : 'idle';
            const detail = session.notesDone && r ? (r.ok && r.peakDb !== null ? formatDb(r.peakDb) : r.ok ? '✓' : '—') : undefined;
            return <NoteKey key={m} i={i} label={noteName(m, { system: settings.naming, octave: true })} state={state} detail={detail} />;
          })}
        </div>
        <div className="cal-target-row enter" style={{ ['--i' as string]: 3 }}>
          <span className="lcd big">{targetLabel}</span>
          <span className="cal-time">
            <span className="label">Czas</span>
            <b>{notesRunning ? (noteHit ? '✓' : `${Math.ceil(noteLeft)} s`) : session.notesDone ? '—' : `${NOTE_WAIT} s`}</b>
          </span>
        </div>
        <p className="cal-status-line" aria-live="polite">
          {noteHeadline}
        </p>
        <p className="cal-muted cal-center clamp-2">{noteHint}</p>
        {session.notesDone && (
          <p className="cal-faint cal-center cal-cents clamp-2">
            {tunedNotes.length >= TUNING_MIN_NOTES
              ? `Strój zmierzony na ${tunedNotes.length} dźwiękach — A4 policzymy w podsumowaniu.`
              : `Za mało danych o stroju (${tunedNotes.length}/${TUNING_MIN_NOTES} dźwięków) — A4 zostanie bez zmian.`}
          </p>
        )}
      </>
    );
  } else if (step === 3) {
    const heard = chordListening ? chordHeard : (session.chord?.heard ?? []);
    const chordOk = session.chord?.ok ?? false;
    const missing = session.chordDone && !chordOk ? (session.chord?.missing ?? []) : [];
    const chordHeadline = chordListening ? 'Nasłuchuję…' : session.chordDone ? (chordOk ? 'Akord rozpoznany' : 'Spróbuj jeszcze raz') : 'C4 + E4 + G4';
    const chordHint = chordListening
      ? heard.length
        ? `Słyszę już: ${heard.map((m) => noteName(m, { system: settings.naming, octave: true })).join(', ')}.`
        : 'Zagraj akord jednym ruchem.'
      : session.chordDone
        ? chordOk
          ? 'Wszystkie trzy dźwięki zabrzmiały razem. Możesz przejść dalej.'
          : session.chord?.missing.length
            ? `Brakuje: ${session.chord.missing.map((m) => noteName(m, { system: settings.naming, octave: true })).join(', ')}.`
            : 'Słyszałem wszystkie dźwięki, ale nie jednocześnie. Zagraj je jednym ruchem.'
        : 'Zagraj razem C4, E4 i G4. Detektor dostaje podpowiedź, których dźwięków szukać.';
    content = (
      <>
        <div className="cal-keys cal-chord">
          {CHORD.map((m, i) => {
            const isHeard = heard.includes(m);
            const isMissing = missing.includes(m);
            const state: KeyState = isHeard ? 'ok' : isMissing ? 'bad' : 'idle';
            return <NoteKey key={m} i={i} label={noteName(m, { system: settings.naming, octave: true })} state={state} />;
          })}
        </div>
        <p className="cal-status-line" aria-live="polite">
          {chordHeadline}
        </p>
        <p className="cal-muted cal-center clamp-2">{chordHint}</p>
        <p className="cal-faint cal-center clamp-2">Zaliczenie: wszystkie trzy dźwięki aktywne jednocześnie w ciągu 1,5 s od pierwszego.</p>
      </>
    );
  } else if (step === 4) {
    const probing = rhythmInfo?.phase === 'probe';
    const rhythmHeadline = probing
      ? `Słucham kliknięć: ${rhythmInfo.step}/${PROBE_CLICKS}`
      : rhythmInfo?.phase === 'play'
        ? `Graj: ${rhythmInfo.step}/8`
        : rhythmInfo?.step
          ? `Przygotowanie: ${5 - rhythmInfo.step}`
          : 'Za chwilę…';
    const byClicks = session.latency?.source === 'clicks';
    content = rhythmRunning ? (
      <>
        <p className="cal-status-line enter" style={{ ['--i' as string]: 0 }} aria-live="polite">
          {rhythmHeadline}
        </p>
        <div className="cal-beats" aria-hidden="true">
          {probing
            ? Array.from({ length: PROBE_CLICKS }, (_, i) => <i key={i} className={`cal-beat play ${i < rhythmInfo.step ? 'on' : ''}`} />)
            : Array.from({ length: COUNT_IN + PLAY_CLICKS }, (_, i) => {
                const prep = i < COUNT_IN;
                const on = prep ? i < countLit : i - COUNT_IN < playLit;
                return <i key={i} className={`cal-beat ${prep ? 'prep' : 'play'} ${on ? 'on' : ''}`} />;
              })}
        </div>
        <p className="cal-muted cal-center clamp-2">
          {probing ? 'Nie graj — mikrofon mierzy, kiedy słyszy głośnik telefonu.' : 'Graj dowolny klawisz równo z kliknięciami. Nie przestawaj po pierwszym.'}
        </p>
      </>
    ) : session.latencyDone ? (
      session.latency ? (
        <>
          <div className="cal-latency enter" style={{ ['--i' as string]: 0 }}>
            <span className="lcd big">
              {session.latency.latencyMs}
              <small className="cal-unit">ms</small>
            </span>
            <span className="cal-latency-meta">
              <span className="label">Propozycja</span>
              <span className="cal-muted">obecnie {settings.latencyMs} ms</span>
            </span>
          </div>
          <div className="cal-stats enter" style={{ ['--i' as string]: 1 }}>
            <div className="stat">
              <span>{byClicks ? 'Kliknięcia' : 'Pary'}</span>
              <b>{session.latency.pairs}</b>
            </div>
            <div className="stat">
              <span>Rozrzut</span>
              <b>{session.latency.spreadMs.toFixed(0)} ms</b>
            </div>
            <div className="stat">
              <span>Teraz</span>
              <b>{settings.latencyMs} ms</b>
            </div>
          </div>
          <p className="cal-muted cal-center clamp-2">
            {byClicks
              ? 'Zmierzone mikrofonem na kliknięciach — nie zależy od tego, jak równo grasz.'
              : 'Nowa wartość pojawi się w podsumowaniu. Możesz powtórzyć krok, żeby uśrednić wynik.'}
          </p>
        </>
      ) : (
        <p className="cal-bad cal-center clamp-3">Za mało par klik–dźwięk (minimum 5). Powtórz krok i graj równo z kliknięciami.</p>
      )
    ) : (
      <>
        <p className="cal-status-line enter" style={{ ['--i' as string]: 0 }}>
          {PROBE_CLICKS} kliknięć
        </p>
        <div className="cal-beats" aria-hidden="true">
          {Array.from({ length: PROBE_CLICKS }, (_, i) => (
            <i key={i} className="cal-beat play" />
          ))}
        </div>
        <p className="cal-muted cal-center clamp-2">Pomiar trwa ok. 6 s i nie zależy od tego, jak równo grasz.</p>
      </>
    );
  } else {
    content = (
      <>
        <table className="cal-results enter" style={{ ['--i' as string]: 0 }}>
          <thead>
            <tr>
              <th scope="col">Parametr</th>
              <th scope="col">Teraz</th>
              <th scope="col">Propozycja</th>
            </tr>
          </thead>
          <tbody>
            {recRows.map((row) => (
              <tr key={row.label} className={row.changed ? 'changed' : ''}>
                <th scope="row">
                  <span className="cal-res-label">{row.label}</span>
                  <span className="cal-res-reason clamp-2">{row.reason}</span>
                </th>
                <td>
                  <span className="cal-res-now">{row.now}</span>
                </td>
                <td>
                  <span className="cal-res-arrow" aria-hidden="true">
                    →
                  </span>
                  <span className="cal-res-next">{row.next}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="cal-faint cal-center clamp-2">Zastosowanie zapisze wartości w ustawieniach i od razu przekonfiguruje detektor.</p>
      </>
    );
  }

  function startButton(running: boolean, done: boolean, label: string, onStart: () => void, runningLabel = 'Słucham…'): ReactNode {
    if (running) {
      return (
        <button className="btn primary" disabled>
          {runningLabel}
        </button>
      );
    }
    if (done) {
      return (
        <button className="btn primary" onClick={next}>
          Dalej
        </button>
      );
    }
    if (!micReady) {
      return (
        <button className="btn primary" onClick={() => void startRealMic()} disabled={mic === 'starting'}>
          {mic === 'starting' ? 'Włączam…' : 'Włącz mikrofon'}
        </button>
      );
    }
    return (
      <button className="btn primary" onClick={onStart}>
        {label}
      </button>
    );
  }

  return (
    <div className="screen cal-screen">
      <TopBar title="Kalibracja" sub="Szum, strój, akord, opóźnienie" onBack={() => goUp('/ustawienia')} backLabel="Wróć do ustawień">
        <span className="tag ink cal-step-count">
          KROK {step + 1}/{STEPS.length}
        </span>
        <MicChip compact />
      </TopBar>

      <div className="cal-body">
        <nav className="cal-steps" aria-label="Kroki kalibracji">
          {STEPS.map((item, i) => {
            const done = doneFlags[i];
            const active = i === step;
            const reachable = i <= maxStep;
            const running = runningFlags[i];
            return (
              <button
                key={item.label}
                className={`cal-step enter ${active ? 'active' : ''} ${done ? 'done' : ''}`}
                style={{ ['--i' as string]: i }}
                onClick={() => goTo(i)}
                disabled={!reachable || active}
                aria-current={active ? 'step' : undefined}
                aria-label={`Krok ${i + 1}: ${item.label}${running ? ' — pomiar trwa' : done ? ' — gotowe' : ''}`}
                title={item.short}
              >
                <span className="cal-step-num" aria-hidden="true">
                  {i + 1}
                </span>
                <span className="cal-step-text">
                  <span className="cal-step-name">{item.label}</span>
                  <span className="cal-step-desc">{item.short}</span>
                </span>
                <span className={`led ${running ? 'wait' : done ? 'on' : ''}`} aria-hidden="true" />
              </button>
            );
          })}
        </nav>

        <section className="panel cal-panel" aria-labelledby="cal-title">
          <header className="cal-head">
            <span className="label cal-kicker">Krok {step + 1}</span>
            <h2 id="cal-title" className="cal-title" title={STEPS[step].title}>
              {STEPS[step].title}
            </h2>
            <p className="cal-instruction clamp-3">{STEPS[step].instruction}</p>
          </header>

          <div className="cal-content" key={step}>
            {content}
          </div>

          <footer className="cal-actions">
            <div className="cal-actions-main">
              {step === 0 &&
                (micReady ? (
                  <button className="btn primary" onClick={next}>
                    Dalej
                  </button>
                ) : (
                  <button className="btn primary" onClick={() => void startRealMic()} disabled={mic === 'starting'}>
                    {mic === 'starting' ? 'Włączam…' : 'Włącz mikrofon'}
                  </button>
                ))}
              {step === 1 && startButton(noiseRunning, session.noise !== null, 'Zacznij pomiar', startNoise)}
              {step === 2 && startButton(notesRunning, session.notesDone, 'Zacznij nasłuch', startNotes)}
              {step === 3 && startButton(chordListening, session.chordDone, 'Nasłuchuj akordu', startChord)}
              {step === 4 && startButton(rhythmRunning, session.latencyDone, 'Zmierz opóźnienie', startRhythm, 'Trwa…')}
              {step === 5 && (
                <button className="btn primary" onClick={apply}>
                  <Icon name="check" /> Zastosuj
                </button>
              )}
              {applied && step === 5 && (
                <span className="cal-saved" role="status">
                  Zapisano ✓
                </span>
              )}
            </div>
            <div className="cal-actions-side">
              {step === 1 && session.noise !== null && !noiseRunning && (
                <button className="btn ghost sm" onClick={startNoise}>
                  Powtórz
                </button>
              )}
              {step === 2 && session.notesDone && !notesRunning && (
                <button className="btn ghost sm" onClick={startNotes}>
                  Powtórz
                </button>
              )}
              {step === 3 && session.chordDone && !chordListening && (
                <button className="btn ghost sm" onClick={startChord}>
                  Powtórz
                </button>
              )}
              {step === 4 && session.latencyDone && !rhythmRunning && (
                <button className="btn ghost sm" onClick={startRhythm}>
                  Powtórz
                </button>
              )}
              {step === 5 && (
                <button className="btn ghost sm" onClick={restart} title="Zacznij kalibrację od nowa">
                  Od nowa
                </button>
              )}
              {step < 5 && (
                <button className="btn ghost sm" onClick={skip}>
                  Pomiń
                </button>
              )}
            </div>
          </footer>
        </section>

        <LiveMonitor ready={micReady} outcome={liveMood} />
      </div>
    </div>
  );
}

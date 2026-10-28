import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { audio } from '../audio/AudioEngine';
import { ExerciseEngine, type EngineResult, type PlayMode } from '../engine/ExerciseEngine';
import { input } from '../input/InputHub';
import { barRange } from '../music/bars';
import { playbackNotes, type PlaybackNote } from '../music/playback';
import { normalizeBarRange, sliceSong } from '../music/slice';
import { displayRange, filterHands } from '../music/song';
import type { HandSelection, Song } from '../music/types';
import { recordPractice } from '../store/progress';
import { practiceStore, type SavedPractice } from '../store/practice';
import { settingsStore } from '../store/settings';
import { useStore } from '../store/store';
import { Icon, Stars } from './Icons';
import { Group, Mascot, Seg, Sheet, Stepper, Toggle, type Mood } from './kit';
import { toggleMic, useMicState, MicChip } from './MicChip';
import { ResultsDetails } from './ResultsDetails';
import { COLORS, drawPiano, hitTest, layoutKeys, type KeyLayout, type Target } from './render/piano';
import { computeAccidentals, drawStaff, staffClefs } from './render/staff';
import { useAutoDiag } from './autoDiag';
import { useWakeLock } from './hooks';
import { toast } from './toast';
import { analyzeRun } from '../engine/analysis';
import {
  canRetryMic,
  learnedPractice,
  micHelpText,
  needsMicHelp,
  resultVerdict,
  runChanged,
  savedFormat,
  slowerTempo,
  starOutcome,
  starsThreshold,
} from './playerMeta';
import './player.css';

export type ViewMode = 'falling' | 'staff';

export interface PlayConfig {
  hands: HandSelection;
  mode: PlayMode;
  tempo: number;
  view: ViewMode;
  labels: boolean;
}

export interface PlayerProps {
  song: Song;
  title: string;
  subtitle?: string;
  initial: PlayConfig;
  intro?: { heading: string; text: string; tips?: string[]; badge?: string };
  onResult?: (r: EngineResult, cfg: PlayConfig) => void;
  onExit: () => void;
  next?: { label: string; go: () => void };
  /** Blokuje wybór fragmentu i pętlę — plan kroków podaje już wycięty fragment. */
  lockRange?: boolean;
  /** Ile gwiazdek odblokowuje „Dalej” (domyślnie 1). */
  nextMinStars?: number;
  /** Tryb „czekaj na mnie” też zalicza (krok planu ustala tryb sam); domyślnie zalicza tylko gra w tempie. */
  waitCounts?: boolean;
  /** Dodatkowa treść w oknie startowym, pod wskazówkami. */
  introExtra?: ReactNode;
  /** Id wpisu w historii dla ćwiczenia w pętli (plan dnia). */
  practiceId?: string;
}

type Phase = 'intro' | 'play' | 'paused' | 'done' | 'listen';
type Practice = SavedPractice;

interface Hud {
  hits: number;
  total: number;
  wrong: number;
  streak: number;
  accuracy: number;
  progress: number;
  count: number | null;
}

interface LoopRuntime {
  /** Pętla włączona w trakcie bieżącej sesji. */
  active: boolean;
  accel: boolean;
  fragment: boolean;
  /** Sesja rozpoczęta jako fragment albo pętla — nie zapisuje gwiazdek. */
  practiceRun: boolean;
  /** „Aż się uda”: nieudane przejście zaczyna się od nowa (każde liczy się jak zwykła próba). */
  untilPass: boolean;
  from: number;
  to: number;
  /** Numer bieżącego przejścia (1 = pierwsze). */
  pass: number;
  completed: number;
  best: number;
  tempo: number;
  startTempo: number;
  waiting: boolean;
  starting: boolean;
  nextAt: number;
  last: { result: EngineResult; engine: ExerciseEngine } | null;
}

interface LoopInfo {
  passes: number;
  best: number;
  tempo: number;
}

type Repeat = 'once' | 'pass' | 'loop';

const HANDS: { v: HandSelection; label: string }[] = [
  { v: 'R', label: 'Prawa' },
  { v: 'L', label: 'Lewa' },
  { v: 'both', label: 'Obie' },
];

function clampBar(value: number | undefined, first: number, last: number, fallback: number): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(first, Math.min(last, n));
}

/** Każde wejście zaczyna od całego utworu bez pętli (inaczej „Start” po cichu nie dawałby gwiazdek); pamiętamy tylko przyspieszanie. */
function initialPractice(song: Song, mode: PlayMode, lockRange?: boolean): Practice {
  const { first, last } = barRange(song);
  if (lockRange) return { from: first, to: last, loop: false, accel: false };
  const saved = practiceStore.get().songs[song.id];
  return { from: first, to: last, loop: false, accel: (saved?.accel ?? false) && mode === 'tempo', ...(saved?.learned ? { learned: true } : {}) };
}

function passWord(n: number): string {
  const r = n % 10;
  const s = n % 100;
  if (n === 1) return 'przejście';
  if (r >= 2 && r <= 4 && (s < 12 || s > 14)) return 'przejścia';
  return 'przejść';
}

export function PlayerView(props: PlayerProps) {
  const { song } = props;
  const settings = useStore(settingsStore);
  const [cfg, setCfg] = useState<PlayConfig>(() => savedFormat(props.initial, practiceStore.get().songs[song.id]));
  const [phase, setPhase] = useState<Phase>('intro');
  const [result, setResult] = useState<EngineResult | null>(null);
  const [hud, setHud] = useState<Hud>({ hits: 0, total: 0, wrong: 0, streak: 0, accuracy: 1, progress: 0, count: null });
  const [practice, setPractice] = useState<Practice>(() => initialPractice(song, props.initial.mode, props.lockRange));
  const [loopInfo, setLoopInfo] = useState<LoopInfo | null>(null);
  const [passMsg, setPassMsg] = useState<string | null>(null);
  /** „Aż się uda”: w której próbie się udało (pokazujemy od drugiej). */
  const [passedOnTry, setPassedOnTry] = useState<number | null>(null);
  /** Tryb „czekaj”: silnik czeka >4 s — pokazujemy „Pomiń”; >8 s bez zdarzeń — trwały banner „nie słyszę”. */
  const [waitStuck, setWaitStuck] = useState(false);
  const [deaf, setDeaf] = useState(false);
  const [micBypass, setMicBypass] = useState(false);
  /** Nazwy dźwięków i stan mikrofonu do podpowiedzi w intro. */
  const micState = useMicState();
  const [midiCount, setMidiCount] = useState(() => input.midiInputs.length);
  const [learnedNotes, setLearnedNotes] = useState(() => practiceStore.get().songs[song.id]?.learned === true);

  const barSpan = useMemo(() => barRange(song), [song]);
  const activeSong = useMemo(() => sliceSong(song, practice.from, practice.to), [song, practice.from, practice.to]);
  const isFragment = activeSong !== song;

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<ExerciseEngine | null>(null);
  const resultEngineRef = useRef<ExerciseEngine | null>(null);
  const phaseRef = useRef<Phase>('intro');
  const cfgRef = useRef(cfg);
  const practiceRef = useRef(practice);
  const loopRef = useRef<LoopRuntime>({
    active: false,
    accel: false,
    fragment: isFragment,
    practiceRun: false,
    untilPass: false,
    from: practice.from,
    to: practice.to,
    pass: 0,
    completed: 0,
    best: 0,
    tempo: cfg.tempo,
    startTempo: cfg.tempo,
    waiting: false,
    starting: false,
    nextAt: 0,
    last: null,
  });
  const flashes = useRef(new Map<number, { color: string; t: number }>());
  const layoutRef = useRef<{ layout: KeyLayout; kbTop: number; kbH: number } | null>(null);
  const listenRef = useRef({ start: 0, idx: 0, offset: 0 });
  const listenSongRef = useRef<Song | null>(null);
  /** Nuty odsłuchu z pedałem i dynamiką (indeks zgodny z `listenRef.idx`). */
  const listenNotesRef = useRef<PlaybackNote[]>([]);
  /** To samo dla „Pokazu” w trybie „w tempie”. */
  const demoNotesRef = useRef<PlaybackNote[]>([]);
  const clickRef = useRef({ next: 0, active: false });
  const hudTick = useRef(0);
  const autoRef = useRef({ on: false, idx: 0, step: -1, stepTime: 0 });
  /** Ostatnie zdarzenie nutowe (także błędne) — po nim banner „nie słyszę” nie ma sensu. */
  const lastInputAt = useRef(0);
  /** „Graj na ekranie” w intro: nie pytaj wtedy o mikrofon przy starcie. */
  const screenOnly = useRef(false);

  const propsRef = useRef(props);
  propsRef.current = props;
  phaseRef.current = phase;
  cfgRef.current = cfg;
  practiceRef.current = practice;
  useWakeLock(phase === 'play' || phase === 'listen');
  useAutoDiag(song.id);

  // MIDI podłączone w trakcie intro też ma wyłączyć pomoc mikrofonu
  useEffect(() => input.onMidiChange(() => setMidiCount(input.midiInputs.length)), []);

  const hasR = song.hands.includes('R');
  const hasL = song.hands.includes('L');
  const range = useMemo(() => displayRange(song.range[0], song.range[1]), [song]);
  const clefs = useMemo(() => staffClefs(song.hands, song.range), [song]);
  const accidentals = useMemo(() => computeAccidentals(song.notes, song.keySig, song.barLength, song.pickup), [song]);
  const minGap = useMemo(() => {
    let g = 4;
    for (let i = 1; i < activeSong.notes.length; i++) {
      const d = activeSong.notes[i].start - activeSong.notes[i - 1].start;
      if (d > 1e-6 && d < g) g = d;
    }
    return g;
  }, [activeSong]);
  const hasPedagogyHands = cfg.hands === 'both' ? activeSong.notes.length > 0 : activeSong.hands.includes(cfg.hands);

  const applyPractice = useCallback(
    (patch: Partial<Practice>) => {
      const { first, last } = barRange(song);
      const prev = practiceRef.current;
      const from = clampBar(patch.from ?? prev.from, first, last, first);
      const to = clampBar(patch.to ?? prev.to, first, last, last);
      const next: Practice = { ...prev, ...patch, from: Math.min(from, to), to: Math.max(from, to) };
      practiceRef.current = next;
      setPractice(next);
      practiceStore.set((p) => ({ songs: { ...p.songs, [song.id]: { ...p.songs[song.id], ...next } } }));
      if (phaseRef.current === 'play' || phaseRef.current === 'paused') {
        if (patch.loop !== undefined && !autoRef.current.on) loopRef.current.active = next.loop;
        if (patch.accel !== undefined) loopRef.current.accel = next.accel;
      }
      return next;
    },
    [song],
  );

  interface RunOptions {
    from: number;
    to: number;
    loop: boolean;
    accel: boolean;
    tempo?: number;
    keep?: boolean;
  }

  const startPlay = useCallback(
    async (auto = false, run?: RunOptions) => {
      await audio.ensure().catch(() => undefined);
      const L = loopRef.current;
      L.starting = false;
      const s = settingsStore.get();
      const ac = { a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs };
      if (auto && !(audio.micState === 'on' && audio.loopback)) await audio.startLoopback(ac);
      // po pokazie detektor wciąż słucha syntezatora — ćwiczenie wraca do mikrofonu
      else if (!auto && !screenOnly.current && s.micWanted && (audio.loopback || ['off', 'error', 'paused'].includes(audio.micState))) void audio.startMic(ac);

      lastInputAt.current = audio.now();
      setWaitStuck(false);
      setDeaf(false);

      const p = practiceRef.current;
      const bars = normalizeBarRange(song, run?.from ?? p.from, run?.to ?? p.to);
      const runSong = sliceSong(song, bars.from, bars.to);
      const c = cfgRef.current;
      if (!filterHands(runSong.notes, c.hands).length) {
        L.waiting = false;
        L.starting = false;
        L.active = false;
        toast('Ten fragment nie ma nut dla wybranej ręki.');
        return;
      }
      const startTempo = run?.tempo ?? c.tempo;
      const locked = !!propsRef.current.lockRange;
      const loop = auto || locked ? false : (run?.loop ?? p.loop);
      const accel = auto || locked ? false : (run?.accel ?? p.accel) && c.mode === 'tempo';
      const fragment = runSong !== song;
      const untilPass = !auto && !loop && settingsStore.get().repeatUntilPass;

      if (run?.keep) {
        L.active = loop;
        L.accel = accel;
        L.tempo = startTempo;
        L.waiting = false;
        L.nextAt = 0;
      } else {
        loopRef.current = {
          active: loop,
          accel,
          fragment,
          practiceRun: !auto && (fragment || loop),
          untilPass,
          from: bars.from,
          to: bars.to,
          pass: 1,
          completed: 0,
          best: 0,
          tempo: startTempo,
          startTempo: c.tempo,
          waiting: false,
          starting: false,
          nextAt: 0,
          last: null,
        };
        setLoopInfo(null);
      }
      setPassMsg(null);
      if (!run?.keep) setPassedOnTry(null);
      autoRef.current = { on: auto, idx: 0, step: -1, stepTime: 0 };
      audio.synth?.stopAll();
      const e = new ExerciseEngine(runSong, { hands: c.hands, mode: c.mode, tempo: startTempo, countIn: true });
      e.start(audio.now());
      engineRef.current = e;
      demoNotesRef.current = playbackNotes(runSong, e.notes);
      audio.mark('run', {
        song: runSong.id,
        from: bars.from,
        to: bars.to,
        hands: c.hands,
        mode: c.mode,
        tempo: startTempo,
        auto,
        start: e.beatToTime(0),
        bpm: runSong.bpm,
        barLength: runSong.barLength,
        pickup: runSong.pickup,
        pulse: runSong.pulse,
        totalBeats: runSong.totalBeats,
        notes: runSong.notes.map((n) => [n.id, n.midi, n.start, n.dur, n.hand, n.voice]),
        metronome: s.metronome,
      });
      if (import.meta.env.DEV) (window as unknown as { __engine?: ExerciseEngine }).__engine = e;
      flashes.current.clear();
      if (c.mode === 'tempo') {
        const barStart0 = runSong.pickup > 0 ? runSong.pickup - runSong.barLength : 0;
        const first = (e.steps[0]?.start ?? 0) - e.countInBeats;
        let b = barStart0;
        while (b > first) b -= runSong.pulse;
        while (b < first - 1e-6) b += runSong.pulse;
        clickRef.current = { next: b, active: true };
      } else clickRef.current.active = false;
      setResult(null);
      resultEngineRef.current = null;
      phaseRef.current = 'play';
      setPhase('play');
    },
    [song],
  );

  const startListen = useCallback(async () => {
    await audio.ensure().catch(() => undefined);
    audio.synth?.stopAll();
    engineRef.current = null;
    const p = practiceRef.current;
    const runSong = sliceSong(song, p.from, p.to);
    const notes = filterHands(runSong.notes, cfgRef.current.hands);
    if (!notes.length) {
      toast('Ten fragment nie ma nut dla wybranej ręki.');
      return;
    }
    autoRef.current = { on: false, idx: 0, step: -1, stepTime: 0 };
    listenSongRef.current = runSong;
    listenNotesRef.current = playbackNotes(runSong, notes);
    const offset = runSong === song && !propsRef.current.lockRange ? 0 : (notes[0]?.start ?? 0);
    listenRef.current = { start: audio.now() + 0.4, idx: 0, offset };
    setLoopInfo(null);
    setPassMsg(null);
    phaseRef.current = 'listen';
    setPhase('listen');
  }, [song]);

  const stopToIntro = useCallback(() => {
    audio.synth?.stopAll();
    engineRef.current = null;
    loopRef.current.active = false;
    loopRef.current.waiting = false;
    loopRef.current.starting = false;
    screenOnly.current = false;
    setPassMsg(null);
    setWaitStuck(false);
    setDeaf(false);
    setMicBypass(false);
    phaseRef.current = 'intro';
    setPhase('intro');
  }, []);

  const finish = useCallback(() => {
    const e = engineRef.current;
    if (!e || phaseRef.current === 'done') return;
    const L = loopRef.current;
    if (L.waiting || L.starting) return;
    const auto = autoRef.current.on;
    const r = e.result();
    audio.mark('end', { hits: r.hits, total: r.total, wrong: r.wrong, missed: r.missed, accuracy: r.accuracy, stars: r.stars });
    // „czekaj na mnie” to nauka nut — zalicza tylko gra w tempie, więc tu liczy się sam czas
    const record = () => {
      if (auto) return;
      if (L.practiceRun || (r.mode === 'wait' && !propsRef.current.waitCounts)) recordPractice(r.seconds, propsRef.current.practiceId);
      else propsRef.current.onResult?.(r, cfgRef.current);
    };

    if (L.untilPass && !L.active && !auto) {
      if (r.stars < (propsRef.current.nextMinStars ?? 1)) {
        record();
        L.completed += 1;
        L.last = { result: r, engine: e };
        setPassMsg(`Próba ${L.pass}: ${Math.round(r.accuracy * 100)} % — jeszcze raz`);
        setHud({ hits: r.hits, total: r.total, wrong: r.wrong, streak: r.streak, accuracy: r.accuracy, progress: 1, count: null });
        L.waiting = true;
        L.nextAt = audio.now() + 2.5;
        return;
      }
      if (L.pass > 1) setPassedOnTry(L.pass);
    }

    if (L.active) {
      L.practiceRun = true;
      L.completed += 1;
      L.best = Math.max(L.best, r.accuracy);
      L.last = { result: r, engine: e };
      if (!auto) recordPractice(r.seconds, propsRef.current.practiceId);
      setPassMsg(`Przejście ${L.completed}: ${Math.round(r.accuracy * 100)} %`);
      setHud({ hits: r.hits, total: r.total, wrong: r.wrong, streak: r.streak, accuracy: r.accuracy, progress: 1, count: null });
      if (L.accel && r.accuracy >= 0.9) {
        const cap = Math.max(1, L.startTempo);
        L.tempo = Math.min(cap, Math.round((L.tempo + 0.05) * 100) / 100);
      }
      L.waiting = true;
      L.nextAt = audio.now() + 1.5;
      return;
    }

    phaseRef.current = 'done';
    resultEngineRef.current = e;
    setResult(r);
    setLoopInfo(L.practiceRun && !L.untilPass && L.completed > 0 ? { passes: L.completed, best: L.best, tempo: L.tempo } : null);
    setPhase('done');
    // „czekaj na mnie” zaliczone: zapamiętujemy, żeby następne wejście proponowało grę w tempie
    if (!auto && !L.practiceRun && r.mode === 'wait' && r.hits > 0 && r.stars >= 1 && !propsRef.current.lockRange) {
      const { first, last } = barRange(song);
      practiceStore.set((p) => ({ songs: { ...p.songs, [song.id]: learnedPractice(p.songs[song.id], { from: first, to: last }) } }));
      setLearnedNotes(true);
    }
    record();
  }, [song]);

  const endPractice = useCallback(() => {
    const ph = phaseRef.current;
    if (ph !== 'play' && ph !== 'paused') return;
    const L = loopRef.current;
    const e = engineRef.current;
    // „aż się uda”: wynikiem jest ostatnia ukończona (i już zapisana) próba
    const tries = L.untilPass && !L.active;
    if (tries) {
      L.untilPass = false;
      if (!L.last) {
        stopToIntro();
        return;
      }
    }
    const picked = L.last ?? (e ? { result: e.result(), engine: e } : null);
    if (!picked) return;
    L.waiting = false;
    L.starting = false;
    L.active = false;
    audio.synth?.stopAll();
    audio.setExpected([]);
    phaseRef.current = 'done';
    resultEngineRef.current = picked.engine;
    setResult(picked.result);
    setLoopInfo(tries ? null : { passes: L.completed, best: L.completed ? L.best : picked.result.accuracy, tempo: L.tempo });
    setPassMsg(null);
    setPhase('done');
  }, [stopToIntro]);

  const practiceBars = useCallback(
    (fromBar: number, toBar: number) => {
      if (propsRef.current.lockRange) return;
      const next = applyPractice({ from: fromBar, to: toBar, loop: true });
      void startPlay(false, { from: next.from, to: next.to, loop: true, accel: practiceRef.current.accel });
    },
    [applyPractice, startPlay],
  );

  const togglePause = useCallback(() => {
    const e = engineRef.current;
    if (!e) return;
    if (phaseRef.current === 'play') {
      audio.mark('pause');
      e.pause(audio.now());
      phaseRef.current = 'paused';
      setPhase('paused');
    } else if (phaseRef.current === 'paused') {
      audio.mark('resume');
      e.resume(audio.now());
      lastInputAt.current = audio.now();
      phaseRef.current = 'play';
      setPhase('play');
    }
  }, []);

  /** „Pomiń” w trybie czekania: nuty bieżącego kroku zostają pominięte (nie są błędem). */
  const skipStep = useCallback(() => {
    const e = engineRef.current;
    if (!e || phaseRef.current !== 'play') return;
    e.skip(audio.now());
    lastInputAt.current = audio.now();
    setWaitStuck(false);
    setDeaf(false);
    if (e.done) finish();
  }, [finish]);

  /** „Graj na ekranie” z intro: start bez pytania o mikrofon (klawiatura i MIDI dalej działają). */
  const startOnScreen = useCallback(() => {
    screenOnly.current = true;
    setMicBypass(true);
    void startPlay();
  }, [startPlay]);

  // wejście: mikrofon / MIDI / klawiatura / ekran
  useEffect(() => {
    input.start();
    return input.subscribe((ev) => {
      if (ev.type !== 'on') return;
      const ph = phaseRef.current;
      const now = audio.now();
      if (ph === 'listen') return;
      const e = engineRef.current;
      if (ph === 'play' && e) {
        lastInputAt.current = now;
        const fb = e.noteOn(ev.midi, ev.time, ev.source);
        audio.mark('note', { midi: ev.midi, time: ev.time, source: ev.source, kind: fb.kind, id: fb.noteId, grade: fb.grade, step: e.stepIndex });
        if (fb.kind === 'hit') {
          flashes.current.set(ev.midi, { color: COLORS.ok, t: now });
        } else if (fb.kind === 'wrong') {
          flashes.current.set(ev.midi, { color: COLORS.bad, t: now });
        }
        if (e.done) finish();
      }
    });
  }, [finish]);

  // skróty klawiaturowe: spacja pauzuje/wznawia, Escape pauzuje
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      if (t?.tagName === 'BUTTON' && (ev.code === 'Space' || ev.key === ' ')) return;
      const ph = phaseRef.current;
      if (ev.code === 'Space' || ev.key === ' ') {
        if (ph !== 'play' && ph !== 'paused') return;
        ev.preventDefault();
        togglePause();
      } else if (ev.key === 'Escape' && ph === 'play') {
        ev.preventDefault();
        togglePause();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePause]);

  // dotyk na klawiaturze ekranowej
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const pointers = new Map<number, number>();
    const pos = (e: PointerEvent) => {
      const r = cv.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      const L = layoutRef.current;
      if (!L) return;
      const p = pos(e);
      const m = hitTest(L.layout, p.x, p.y, L.kbTop, L.kbH);
      if (m === null) return;
      cv.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, m);
      input.press(m, 'touch', 0.5 + 0.4 * Math.min(1, (p.y - L.kbTop) / L.kbH));
      e.preventDefault();
    };
    const move = (e: PointerEvent) => {
      const cur = pointers.get(e.pointerId);
      const L = layoutRef.current;
      if (cur === undefined || !L) return;
      const p = pos(e);
      const m = hitTest(L.layout, p.x, p.y, L.kbTop, L.kbH);
      if (m !== null && m !== cur) {
        input.release(cur, 'touch');
        input.press(m, 'touch');
        pointers.set(e.pointerId, m);
      }
    };
    const up = (e: PointerEvent) => {
      const cur = pointers.get(e.pointerId);
      if (cur === undefined) return;
      pointers.delete(e.pointerId);
      input.release(cur, 'touch');
    };
    cv.addEventListener('pointerdown', down);
    cv.addEventListener('pointermove', move);
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    return () => {
      cv.removeEventListener('pointerdown', down);
      cv.removeEventListener('pointermove', move);
      cv.removeEventListener('pointerup', up);
      cv.removeEventListener('pointercancel', up);
      for (const m of pointers.values()) input.release(m, 'touch');
    };
  }, []);

  // pętla rysowania
  useEffect(() => {
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const cv = canvasRef.current;
      const wrap = wrapRef.current;
      if (!cv || !wrap) return;
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (w === 0 || h === 0) return;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const s = settingsStore.get();
      const c = cfgRef.current;
      const now = audio.now();
      const ph = phaseRef.current;
      const e = engineRef.current;

      const layout = layoutKeys(range[0], range[1], w);
      const kbH = Math.round(Math.max(64, Math.min(h * (c.view === 'staff' ? 0.3 : 0.3), layout.whiteW * 5.2, 200)));
      const kbTop = h - kbH;
      layoutRef.current = { layout, kbTop, kbH };

      let beat = (activeSong.notes[0]?.start ?? 0) - 1;
      const targets = new Map<number, Target>();
      const targetIds = new Set<number>();
      const listenSong = listenSongRef.current ?? activeSong;
      if (ph === 'listen') {
        const L = listenRef.current;
        const bpm = listenSong.bpm * c.tempo;
        beat = (now - L.start) * (bpm / 60) + L.offset;
        const ahead = beat + (bpm / 60) * 0.25;
        const notes = filterHands(listenSong.notes, c.hands);
        const play = listenNotesRef.current;
        while (L.idx < play.length && play[L.idx].start <= ahead) {
          const n = play[L.idx++];
          const t = L.start + ((n.start - L.offset) * 60) / bpm;
          audio.synth?.play(n.midi, t, (n.dur * 60) / bpm * 0.95, n.vel);
          input.markEcho(n.midi, t - now + (n.dur * 60) / bpm + 0.6);
        }
        for (const n of notes) {
          if (n.start > beat) break;
          if (n.start + n.dur > beat) targets.set(n.midi, { hand: n.hand, finger: n.finger });
        }
        if (beat > listenSong.totalBeats + 1) stopToIntro();
      } else if (e) {
        const L = loopRef.current;
        if (ph === 'play') {
          if (L.waiting) {
            if (!L.active && !L.untilPass) {
              L.waiting = false;
              endPractice();
            } else if (now >= L.nextAt) {
              L.waiting = false;
              L.starting = true;
              L.pass = L.completed + 1;
              void startPlay(false, { from: L.from, to: L.to, loop: L.active, accel: L.accel, tempo: L.tempo, keep: true });
            }
          } else if (!L.starting) {
            e.update(now);
            audio.setExpected(e.expectedAt(now), e.strikesAt(now), c.mode === 'tempo');
            const A = autoRef.current;
            if (A.on && audio.synth) {
              // pokaz: syntezator gra nuty, a detektor (pętla zwrotna) je rozpoznaje
              if (c.mode === 'tempo') {
                const play = demoNotesRef.current;
                while (A.idx < play.length && e.beatToTime(play[A.idx].start) < now + 0.25) {
                  const n = play[A.idx++];
                  const t = e.beatToTime(n.start);
                  if (t >= now - 0.05) audio.synth.play(n.midi, Math.max(t, now), n.dur * e.secondsPerBeat * 0.92, n.vel);
                }
              } else if (e.stepIndex < e.steps.length && (e.stepIndex !== A.step || now - A.stepTime > 2.4)) {
                const fresh = e.stepIndex !== A.step;
                A.step = e.stepIndex;
                A.stepTime = now;
                const st = e.steps[e.stepIndex];
                const pending = new Set(e.targets(now).map((n) => n.midi));
                const play = playbackNotes(e.song, st.notes);
                st.notes.forEach((n, i) => {
                  if (!fresh && !pending.has(n.midi)) return;
                  audio.synth!.play(n.midi, now + (fresh ? 0.45 : 0.05), Math.min(2.5, play[i].dur * e.secondsPerBeat), play[i].vel);
                });
              }
            }
            if (e.done) finish();
            if (clickRef.current.active && s.metronome) {
              while (e.beatToTime(clickRef.current.next) < now + 0.12) {
                const b = clickRef.current.next;
                const t = e.beatToTime(b);
                const barStart0 = e.song.pickup > 0 ? e.song.pickup - e.song.barLength : 0;
                const accent = Math.abs((((b - barStart0) % e.song.barLength) + e.song.barLength) % e.song.barLength) < 1e-6;
                if (t >= now - 0.02 && b <= e.song.totalBeats) audio.synth?.click(Math.max(t, now), accent, s.metronomeVolume);
                clickRef.current.next += e.song.pulse;
                if (b > e.song.totalBeats) break;
              }
            }
          }
        }
        beat = e.displayBeat;
        for (const n of e.targets(now)) {
          targets.set(n.midi, { hand: n.hand, finger: n.finger });
          targetIds.add(n.id);
        }
      }

      const drawSong = e?.song ?? activeSong;
      const marks = e?.marks ?? new Map();
      const active = input.active();
      const common = {
        w,
        h,
        layout,
        kbTop,
        kbH,
        now,
        targets,
        active,
        flashes: flashes.current,
        naming: s.naming,
        labels: c.labels,
        fingers: s.showFingers,
        preferFlats: drawSong.keySig < 0,
        pedal: drawSong.pedal,
      };
      if (c.view === 'staff') {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, kbTop);
        ctx.clip();
        // pięciolinia zaczyna się pod paskiem postępu i licznikami (pas licznika jest zawsze zarezerwowany)
        const hud = hudRef.current;
        drawStaff(ctx, {
          w,
          h: kbTop,
          top: hud ? hud.offsetTop + hud.offsetHeight + 3 : 0,
          notes: drawSong.notes,
          hands: c.hands,
          marks,
          beat,
          targetIds,
          keySig: drawSong.keySig,
          timeSig: drawSong.timeSig,
          barLength: drawSong.barLength,
          pickup: drawSong.pickup,
          totalBeats: drawSong.totalBeats,
          barOffset: drawSong.barOffset ?? 0,
          accidentals,
          ...clefs,
          minGap,
          naming: s.naming,
          labels: c.labels,
          pedal: drawSong.pedal,
          dynamics: drawSong.dynamics,
          hairpins: drawSong.hairpins,
        });
        ctx.restore();
        drawPiano(ctx, { ...common, onlyKeyboard: true });
      } else {
        const bpm = drawSong.bpm * (e?.opts.tempo ?? c.tempo);
        const ppb = kbTop / Math.max(3, 2.7 * (bpm / 60));
        drawPiano(ctx, {
          ...common,
          notes: drawSong.notes,
          hands: c.hands,
          marks,
          beat,
          ppb,
          bars: { first: drawSong.pickup > 0 ? drawSong.pickup : 0, len: drawSong.barLength, end: drawSong.totalBeats, offset: drawSong.barOffset ?? 0 },
        });
      }

      // HUD ~8 razy na sekundę
      const wall = performance.now();
      if (wall - hudTick.current > 120) {
        hudTick.current = wall;
        if (e) {
          // tryb „czekaj”: po 4 s można pominąć nutę, po 8 s bez żadnego zdarzenia mówimy, że nie słyszymy
          const stuck = ph === 'play' ? e.stuckFor(now) : 0;
          setWaitStuck(stuck > 4);
          setDeaf(stuck > 8 && now - lastInputAt.current > 8);
          const r = e.result();
          let count: number | null = null;
          if (ph === 'play' && c.mode === 'tempo' && !loopRef.current.waiting) {
            const firstStart = e.steps[0]?.start ?? 0;
            const left = (firstStart - e.timeToBeat(now)) / e.song.pulse;
            count = left > 0 ? Math.ceil(left) : null;
          }
          const firstBeat = propsRef.current.lockRange ? (e.song.notes[0]?.start ?? 0) : e.song === song ? 0 : (e.song.notes[0]?.start ?? 0);
          const span = Math.max(1e-9, e.song.totalBeats - firstBeat);
          const progress =
            c.mode === 'wait' ? e.stepIndex / Math.max(1, e.steps.length) : Math.max(0, Math.min(1, (e.displayBeat - firstBeat) / span));
          setHud({ hits: e.stats.hits, total: e.stats.total, wrong: e.stats.wrong, streak: e.stats.streak, accuracy: r.accuracy, progress, count });
        } else if (ph === 'listen') {
          const L = listenRef.current;
          const span = Math.max(1e-9, listenSong.totalBeats - L.offset);
          setHud((hd) => ({ ...hd, progress: Math.max(0, Math.min(1, (beat - L.offset) / span)), count: null }));
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [song, activeSong, range, accidentals, clefs, minGap, finish, stopToIntro, startPlay, endPractice]);

  useEffect(
    () => () => {
      audio.synth?.stopAll();
      audio.setExpected([]);
    },
    [],
  );

  // mikrofon wznowiony z nowym kontekstem audio (zegar od zera) — ćwiczenie i odsłuch liczą dalej w nowym zegarze
  useEffect(
    () =>
      audio.onClock((delta) => {
        engineRef.current?.shiftClock(delta);
        listenRef.current.start += delta;
        loopRef.current.nextAt += delta;
        autoRef.current.stepTime += delta;
        flashes.current.clear();
      }),
    [],
  );

  const set = (patch: Partial<PlayConfig>) => {
    setCfg((c) => ({ ...c, ...patch }));
    if (patch.mode === 'wait' && practiceRef.current.accel) applyPractice({ accel: false });
    if (patch.view !== undefined || patch.labels !== undefined) {
      const format = { ...(patch.view !== undefined ? { view: patch.view } : {}), ...(patch.labels !== undefined ? { labels: patch.labels } : {}) };
      const { first, last } = barSpan;
      practiceStore.set((p) => ({ songs: { ...p.songs, [song.id]: { ...(p.songs[song.id] ?? { from: first, to: last, loop: false, accel: false }), ...format } } }));
      if (patch.view !== undefined) settingsStore.set({ lastView: patch.view });
    }
  };
  const repeat: Repeat = practice.loop && !props.lockRange ? 'loop' : settings.repeatUntilPass ? 'pass' : 'once';
  const setRepeat = (v: Repeat) => {
    if (v !== 'loop') settingsStore.set({ repeatUntilPass: v === 'pass' });
    if (!props.lockRange) applyPractice({ loop: v === 'loop' });
    if (phaseRef.current === 'play' || phaseRef.current === 'paused') loopRef.current.untilPass = v === 'pass' && !autoRef.current.on;
  };
  const playInTempo = () => {
    const next: PlayConfig = { ...cfgRef.current, mode: 'tempo' };
    cfgRef.current = next;
    setCfg(next);
    void startPlay();
  };
  /** Po porażce: 10% wolniej (nie poniżej 40%) i od razu nowy przebieg. */
  const slowDown = () => {
    const next: PlayConfig = { ...cfgRef.current, tempo: slowerTempo(cfgRef.current.tempo) };
    cfgRef.current = next;
    setCfg(next);
    void startPlay();
  };
  const editable = phase === 'intro' || phase === 'done' || phase === 'paused';

  const session = loopRef.current;
  const practiceDone = loopInfo !== null || (session.practiceRun && phase === 'done');
  const resultEngine = resultEngineRef.current;
  const auto = autoRef.current.on;
  const requiredStars = props.nextMinStars ?? 1;
  const outcome: Outcome = auto
    ? 'demo'
    : loopInfo
      ? 'loop'
      : practiceDone
        ? session.fragment
          ? 'fragment'
          : 'loop'
        : result?.mode === 'wait' && !props.waitCounts && result.stars >= 1
          ? 'learn'
          : result?.mode === 'wait' && !props.waitCounts
            ? 'fail'
          : result
            ? starOutcome(result.stars, requiredStars)
            : 'fail';
  const counted = outcome === 'great' || outcome === 'pass' || outcome === 'fail';
  /** Werdykt i rozkład ocen mają sens także po nauce nut (bez gwiazdek), ale nie po pokazie. */
  const showVerdict = counted || outcome === 'learn';
  const canNext = counted && !!props.next && !!result && result.stars >= requiredStars;
  const analysis = useMemo(
    () => (phase === 'done' && resultEngine ? analyzeRun(resultEngine, { naming: settings.naming }) : null),
    [phase, result, resultEngine, settings.naming],
  );
  const verdict =
    result && showVerdict
      ? resultVerdict({
          mode: result.mode,
          hits: result.hits,
          total: result.total,
          missed: result.missed,
          wrong: result.wrong,
          accuracy: result.accuracy,
          stars: result.stars,
          requiredStars: counted ? requiredStars : 0,
          meanMs: analysis?.timing?.meanMs,
        })
      : null;
  const thresholdPct = Math.round(starsThreshold(requiredStars) * 100);
  const starsWord = requiredStars === 1 ? 'gwiazdki' : 'gwiazdek';
  /** Etykieta oceny `ok` (±300 ms) — mówi o kierunku tylko wtedy, gdy jest wyraźny. */
  const okLabel =
    analysis?.timing && Math.abs(analysis.timing.meanMs) >= 35 ? (analysis.timing.meanMs > 0 ? 'późno' : 'za wcześnie') : 'w oknie';
  const slowPossible = cfg.tempo > 0.4 + 1e-6;
  const doneText =
    outcome === 'demo' && result
      ? `Syntezator zagrał utwór, a detektor rozpoznał ${result.hits} z ${result.total} dźwięków. Pokaz nie zapisuje wyniku — teraz Twoja kolej!`
      : outcome === 'learn'
        ? 'Nauka nut nie daje gwiazdek — zalicz ćwiczenie, grając w tempie. Liczy się rytm.'
        : outcome === 'loop'
          ? loopInfo
            ? 'Pętla zakończona. Widzisz ostatnie przejście — gwiazdki się nie zapisują, czas ćwiczeń tak.'
            : 'Przerwana pętla nie zapisuje gwiazdek — liczy się czas ćwiczeń.'
          : outcome === 'fragment'
            ? 'Fragment nie zapisuje gwiazdek ani postępu utworu — liczy się czas ćwiczeń. Zagraj całość, gdy będziesz gotowy.'
            : outcome === 'fail'
              ? props.lockRange
                ? `Krok planu zalicza ${requiredStars} ${starsWord} (${thresholdPct}% skuteczności). Tempo i tryb ustala plan — powtórz krok albo wróć do planu.`
                : cfgRef.current.mode === 'tempo'
                  ? `Do zaliczenia potrzeba ${requiredStars} ${starsWord} (${thresholdPct}% skuteczności). ${
                      slowPossible
                        ? 'Spróbuj o 10% wolniej albo przećwicz nuty w trybie „Czekaj na mnie”.'
                        : 'Tempo jest już najniższe — powtórz spokojniej albo przećwicz nuty w trybie „Czekaj na mnie”.'
                    }`
                  : !props.waitCounts
                    ? 'Zagraj nuty jeszcze raz — od 70% trafionych przejdziesz do gry w tempie. Każda pomyłka i pominięta nuta obniża wynik.'
                    : `Do zaliczenia potrzeba ${requiredStars} ${starsWord} (${thresholdPct}% skuteczności). Powtórz bez pomyłek — w trybie „Czekaj na mnie” każda pomyłka obniża wynik.`
              : 'Ćwiczenie zaliczone. Idź dalej albo powtórz dla lepszego wyniku.';
  const playing = phase === 'play' || phase === 'paused';
  const pauseDirty = phase === 'paused' && runChanged(engineRef.current?.opts, cfg);
  const fail = outcome === 'fail';
  const learnedAction = learnedNotes && cfg.mode === 'wait' && !props.lockRange;
  /** W kroku planu tempo i fragment są zablokowane — nie proponuj „zagraj wolniej”, tylko powrót do planu. */
  const adviceText = props.lockRange && fail ? 'Tempo, ręce i fragment ustala krok planu — powtórz krok albo wróć do planu.' : analysis?.tips[0];

  return (
    <div className="player">
      <header className="pl-bar">
        <button className="icon-btn" onClick={props.onExit} aria-label="Wróć" title="Wróć">
          <Icon name="back" />
        </button>
        <div className="pl-titles">
          <h1>{props.title}</h1>
          {props.subtitle && <div className="sub">{props.subtitle}</div>}
        </div>
        {playing && (
          <div className="pl-transport">
            <button
              className={`icon-btn ${phase === 'paused' ? 'on' : ''}`}
              onClick={togglePause}
              aria-label={phase === 'play' ? 'Pauza' : 'Wznów'}
              title={phase === 'play' ? 'Pauza (spacja)' : 'Wznów (spacja)'}
            >
              <Icon name={phase === 'play' ? 'pause' : 'play'} />
            </button>
            <button className="icon-btn" onClick={() => void startPlay(autoRef.current.on)} aria-label="Od początku" title="Od początku">
              <Icon name="restart" />
            </button>
          </div>
        )}
        {phase === 'listen' && (
          <button className="btn sm" onClick={stopToIntro}>
            <Icon name="close" /> Stop
          </button>
        )}
        {phase !== 'intro' && (
          <Seg
            size="sm"
            className="pl-view"
            label="Widok nut"
            value={cfg.view}
            onChange={(v) => set({ view: v })}
            options={[
              { v: 'falling', label: '', icon: 'falling', title: 'Spadające nuty' },
              { v: 'staff', label: '', icon: 'staff', title: 'Pięciolinia' },
            ]}
          />
        )}
        <button
          className={`icon-btn pl-labels ${cfg.labels ? 'on' : ''}`}
          onClick={() => set({ labels: !cfg.labels })}
          aria-label="Nazwy dźwięków"
          aria-pressed={cfg.labels}
          title="Nazwy dźwięków"
        >
          C D
        </button>
        <button
          className={`icon-btn ${settings.metronome ? 'on' : ''}`}
          onClick={() => settingsStore.set({ metronome: !settings.metronome })}
          aria-label="Metronom"
          aria-pressed={settings.metronome}
          title="Metronom (tryb w tempie)"
        >
          <Icon name="metronome" />
        </button>
        <MicChip compact />
      </header>

      <div className={`pl-stage view-${cfg.view}`} ref={wrapRef}>
        <canvas ref={canvasRef} />
        <div className="pl-progress" aria-hidden="true">
          <i style={{ transform: `scaleX(${hud.progress})` }} />
        </div>
        <div className="pl-hud" ref={hudRef}>
          {playing && (
            <>
              {(session.fragment || session.active) && (
                <span className="pl-pill">
                  <Icon name="loop" />
                  {session.fragment ? `Takty ${session.from}–${session.to}` : 'Cały utwór'}
                  {session.active ? ` · ${session.pass}.` : ''}
                </span>
              )}
              {session.untilPass && !session.active && (
                <span className="pl-pill">
                  <Icon name="restart" /> Próba {session.pass}
                </span>
              )}
              {session.active && session.accel && (
                <span className="pl-pill">
                  <Icon name="speed" /> {Math.round(session.tempo * 100)}%
                </span>
              )}
              {cfg.mode === 'wait' ? (
                <span className="pl-pill num">
                  {hud.hits}/{hud.total}
                </span>
              ) : (
                <span className="pl-pill num">{Math.round(hud.accuracy * 100)}%</span>
              )}
              {hud.wrong > 0 && (
                <span className="pl-pill bad" key={`w${hud.wrong}`}>
                  <Icon name="close" /> {hud.wrong}
                </span>
              )}
              {hud.streak >= 5 && (
                <span className="pl-pill ok">
                  <Icon name="flame" /> {hud.streak}
                </span>
              )}
              {phase === 'play' && waitStuck && !deaf && (
                <button className="btn sm primary pl-endloop" onClick={skipStep}>
                  <Icon name="next" /> Pomiń nutę
                </button>
              )}
              {(session.active || (session.untilPass && session.pass > 1)) && (
                <button className="btn sm pl-endloop" onClick={endPractice}>
                  {session.active ? 'Zakończ pętlę' : 'Zakończ próby'}
                </button>
              )}
            </>
          )}
        </div>
        {phase === 'play' && deaf && (
          <div className="pl-deaf" role="status">
            <div className="pl-deaf-text">
              <b>Nie słyszę — sprawdź mikrofon</b>
              <span>{micState === 'on' || audio.loopback ? 'Zagraj nutę albo pomiń ją, żeby iść dalej.' : micHelpText(micState)}</span>
            </div>
            <div className="pl-deaf-actions">
              {micState !== 'on' && !audio.loopback && canRetryMic(micState) && (
                <button className="btn sm" onClick={() => void toggleMic()}>
                  <Icon name="mic" /> Włącz mikrofon
                </button>
              )}
              <button className="btn primary" onClick={skipStep}>
                <Icon name="next" /> Pomiń
              </button>
            </div>
          </div>
        )}
        {passMsg && (
          <div className="pl-pass" key={passMsg} role="status">
            {passMsg}
          </div>
        )}
        {phase === 'play' && hud.count !== null && (
          <div className="pl-count" key={hud.count} aria-live="assertive">
            {hud.count}
          </div>
        )}

        {phase === 'paused' && (
          <Sheet title="Pauza" className="pl-sheet pl-pause" onClose={togglePause} dismissible={false} closeLabel="Wznów">
            <Options cfg={cfg} set={set} practice={practice} setPractice={applyPractice} repeat={repeat} setRepeat={setRepeat} bars={barSpan} hasR={hasR} hasL={hasL} disabled={!editable} locked={props.lockRange} bpm={song.bpm} />
            {!props.lockRange && (practice.from !== session.from || practice.to !== session.to) && <p className="pl-note">Nowy fragment zadziała po „Od początku”.</p>}
            <div className="pl-actions">
              {pauseDirty ? (
                <>
                  <button className="btn primary big" onClick={() => void startPlay(autoRef.current.on)}>
                    <Icon name="restart" /> Zastosuj i zagraj od początku
                  </button>
                  <button className="btn" onClick={togglePause}>
                    <Icon name="play" /> Wznów bez zmian
                  </button>
                </>
              ) : (
                <>
                  <button className="btn primary big" onClick={togglePause}>
                    <Icon name="play" /> Wznów
                  </button>
                  <button className="btn" onClick={() => void startPlay(autoRef.current.on)}>
                    <Icon name="restart" /> Od początku
                  </button>
                </>
              )}
              {(session.active || (session.untilPass && session.pass > 1)) && (
                <button className="btn ghost" onClick={endPractice}>
                  {session.active ? 'Zakończ pętlę' : 'Zakończ próby'}
                </button>
              )}
              <button className="btn ghost" onClick={stopToIntro}>
                <Icon name="sliders" /> Ustawienia
              </button>
            </div>
          </Sheet>
        )}

        {phase === 'intro' && (
          <Sheet className="pl-sheet pl-intro" onClose={props.onExit} dismissible={false}>
            <div className="pl-intro-main">
              {props.intro?.badge && <span className="badge">{props.intro.badge}</span>}
              <h2>{props.intro?.heading ?? props.title}</h2>
              {props.intro?.text && <p className="pl-intro-text">{props.intro.text}</p>}
              {props.intro?.tips && props.intro.tips.length > 0 && (
                <ul className="pl-tips">
                  {props.intro.tips.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              )}
              {needsMicHelp(micState, midiCount > 0) && !micBypass && (
                <div className="pl-mic-warn" role="status">
                  <b>
                    {micState === 'denied' ? 'Mikrofon zablokowany' : micState === 'insecure' ? 'Mikrofon wymaga HTTPS' : 'Mikrofon nie słucha'}
                  </b>
                  <span>{micHelpText(micState)}</span>
                  <div className="pl-mic-actions">
                    {canRetryMic(micState) && (
                      <button className="btn sm" onClick={() => void toggleMic()}>
                        <Icon name="mic" /> Włącz mikrofon
                      </button>
                    )}
                    <button className="btn sm" onClick={startOnScreen} disabled={!hasPedagogyHands}>
                      <Icon name="keys" /> Graj na ekranie
                    </button>
                  </div>
                </div>
              )}
              {learnedAction && <p className="pl-note ok">Nuty przerobione — zagraj w tempie, żeby zaliczyć{props.next ? ' i przejść dalej' : ''}.</p>}
              {props.introExtra}
            </div>
            <div className="pl-intro-side">
              <Group label="Ustawienia" className="pl-setup">
                <Options cfg={cfg} set={set} practice={practice} setPractice={applyPractice} repeat={repeat} setRepeat={setRepeat} bars={barSpan} hasR={hasR} hasL={hasL} disabled={!editable} locked={props.lockRange} bpm={song.bpm} />
              </Group>
              {!hasPedagogyHands && (
                <p className="pl-note bad">{isFragment ? 'Ten fragment nie ma nut dla wybranej ręki.' : 'Ten utwór nie ma partii dla wybranej ręki.'}</p>
              )}
              <div className={`pl-actions ${learnedAction ? 'pl-actions-wrap' : ''}`}>
                {learnedAction && (
                  <button className="btn primary big pl-start" onClick={playInTempo} disabled={!hasPedagogyHands}>
                    <Icon name="metronome" /> Zagraj w tempie
                  </button>
                )}
                <button className={`btn ${learnedAction ? '' : 'primary big'} pl-start`} onClick={() => void startPlay()} disabled={!hasPedagogyHands}>
                  <Icon name="play" /> {learnedAction ? 'Start (czekaj)' : 'Start'}
                </button>
                <button className="btn" onClick={() => void startListen()} title="Posłuchaj, jak to brzmi">
                  <Icon name="listen" /> Posłuchaj
                </button>
                <button
                  className="btn ghost pl-demo"
                  onClick={() => void startPlay(true)}
                  disabled={!hasPedagogyHands}
                  title="Pokaz: syntezator gra, a detektor słucha i zalicza nuty"
                  aria-label="Pokaz bez pianina"
                >
                  <Icon name="wave" />
                  <span className="pl-btn-text">Pokaz</span>
                </button>
              </div>
            </div>
          </Sheet>
        )}

        {phase === 'done' && result && (
          <Sheet className={`pl-sheet pl-done ${showVerdict ? 'has-verdict' : ''}`} onClose={stopToIntro} dismissible={false}>
            <div className="pl-done-hero">
              <Mascot mood={DONE_MOOD[outcome]} className="pl-done-mascot" />
              {counted && <Stars n={result.stars} pop />}
            </div>
            <div className="pl-done-main">
              <h2>{DONE_TITLE[outcome]}</h2>
              {verdict && <p className="pl-verdict">{verdict.text}</p>}
              {verdict?.short && <p className="pl-short">{verdict.short}</p>}
              {passedOnTry && outcome !== 'fail' && <p className="pl-short">Udało się w {passedOnTry}. próbie.</p>}
              <p className="pl-done-text">{doneText}</p>
              <div className="pl-stats">
                <div className="stat">
                  <b>
                    <CountUp value={Math.round(result.accuracy * 100)} />%
                  </b>
                  <span>skuteczność</span>
                </div>
                <div className="stat">
                  <b>
                    {result.hits}/{result.total}
                  </b>
                  <span>trafione</span>
                </div>
                <div className="stat">
                  <b>{result.wrong}</b>
                  <span>pomyłki</span>
                </div>
                <div className="stat">
                  <b>{result.mode === 'tempo' ? result.perfect : result.bestStreak}</b>
                  <span>{result.mode === 'tempo' ? 'idealnie w czas' : 'najdłuższa seria'}</span>
                </div>
              </div>
              {showVerdict && (
                <div className="pl-breakdown" aria-label="Rozkład ocen">
                  <div className="stat">
                    <b>{result.perfect}</b>
                    <span>idealnie</span>
                  </div>
                  <div className="stat">
                    <b>{result.good}</b>
                    <span>dobrze</span>
                  </div>
                  <div className="stat">
                    <b>{result.ok}</b>
                    <span title="Trafienie w oknie ±300 ms">{okLabel}</span>
                  </div>
                  <div className="stat">
                    <b>{result.missed}</b>
                    <span>pominięte</span>
                  </div>
                </div>
              )}
              {showVerdict && adviceText && (
                <p className="pl-advice">
                  <Icon name="bulb" /> <span>{adviceText}</span>
                </p>
              )}
              {loopInfo && (
                <div className="pl-stats pl-loop">
                  <div className="stat">
                    <b>{loopInfo.passes}</b>
                    <span>{passWord(loopInfo.passes)}</span>
                  </div>
                  <div className="stat">
                    <b>{Math.round(loopInfo.best * 100)}%</b>
                    <span>najlepsze</span>
                  </div>
                  <div className="stat">
                    <b>{Math.round(loopInfo.tempo * 100)}%</b>
                    <span>tempo końcowe</span>
                  </div>
                </div>
              )}
              {resultEngine && <ResultsDetails engine={resultEngine} result={result} onPracticeBars={props.lockRange ? undefined : practiceBars} />}
              <div className="pl-actions">
                {fail && props.lockRange && (
                  <>
                    <button className="btn primary big" onClick={() => void startPlay()}>
                      <Icon name="restart" /> Powtórz krok
                    </button>
                    <button className="btn" onClick={props.onExit}>
                      <Icon name="back" /> Wróć do planu
                    </button>
                  </>
                )}
                {fail && !props.lockRange && (
                  <>
                    {cfgRef.current.mode === 'tempo' && slowPossible && (
                      <button className="btn primary big" onClick={slowDown}>
                        <Icon name="slow" /> Spróbuj wolniej (−10%)
                      </button>
                    )}
                    <button className={`btn ${cfgRef.current.mode === 'tempo' && slowPossible ? '' : 'primary big'}`} onClick={() => void startPlay()}>
                      <Icon name="restart" /> {cfgRef.current.mode === 'tempo' ? 'Powtórz w tym tempie' : 'Powtórz'}
                    </button>
                    <button className="btn ghost" onClick={stopToIntro}>
                      <Icon name="sliders" /> {cfgRef.current.mode === 'tempo' ? 'Zmień tempo' : 'Zmień ustawienia'}
                    </button>
                  </>
                )}
                {!fail && canNext && (
                  <button className="btn primary big" onClick={props.next!.go}>
                    {props.next!.label} <Icon name="next" />
                  </button>
                )}
                {!fail && outcome === 'learn' && (
                  <button className="btn primary big" onClick={playInTempo}>
                    <Icon name="metronome" /> Zagraj w tempie
                  </button>
                )}
                {!fail && (
                  <>
                    <button className={`btn ${canNext || outcome === 'learn' ? '' : 'primary big'}`} onClick={() => void startPlay()}>
                      <Icon name="restart" /> Powtórz
                    </button>
                    <button className="btn ghost" onClick={stopToIntro}>
                      <Icon name="sliders" /> Ustawienia
                    </button>
                  </>
                )}
              </div>
            </div>
          </Sheet>
        )}
      </div>
    </div>
  );
}

type Outcome = 'demo' | 'loop' | 'fragment' | 'learn' | 'great' | 'pass' | 'fail';

const DONE_TITLE: Record<Outcome, string> = {
  demo: 'Pokaz zakończony',
  loop: 'Koniec pętli',
  fragment: 'Fragment ukończony',
  learn: 'Teraz w tempie!',
  great: 'Znakomicie!',
  pass: 'Brawo!',
  fail: 'Jeszcze raz?',
};

const DONE_MOOD: Record<Outcome, Mood> = { demo: 'wow', loop: 'idle', fragment: 'idle', learn: 'wave', great: 'happy', pass: 'wave', fail: 'sad' };

/** Liczba „nabijana” od zera przy pojawieniu się wyniku. */
function CountUp({ value, ms = 650 }: { value: number; ms?: number }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const tick = () => {
      const p = Math.min(1, (performance.now() - t0) / ms);
      setShown(Math.round(value * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return <>{shown}</>;
}

function Options({
  cfg,
  set,
  practice,
  setPractice,
  repeat,
  setRepeat,
  bars,
  hasR,
  hasL,
  disabled,
  locked,
  bpm,
}: {
  cfg: PlayConfig;
  set: (p: Partial<PlayConfig>) => void;
  practice: Practice;
  setPractice: (p: Partial<Practice>) => void;
  repeat: Repeat;
  setRepeat: (v: Repeat) => void;
  bars: { first: number; last: number };
  hasR: boolean;
  hasL: boolean;
  disabled?: boolean;
  /** Krok planu — ręce, tryb i tempo ustala krok, bez wyboru taktów i pętli. */
  locked?: boolean;
  /** Tempo utworu w BPM (przy 100%). */
  bpm: number;
}) {
  const whole = practice.from === bars.first && practice.to === bars.last;
  const [open, setOpen] = useState(!whole);
  const tempoMode = cfg.mode === 'tempo';
  const closeFragment = () => {
    setPractice({ from: bars.first, to: bars.last });
    setOpen(false);
  };
  const repeatOptions: { v: Repeat; label: string; title: string }[] = [
    { v: 'once', label: 'Raz', title: 'Jedno przejście i wynik' },
    { v: 'pass', label: 'Aż się uda', title: 'Po nieudanej próbie ćwiczenie zaczyna się od nowa — każda próba się liczy' },
    ...(locked ? [] : [{ v: 'loop' as const, label: 'W kółko', title: 'Trening w pętli — bez gwiazdek, liczy się czas ćwiczeń' }]),
  ];
  return (
    <div className="pl-opts">
      <div className="pl-opt pl-mode">
        <span className="label">Tryb</span>
        <Seg
          size="sm"
          label="Tryb"
          value={cfg.mode}
          disabled={disabled || locked}
          onChange={(v) => set({ mode: v })}
          options={[
            { v: 'wait', label: 'Czekaj na mnie', title: 'Nuty czekają, aż zagrasz — nauka bez zaliczenia' },
            { v: 'tempo', label: 'W tempie', title: 'Gra z metronomem, liczy się rytm — zalicza ćwiczenie' },
          ]}
        />
      </div>
      {hasR && hasL && (
        <div className="pl-opt">
          <span className="label">Ręce</span>
          <Seg size="sm" label="Ręce" value={cfg.hands} disabled={disabled || locked} onChange={(v) => set({ hands: v })} options={HANDS.map((h) => ({ v: h.v, label: h.label }))} />
        </div>
      )}
      {tempoMode && (
        <div className="pl-opt">
          <span className="label">
            Tempo <small className="pl-bpm num">{Math.round(bpm * cfg.tempo)} BPM</small>
          </span>
          <Stepper
            size="sm"
            value={Math.round(cfg.tempo * 100)}
            min={40}
            max={120}
            step={5}
            disabled={disabled || locked}
            format={(v) => `${v}%`}
            onChange={(v) => set({ tempo: v / 100 })}
            ariaLabel="Tempo w procentach"
          />
        </div>
      )}
      <div className="pl-opt">
        <span className="label">Widok</span>
        <Seg
          size="sm"
          label="Widok"
          value={cfg.view}
          onChange={(v) => set({ view: v })}
          options={[
            { v: 'falling', label: 'Pianola', icon: 'falling', title: 'Spadające nuty nad klawiaturą' },
            { v: 'staff', label: 'Nuty', icon: 'staff', title: 'Pięciolinia' },
          ]}
        />
      </div>
      <div className="pl-opt">
        <div className="pl-opt-label">
          <span className="label">Powtarzaj</span>
          {!locked && !open && (
            <button className="pl-frag-link" onClick={() => setOpen(true)} title="Wybierz takty do ćwiczenia">
              <Icon name="loop" />
              <span>{whole ? 'Fragment' : `Takty ${practice.from}–${practice.to}`}</span>
              <Icon name="next" />
            </button>
          )}
        </div>
        <Seg size="sm" label="Powtarzaj" value={repeat} disabled={disabled} onChange={setRepeat} options={repeatOptions} />
      </div>
      {repeat === 'loop' && tempoMode && (
        <div className="pl-frag-toggles">
          <Toggle on={practice.accel} onChange={(v) => setPractice({ accel: v })} label="Przyspieszaj" title="Po przejściu z ≥90% tempo rośnie o 5 punktów" />
        </div>
      )}
      {locked ? (
        <p className="pl-note">Ręce, tryb i tempo ustala krok planu.</p>
      ) : !open ? null : (
        <div className="pl-frag">
          <div className="pl-opt">
            <span className="label">Takty</span>
            <div className="pl-frag-steps">
              <Stepper
                size="sm"
                value={practice.from}
                min={bars.first}
                max={bars.last}
                onChange={(v) => setPractice(v > practice.to ? { from: v, to: v } : { from: v })}
                ariaLabel="Pierwszy takt fragmentu"
              />
              <span className="pl-dash">–</span>
              <Stepper
                size="sm"
                value={practice.to}
                min={bars.first}
                max={bars.last}
                onChange={(v) => setPractice(v < practice.from ? { from: v, to: v } : { to: v })}
                ariaLabel="Ostatni takt fragmentu"
              />
              <button className="icon-btn sm" onClick={closeFragment} aria-label="Cały utwór" title="Cały utwór">
                <Icon name="close" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audio } from '../audio/AudioEngine';
import { ExerciseEngine, type EngineResult, type PlayMode } from '../engine/ExerciseEngine';
import { input } from '../input/InputHub';
import { barRange } from '../music/bars';
import { normalizeBarRange, sliceSong } from '../music/slice';
import { displayRange, filterHands } from '../music/song';
import type { HandSelection, Song } from '../music/types';
import { recordPractice } from '../store/progress';
import { practiceStore, type SavedPractice } from '../store/practice';
import { settingsStore } from '../store/settings';
import { useStore } from '../store/store';
import { Icon, Stars } from './Icons';
import { MicChip } from './MicChip';
import { ResultsDetails } from './ResultsDetails';
import { COLORS, drawPiano, hitTest, layoutKeys, type KeyLayout, type Target } from './render/piano';
import { computeAccidentals, drawStaff } from './render/staff';
import { useWakeLock } from './hooks';
import { toast } from './toast';
import './practice.css';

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
function initialPractice(song: Song, mode: PlayMode): Practice {
  const { first, last } = barRange(song);
  const saved = practiceStore.get().songs[song.id];
  return { from: first, to: last, loop: false, accel: (saved?.accel ?? false) && mode === 'tempo' };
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
  const [cfg, setCfg] = useState<PlayConfig>(props.initial);
  const [phase, setPhase] = useState<Phase>('intro');
  const [result, setResult] = useState<EngineResult | null>(null);
  const [hud, setHud] = useState<Hud>({ hits: 0, total: 0, wrong: 0, streak: 0, accuracy: 1, progress: 0, count: null });
  const [practice, setPractice] = useState<Practice>(() => initialPractice(song, props.initial.mode));
  const [loopInfo, setLoopInfo] = useState<LoopInfo | null>(null);
  const [passMsg, setPassMsg] = useState<string | null>(null);

  const barSpan = useMemo(() => barRange(song), [song]);
  const activeSong = useMemo(() => sliceSong(song, practice.from, practice.to), [song, practice.from, practice.to]);
  const isFragment = activeSong !== song;

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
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
  const clickRef = useRef({ next: 0, active: false });
  const hudTick = useRef(0);
  const autoRef = useRef({ on: false, idx: 0, step: -1, stepTime: 0 });

  const propsRef = useRef(props);
  propsRef.current = props;
  phaseRef.current = phase;
  cfgRef.current = cfg;
  practiceRef.current = practice;
  useWakeLock(phase === 'play' || phase === 'listen');

  const hasR = song.hands.includes('R');
  const hasL = song.hands.includes('L');
  const range = useMemo(() => displayRange(song.range[0], song.range[1]), [song]);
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
      practiceStore.set((p) => ({ songs: { ...p.songs, [song.id]: next } }));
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
      else if (!auto && s.micWanted && audio.micState === 'off') void audio.startMic(ac);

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
      const loop = auto ? false : (run?.loop ?? p.loop);
      const accel = auto ? false : (run?.accel ?? p.accel) && c.mode === 'tempo';
      const fragment = runSong !== song;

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
      autoRef.current = { on: auto, idx: 0, step: -1, stepTime: 0 };
      audio.synth?.stopAll();
      const e = new ExerciseEngine(runSong, { hands: c.hands, mode: c.mode, tempo: startTempo, countIn: true });
      e.start(audio.now());
      engineRef.current = e;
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
    listenRef.current = { start: audio.now() + 0.4, idx: 0, offset: runSong === song ? 0 : notes[0].start };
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
    setPassMsg(null);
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

    if (L.active) {
      L.practiceRun = true;
      L.completed += 1;
      L.best = Math.max(L.best, r.accuracy);
      L.last = { result: r, engine: e };
      if (!auto) recordPractice(r.seconds);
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
    setLoopInfo(L.practiceRun && L.completed > 0 ? { passes: L.completed, best: L.best, tempo: L.tempo } : null);
    setPhase('done');
    if (L.practiceRun) {
      if (!auto) recordPractice(r.seconds);
    } else if (!auto) {
      propsRef.current.onResult?.(r, cfgRef.current);
    }
  }, []);

  const endPractice = useCallback(() => {
    const ph = phaseRef.current;
    if (ph !== 'play' && ph !== 'paused') return;
    const L = loopRef.current;
    const e = engineRef.current;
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
    setLoopInfo({ passes: L.completed, best: L.completed ? L.best : picked.result.accuracy, tempo: L.tempo });
    setPassMsg(null);
    setPhase('done');
  }, []);

  const practiceBars = useCallback(
    (fromBar: number, toBar: number) => {
      const next = applyPractice({ from: fromBar, to: toBar, loop: true });
      void startPlay(false, { from: next.from, to: next.to, loop: true, accel: practiceRef.current.accel });
    },
    [applyPractice, startPlay],
  );

  const togglePause = useCallback(() => {
    const e = engineRef.current;
    if (!e) return;
    if (phaseRef.current === 'play') {
      e.pause(audio.now());
      phaseRef.current = 'paused';
      setPhase('paused');
    } else if (phaseRef.current === 'paused') {
      e.resume(audio.now());
      phaseRef.current = 'play';
      setPhase('play');
    }
  }, []);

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
        const fb = e.noteOn(ev.midi, ev.time);
        if (fb.kind === 'hit') flashes.current.set(ev.midi, { color: COLORS.ok, t: now });
        else if (fb.kind === 'wrong') flashes.current.set(ev.midi, { color: COLORS.bad, t: now });
        if (e.done) finish();
      }
    });
  }, [finish]);

  // skróty klawiaturowe: spacja pauzuje/wznawia, Escape pauzuje
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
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
        while (L.idx < notes.length && notes[L.idx].start <= ahead) {
          const n = notes[L.idx++];
          const t = L.start + ((n.start - L.offset) * 60) / bpm;
          audio.synth?.play(n.midi, t, (n.dur * 60) / bpm * 0.95, 0.7);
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
            if (!L.active) {
              L.waiting = false;
              endPractice();
            } else if (now >= L.nextAt) {
              L.waiting = false;
              L.starting = true;
              L.pass = L.completed + 1;
              void startPlay(false, { from: L.from, to: L.to, loop: true, accel: L.accel, tempo: L.tempo, keep: true });
            }
          } else if (!L.starting) {
            e.update(now);
            audio.setExpected(e.expectedAt(now), e.strikesAt(now));
            const A = autoRef.current;
            if (A.on && audio.synth) {
              // pokaz: syntezator gra nuty, a detektor (pętla zwrotna) je rozpoznaje
              if (c.mode === 'tempo') {
                while (A.idx < e.notes.length && e.beatToTime(e.notes[A.idx].start) < now + 0.25) {
                  const n = e.notes[A.idx++];
                  const t = e.beatToTime(n.start);
                  if (t >= now - 0.05) audio.synth.play(n.midi, Math.max(t, now), Math.min(1.5, n.dur * e.secondsPerBeat * 0.92), 0.72);
                }
              } else if (e.stepIndex < e.steps.length && (e.stepIndex !== A.step || now - A.stepTime > 2.4)) {
                const fresh = e.stepIndex !== A.step;
                A.step = e.stepIndex;
                A.stepTime = now;
                const st = e.steps[e.stepIndex];
                const pending = new Set(e.targets(now).map((n) => n.midi));
                for (const n of st.notes) {
                  if (!fresh && !pending.has(n.midi)) continue;
                  audio.synth.play(n.midi, now + (fresh ? 0.45 : 0.05), Math.min(1.1, n.dur * e.secondsPerBeat), 0.72);
                }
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
      };
      if (c.view === 'staff') {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, kbTop);
        ctx.clip();
        drawStaff(ctx, {
          w,
          h: kbTop,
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
          accidentals,
          treble: hasR || song.range[1] >= 60,
          bass: hasL,
          minGap,
          naming: s.naming,
          labels: c.labels,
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
          bars: { first: drawSong.pickup > 0 ? drawSong.pickup : 0, len: drawSong.barLength, end: drawSong.totalBeats },
        });
      }

      // HUD ~8 razy na sekundę
      const wall = performance.now();
      if (wall - hudTick.current > 120) {
        hudTick.current = wall;
        if (e) {
          const r = e.result();
          let count: number | null = null;
          if (ph === 'play' && c.mode === 'tempo' && !loopRef.current.waiting) {
            const firstStart = e.steps[0]?.start ?? 0;
            const left = (firstStart - e.timeToBeat(now)) / e.song.pulse;
            count = left > 0 ? Math.ceil(left) : null;
          }
          const firstBeat = e.song === song ? 0 : (e.song.notes[0]?.start ?? 0);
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
  }, [song, activeSong, range, accidentals, minGap, hasR, hasL, finish, stopToIntro, startPlay, endPractice]);

  useEffect(
    () => () => {
      audio.synth?.stopAll();
      audio.setExpected([]);
    },
    [],
  );

  const set = (patch: Partial<PlayConfig>) => {
    setCfg((c) => ({ ...c, ...patch }));
    if (patch.mode === 'wait' && practiceRef.current.accel) applyPractice({ accel: false });
  };
  const editable = phase === 'intro' || phase === 'done' || phase === 'paused';

  const session = loopRef.current;
  const practiceDone = loopInfo !== null || (session.practiceRun && phase === 'done');
  const canNext = !practiceDone && !!props.next && !!result && result.stars >= 1;
  const resultEngine = resultEngineRef.current;

  return (
    <div className="player">
      <div className="bar">
        <button className="icon-btn" onClick={props.onExit} aria-label="Wróć">
          <Icon name="back" />
        </button>
        <div className="titles">
          <h1>{props.title}</h1>
          {props.subtitle && <div className="sub hide-short">{props.subtitle}</div>}
        </div>
        {(phase === 'play' || phase === 'paused') && (
          <>
            <button className="icon-btn" onClick={togglePause} aria-label={phase === 'play' ? 'Pauza' : 'Wznów'}>
              <Icon name={phase === 'play' ? 'pause' : 'play'} />
            </button>
            <button className="icon-btn" onClick={() => void startPlay(autoRef.current.on)} aria-label="Od początku">
              <Icon name="restart" />
            </button>
          </>
        )}
        {phase === 'listen' && (
          <button className="btn" onClick={stopToIntro}>
            <Icon name="close" /> Stop
          </button>
        )}
        <button
          className={`icon-btn ${cfg.view === 'staff' ? 'active' : ''}`}
          onClick={() => set({ view: cfg.view === 'staff' ? 'falling' : 'staff' })}
          aria-label="Przełącz widok nut"
          title={cfg.view === 'staff' ? 'Widok: pięciolinia' : 'Widok: spadające nuty'}
        >
          <Icon name={cfg.view === 'staff' ? 'notes' : 'falling'} />
        </button>
        <button
          className={`icon-btn hide-narrow ${cfg.labels ? 'active' : ''}`}
          onClick={() => set({ labels: !cfg.labels })}
          aria-label="Nazwy dźwięków"
          title="Nazwy dźwięków"
        >
          <span style={{ fontWeight: 800, fontSize: 13 }}>C D</span>
        </button>
        <button
          className={`icon-btn ${settings.metronome ? 'active' : ''}`}
          onClick={() => settingsStore.set({ metronome: !settings.metronome })}
          aria-label="Metronom"
          title="Metronom (tryb w tempie)"
        >
          <Icon name="metronome" />
        </button>
        <MicChip compact />
      </div>

      <div className="stage-area" ref={wrapRef}>
        <canvas ref={canvasRef} />
        <div className="progress">
          <i style={{ width: `${hud.progress * 100}%` }} />
        </div>
        {(phase === 'play' || phase === 'paused') && (
          <div className="hud pr-hud">
            {(session.fragment || session.active) && (
              <span className="pill">
                {session.fragment ? `Takty ${session.from}–${session.to}` : 'Cały utwór'}
                {session.active ? ` · pętla ${session.pass}` : ''}
                {` · ${Math.round(hud.accuracy * 100)} %`}
              </span>
            )}
            {session.active && session.accel && <span className="pill">tempo {Math.round(session.tempo * 100)} %</span>}
            {passMsg && <span className="pill ok">{passMsg}</span>}
            {session.active && (
              <button className="btn pr-stop" onClick={endPractice}>
                Zakończ pętlę
              </button>
            )}
            {cfg.mode === 'wait' ? (
              <span className="pill">
                {hud.hits}/{hud.total}
              </span>
            ) : session.fragment || session.active ? null : (
              <span className="pill">{Math.round(hud.accuracy * 100)}%</span>
            )}
            {hud.wrong > 0 && <span className="pill bad">✕ {hud.wrong}</span>}
            {hud.streak >= 5 && <span className="pill ok">seria {hud.streak}</span>}
          </div>
        )}
        {phase === 'play' && hud.count !== null && <div className="countdown">{hud.count}</div>}

        {phase === 'paused' && (
          <div className="overlay">
            <div className="dialog">
              <h2>Pauza</h2>
              <Options cfg={cfg} set={set} practice={practice} setPractice={applyPractice} bars={barSpan} hasR={hasR} hasL={hasL} disabled />
              {(practice.from !== session.from || practice.to !== session.to) && (
                <p className="faint" style={{ fontSize: '0.82rem' }}>
                  Nowy fragment zadziała po „Od początku”.
                </p>
              )}
              <div className="row">
                <button className="btn primary big" onClick={togglePause}>
                  <Icon name="play" /> Wznów
                </button>
                <button className="btn big" onClick={() => void startPlay(autoRef.current.on)}>
                  <Icon name="restart" /> Od początku
                </button>
                {session.active && (
                  <button className="btn ghost big" onClick={endPractice}>
                    Zakończ pętlę
                  </button>
                )}
                <button className="btn ghost big" onClick={stopToIntro}>
                  Ustawienia
                </button>
              </div>
            </div>
          </div>
        )}

        {phase === 'intro' && (
          <div className="overlay">
            <div className="dialog wide">
              <div className="dmain">
                {props.intro?.badge && <span className="badge">{props.intro.badge}</span>}
                <h2>{props.intro?.heading ?? props.title}</h2>
                {props.intro?.text && <p className="muted">{props.intro.text}</p>}
                {props.intro?.tips && (
                  <ul className="tips">
                    {props.intro.tips.map((t) => (
                      <li key={t}>{t}</li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="dside">
                <Options cfg={cfg} set={set} practice={practice} setPractice={applyPractice} bars={barSpan} hasR={hasR} hasL={hasL} disabled={!editable} />
                {!hasPedagogyHands && (
                  <p className="faint">{isFragment ? 'Ten fragment nie ma nut dla wybranej ręki.' : 'Ten utwór nie ma partii dla wybranej ręki.'}</p>
                )}
                <div className="row">
                  <button className="btn primary big" onClick={() => void startPlay()} disabled={!hasPedagogyHands}>
                    <Icon name="play" /> Start
                  </button>
                  <button className="btn big" onClick={() => void startListen()}>
                    <Icon name="listen" /> Posłuchaj
                  </button>
                  <button className="btn ghost big" onClick={() => void startPlay(true)} disabled={!hasPedagogyHands} title="Syntezator gra, a detektor słucha i zalicza nuty — pokaz bez pianina">
                    <Icon name="wave" /> Pokaz
                  </button>
                </div>
                <p className="faint hide-short" style={{ fontSize: '0.8rem' }}>
                  Graj na pianinie (mikrofon), na pianinie cyfrowym przez MIDI albo na klawiaturze ekranowej i komputerowej (rzędy Z–M i Q–U).
                </p>
              </div>
            </div>
          </div>
        )}

        {phase === 'done' && result && (
          <div className="overlay">
            <div className="dialog">
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <h2>
                  {autoRef.current.on
                    ? 'Pokaz zakończony'
                    : loopInfo
                    ? 'Koniec pętli'
                    : practiceDone
                    ? session.fragment
                      ? 'Fragment ukończony'
                      : 'Koniec pętli'
                    : result.stars >= 1
                    ? result.stars === 3
                      ? 'Znakomicie!'
                      : 'Brawo!'
                    : 'Jeszcze raz?'}
                </h2>
                {!practiceDone && (
                  <span className="big-stars">
                    <Stars n={result.stars} />
                  </span>
                )}
              </div>
              <p className="muted">
                {autoRef.current.on
                  ? `Syntezator zagrał utwór, a detektor rozpoznał ${result.hits} z ${result.total} dźwięków. Wynik pokazu nie jest zapisywany — teraz Twoja kolej!`
                  : loopInfo
                  ? 'Pętla zakończona. Ostatnie przejście widzisz powyżej — wynik nie zapisuje gwiazdek, ale czas ćwiczeń tak.'
                  : practiceDone
                  ? session.fragment
                    ? 'Przećwiczony fragment nie zapisuje gwiazdek ani postępu utworu — liczy się czas ćwiczeń. Powtórz cały utwór, gdy będziesz gotowy.'
                    : 'Przerwana pętla nie zapisuje gwiazdek — liczy się czas ćwiczeń.'
                  : result.stars >= 1
                  ? 'Ćwiczenie zaliczone. Możesz iść dalej albo powtórzyć dla lepszego wyniku.'
                  : 'Do zaliczenia potrzebujesz co najmniej 70% skuteczności. Spróbuj wolniej albo w trybie „czekaj na mnie”.'}
              </p>
              <div className="result-grid">
                <div className="stat">
                  <b>{Math.round(result.accuracy * 100)}%</b>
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
                  <span>błędne</span>
                </div>
                <div className="stat">
                  <b>{result.mode === 'tempo' ? result.perfect : result.bestStreak}</b>
                  <span>{result.mode === 'tempo' ? 'idealnie w czas' : 'najdłuższa seria'}</span>
                </div>
              </div>
              {loopInfo && (
                <div className="result-grid pr-loop-summary">
                  <div className="stat">
                    <b>{loopInfo.passes}</b>
                    <span>{passWord(loopInfo.passes)}</span>
                  </div>
                  <div className="stat">
                    <b>{Math.round(loopInfo.best * 100)}%</b>
                    <span>najlepsza skuteczność</span>
                  </div>
                  <div className="stat">
                    <b>{Math.round(loopInfo.tempo * 100)}%</b>
                    <span>tempo końcowe</span>
                  </div>
                </div>
              )}
              {resultEngine && <ResultsDetails engine={resultEngine} result={result} onPracticeBars={practiceBars} />}
              <div className="row">
                {canNext && (
                  <button className="btn primary big" onClick={props.next!.go}>
                    {props.next!.label} →
                  </button>
                )}
                <button className={`btn big ${canNext ? '' : 'primary'}`} onClick={() => void startPlay()}>
                  <Icon name="restart" /> Powtórz
                </button>
                <button className="btn ghost big" onClick={stopToIntro}>
                  Zmień ustawienia
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function Options({
  cfg,
  set,
  practice,
  setPractice,
  bars,
  hasR,
  hasL,
  disabled,
}: {
  cfg: PlayConfig;
  set: (p: Partial<PlayConfig>) => void;
  practice: Practice;
  setPractice: (p: Partial<Practice>) => void;
  bars: { first: number; last: number };
  hasR: boolean;
  hasL: boolean;
  disabled?: boolean;
}) {
  const whole = practice.from === bars.first && practice.to === bars.last;
  const [open, setOpen] = useState(!whole || practice.loop);
  const tempoMode = cfg.mode === 'tempo';
  const stepFrom = (d: number) => {
    const v = Math.max(bars.first, Math.min(bars.last, practice.from + d));
    setPractice(v > practice.to ? { from: v, to: v } : { from: v });
  };
  const stepTo = (d: number) => {
    const v = Math.max(bars.first, Math.min(bars.last, practice.to + d));
    setPractice(v < practice.from ? { from: v, to: v } : { to: v });
  };
  return (
    <div className="opts">
      <div className="opt-row">
        <label>Tryb</label>
        <div className="seg">
          <button className={cfg.mode === 'wait' ? 'on' : ''} disabled={disabled} onClick={() => set({ mode: 'wait' })}>
            Czekaj na mnie
          </button>
          <button className={cfg.mode === 'tempo' ? 'on' : ''} disabled={disabled} onClick={() => set({ mode: 'tempo' })}>
            W tempie
          </button>
        </div>
      </div>
      {hasR && hasL && (
        <div className="opt-row">
          <label>Ręce</label>
          <div className="seg">
            {HANDS.map((h) => (
              <button key={h.v} className={cfg.hands === h.v ? 'on' : ''} disabled={disabled} onClick={() => set({ hands: h.v })}>
                {h.label}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="opt-row">
        <div className="pr-head">
          <label>Tempo</label>
          {!open && (
            <button className="pr-link" onClick={() => setOpen(true)}>
              {whole ? 'Ćwicz fragment' : `Takty ${practice.from}–${practice.to}`}
              {practice.loop ? ' · pętla' : ''} ›
            </button>
          )}
        </div>
        <div className="tempo">
          <input
            type="range"
            min={40}
            max={120}
            step={5}
            value={Math.round(cfg.tempo * 100)}
            disabled={disabled}
            onChange={(e) => set({ tempo: Number(e.target.value) / 100 })}
            aria-label="Tempo w procentach"
          />
          <output>{Math.round(cfg.tempo * 100)}%</output>
        </div>
      </div>
      {open ? (
        <>
          <div className="opt-row">
            <label>
              Fragment: takty {practice.from}–{practice.to}
            </label>
            <div className="pr-frag-controls">
              <div className="pr-stepper">
                <button
                  className="pr-step"
                  onClick={() => stepFrom(-1)}
                  disabled={practice.from <= bars.first}
                  aria-label="Zmniejsz pierwszy takt fragmentu"
                >
                  <Icon name="minus" />
                </button>
                <b>{practice.from}</b>
                <button
                  className="pr-step"
                  onClick={() => stepFrom(1)}
                  disabled={practice.from >= bars.last}
                  aria-label="Zwiększ pierwszy takt fragmentu"
                >
                  <Icon name="plus" />
                </button>
              </div>
              <span className="pr-dash">–</span>
              <div className="pr-stepper">
                <button className="pr-step" onClick={() => stepTo(-1)} disabled={practice.to <= bars.first} aria-label="Zmniejsz ostatni takt fragmentu">
                  <Icon name="minus" />
                </button>
                <b>{practice.to}</b>
                <button className="pr-step" onClick={() => stepTo(1)} disabled={practice.to >= bars.last} aria-label="Zwiększ ostatni takt fragmentu">
                  <Icon name="plus" />
                </button>
              </div>
              <button className="pr-all" onClick={() => setPractice({ from: bars.first, to: bars.last })} disabled={whole}>
                Cały utwór
              </button>
            </div>
          </div>
          <div className="pr-toggles">
            <button className="pr-toggle" role="switch" aria-checked={practice.loop} aria-label="Powtarzaj w pętli" onClick={() => setPractice({ loop: !practice.loop })}>
              <span>Powtarzaj w pętli</span>
              <span className={`switch ${practice.loop ? 'on' : ''}`} />
            </button>
            <button
              className="pr-toggle"
              role="switch"
              aria-checked={practice.accel}
              aria-label="Przyspieszaj po każdym przejściu"
              disabled={!tempoMode}
              title={tempoMode ? 'Dostępne w trybie „W tempie”' : 'Przyspieszanie działa tylko w trybie „W tempie”'}
              onClick={() => setPractice({ accel: !practice.accel })}
            >
              <span>Przyspieszaj</span>
              <span className={`switch ${practice.accel ? 'on' : ''}`} />
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

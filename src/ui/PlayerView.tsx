import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { audio } from '../audio/AudioEngine';
import { ExerciseEngine, type EngineResult, type PlayMode } from '../engine/ExerciseEngine';
import { input } from '../input/InputHub';
import { displayRange, filterHands } from '../music/song';
import type { HandSelection, Song } from '../music/types';
import { settingsStore } from '../store/settings';
import { useStore } from '../store/store';
import { Icon, Stars } from './Icons';
import { MicChip } from './MicChip';
import { COLORS, drawPiano, hitTest, layoutKeys, type KeyLayout, type Target } from './render/piano';
import { computeAccidentals, drawStaff } from './render/staff';
import { useWakeLock } from './hooks';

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

interface Hud {
  hits: number;
  total: number;
  wrong: number;
  streak: number;
  accuracy: number;
  progress: number;
  count: number | null;
}

const HANDS: { v: HandSelection; label: string }[] = [
  { v: 'R', label: 'Prawa' },
  { v: 'L', label: 'Lewa' },
  { v: 'both', label: 'Obie' },
];

export function PlayerView(props: PlayerProps) {
  const { song } = props;
  const settings = useStore(settingsStore);
  const [cfg, setCfg] = useState<PlayConfig>(props.initial);
  const [phase, setPhase] = useState<Phase>('intro');
  const [result, setResult] = useState<EngineResult | null>(null);
  const [hud, setHud] = useState<Hud>({ hits: 0, total: 0, wrong: 0, streak: 0, accuracy: 1, progress: 0, count: null });

  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<ExerciseEngine | null>(null);
  const phaseRef = useRef<Phase>('intro');
  const cfgRef = useRef(cfg);
  const flashes = useRef(new Map<number, { color: string; t: number }>());
  const layoutRef = useRef<{ layout: KeyLayout; kbTop: number; kbH: number } | null>(null);
  const listenRef = useRef({ start: 0, idx: 0 });
  const clickRef = useRef({ next: 0, active: false });
  const hudTick = useRef(0);
  const autoRef = useRef({ on: false, idx: 0, step: -1, stepTime: 0 });

  const propsRef = useRef(props);
  propsRef.current = props;
  phaseRef.current = phase;
  cfgRef.current = cfg;
  useWakeLock(phase === 'play' || phase === 'listen');

  const hasR = song.hands.includes('R');
  const hasL = song.hands.includes('L');
  const range = useMemo(() => displayRange(song.range[0], song.range[1]), [song]);
  const accidentals = useMemo(() => computeAccidentals(song.notes, song.keySig, song.barLength, song.pickup), [song]);
  const minGap = useMemo(() => {
    let g = 4;
    for (let i = 1; i < song.notes.length; i++) {
      const d = song.notes[i].start - song.notes[i - 1].start;
      if (d > 1e-6 && d < g) g = d;
    }
    return g;
  }, [song]);
  const hasPedagogyHands = cfg.hands === 'both' || (cfg.hands === 'R' ? hasR : hasL);

  const startPlay = useCallback(async (auto = false) => {
    await audio.ensure().catch(() => undefined);
    const s = settingsStore.get();
    const ac = { a4: s.a4, sensitivity: s.sensitivity, latencyMs: s.latencyMs };
    if (auto && !(audio.micState === 'on' && audio.loopback)) await audio.startLoopback(ac);
    else if (!auto && s.micWanted && audio.micState === 'off') void audio.startMic(ac);
    autoRef.current = { on: auto, idx: 0, step: -1, stepTime: 0 };
    audio.synth?.stopAll();
    const c = cfgRef.current;
    const e = new ExerciseEngine(song, { hands: c.hands, mode: c.mode, tempo: c.tempo, countIn: true });
    e.start(audio.now());
    engineRef.current = e;
    if (import.meta.env.DEV) (window as unknown as { __engine?: ExerciseEngine }).__engine = e;
    flashes.current.clear();
    if (c.mode === 'tempo') {
      const barStart0 = song.pickup > 0 ? song.pickup - song.barLength : 0;
      const first = (e.steps[0]?.start ?? 0) - e.countInBeats;
      let b = barStart0;
      while (b > first) b -= song.pulse;
      while (b < first - 1e-6) b += song.pulse;
      clickRef.current = { next: b, active: true };
    } else clickRef.current.active = false;
    setResult(null);
    phaseRef.current = 'play';
    setPhase('play');
  }, [song]);

  const startListen = useCallback(async () => {
    await audio.ensure().catch(() => undefined);
    audio.synth?.stopAll();
    engineRef.current = null;
    listenRef.current = { start: audio.now() + 0.4, idx: 0 };
    phaseRef.current = 'listen';
    setPhase('listen');
  }, []);

  const stopToIntro = useCallback(() => {
    audio.synth?.stopAll();
    engineRef.current = null;
    phaseRef.current = 'intro';
    setPhase('intro');
  }, []);

  const finish = useCallback(() => {
    const e = engineRef.current;
    if (!e || phaseRef.current === 'done') return;
    phaseRef.current = 'done';
    const r = e.result();
    setResult(r);
    setPhase('done');
    if (!autoRef.current.on) propsRef.current.onResult?.(r, cfgRef.current);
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

      let beat = (song.notes[0]?.start ?? 0) - 1;
      const targets = new Map<number, Target>();
      const targetIds = new Set<number>();
      if (ph === 'listen') {
        const L = listenRef.current;
        const bpm = song.bpm * c.tempo;
        beat = (now - L.start) * (bpm / 60);
        const ahead = beat + (bpm / 60) * 0.25;
        const notes = filterHands(song.notes, c.hands);
        while (L.idx < notes.length && notes[L.idx].start <= ahead) {
          const n = notes[L.idx++];
          const t = L.start + (n.start * 60) / bpm;
          audio.synth?.play(n.midi, t, (n.dur * 60) / bpm * 0.95, 0.7);
          input.markEcho(n.midi, (t - now) + (n.dur * 60) / bpm + 0.6);
        }
        for (const n of notes) {
          if (n.start > beat) break;
          if (n.start + n.dur > beat) targets.set(n.midi, { hand: n.hand, finger: n.finger });
        }
        if (beat > song.totalBeats + 1) stopToIntro();
      } else if (e) {
        if (ph === 'play') {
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
              const barStart0 = song.pickup > 0 ? song.pickup - song.barLength : 0;
              const accent = Math.abs(((b - barStart0) % song.barLength + song.barLength) % song.barLength) < 1e-6;
              if (t >= now - 0.02 && b <= song.totalBeats) audio.synth?.click(Math.max(t, now), accent, s.metronomeVolume);
              clickRef.current.next += song.pulse;
              if (b > song.totalBeats) break;
            }
          }
        }
        beat = e.displayBeat;
        for (const n of e.targets(now)) {
          targets.set(n.midi, { hand: n.hand, finger: n.finger });
          targetIds.add(n.id);
        }
      }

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
        preferFlats: song.keySig < 0,
      };
      if (c.view === 'staff') {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, w, kbTop);
        ctx.clip();
        drawStaff(ctx, {
          w,
          h: kbTop,
          notes: song.notes,
          hands: c.hands,
          marks,
          beat,
          targetIds,
          keySig: song.keySig,
          timeSig: song.timeSig,
          barLength: song.barLength,
          pickup: song.pickup,
          totalBeats: song.totalBeats,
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
        const bpm = song.bpm * c.tempo;
        const ppb = kbTop / Math.max(3, 2.7 * (bpm / 60));
        drawPiano(ctx, {
          ...common,
          notes: song.notes,
          hands: c.hands,
          marks,
          beat,
          ppb,
          bars: { first: song.pickup > 0 ? song.pickup : 0, len: song.barLength, end: song.totalBeats },
        });
      }

      // HUD ~8 razy na sekundę
      const wall = performance.now();
      if (wall - hudTick.current > 120) {
        hudTick.current = wall;
        if (e) {
          const r = e.result();
          let count: number | null = null;
          if (ph === 'play' && c.mode === 'tempo') {
            const firstStart = e.steps[0]?.start ?? 0;
            const left = (firstStart - e.timeToBeat(now)) / song.pulse;
            count = left > 0 ? Math.ceil(left) : null;
          }
          const progress = c.mode === 'wait' ? e.stepIndex / Math.max(1, e.steps.length) : Math.max(0, Math.min(1, e.displayBeat / song.totalBeats));
          setHud({ hits: e.stats.hits, total: e.stats.total, wrong: e.stats.wrong, streak: e.stats.streak, accuracy: r.accuracy, progress, count });
        } else if (ph === 'listen') {
          setHud((hd) => ({ ...hd, progress: Math.max(0, Math.min(1, beat / song.totalBeats)), count: null }));
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [song, range, accidentals, minGap, hasR, hasL, finish, stopToIntro]);

  useEffect(
    () => () => {
      audio.synth?.stopAll();
      audio.setExpected([]);
    },
    [],
  );

  const togglePause = () => {
    const e = engineRef.current;
    if (!e) return;
    if (phase === 'play') {
      e.pause(audio.now());
      setPhase('paused');
    } else if (phase === 'paused') {
      e.resume(audio.now());
      setPhase('play');
    }
  };

  const set = (patch: Partial<PlayConfig>) => setCfg((c) => ({ ...c, ...patch }));
  const editable = phase === 'intro' || phase === 'done' || phase === 'paused';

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
          <div className="hud">
            {cfg.mode === 'wait' ? (
              <span className="pill">
                {hud.hits}/{hud.total}
              </span>
            ) : (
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
              <Options cfg={cfg} set={set} hasR={hasR} hasL={hasL} disabled />
              <div className="row">
                <button className="btn primary big" onClick={togglePause}>
                  <Icon name="play" /> Wznów
                </button>
                <button className="btn big" onClick={() => void startPlay(autoRef.current.on)}>
                  <Icon name="restart" /> Od początku
                </button>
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
                <Options cfg={cfg} set={set} hasR={hasR} hasL={hasL} disabled={!editable} />
                {!hasPedagogyHands && <p className="faint">Ten utwór nie ma partii dla wybranej ręki.</p>}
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
                <h2>{autoRef.current.on ? 'Pokaz zakończony' : result.stars >= 1 ? (result.stars === 3 ? 'Znakomicie!' : 'Brawo!') : 'Jeszcze raz?'}</h2>
                <span className="big-stars">
                  <Stars n={result.stars} />
                </span>
              </div>
              <p className="muted">
                {autoRef.current.on
                  ? `Syntezator zagrał utwór, a detektor rozpoznał ${result.hits} z ${result.total} dźwięków. Wynik pokazu nie jest zapisywany — teraz Twoja kolej!`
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
              <div className="row">
                {props.next && result.stars >= 1 && (
                  <button className="btn primary big" onClick={props.next.go}>
                    {props.next.label} →
                  </button>
                )}
                <button className={`btn big ${props.next && result.stars >= 1 ? '' : 'primary'}`} onClick={() => void startPlay()}>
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
  hasR,
  hasL,
  disabled,
}: {
  cfg: PlayConfig;
  set: (p: Partial<PlayConfig>) => void;
  hasR: boolean;
  hasL: boolean;
  disabled?: boolean;
}) {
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
        <label>Tempo</label>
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
    </div>
  );
}

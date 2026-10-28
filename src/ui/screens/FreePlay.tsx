import { useEffect, useRef, useState } from 'react';
import { audio } from '../../audio/AudioEngine';
import { idleSeconds } from '../../games/practice';
import { input } from '../../input/InputHub';
import { chordName } from '../../music/chords';
import { midiToFreq, noteName, polishOctaveName } from '../../music/theory';
import { goUp } from '../../router';
import { recordPractice } from '../../store/progress';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { useWakeLock } from '../hooks';
import { MicChip } from '../MicChip';
import { Stepper, TopBar } from '../kit';
import { drawPiano, hitTest, layoutKeys, type HistoryNote, type KeyLayout } from '../render/piano';
import { PLAY } from '../theme';
import './freeplay.css';

const SOURCE_COLOR: Record<string, string> = { mic: PLAY.free, midi: PLAY.accent, touch: PLAY.rh, keyboard: PLAY.rh };

const MIN_LO = 24;
const MAX_HI = 96;
const MIN_OCTAVES = 2;
const MAX_OCTAVES = 6;

interface Readout {
  name: string;
  sub: string;
  chord: string | null;
  cents: number | null;
  freq: number | null;
  /** licznik nowych dźwięków — zmienia `key` wyświetlacza i odtwarza animację „pop” */
  pop: number;
}

const GAUGE = { cx: 100, cy: 160, r: 150, sweep: 30 };

/** Punkt na łuku — kąt w stopniach, 0° = prawo, −90° = góra. */
function gaugePoint(angle: number, radius: number): [number, number] {
  const a = (angle * Math.PI) / 180;
  return [GAUGE.cx + radius * Math.cos(a), GAUGE.cy + radius * Math.sin(a)];
}

function gaugeAngle(cents: number): number {
  return -90 + cents * (GAUGE.sweep / 50);
}

function gaugeArc(radius: number, from: number, to: number): string {
  const [x0, y0] = gaugePoint(from, radius);
  const [x1, y1] = gaugePoint(to, radius);
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${radius} ${radius} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

const GAUGE_TICKS = Array.from({ length: 11 }, (_, i) => i * 10 - 50);

function fmtHz(hz: number): string {
  return hz.toFixed(1).replace('.', ',');
}

function centsLabel(cents: number): string {
  const n = Math.round(cents);
  const abs = Math.abs(n);
  const noun = abs === 1 ? 'cent' : abs >= 2 && abs <= 4 ? 'centy' : 'centów';
  return `${n > 0 ? '+' : ''}${n} ${noun}`;
}

export function FreePlay() {
  const settings = useStore(settingsStore);
  const [lo, setLo] = useState(48);
  const [octaves, setOctaves] = useState(() => (typeof window !== 'undefined' && window.innerWidth > 1000 ? 4 : 3));
  const [readout, setReadout] = useState<Readout>({
    name: '—',
    sub: 'Zagraj dowolny dźwięk',
    chord: null,
    cents: null,
    freq: null,
    pop: 0,
  });
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const needleRef = useRef<SVGGElement>(null);
  const needle = useRef({ x: -GAUGE.sweep, v: 0 });
  const history = useRef<HistoryNote[]>([]);
  const layoutRef = useRef<{ layout: KeyLayout; kbTop: number; kbH: number } | null>(null);
  const rangeRef = useRef({ lo, hi: lo + octaves * 12 });
  rangeRef.current = { lo, hi: lo + octaves * 12 };
  /** Czas praktyki liczony od pierwszego dźwięku; przerwy dłuższe niż 30 s się nie liczą. */
  const practiceRef = useRef<{ seconds: number; last: number | null }>({ seconds: 0, last: null });
  const micTryRef = useRef(Number.NEGATIVE_INFINITY);
  useWakeLock(true);

  const flushPractice = () => {
    const clock = practiceRef.current;
    if (clock.last === null) return;
    const seconds = Math.round(clock.seconds + idleSeconds(clock.last, Date.now()));
    clock.seconds = 0;
    clock.last = null;
    if (seconds >= 5) recordPractice(seconds, 'gra:wolna');
  };

  const startMicIfNeeded = () => {
    const cfg = settingsStore.get();
    if (!cfg.micWanted) return;
    const wall = performance.now();
    if (wall - micTryRef.current < 5000) return;
    if (!['off', 'error', 'paused'].includes(audio.micState)) return;
    micTryRef.current = wall;
    void audio.startMic({ a4: cfg.a4, sensitivity: cfg.sensitivity, latencyMs: cfg.latencyMs });
  };

  useEffect(() => {
    audio.setFreePlay(true);
    return () => audio.setFreePlay(false);
  }, []);

  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'hidden') flushPractice();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      flushPractice();
    };
  }, []);

  useEffect(() => {
    input.start();
    return input.subscribe((e) => {
      const now = audio.now();
      if (e.type === 'on') {
        const wall = Date.now();
        const clock = practiceRef.current;
        if (clock.last === null) {
          clock.seconds = 0;
          clock.last = wall;
        } else {
          clock.seconds += idleSeconds(clock.last, wall);
          clock.last = wall;
        }
        startMicIfNeeded();
        history.current.push({ midi: e.midi, t0: now, t1: null, color: SOURCE_COLOR[e.source] });
        if (history.current.length > 200) history.current.shift();
        const s = settingsStore.get();
        const octave = polishOctaveName(e.midi);
        const freq = midiToFreq(e.midi, s.a4);
        setReadout((r) => ({
          ...r,
          name: noteName(e.midi, { system: s.naming, octave: true }),
          sub: `${octave ? `oktawa ${octave} · ` : ''}${fmtHz(freq)} Hz`,
          pop: r.pop + 1,
        }));
      } else {
        for (let i = history.current.length - 1; i >= 0; i--) {
          const h = history.current[i];
          if (h.midi === e.midi && h.t1 === null) {
            h.t1 = now;
            break;
          }
        }
      }
    });
  }, []);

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
      input.press(m, 'touch');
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
      // nie zostawiaj wciśniętych nut, gdy ekran znika w trakcie dotyku
      for (const m of pointers.values()) input.release(m, 'touch');
      pointers.clear();
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let lastReadout = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const cv = canvasRef.current;
      const wrap = wrapRef.current;
      if (!cv || !wrap) return;
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const w = wrap.clientWidth;
      const h = wrap.clientHeight;
      if (!w || !h) return;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
      }
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const s = settingsStore.get();
      const { lo: a, hi: b } = rangeRef.current;
      const layout = layoutKeys(a, b, w);
      const kbH = Math.round(Math.max(70, Math.min(h * 0.45, layout.whiteW * 5.5, 220)));
      const kbTop = h - kbH;
      layoutRef.current = { layout, kbTop, kbH };
      const now = audio.now();
      history.current = history.current.filter((x) => x.t0 <= now + 0.5 && (x.t1 === null || now - x.t1 < 6));
      const active = input.active();
      drawPiano(ctx, {
        w,
        h,
        layout,
        kbTop,
        kbH,
        now,
        targets: new Map(),
        active,
        flashes: new Map(),
        history: history.current,
        historySpeed: kbTop / 4,
        naming: s.naming,
        labels: s.showLabels,
        fingers: false,
        preferFlats: false,
      });
      if (now - lastReadout > 0.1) {
        lastReadout = now;
        const f = audio.lastFrame;
        const fresh = f && now - f.time < 0.3 ? f : null;
        const chord = chordName([...active], s.naming);
        setReadout((r) => ({ ...r, chord, cents: fresh?.pitch?.cents ?? null, freq: fresh?.pitch?.freq ?? null }));
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Wskazówka stroika: sprężynka liczona w requestAnimationFrame, bez re-renderu Reacta.
  const cents = readout.cents;
  const needleGoal = cents === null ? -GAUGE.sweep : Math.max(-GAUGE.sweep, Math.min(GAUGE.sweep, (cents * GAUGE.sweep) / 50));
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const state = needle.current;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      state.x = needleGoal;
      state.v = 0;
      needleRef.current?.setAttribute('transform', `rotate(${needleGoal.toFixed(2)} ${GAUGE.cx} ${GAUGE.cy})`);
      return;
    }
    const tick = (t: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (t - last) / 1000));
      last = t;
      const accel = (needleGoal - state.x) * 130 - state.v * 15;
      state.v += accel * dt;
      state.x += state.v * dt;
      if (Math.abs(needleGoal - state.x) < 0.05 && Math.abs(state.v) < 0.3) {
        state.x = needleGoal;
        state.v = 0;
        needleRef.current?.setAttribute('transform', `rotate(${needleGoal.toFixed(2)} ${GAUGE.cx} ${GAUGE.cy})`);
        return;
      }
      needleRef.current?.setAttribute('transform', `rotate(${state.x.toFixed(2)} ${GAUGE.cx} ${GAUGE.cy})`);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [needleGoal]);

  const rangeLo = noteName(lo, { system: settings.naming, octave: true });
  const rangeHi = noteName(lo + octaves * 12, { system: settings.naming, octave: true });
  const range = `${rangeLo}–${rangeHi}`;
  const tuneText = cents === null ? 'brak sygnału' : `${centsLabel(cents)}${readout.freq ? ` · ${fmtHz(readout.freq)} Hz` : ''}`;
  const gaugeLabel = cents === null ? 'Strój: brak sygnału' : `Strój: ${centsLabel(cents)}, ${readout.freq ? `${fmtHz(readout.freq)} Hz` : 'brak częstotliwości'}`;
  const maxLo = MAX_HI - octaves * 12;

  return (
    <div className="screen fp-screen">
      <TopBar
        title="Wolna gra"
        sub="Graj cokolwiek — pokażę dźwięki, akordy i strój"
        onBack={() => goUp('/')}
      >
        <MicChip />
      </TopBar>

      <div className="fp-body">
        <div className="fp-modules">
          <section className="panel fp-mod fp-sound" aria-label="Dźwięk">
            <span className="label">Dźwięk</span>
            <span key={readout.pop} className="lcd fp-lcd fp-pop" aria-live="polite">
              {readout.name}
            </span>
            <span className="fp-sound-sub">{readout.sub}</span>
          </section>

          <section className="panel fp-mod fp-chord-mod" aria-label="Akord">
            <span className="label">Akord</span>
            <span className="fp-chord" title={readout.chord ?? undefined}>{readout.chord ?? '—'}</span>
            <span className="fp-chord-desc">Z wciśniętych klawiszy</span>
          </section>

          <section className={`panel fp-mod fp-tuner ${cents === null ? 'fp-off' : ''}`} aria-label={gaugeLabel}>
            <span className="label">Strój</span>
            <svg className="fp-gauge" viewBox="0 0 200 60" role="img" aria-label={gaugeLabel}>
              <path className="fp-gauge-arc" d={gaugeArc(GAUGE.r, gaugeAngle(-50), gaugeAngle(50))} />
              <path className="fp-gauge-zone" d={gaugeArc(GAUGE.r, gaugeAngle(-5), gaugeAngle(5))} />
              {GAUGE_TICKS.map((c) => {
                const long = c % 25 === 0;
                const [x1, y1] = gaugePoint(gaugeAngle(c), long ? GAUGE.r - 12 : GAUGE.r - 6);
                const [x2, y2] = gaugePoint(gaugeAngle(c), GAUGE.r);
                return <line key={c} className={`fp-gauge-tick ${long ? 'fp-long' : ''}`} x1={x1} y1={y1} x2={x2} y2={y2} />;
              })}
              <text className="fp-gauge-scale" x={12} y={53} textAnchor="middle">
                −50
              </text>
              <text className="fp-gauge-scale" x={188} y={53} textAnchor="middle">
                +50
              </text>
              <g ref={needleRef} className={`fp-needle ${cents === null ? 'fp-off' : ''}`} transform={`rotate(${-GAUGE.sweep} ${GAUGE.cx} ${GAUGE.cy})`}>
                <line x1={GAUGE.cx} y1={GAUGE.cy} x2={GAUGE.cx} y2={10} />
              </g>
            </svg>
            <span className={`fp-tune-value ${cents === null ? '' : 'fp-live'}`}>{tuneText}</span>
          </section>

          <section className="panel fp-mod fp-range" aria-label="Zakres klawiatury">
            <span className="label">Zakres</span>
            <div className="fp-range-ctrl fp-range-shift">
              <span className="fp-range-cap">Przesuń</span>
              <Stepper
                className="fp-step"
                ariaLabel="Przesuń zakres klawiatury o oktawę"
                value={lo}
                min={MIN_LO}
                max={maxLo}
                step={12}
                onChange={(v) => setLo(Math.max(MIN_LO, Math.min(maxLo, v)))}
                format={() => range}
              />
            </div>
            <div className="fp-range-ctrl fp-range-oct">
              <span className="fp-range-cap">Oktawy</span>
              <Stepper
                className="fp-step"
                ariaLabel="Liczba oktaw klawiatury"
                value={octaves}
                min={MIN_OCTAVES}
                max={MAX_OCTAVES}
                onChange={(v) => {
                  setOctaves(v);
                  setLo((prev) => Math.min(prev, MAX_HI - v * 12));
                }}
                format={(v) => `${v} okt.`}
              />
            </div>
          </section>
        </div>

        <div className="panel fp-keys" ref={wrapRef}>
          <canvas ref={canvasRef} className="fp-canvas" aria-label="Klawiatura pianina — dotknij klawisza, aby zagrać" />
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from 'react';
import { audio } from '../../audio/AudioEngine';
import { input } from '../../input/InputHub';
import { chordName } from '../../music/chords';
import { noteName, polishOctaveName } from '../../music/theory';
import { goUp } from '../../router';
import { settingsStore } from '../../store/settings';
import { useStore } from '../../store/store';
import { Icon } from '../Icons';
import { MicChip } from '../MicChip';
import { COLORS, drawPiano, hitTest, layoutKeys, type HistoryNote, type KeyLayout } from '../render/piano';

const SOURCE_COLOR: Record<string, string> = { mic: COLORS.free, midi: COLORS.accent, touch: COLORS.rh, keyboard: COLORS.rh };

export function FreePlay() {
  const settings = useStore(settingsStore);
  const [lo, setLo] = useState(48);
  const [octaves, setOctaves] = useState(3);
  const [readout, setReadout] = useState<{ name: string; sub: string; chord: string | null; cents: number | null; freq: number | null }>({
    name: '—',
    sub: 'Zagraj dowolny dźwięk',
    chord: null,
    cents: null,
    freq: null,
  });
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const history = useRef<HistoryNote[]>([]);
  const layoutRef = useRef<{ layout: KeyLayout; kbTop: number; kbH: number } | null>(null);
  const rangeRef = useRef({ lo, hi: lo + octaves * 12 });
  rangeRef.current = { lo, hi: lo + octaves * 12 };

  useEffect(() => {
    if (window.innerWidth > 1000) setOctaves(4);
  }, []);

  useEffect(() => {
    input.start();
    return input.subscribe((e) => {
      const now = audio.now();
      if (e.type === 'on') {
        history.current.push({ midi: e.midi, t0: now, t1: null, color: SOURCE_COLOR[e.source] });
        if (history.current.length > 200) history.current.shift();
        const s = settingsStore.get();
        setReadout((r) => ({
          ...r,
          name: noteName(e.midi, { system: s.naming, octave: true }),
          sub: `oktawa ${polishOctaveName(e.midi)} · ${(440 * Math.pow(2, (e.midi - 69) / 12)).toFixed(1)} Hz`,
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

  const cents = readout.cents;
  return (
    <div className="screen">
      <div className="topbar">
        <button className="icon-btn" onClick={() => goUp('/')} aria-label="Wróć">
          <Icon name="back" />
        </button>
        <div className="titles">
          <h1>Wolna gra</h1>
          <div className="sub">Graj cokolwiek — aplikacja pokaże wciskane klawisze, akordy i strój</div>
        </div>
        <MicChip />
      </div>
      <div className="freeplay">
        <div className="readout">
          <div className="card">
            <div className="note-big">{readout.name}</div>
            <div className="muted" style={{ fontSize: '0.8rem' }}>
              {readout.sub}
            </div>
          </div>
          <div className="card" style={{ minWidth: 130 }}>
            <div className="muted" style={{ fontSize: '0.8rem' }}>
              Współbrzmienie
            </div>
            <b style={{ fontSize: '1.15rem' }}>{readout.chord ?? '—'}</b>
          </div>
          <div className="card">
            <div className="muted" style={{ fontSize: '0.8rem' }}>
              Strój (mikrofon){readout.freq ? ` · ${readout.freq.toFixed(1)} Hz` : ''}
            </div>
            <div className="tuner" style={{ marginTop: 8 }}>
              <i style={{ left: `${50 + Math.max(-50, Math.min(50, cents ?? 0))}%`, opacity: cents === null ? 0.25 : 1 }} />
            </div>
            <div className="faint" style={{ fontSize: '0.75rem', marginTop: 4 }}>
              {cents === null ? 'brak sygnału' : `${cents > 0 ? '+' : ''}${cents.toFixed(0)} centów`}
            </div>
          </div>
          <div className="spacer" />
          <div className="card range-card">
            <button className="icon-btn" onClick={() => setLo((v) => Math.max(21 + 3, v - 12))} aria-label="Oktawa niżej">
              <Icon name="back" />
            </button>
            <span className="muted" style={{ fontSize: '0.85rem', minWidth: 74, textAlign: 'center' }}>
              {noteName(lo, { system: settings.naming, octave: true })}–{noteName(lo + octaves * 12, { system: settings.naming, octave: true })}
            </span>
            <button className="icon-btn" onClick={() => setLo((v) => Math.min(96 - octaves * 12, v + 12))} aria-label="Oktawa wyżej">
              <span style={{ transform: 'scaleX(-1)', display: 'inline-flex' }}>
                <Icon name="back" />
              </span>
            </button>
            <button className="icon-btn" onClick={() => setOctaves((o) => Math.max(2, o - 1))} aria-label="Mniej oktaw">
              <Icon name="minus" />
            </button>
            <button className="icon-btn" onClick={() => setOctaves((o) => Math.min(6, o + 1))} aria-label="Więcej oktaw">
              <Icon name="plus" />
            </button>
          </div>
        </div>
        <div className="keyboard-wrap" ref={wrapRef}>
          <canvas ref={canvasRef} />
        </div>
      </div>
    </div>
  );
}

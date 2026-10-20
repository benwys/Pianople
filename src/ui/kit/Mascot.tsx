import { useEffect, useState } from 'react';
import { BLINKS, FRAME_MS, MASCOT_H, MASCOT_W, mascotBlink, mascotFrames, type Mood } from '../pixel/mascot';

export type { Mood };

/**
 * Ananas w pixel arcie. Rozmiar ustawia CSS (szerokość; proporcje 22:31).
 * Nastroje z kilkoma klatkami grają w pętli, a spokojne co kilka sekund mrugają.
 */
export function Mascot({ mood = 'idle', className = '', label }: { mood?: Mood; className?: string; label?: string }) {
  const frames = mascotFrames(mood);
  const [idx, setIdx] = useState(0);
  const [blink, setBlink] = useState(false);

  useEffect(() => {
    setIdx(0);
    const ms = FRAME_MS[mood];
    if (!ms || frames.length < 2) return;
    const t = setInterval(() => setIdx((i) => (i + 1) % frames.length), ms);
    return () => clearInterval(t);
  }, [mood, frames.length]);

  useEffect(() => {
    if (!BLINKS[mood]) return;
    let t: ReturnType<typeof setTimeout>;
    const schedule = () => {
      t = setTimeout(
        () => {
          setBlink(true);
          t = setTimeout(() => {
            setBlink(false);
            schedule();
          }, 140);
        },
        2200 + Math.random() * 3200,
      );
    };
    schedule();
    return () => {
      clearTimeout(t);
      setBlink(false);
    };
  }, [mood]);

  const frame = blink && idx === 0 ? mascotBlink() : frames[idx % frames.length];
  return (
    <span className={`mascot mood-${mood} ${className}`} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <svg viewBox={`0 0 ${MASCOT_W} ${MASCOT_H}`} shapeRendering="crispEdges">
        {frame.layers.map((l) => (
          <path key={l.color} fill={l.color} d={l.d} />
        ))}
      </svg>
    </span>
  );
}

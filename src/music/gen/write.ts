import type { Pitch } from './keys';

/** Jedno zdarzenie głosu: nuta, akord albo pauza o długości w ćwierćnutach. */
export interface Ev {
  pitches: Pitch[];
  dur: number;
  fingers?: number[];
}

const DUR: [number, string][] = [
  [4, 'w'],
  [3.5, 'h..'],
  [3, 'h.'],
  [2, 'h'],
  [1.75, 'q..'],
  [1.5, 'q.'],
  [1, 'q'],
  [0.75, 'e.'],
  [0.5, 'e'],
  [0.25, 's'],
];

export function durToken(d: number): string {
  const hit = DUR.find(([v]) => Math.abs(v - d) < 1e-9);
  if (!hit) throw new Error(`nieobsługiwana długość ${d}`);
  return hit[1];
}

export const note = (p: Pitch, dur: number, finger?: number): Ev => ({ pitches: [p], dur, fingers: finger ? [finger] : undefined });
export const chord = (ps: Pitch[], dur: number, fingers?: number[]): Ev => ({ pitches: ps, dur, fingers });
export const rest = (dur: number): Ev => ({ pitches: [], dur });

function token(e: Ev): string {
  const d = durToken(e.dur);
  if (!e.pitches.length) return `r${d}`;
  const f = e.fingers?.length ? `@${e.fingers.join(',')}` : '';
  if (e.pitches.length === 1) return `${e.pitches[0].token}${d}${f}`;
  const sorted = e.pitches.map((p, i) => ({ p, f: e.fingers?.[i] })).sort((a, b) => a.p.midi - b.p.midi);
  const fs = e.fingers?.length ? `@${sorted.map((x) => x.f).join(',')}` : '';
  return `[${sorted.map((x) => x.p.token).join(' ')}]${d}${fs}`;
}

/** Zapis głosu w notacji Pianople z kreskami taktowymi; zdarzenia nie mogą przechodzić przez kreskę taktową. */
export function writeVoice(events: Ev[], barLength: number): string {
  const out: string[] = [];
  let t = 0;
  for (const e of events) {
    out.push(token(e));
    t += e.dur;
    if (Math.abs(t - barLength) < 1e-9) {
      out.push('|');
      t = 0;
    } else if (t > barLength + 1e-9) throw new Error('zdarzenie przechodzi przez kreskę taktową');
  }
  return out.join(' ');
}

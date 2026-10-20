import { parsePitch, type Spelling } from './theory';

/**
 * Zwięzły zapis nut, np. `E4q E4q F4q G4q | G4h. A4e@2 | [C3 E3 G3]w@5,3,1 | rq C4h~ C4q`.
 * Długości: w h q e s (cała…szesnastka), kropki `.`/`..`, triola `3`. Palcowanie `@n`, łuk `~`.
 */
export interface RawNote {
  midi: number;
  start: number;
  dur: number;
  finger?: number;
  spelling: Spelling;
}

export interface TrackParse {
  notes: RawNote[];
  length: number;
  pickup: number;
  bars: number[];
  errors: string[];
}

const EPS = 1e-6;
const TOKEN_RE = /\[[^\]]*\][^\s|]*|\||[^\s|]+/g;
const DUR = '([whqes])(\\.{0,2})(3?)';
const NOTE_RE = new RegExp(`^([A-G](?:##|#|bb|b|n)?-?\\d)${DUR}(?:@([\\d,]+))?(~)?$`);
const CHORD_RE = new RegExp(`^\\[([^\\]]+)\\]${DUR}(?:@([\\d,]+))?(~)?$`);
const REST_RE = new RegExp(`^r${DUR}$`);
const BASE: Record<string, number> = { w: 4, h: 2, q: 1, e: 0.5, s: 0.25 };

function duration(base: string, dots: string, triplet: string): number {
  let v = BASE[base];
  if (dots === '.') v *= 1.5;
  else if (dots === '..') v *= 1.75;
  if (triplet) v *= 2 / 3;
  return v;
}

export function parseTrack(src: string, barLength: number): TrackParse {
  const notes: RawNote[] = [];
  const errors: string[] = [];
  const bars: number[] = [];
  const tokens = src.match(TOKEN_RE) ?? [];
  let t = 0;
  let barStart = 0;
  let ties = new Map<number, RawNote>();

  const place = (pitches: string[], dur: number, fingers: number[], tie: boolean, tok: string) => {
    const next = new Map<number, RawNote>();
    pitches.forEach((p, i) => {
      const parsed = parsePitch(p);
      if (!parsed) {
        errors.push(`nieznany dźwięk „${p}” w „${tok}”`);
        return;
      }
      const prev = ties.get(parsed.midi);
      let note: RawNote;
      if (prev && Math.abs(prev.start + prev.dur - t) < EPS) {
        prev.dur += dur;
        note = prev;
      } else {
        note = { midi: parsed.midi, start: t, dur, spelling: parsed.spelling };
        if (fingers[i] !== undefined) note.finger = fingers[i];
        notes.push(note);
      }
      if (tie) next.set(parsed.midi, note);
    });
    ties = next;
  };

  for (const tok of tokens) {
    if (tok === '|') {
      bars.push(t - barStart);
      barStart = t;
      continue;
    }
    let m: RegExpExecArray | null;
    if ((m = REST_RE.exec(tok))) {
      t += duration(m[1], m[2], m[3]);
      ties = new Map();
    } else if ((m = NOTE_RE.exec(tok))) {
      const dur = duration(m[2], m[3], m[4]);
      const fingers = m[5] ? m[5].split(',').map(Number) : [];
      place([m[1]], dur, fingers, !!m[6], tok);
      t += dur;
    } else if ((m = CHORD_RE.exec(tok))) {
      const dur = duration(m[2], m[3], m[4]);
      const fingers = m[5] ? m[5].split(',').map(Number) : [];
      place(m[1].trim().split(/\s+/), dur, fingers, !!m[6], tok);
      t += dur;
    } else {
      errors.push(`nieznany symbol „${tok}”`);
    }
  }
  if (t - barStart > EPS) bars.push(t - barStart);

  let pickup = 0;
  bars.forEach((len, i) => {
    const first = i === 0;
    const last = i === bars.length - 1;
    if (len > barLength + EPS) errors.push(`takt ${i + 1}: ${len} > ${barLength}`);
    else if (len < barLength - EPS) {
      if (first && bars.length > 1) pickup = len;
      else if (!last) errors.push(`takt ${i + 1}: ${len} < ${barLength}`);
    }
  });

  return { notes, length: t, pickup, bars, errors };
}

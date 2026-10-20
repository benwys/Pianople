import type { SongDef } from '../types';
import { degreePitch, keyById } from './keys';
import { mulberry32, pick, type Rng } from './rng';
import { rhythmCells } from './sightReading';
import { note, rest, writeVoice, type Ev } from './write';

/** Czytanie rytmu: jeden dźwięk (G4, palec 3), zmienia się tylko rytm i pauzy. */
export type RhythmLevel = 1 | 2 | 3 | 4;
type Meter = [number, number];

interface RhythmCfg {
  level: RhythmLevel;
  title: string;
  desc: string;
  fromStage: number;
  meters: Meter[];
  /** Poziom komórek rytmicznych (jak w czytaniu a vista). */
  cells: number;
  bars: 4 | 8;
  rests: boolean;
  bpm: number;
}

export const RHYTHM_LEVELS: readonly RhythmCfg[] = [
  { level: 1, title: 'Ćwierćnuty i półnuty', desc: 'Cztery takty 4/4: całe nuty, półnuty i ćwierćnuty na jednym dźwięku.', fromStage: 1, meters: [[4, 4]], cells: 1, bars: 4, rests: false, bpm: 72 },
  { level: 2, title: 'Pauzy i 3/4', desc: 'Półnuta z kropką, metrum 3/4 i pauzy — cisza też ma swoją długość.', fromStage: 2, meters: [[4, 4], [3, 4]], cells: 2, bars: 4, rests: true, bpm: 76 },
  { level: 3, title: 'Ósemki', desc: 'Osiem taktów z parami ósemek w 4/4, 3/4 i 2/4. Licz „raz-i, dwa-i”.', fromStage: 5, meters: [[4, 4], [3, 4], [2, 4]], cells: 3, bars: 8, rests: true, bpm: 76 },
  { level: 4, title: 'Kropki i 6/8', desc: 'Ćwierćnuta z kropką i ósemka, metrum 6/8 z dwoma pulsami w takcie.', fromStage: 6, meters: [[4, 4], [3, 4], [6, 8]], cells: 4, bars: 8, rests: true, bpm: 72 },
];

export function rhythmLevel(level: number): RhythmCfg | undefined {
  return RHYTHM_LEVELS.find((l) => l.level === level);
}

export const rhythmId = (level: RhythmLevel, seed: number) => `r-${level}-${seed}`;

export function parseRhythmId(id: string): { level: RhythmLevel; seed: number } | null {
  const m = /^r-([1-4])-(\d{1,9})$/.exec(id);
  return m ? { level: Number(m[1]) as RhythmLevel, seed: Number(m[2]) } : null;
}

function bars(rng: Rng, cfg: RhythmCfg, m: Meter): number[][] {
  const { body, end } = rhythmCells(m, cfg.cells);
  const out: number[][] = [];
  for (let b = 0; b < cfg.bars; b++) {
    const last = b === cfg.bars - 1;
    // co drugi takt bywa powtórzeniem poprzedniego — rytm łatwiej rozpoznać, gdy wraca
    if (!last && b % 2 === 1 && rng() < 0.35) out.push(out[b - 1]);
    else out.push(pick(rng, last ? end : body));
  }
  return out;
}

export function rhythmDef(level: RhythmLevel, seed: number): SongDef {
  const cfg = rhythmLevel(level)!;
  const rng = mulberry32(seed * 2246822519 + level * 97);
  const m = pick(rng, cfg.meters);
  const cells = bars(rng, cfg, m);
  const pitch = degreePitch(keyById('c-dur')!, 4, 4);
  const ev: Ev[] = [];
  let prevRest = true; // pierwsza nuta nigdy nie jest pauzą
  cells.forEach((cell, b) => {
    cell.forEach((dur, i) => {
      const last = b === cells.length - 1 && i === cell.length - 1;
      const asRest = cfg.rests && !prevRest && !last && dur >= 1 && rng() < 0.18;
      if (asRest) ev.push(rest(dur));
      else ev.push(note(pitch, dur, ev.length === 0 ? 3 : undefined));
      prevRest = asRest;
    });
  });
  const len = (m[0] * 4) / m[1];
  return {
    id: rhythmId(level, seed),
    title: `Rytm ${level}.${String(seed % 1000).padStart(3, '0')}`,
    composer: 'Ćwiczenie generowane',
    level: 1,
    category: 'ćwiczenie',
    bpm: m[1] === 8 ? Math.round(cfg.bpm * 1.5) : cfg.bpm,
    timeSig: m,
    keySig: 0,
    keyName: 'C-dur',
    R: writeVoice(ev, len),
    description: cfg.desc,
    skills: ['czytanie rytmu', `metrum ${m[0]}/${m[1]}`],
    source: { ref: 'Ćwiczenie generowane w Pianople', license: 'opracowanie własne' },
  };
}

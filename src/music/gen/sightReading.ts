import type { SongDef } from '../types';
import { degreePitch, keyById, lhOctave, RH_OCTAVE, type KeyDef, type KeyId } from './keys';
import { mulberry32, pick, weighted, type Rng } from './rng';
import { note, writeVoice, type Ev } from './write';

/**
 * Czytanie a vista: krótkie melodie generowane z ziarna, dopasowane do etapu kursu.
 * Melodia porusza się po stopniach jednej pozycji pięciopalcowej (palec = stopień), mocne części taktu
 * dostają dźwięki akordu z planu harmonicznego, fraza kończy się kadencją, a skoki są ograniczone.
 */
export type SightLevel = 1 | 2 | 3 | 4 | 5;
type Meter = [number, number];
type Chord = 'I' | 'IV' | 'V';

interface LevelCfg {
  level: SightLevel;
  title: string;
  desc: string;
  fromStage: number;
  keys: KeyId[];
  meters: Meter[];
  bars: 4 | 8;
  maxLeap: number;
  texture: 'R' | 'alternate' | 'bass1' | 'bass2';
  bpm: number;
}

export const SIGHT_LEVELS: readonly LevelCfg[] = [
  {
    level: 1,
    title: 'Pozycja C, prawa ręka',
    desc: 'Cztery takty w pozycji C: całe nuty, półnuty i ćwierćnuty, kroki i tercje.',
    fromStage: 1,
    keys: ['c-dur'],
    meters: [[4, 4]],
    bars: 4,
    maxLeap: 2,
    texture: 'R',
    bpm: 60,
  },
  {
    level: 2,
    title: 'Ręce na zmianę',
    desc: 'Prawa ręka pyta, lewa odpowiada: klucz wiolinowy i basowy, metrum 4/4 i 3/4, skoki do kwarty.',
    fromStage: 3,
    keys: ['c-dur'],
    meters: [[4, 4], [3, 4]],
    bars: 4,
    maxLeap: 3,
    texture: 'alternate',
    bpm: 66,
  },
  {
    level: 3,
    title: 'Melodia z basem',
    desc: 'Osiem taktów w pozycji C albo G: melodia z ósemkami w prawej ręce, długie dźwięki basu w lewej.',
    fromStage: 5,
    keys: ['c-dur', 'g-dur'],
    meters: [[4, 4], [3, 4]],
    bars: 8,
    maxLeap: 4,
    texture: 'bass1',
    bpm: 72,
  },
  {
    level: 4,
    title: 'Znaki przykluczowe',
    desc: 'Tonacje z jednym znakiem i molowe, rytm punktowany, metrum 2/4; bas gra prymę i kwintę akordu.',
    fromStage: 7,
    keys: ['c-dur', 'g-dur', 'f-dur', 'a-moll', 'd-moll', 'e-moll'],
    meters: [[4, 4], [3, 4], [2, 4]],
    bars: 8,
    maxLeap: 4,
    texture: 'bass2',
    bpm: 76,
  },
  {
    level: 5,
    title: 'Dwa i trzy znaki',
    desc: 'D-dur, B-dur, A-dur, h-moll i g-moll, metrum 6/8 i szesnastki w parach; bas na zmianę pryma–kwinta.',
    fromStage: 9,
    keys: ['d-dur', 'b-dur', 'a-dur', 'h-moll', 'g-moll'],
    meters: [[4, 4], [3, 4], [6, 8]],
    bars: 8,
    maxLeap: 4,
    texture: 'bass2',
    bpm: 80,
  },
];

export function sightLevel(level: number): LevelCfg | undefined {
  return SIGHT_LEVELS.find((l) => l.level === level);
}

/* ───────── rytm ───────── */

const barLen = (m: Meter) => (m[0] * 4) / m[1];

/** Komórki rytmiczne (w ćwierćnutach) dla metrum i poziomu; „end” kończy frazę długą nutą. */
export function rhythmCells(m: Meter, level: number): { body: number[][]; end: number[][] } {
  const key = `${m[0]}/${m[1]}`;
  if (key === '4/4') {
    const body = [[4], [2, 2], [2, 1, 1], [1, 1, 2], [1, 1, 1, 1]];
    if (level >= 2) body.push([3, 1], [1, 2, 1]);
    if (level >= 3) body.push([0.5, 0.5, 1, 1, 1], [1, 1, 0.5, 0.5, 1], [1, 0.5, 0.5, 2], [0.5, 0.5, 0.5, 0.5, 2]);
    if (level >= 4) body.push([1.5, 0.5, 1, 1], [1.5, 0.5, 2], [1, 1, 1.5, 0.5]);
    if (level >= 5) body.push([0.25, 0.25, 0.5, 1, 1, 1], [1, 0.25, 0.25, 0.5, 2]);
    return { body, end: [[4], [2, 2], [1, 1, 2]] };
  }
  if (key === '3/4') {
    const body = [[3], [2, 1], [1, 2], [1, 1, 1]];
    if (level >= 3) body.push([0.5, 0.5, 1, 1], [1, 0.5, 0.5, 1], [1, 1, 0.5, 0.5]);
    if (level >= 4) body.push([1.5, 0.5, 1], [2, 0.5, 0.5]);
    if (level >= 5) body.push([0.25, 0.25, 0.5, 1, 1]);
    return { body, end: [[3], [1, 2]] };
  }
  if (key === '2/4') {
    const body = [[2], [1, 1], [0.5, 0.5, 1], [1, 0.5, 0.5], [1.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
    return { body, end: [[2], [1, 1]] };
  }
  // 6/8: dwie grupy po trzy ósemki
  const body = [[1.5, 1.5], [1, 0.5, 1, 0.5], [1, 0.5, 1.5], [1.5, 1, 0.5], [0.5, 0.5, 0.5, 1.5]];
  return { body, end: [[3], [1.5, 1.5]] };
}

function strongBeats(m: Meter): number[] {
  const key = `${m[0]}/${m[1]}`;
  if (key === '4/4') return [0, 2];
  if (key === '6/8') return [0, 1.5];
  return [0];
}

/* ───────── harmonia ───────── */

/** Dźwięki akordu w obrębie pozycji pięciopalcowej (stopnie 0–4 od toniki). */
const TONES: Record<Chord, number[]> = { I: [0, 2, 4], IV: [0, 3], V: [1, 4] };
/** Bas: pryma i kwinta akordu jako stopnie pozycji lewej ręki (palce 5–1). */
const BASS: Record<Chord, [number, number]> = { I: [0, 4], IV: [3, 0], V: [4, 1] };

const PLAN4: Chord[][] = [
  ['I', 'IV', 'V', 'I'],
  ['I', 'I', 'V', 'I'],
  ['I', 'V', 'V', 'I'],
];
const OPEN4: Chord[][] = [
  ['I', 'IV', 'I', 'V'],
  ['I', 'V', 'I', 'V'],
  ['I', 'I', 'IV', 'V'],
];

/* ───────── melodia ───────── */

interface BarPlan {
  cell: number[];
  chord: Chord;
  /** Dozwolone stopnie ostatniej nuty taktu (koniec frazy). */
  end?: number[];
}

const STEP_W = [0.14, 0.5, 0.26, 0.07, 0.03];

/** Stopnie dla kolejnych taktów albo null, gdy losowanie utknęło (wtedy próbujemy z innym ziarnem pochodnym). */
function melody(rng: Rng, plan: BarPlan[], m: Meter, maxLeap: number, start: number | null, copyFrom?: Map<number, number[]>): number[][] | null {
  const strong = strongBeats(m);
  const out: number[][] = [];
  let prev = start;
  let prevInt = 0;
  let same = 0;
  let prevDur = 1;
  // w krótkich wartościach (ósemki, szesnastki) melodia idzie krokami; w 6/8 dopuszczamy tercje
  const shortLeap = m[1] === 8 ? 2 : 1;
  for (let b = 0; b < plan.length; b++) {
    const bar = plan[b];
    const copy = copyFrom?.get(b);
    if (copy) {
      if (prev !== null && Math.abs(copy[0] - prev) > maxLeap) return null;
      out.push(copy);
      prevInt = prev === null ? 0 : copy[0] - prev;
      for (let i = 1; i < copy.length; i++) prevInt = copy[i] - copy[i - 1];
      prev = copy[copy.length - 1];
      prevDur = bar.cell[bar.cell.length - 1];
      same = 0;
      continue;
    }
    const degs: number[] = [];
    let t = 0;
    for (let k = 0; k < bar.cell.length; k++) {
      const last = k === bar.cell.length - 1;
      const nextBar = plan[b + 1];
      let cands = [0, 1, 2, 3, 4];
      const leap = bar.cell[k] < 1 || prevDur < 1 ? Math.min(maxLeap, shortLeap) : maxLeap;
      if (prev !== null) cands = cands.filter((c) => Math.abs(c - prev!) <= leap);
      if (strong.some((s) => Math.abs(s - t) < 1e-9)) cands = cands.filter((c) => TONES[bar.chord].includes(c));
      if (last && bar.end) cands = cands.filter((c) => bar.end!.includes(c));
      // przedostatnia nuta frazy: blisko celu, żeby kadencja była krokiem albo małym skokiem
      const penultimate = (k === bar.cell.length - 2 && bar.end) || (last && !bar.end && nextBar?.end && nextBar.cell.length === 1);
      const target = k === bar.cell.length - 2 ? bar.end : nextBar?.end;
      const items = cands.map((c) => {
        const d = prev === null ? 0 : c - prev;
        let w = prev === null ? 1 : STEP_W[Math.abs(d)] ?? 0;
        if (d === 0 && same >= 1) w = 0;
        if (Math.abs(prevInt) >= 2 && Math.abs(d) === 1 && Math.sign(d) === -Math.sign(prevInt)) w *= 3;
        if (Math.abs(prevInt) >= 2 && Math.abs(d) >= 2 && Math.sign(d) === Math.sign(prevInt)) w *= 0.15;
        if (penultimate && target) w *= target.some((x) => Math.abs(x - c) === 1) ? 4 : target.some((x) => Math.abs(x - c) <= maxLeap) ? 1 : 0;
        return [c, w] as const;
      });
      const c = weighted(rng, items);
      if (c === undefined) return null;
      const d = prev === null ? 0 : c - prev;
      same = d === 0 ? same + 1 : 0;
      if (prev !== null) prevInt = d;
      prev = c;
      prevDur = bar.cell[k];
      degs.push(c);
      t += bar.cell[k];
    }
    out.push(degs);
  }
  return out;
}

function planBars(rng: Rng, cfg: LevelCfg, m: Meter): BarPlan[] {
  const { body, end } = rhythmCells(m, cfg.level);
  // kopia tablicy: plan poziomu 2 zmienia harmonogram, a nie stałą `PLAN4` na resztę sesji
  const harmony: Chord[] = cfg.bars === 8 ? [...pick(rng, OPEN4), ...pick(rng, PLAN4)] : [...pick(rng, PLAN4)];
  // końce fraz: przy grze na zmianę prawa ręka kończy na dominancie po 2 taktach, lewa na tonice
  const ends = cfg.texture === 'alternate' ? [1, 3] : cfg.bars === 8 ? [3, 7] : [3];
  if (cfg.texture === 'alternate') harmony[1] = 'V';
  return harmony.map((chord, b) => {
    const phraseEnd = ends.includes(b);
    const final = b === cfg.bars - 1;
    return { cell: phraseEnd ? pick(rng, end) : pick(rng, body), chord, end: phraseEnd ? (final ? [0] : TONES.V) : undefined };
  });
}

/* ───────── złożenie ćwiczenia ───────── */

export const sightId = (level: SightLevel, seed: number) => `v-${level}-${seed}`;

export function parseSightId(id: string): { level: SightLevel; seed: number } | null {
  const m = /^v-([1-5])-(\d{1,9})$/.exec(id);
  return m ? { level: Number(m[1]) as SightLevel, seed: Number(m[2]) } : null;
}

const pos = (key: KeyDef, hand: 'R' | 'L', d: number) => degreePitch(key, d, hand === 'R' ? RH_OCTAVE : lhOctave(key));
const finger = (hand: 'R' | 'L', d: number) => (hand === 'R' ? d + 1 : 5 - d);

function voiceEvents(key: KeyDef, hand: 'R' | 'L', plan: BarPlan[], degs: number[][], bars: number[], fingerFirst: boolean): Ev[] {
  const ev: Ev[] = [];
  let first = fingerFirst;
  for (const b of bars) {
    plan[b].cell.forEach((dur, i) => {
      const d = degs[b][i];
      ev.push(note(pos(key, hand, d), dur, first ? finger(hand, d) : undefined));
      first = false;
    });
  }
  return ev;
}

function restBars(bars: number[], m: Meter): string {
  const len = barLen(m);
  const tok = len === 4 ? 'rw' : len === 3 ? 'rh.' : len === 2 ? 'rh' : 'rq.';
  return bars.map(() => `${tok} |`).join(' ');
}

function bassEvents(key: KeyDef, plan: BarPlan[], m: Meter, texture: 'bass1' | 'bass2'): Ev[] {
  const len = barLen(m);
  const ev: Ev[] = [];
  plan.forEach((bar, b) => {
    const [root, fifth] = BASS[bar.chord];
    const f = (d: number) => (b === 0 && ev.length === 0 ? finger('L', d) : undefined);
    if (texture === 'bass1' || b === plan.length - 1) {
      ev.push(note(pos(key, 'L', root), len, f(root)));
    } else {
      // pryma na raz, kwinta w drugiej części taktu: w 3/4 półnuta i ćwierćnuta, w 6/8 dwie ćwierćnuty z kropką
      const first = len === 3 && m[1] === 4 ? 2 : len / 2;
      ev.push(note(pos(key, 'L', root), first, f(root)), note(pos(key, 'L', fifth), len - first));
    }
  });
  return ev;
}

/** Ćwiczenie a vista dla poziomu i ziarna. Te same parametry dają zawsze ten sam zapis. */
export function sightReadingDef(level: SightLevel, seed: number): SongDef {
  return generateSightReading(level, seed).def;
}

/** Jak `sightReadingDef`, ale mówi też, czy losowanie musiało sięgnąć po awaryjną melodię (testy pilnują, by nie). */
export function generateSightReading(level: SightLevel, seed: number): { def: SongDef; fallback: boolean } {
  const cfg = sightLevel(level)!;
  const rng = mulberry32(seed * 2654435761 + level);
  const key = keyById(pick(rng, cfg.keys))!;
  const m = pick(rng, cfg.meters);
  let plan = planBars(rng, cfg, m);
  let degs: number[][] | null = null;
  for (let attempt = 0; attempt < 400 && !degs; attempt++) {
    if (attempt > 0 && attempt % 40 === 0) plan = planBars(rng, cfg, m);
    if (cfg.texture === 'alternate') {
      const rh = melody(rng, plan.slice(0, 2), m, cfg.maxLeap, null);
      const lh = rh && melody(rng, plan.slice(2), m, cfg.maxLeap, null);
      if (rh && lh) degs = [...rh, ...lh];
      continue;
    }
    const first = melody(rng, plan.slice(0, 4), m, cfg.maxLeap, null);
    if (!first) continue;
    if (cfg.bars === 4) {
      degs = first;
      continue;
    }
    // druga fraza często zaczyna się tak samo jak pierwsza — powtórzenie ułatwia czytanie i brzmi jak piosenka
    const repeat = rng() < 0.6 && plan[4].chord === plan[0].chord;
    const p2 = repeat ? [{ ...plan[4], cell: plan[0].cell }, ...plan.slice(5)] : plan.slice(4);
    const second = melody(rng, p2, m, cfg.maxLeap, first[3][first[3].length - 1], repeat ? new Map([[0, first[0]]]) : undefined);
    if (second) {
      if (repeat) plan[4] = p2[0];
      degs = [...first, ...second];
    }
  }
  const fallback = !degs;
  if (!degs) {
    // awaryjnie: gama w górę i w dół (nie powinno się zdarzać — pilnują tego testy)
    plan = plan.map((p) => ({ ...p, cell: [barLen(m)] }));
    degs = plan.map((_, b) => [[0, 1, 2, 3, 4, 3, 2, 0][b % 8]]);
  }
  const barsIdx = plan.map((_, i) => i);
  const len = barLen(m);
  let R: string | undefined;
  let L: string | undefined;
  if (cfg.texture === 'alternate') {
    R = `${writeVoice(voiceEvents(key, 'R', plan, degs, [0, 1], true), len)} ${restBars([2, 3], m)}`;
    L = `${restBars([0, 1], m)} ${writeVoice(voiceEvents(key, 'L', plan, degs, [2, 3], true), len)}`;
  } else {
    R = writeVoice(voiceEvents(key, 'R', plan, degs, barsIdx, true), len);
    if (cfg.texture === 'bass1' || cfg.texture === 'bass2') L = writeVoice(bassEvents(key, plan, m, cfg.texture), len);
  }
  const g = level === 3 && key.id === 'g-dur';
  const def: SongDef = {
    id: sightId(level, seed),
    title: `A vista ${level}.${String(seed % 1000).padStart(3, '0')}`,
    composer: 'Ćwiczenie generowane',
    level: Math.min(5, Math.max(1, level - 1)) as SongDef['level'],
    category: 'ćwiczenie',
    bpm: m[1] === 8 ? Math.round(cfg.bpm * 1.5) : cfg.bpm,
    timeSig: m,
    // na poziomie 3 pozycja G bez znaków przykluczowych — Fis jeszcze nie występuje (jak w etapie 5)
    keySig: g ? 0 : key.keySig,
    keyName: g ? 'G-dur (pozycja)' : key.name,
    R,
    L,
    description: cfg.desc,
    skills: ['czytanie a vista', key.name],
    source: { ref: 'Ćwiczenie generowane w Pianople', license: 'opracowanie własne' },
  };
  return { def, fallback };
}

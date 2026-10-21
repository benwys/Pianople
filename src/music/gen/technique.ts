import type { SongDef } from '../types';
import { degreePitch, keyById, KEYS, lhOctave, RH_OCTAVE, type KeyDef, type KeyId } from './keys';
import { chord, note, writeVoice, type Ev } from './write';

/** Rodzaje ćwiczeń technicznych. */
export type TechKind =
  | 'kroki'
  | 'tercje'
  | 'sekwencje'
  | 'gama'
  | 'gama2'
  | 'przeciwny'
  | 'przewroty'
  | 'pasaz'
  | 'pasaz2'
  | 'kadencja'
  | 'hanon';

export type TechHands = 'p' | 'l' | 'obie';

export interface TechSpec {
  kind: TechKind;
  key: KeyId;
  hands: TechHands;
}

const ALL_KEYS = KEYS.map((k) => k.id);
const ARP_KEYS: KeyId[] = ['c-dur', 'g-dur', 'f-dur', 'a-moll', 'e-moll', 'd-moll'];
const CONTRARY_KEYS: KeyId[] = ['c-dur', 'g-dur', 'd-dur', 'a-dur', 'e-dur', 'a-moll', 'e-moll', 'd-moll'];

export interface TechKindInfo {
  id: TechKind;
  title: string;
  /** Krótka nazwa na przełącznik. */
  short: string;
  group: 'pozycja' | 'gamy' | 'akordy';
  level: 1 | 2 | 3 | 4;
  bpm: number;
  keys: readonly KeyId[];
  hands: readonly TechHands[];
  desc: (key: KeyDef) => string;
  tips: string[];
}

const HANDS3: TechHands[] = ['p', 'l', 'obie'];

export const TECH_KINDS: readonly TechKindInfo[] = [
  {
    id: 'kroki',
    title: 'Pięć palców: krokami',
    short: 'Krokami',
    group: 'pozycja',
    level: 1,
    bpm: 88,
    keys: ALL_KEYS,
    hands: HANDS3,
    desc: (k) => `Pozycja ${k.name}: pięć sąsiednich dźwięków gamy, każdy palec na swoim klawiszu. W górę i w dół krokami — równo i miękko.`,
    tips: ['Palce zaokrąglone, opuszki blisko klawiszy.', 'Każdy dźwięk tak samo głośny — słuchaj, czy palec 4 nie słabnie.'],
  },
  {
    id: 'tercje',
    title: 'Pięć palców: tercje',
    short: 'Tercje',
    group: 'pozycja',
    level: 2,
    bpm: 80,
    keys: ALL_KEYS,
    hands: HANDS3,
    desc: (k) => `Pozycja ${k.name} w tercjach: przeskok przez klawisz i krok wstecz. Ćwiczy pary palców 1–3, 2–4 i 3–5 bez ruszania dłonią.`,
    tips: ['Dłoń stoi w miejscu — pracują tylko palce.', 'Nie przytrzymuj poprzedniego dźwięku dłużej, niż trwa nuta.'],
  },
  {
    id: 'sekwencje',
    title: 'Pięć palców: sekwencje',
    short: 'Sekwencje',
    group: 'pozycja',
    level: 2,
    bpm: 84,
    keys: ALL_KEYS,
    hands: HANDS3,
    desc: (k) => `Krótki motyw powtarzany coraz wyżej — to sekwencja. Pozycja ${k.name}, ręka zostaje w miejscu, zmieniają się tylko palce.`,
    tips: ['Usłysz, że każdy motyw zaczyna się o stopień wyżej.', 'Na końcu wróć spokojnie na tonikę.'],
  },
  {
    id: 'gama',
    title: 'Gama na oktawę',
    short: 'Gama',
    group: 'gamy',
    level: 3,
    bpm: 76,
    keys: ALL_KEYS,
    hands: HANDS3,
    desc: (k) =>
      `Gama ${k.name}${k.mode === 'moll' ? ' harmoniczna (z podwyższonym VII stopniem)' : ''} na jedną oktawę ze standardowym palcowaniem. Prawa ręka: w górę kciuk przechodzi pod dłonią, w dół palce nad kciukiem; lewa odwrotnie.`,
    tips: ['Kciuk przygotuj wcześnie — zanim zabraknie palców.', 'Przy przejściu kciuka nadgarstek zostaje na tej samej wysokości.'],
  },
  {
    id: 'gama2',
    title: 'Gama na dwie oktawy',
    short: '2 oktawy',
    group: 'gamy',
    level: 4,
    bpm: 66,
    keys: ALL_KEYS,
    hands: HANDS3,
    desc: (k) => `Gama ${k.name}${k.mode === 'moll' ? ' harmoniczna' : ''} na dwie oktawy w ósemkach. Przy przejściu kciuka ósemki mają zostać równe.`,
    tips: ['Ramię prowadzi dłoń w bok, łokieć nie odstaje.', 'Najpierw każda ręka osobno, potem razem.'],
  },
  {
    id: 'przeciwny',
    title: 'Gama w ruchu przeciwnym',
    short: 'Ruch przeciwny',
    group: 'gamy',
    level: 3,
    bpm: 72,
    keys: CONTRARY_KEYS,
    hands: ['obie'],
    desc: (k) => `Gama ${k.name}${k.mode === 'moll' ? ' harmoniczna' : ''} w ruchu przeciwnym: ręce rozchodzą się od toniki i wracają. Kciuki przechodzą w tym samym momencie.`,
    tips: ['Palcowanie obu rąk jest lustrzane.', 'Patrz na kciuki — mają przejść jednocześnie.'],
  },
  {
    id: 'przewroty',
    title: 'Trójdźwięk i przewroty',
    short: 'Przewroty',
    group: 'akordy',
    level: 3,
    bpm: 66,
    keys: ALL_KEYS,
    hands: HANDS3,
    desc: (k) => `Trójdźwięk toniczny ${k.name}: postać zasadnicza, I i II przewrót i z powrotem. Najpierw akordy, potem te same akordy rozłożone.`,
    tips: ['W przewrotach zmienia się kolejność dźwięków, nie ich nazwy.', 'Akord wciskaj wszystkimi palcami naraz.'],
  },
  {
    id: 'pasaz',
    title: 'Pasaż na oktawę',
    short: 'Pasaż',
    group: 'akordy',
    level: 3,
    bpm: 72,
    keys: ARP_KEYS,
    hands: HANDS3,
    desc: (k) => `Pasaż ${k.name}, czyli trójdźwięk rozłożony przez oktawę: palce 1-2-3-5 w prawej ręce i 5-4-2-1 w lewej.`,
    tips: ['Dłoń otwiera się na oktawę — bez napinania kciuka.', 'Najwyższy dźwięk nie może być mocniejszy od reszty.'],
  },
  {
    id: 'pasaz2',
    title: 'Pasaż na dwie oktawy',
    short: 'Pasaż ×2',
    group: 'akordy',
    level: 4,
    bpm: 60,
    keys: ARP_KEYS,
    hands: HANDS3,
    desc: (k) => `Pasaż ${k.name} na dwie oktawy w ósemkach: co trzy dźwięki dłoń przenosi się na kolejną tonikę — kciuk przechodzi pod dłonią albo palec nad kciukiem.`,
    tips: ['Przejście kciuka ma być niesłyszalne.', 'Ramię płynie w bok razem z dłonią.'],
  },
  {
    id: 'kadencja',
    title: 'Kadencja I–IV–I–V7–I',
    short: 'Kadencja',
    group: 'akordy',
    level: 3,
    bpm: 60,
    keys: ALL_KEYS,
    hands: HANDS3,
    desc: (k) =>
      `Najważniejsze akordy tonacji ${k.name}: tonika, subdominanta i dominanta septymowa. Akordy są ułożone tak, żeby palce przesuwały się jak najmniej.`,
    tips: ['Wspólne dźwięki akordów zostają pod tymi samymi palcami.', `Z dominanty septymowej usłysz, jak muzyka „chce” wrócić do toniki.`],
  },
  {
    id: 'hanon',
    title: 'Hanon nr 1',
    short: 'Hanon',
    group: 'pozycja',
    level: 3,
    bpm: 60,
    keys: ['c-dur'],
    hands: HANDS3,
    desc: () =>
      'Ćwiczenie nr 1 z „Pianisty wirtuoza” Charles’a-Louisa Hanona (1873): wzór pięciu dźwięków wędruje w górę i w dół gamy C-dur. Graj wolno i bardzo równo.',
    tips: ['Prawa ręka w górę 1-2-3-4-5-4-3-2, w dół 5-4-3-2-1-2-3-4; lewa odwrotnie.', 'Kilka minut dziennie wystarczy — przy zmęczeniu przerwij.'],
  },
];

export function techKind(id: string): TechKindInfo | undefined {
  return TECH_KINDS.find((k) => k.id === id);
}

/* ───────── palcowania ───────── */

const C_PATTERN = { R: [1, 2, 3, 1, 2, 3, 4, 5], L: [5, 4, 3, 2, 1, 3, 2, 1] };

/** Standardowe palcowanie gamy na jedną oktawę w górę (od toniki do toniki). Molowe — dla gamy harmonicznej. */
export const SCALE_FINGERS: Record<KeyId, { R: number[]; L: number[] }> = {
  'c-dur': C_PATTERN,
  'g-dur': C_PATTERN,
  'd-dur': C_PATTERN,
  'a-dur': C_PATTERN,
  'e-dur': C_PATTERN,
  'f-dur': { R: [1, 2, 3, 4, 1, 2, 3, 4], L: [5, 4, 3, 2, 1, 3, 2, 1] },
  'b-dur': { R: [2, 1, 2, 3, 1, 2, 3, 4], L: [3, 2, 1, 4, 3, 2, 1, 3] },
  'es-dur': { R: [3, 1, 2, 3, 4, 1, 2, 3], L: [3, 2, 1, 4, 3, 2, 1, 3] },
  'a-moll': C_PATTERN,
  'e-moll': C_PATTERN,
  'd-moll': C_PATTERN,
  'g-moll': C_PATTERN,
  'c-moll': C_PATTERN,
  'h-moll': { R: [1, 2, 3, 1, 2, 3, 4, 5], L: [4, 3, 2, 1, 4, 3, 2, 1] },
};

/** Palcowanie na dwie oktawy (15 dźwięków w górę) wyprowadzone z jednooktawowego. */
export function twoOctaveFingers(key: KeyId, hand: 'R' | 'L'): number[] {
  const f = SCALE_FINGERS[key][hand];
  // środkowa tonika: w prawej ręce kciuk, jeśli od niego zaczyna się gama; w lewej — palec kończący oktawę
  const mid = hand === 'R' ? (f[0] === 1 ? 1 : f[7]) : f[7];
  return [...f.slice(0, 7), mid, ...f.slice(1, 7), f[7]];
}

/* ───────── budowanie ───────── */

type Hand = 'R' | 'L';

function octaveFor(key: KeyDef, hand: Hand, kind: TechKind): number {
  if (kind === 'gama2' || kind === 'pasaz2') {
    const rh = key.letter <= 3 ? RH_OCTAVE : RH_OCTAVE - 1;
    return hand === 'R' ? rh : rh - 1;
  }
  // Hanon i ruch przeciwny: lewa ręka zawsze dokładnie oktawę pod prawą
  if (kind === 'hanon' || kind === 'przeciwny') return hand === 'R' ? RH_OCTAVE : RH_OCTAVE - 1;
  return hand === 'R' ? RH_OCTAVE : lhOctave(key);
}

const harmonic = (key: KeyDef, kind: TechKind) => key.mode === 'moll' && (kind === 'gama' || kind === 'gama2' || kind === 'przeciwny' || kind === 'kadencja');

/** Ciąg pojedynczych dźwięków: stopnie, długości i palce. */
function line(key: KeyDef, hand: Hand, kind: TechKind, degs: number[], durs: number[], fingers: number[]): Ev[] {
  const oct = octaveFor(key, hand, kind);
  return degs.map((d, i) => note(degreePitch(key, d, oct, harmonic(key, kind)), durs[i], fingers[i]));
}

const q = (n: number) => Array<number>(n).fill(1);
const e = (n: number) => Array<number>(n).fill(0.5);

/** Pięć palców: stopnie 0–4, palec = stopień + 1 (prawa) albo 5 − stopień (lewa). */
function fiveFinger(key: KeyDef, hand: Hand, kind: TechKind, degs: number[], durs: number[]): Ev[] {
  return line(key, hand, kind, degs, durs, degs.map((d) => (hand === 'R' ? d + 1 : 5 - d)));
}

function voice(key: KeyDef, hand: Hand, spec: TechSpec): Ev[] {
  const { kind } = spec;
  switch (kind) {
    case 'kroki': {
      const degs = [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 0];
      return fiveFinger(key, hand, kind, degs, [...q(16), 4]);
    }
    case 'tercje': {
      const degs = [0, 2, 1, 3, 2, 4, 3, 1, 0, 2, 1, 3, 2, 4, 3, 1, 0];
      return fiveFinger(key, hand, kind, degs, [...q(16), 4]);
    }
    case 'sekwencje': {
      const degs = [0, 1, 2, 1, 1, 2, 3, 2, 2, 3, 4, 3, 4, 3, 2, 1, 0];
      return fiveFinger(key, hand, kind, degs, [...q(16), 4]);
    }
    case 'gama': {
      const f = SCALE_FINGERS[key.id][hand];
      const up = [0, 1, 2, 3, 4, 5, 6, 7];
      const down = [6, 5, 4, 3, 2, 1, 0];
      return line(key, hand, kind, [...up, ...down], [...q(14), 2], [...f, ...down.map((d) => f[d])]);
    }
    case 'gama2': {
      const f = twoOctaveFingers(key.id, hand);
      const up = Array.from({ length: 15 }, (_, i) => i);
      const down = up.slice(0, 14).reverse();
      return line(key, hand, kind, [...up, ...down], [...e(28), 2], [...f, ...down.map((d) => f[d])]);
    }
    case 'przeciwny': {
      // prawa w górę od toniki, lewa w dół od toniki oktawę niżej; palce lewej z tabeli, liczone od dolnej toniki
      const f = SCALE_FINGERS[key.id][hand];
      const steps = [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0];
      const durs = [...q(14), 2];
      if (hand === 'R') return line(key, 'R', kind, steps, durs, steps.map((s) => f[s]));
      return line(key, 'L', kind, steps.map((s) => -s), durs, steps.map((s) => f[7 - s]));
    }
    case 'przewroty': {
      const shapes = { z: [0, 2, 4], p1: [2, 4, 7], p2: [4, 7, 9], z8: [7, 9, 11] };
      const fR = { z: [1, 3, 5], p1: [1, 2, 5], p2: [1, 3, 5], z8: [1, 3, 5] };
      const fL = { z: [5, 3, 1], p1: [5, 3, 1], p2: [5, 2, 1], z8: [5, 3, 1] };
      const fs = hand === 'R' ? fR : fL;
      const oct = octaveFor(key, hand, kind);
      const P = (d: number) => degreePitch(key, d, oct);
      const block = (s: keyof typeof shapes, dur: number) => chord(shapes[s].map(P), dur, fs[s]);
      const broken = (s: keyof typeof shapes): Ev[] => [0, 1, 2, 1].map((i) => note(P(shapes[s][i]), 0.5, fs[s][i]));
      return [
        block('z', 2), block('p1', 2), block('p2', 2), block('z8', 2), block('p2', 2), block('p1', 2), block('z', 4),
        ...broken('z'), ...broken('p1'), ...broken('p2'), ...broken('z8'), ...broken('p2'), ...broken('p1'), block('z', 4),
      ];
    }
    case 'pasaz': {
      const fUp = hand === 'R' ? [1, 2, 3, 5] : [5, 4, 2, 1];
      const one = (): Ev[] => line(key, hand, kind, [0, 2, 4, 7, 4, 2, 0], [1, 1, 1, 1, 1, 1, 2], [...fUp, fUp[2], fUp[1], fUp[0]]);
      return [...one(), ...one()];
    }
    case 'pasaz2': {
      const fUp = hand === 'R' ? [1, 2, 3, 1, 2, 3, 5] : [5, 4, 2, 1, 4, 2, 1];
      const degs = [0, 2, 4, 7, 9, 11, 14, 11, 9, 7, 4, 2, 0];
      const fDown = hand === 'R' ? [3, 2, 1, 3, 2, 1] : [2, 4, 1, 2, 4, 5];
      const one = (): Ev[] => line(key, hand, kind, degs, [...e(12), 2], [...fUp, ...fDown]);
      return [...one(), ...one()];
    }
    case 'kadencja': {
      const oct = octaveFor(key, hand, kind);
      const P = (d: number) => degreePitch(key, d, oct, true);
      const I = [0, 2, 4];
      const IV = [0, 3, 5];
      const V7 = [-1, 3, 4];
      const fR = { I: [1, 3, 5], IV: [1, 2, 5], V7: [1, 4, 5] };
      const fL = { I: [5, 3, 1], IV: [5, 2, 1], V7: [5, 2, 1] };
      const both = spec.hands === 'obie';
      const ch = (shape: number[], f: number[], dur: number): Ev => chord(shape.map(P), dur, f);
      const root = (d: number, f: number, dur: number): Ev => note(P(d), dur, f);
      const seq: ['I' | 'IV' | 'V7', number][] = [
        ['I', 2], ['IV', 2], ['I', 2], ['V7', 2], ['I', 2], ['IV', 2], ['I', 2], ['V7', 2], ['I', 4],
      ];
      if (hand === 'L' && both) {
        const roots = { I: [0, 5], IV: [3, 2], V7: [4, 1] } as const;
        return seq.map(([c, d]) => root(roots[c][0], roots[c][1], d));
      }
      const shapes = { I, IV, V7 };
      const fs = hand === 'R' ? fR : fL;
      return seq.map(([c, d]) => ch(shapes[c], fs[c], d));
    }
    case 'hanon': {
      const ups = [0, 1, 2, 3, 4, 5, 6, 7];
      const downs = [11, 10, 9, 8, 7, 6, 5, 4];
      const fUp = hand === 'R' ? [1, 2, 3, 4, 5, 4, 3, 2] : [5, 4, 3, 2, 1, 2, 3, 4];
      const fDown = hand === 'R' ? [5, 4, 3, 2, 1, 2, 3, 4] : [1, 2, 3, 4, 5, 4, 3, 2];
      const degs: number[] = [];
      const fingers: number[] = [];
      for (const s of ups) {
        degs.push(s, s + 2, s + 3, s + 4, s + 5, s + 4, s + 3, s + 2);
        fingers.push(...fUp);
      }
      for (const s of downs) {
        degs.push(s, s - 2, s - 3, s - 4, s - 5, s - 4, s - 3, s - 2);
        fingers.push(...fDown);
      }
      degs.push(0);
      fingers.push(hand === 'R' ? 1 : 5);
      return line(key, hand, kind, degs, [...e(128), 4], fingers);
    }
  }
}

export const techId = (s: TechSpec) => `t-${s.kind}-${s.key}-${s.hands}`;

/** `t-gama-g-dur-obie` → specyfikacja (albo null dla nieznanego identyfikatora). */
export function parseTechId(id: string): TechSpec | null {
  const m = /^t-([a-z0-9]+)-([a-z]+-(?:dur|moll))-(p|l|obie)$/.exec(id);
  if (!m) return null;
  const info = techKind(m[1]);
  const key = keyById(m[2]);
  const hands = m[3] as TechHands;
  if (!info || !key || !info.keys.includes(key.id) || !info.hands.includes(hands)) return null;
  return { kind: info.id, key: key.id, hands };
}

const HANDS_LABEL: Record<TechHands, string> = { p: 'prawa ręka', l: 'lewa ręka', obie: 'obie ręce' };

export function techniqueDef(spec: TechSpec): SongDef {
  const info = techKind(spec.kind)!;
  const key = keyById(spec.key)!;
  const R = spec.hands !== 'l' ? writeVoice(voice(key, 'R', spec), 4) : undefined;
  const L = spec.hands !== 'p' ? writeVoice(voice(key, 'L', spec), 4) : undefined;
  return {
    id: techId(spec),
    title: `${info.title} · ${key.name}`,
    composer: info.id === 'hanon' ? 'Charles-Louis Hanon (1873)' : 'Ćwiczenie techniczne',
    level: info.level,
    category: 'ćwiczenie',
    bpm: info.bpm,
    timeSig: [4, 4],
    keySig: key.keySig,
    keyName: key.name,
    R,
    L,
    description: info.desc(key),
    skills: [info.short.toLowerCase(), HANDS_LABEL[spec.hands]],
    source: { ref: info.id === 'hanon' ? 'C.-L. Hanon, Le pianiste virtuose (1873), ćw. 1 — wzór' : 'Ćwiczenie generowane w Pianople', license: 'opracowanie własne' },
  };
}

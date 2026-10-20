import { PAL } from '../theme';

/** Ananas — maskotka Pianople. Klatki składane z ciała i nakładek (oczy, usta, ręce, dodatki). */
export type Mood = 'idle' | 'happy' | 'sad' | 'wow' | 'sleep' | 'listen' | 'wave';

export const MASCOT_W = 22;
export const MASCOT_H = 31;

const COLORS: Record<string, string> = {
  k: PAL.ink,
  y: PAL.pine,
  d: PAL.pineDk,
  l: PAL.pineLt,
  g: PAL.leaf,
  G: PAL.leafDk,
  L: PAL.leafLt,
  r: '#f39a86',
  w: PAL.ivory,
  b: PAL.seaLt,
};

const OX = 2;
const OY = 1;

// 18 kolumn, oś symetrii między 8 i 9
const BODY = [
  '........kk........',
  '.......kLgk.......',
  '.kk....kLgk....kk.',
  '.kLk...kLgk...kgk.',
  '..kgk..kLgk..kgk..',
  '..kggk.kggk.kggk..',
  '...kggkkggkkggk...',
  '....kgggGGgggk....',
  '.....kgGGGGgk.....',
  '....kkkkkkkkkk....',
  '...klllyyyyyyyk...',
  '..klyyyyyyyyyyyk..',
  '..kyyyyyyyyyyyyk..',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyyyk.',
  '.kyyyyyyyyyyyyydk.',
  '..kdyyyyyyyyyydk..',
  '..kddyyyyyyyyddk..',
  '...kkddddddddkk...',
  '.....kkkkkkkk.....',
  '.....kk....kk.....',
  '....kkk....kkk....',
];

const EYE_L = 4;
const EYE_R = 11;
const EYE_Y = 15;
const MOUTH_X = 7;
const MOUTH_Y = 18;

const EYES: Record<string, string[]> = {
  open: ['kw', 'kk'],
  blink: ['yy', 'kk'],
  happy: ['.k.', 'k.k'],
  sad: ['.k', 'kk', 'k.'],
  wide: ['kk', 'kw', 'kk'],
  shut: ['..', 'kk'],
  look: ['wk', 'kk'],
};

const MOUTHS: Record<string, string[]> = {
  smile: ['k..k', '.kk.'],
  grin: ['kkkk', 'krrk', '.kk.'],
  frown: ['.kk.', 'k..k'],
  o: ['.kk.', '.kk.'],
  flat: ['.kk.'],
  tiny: ['.k..'],
};

interface Arms {
  L: string[];
  R: string[];
  y: number;
  Ly?: number;
}

const ARMS: Record<string, Arms> = {
  up: { L: ['k..', 'k..', '.k.', '..k'], R: ['..k', '..k', '.k.', 'k..'], y: 13 },
  wave: { L: ['..k', '.k.', 'k..'], R: ['..kk', '..kk', '.k..', 'k...'], y: 14, Ly: 18 },
  wave2: { L: ['..k', '.k.', 'k..'], R: ['.kk.', '.kk.', '.k..', 'k...'], y: 13, Ly: 18 },
};

const Z = ['kkk', '.k.', 'kkk'];
const Z_SMALL = ['kk', 'kk'];
const NOTE = ['.kk', '.k.', 'kk.', 'kk.'];
const SPARK = ['.d.', 'ddd', '.d.'];

type Extra = [string[], number, number];

interface FrameSpec {
  eyes?: string;
  mouth?: string;
  arms?: string;
  cheeks?: boolean;
  extras?: Extra[];
}

function compose(spec: FrameSpec): string[] {
  const g = Array.from({ length: MASCOT_H }, () => Array<string>(MASCOT_W).fill('.'));
  const stamp = (rows: string[], x0: number, y0: number) =>
    rows.forEach((r, y) =>
      [...r].forEach((c, x) => {
        const yy = y0 + y;
        const xx = x0 + x;
        if (c !== '.' && yy >= 0 && yy < MASCOT_H && xx >= 0 && xx < MASCOT_W) g[yy][xx] = c;
      }),
    );
  stamp(BODY, OX, OY);
  // kratka ananasa poza twarzą
  for (let y = 0; y < MASCOT_H; y++)
    for (let x = 0; x < MASCOT_W; x++) {
      if (g[y][x] !== 'y') continue;
      const bx = x - OX;
      const by = y - OY;
      if (by >= 14 && by <= 21 && bx >= 3 && bx <= 14) continue;
      if ((bx + by) % 4 === 0 || (bx - by + 40) % 4 === 0) g[y][x] = 'd';
    }
  const eyes = EYES[spec.eyes ?? 'open'];
  const lift = eyes.length - 2;
  stamp(eyes, OX + EYE_L, OY + EYE_Y - lift);
  stamp(
    eyes.map((r) => [...r].reverse().join('')),
    OX + EYE_R - (eyes[0].length === 3 ? 1 : 0),
    OY + EYE_Y - lift,
  );
  if (spec.cheeks !== false) {
    stamp(['rr'], OX + 2, OY + 18);
    stamp(['rr'], OX + 14, OY + 18);
  }
  stamp(MOUTHS[spec.mouth ?? 'smile'], OX + MOUTH_X, OY + MOUTH_Y);
  const arms = spec.arms ? ARMS[spec.arms] : null;
  if (arms) {
    stamp(arms.L, OX - 2, OY + (arms.Ly ?? arms.y));
    stamp(arms.R, OX + 16, OY + arms.y);
  }
  for (const [rows, x, y] of spec.extras ?? []) stamp(rows, x, y);
  return g.map((r) => r.join(''));
}

/** Klatki dla nastrojów; pierwsza to poza podstawowa, kolejne odtwarzane w pętli. */
const SPECS: Record<Mood, FrameSpec[]> = {
  idle: [{}],
  happy: [
    { eyes: 'happy', mouth: 'grin', arms: 'up', extras: [[SPARK, 0, 3], [SPARK, 19, 1]] },
    { eyes: 'happy', mouth: 'grin', arms: 'up', extras: [[SPARK, 1, 1], [SPARK, 18, 4]] },
  ],
  sad: [{ eyes: 'sad', mouth: 'frown', cheeks: false, extras: [[['b', 'b'], 6, 20]] }],
  wow: [{ eyes: 'wide', mouth: 'o' }],
  sleep: [
    { eyes: 'shut', mouth: 'tiny', extras: [[Z, 18, 1]] },
    { eyes: 'shut', mouth: 'tiny', extras: [[Z_SMALL, 20, 0], [Z, 17, 3]] },
  ],
  listen: [
    { eyes: 'look', mouth: 'flat', extras: [[NOTE, 19, 3]] },
    { eyes: 'look', mouth: 'flat', extras: [[NOTE, 19, 1]] },
  ],
  wave: [
    { arms: 'wave', mouth: 'grin' },
    { arms: 'wave2', mouth: 'grin' },
  ],
};

export interface MascotFrame {
  /** kolor → ścieżka SVG z prostokątów (wiersz po wierszu) */
  layers: { color: string; d: string }[];
}

function toLayers(rows: string[]): MascotFrame {
  const byColor = new Map<string, string>();
  rows.forEach((r, y) => {
    let x = 0;
    while (x < r.length) {
      const c = r[x];
      if (c === '.') {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < r.length && r[x + w] === c) w++;
      byColor.set(c, (byColor.get(c) ?? '') + `M${x} ${y}h${w}v1h-${w}z`);
      x += w;
    }
  });
  return { layers: [...byColor].map(([c, d]) => ({ color: COLORS[c] ?? '#f0f', d })) };
}

const cache = new Map<string, MascotFrame[]>();

export function mascotFrames(mood: Mood): MascotFrame[] {
  let f = cache.get(mood);
  if (!f) {
    f = SPECS[mood].map((s) => toLayers(compose(s)));
    cache.set(mood, f);
  }
  return f;
}

let blinkFrame: MascotFrame | null = null;
export function mascotBlink(): MascotFrame {
  return (blinkFrame ??= toLayers(compose({ eyes: 'blink' })));
}

/** Czy nastrój mruga (oczy otwarte w pozie podstawowej). */
export const BLINKS: Record<Mood, boolean> = { idle: true, happy: false, sad: false, wow: true, sleep: false, listen: true, wave: true };

/** Tempo zmiany klatek (ms) dla nastrojów z animacją. */
export const FRAME_MS: Partial<Record<Mood, number>> = { happy: 260, sleep: 900, listen: 420, wave: 280 };

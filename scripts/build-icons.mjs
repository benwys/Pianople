// Generuje src/ui/pixel/iconPaths.ts: ikony pikselowe na siatce 24×24.
// Większość pochodzi z pixelarticons (MIT, Gerrit Halfmann), kilka własnych jest rysowanych poniżej.
// Użycie: node scripts/build-icons.mjs [--preview plik.html]
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const SVG_DIR = join(dirname(require.resolve('pixelarticons/package.json')), 'svg');

/** nasza nazwa → plik pixelarticons */
const FROM_SET = {
  back: 'chevron-left',
  next: 'chevron-right',
  up: 'chevron-up',
  down: 'chevron-down',
  play: 'play',
  pause: 'pause',
  restart: 'reload',
  mic: 'mic',
  micOff: 'mic-off',
  listen: 'headphone',
  settings: 'settings-cog',
  sliders: 'sliders',
  library: 'library',
  book: 'book-open',
  path: 'map',
  flag: 'flag',
  keys: 'keyboard-music',
  keyboard: 'keyboard',
  star: 'star',
  lock: 'lock',
  unlock: 'unlock',
  check: 'check',
  close: 'close',
  notes: 'music',
  info: 'info-box',
  minus: 'minus',
  plus: 'plus',
  hand: 'hand',
  trophy: 'trophy',
  rotate: 'smartphone',
  phone: 'smartphone',
  wave: 'audio-waveform',
  flame: 'fire',
  clock: 'clock',
  home: 'home',
  stats: 'chart-bar-big',
  chart: 'chart-line',
  target: 'target',
  goal: 'goal',
  upload: 'upload',
  download: 'download',
  trash: 'trash',
  eye: 'eye',
  eyeOff: 'eye-off',
  calendar: 'calendar',
  bolt: 'zap',
  loop: 'repeat',
  speed: 'speed-fast',
  slow: 'speed-slow',
  sparkle: 'sparkles',
  crown: 'crown',
  heart: 'heart',
  volume: 'volume-2',
  plug: 'plug',
  usb: 'usb',
  moon: 'moon',
  smile: 'smile',
  gift: 'gift',
  party: 'party-popper',
  label: 'label',
  gamepad: 'gamepad',
  hourglass: 'hourglass',
  tournament: 'tournament',
  file: 'file',
  save: 'save',
  undo: 'undo',
  search: 'search',
  bulb: 'lightbulb',
  medal: 'membercard',
  grid: 'grid-2x2-2',
  list: 'bulletlist',
  sort: 'sort-vertical',
  filter: 'filter',
};

// ───────── własne ikony: prosty rasteryzator na siatce 24×24 ─────────
function grid() {
  return Array.from({ length: 24 }, () => Array(24).fill(0));
}
function put(g, x, y) {
  if (x >= 0 && x < 24 && y >= 0 && y < 24) g[y][x] = 1;
}
function rect(g, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) put(g, x, y);
}
function clear(g, x0, y0, x1, y1) {
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (x >= 0 && x < 24 && y >= 0 && y < 24) g[y][x] = 0;
}
/** Linia pędzlem 2×2 (x, y — lewy górny róg pędzla). */
function line(g, x0, y0, x1, y1) {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
  for (let i = 0; i <= n; i++) {
    const x = Math.round(x0 + ((x1 - x0) * i) / Math.max(1, n));
    const y = Math.round(y0 + ((y1 - y0) * i) / Math.max(1, n));
    rect(g, x, y, x + 1, y + 1);
  }
}
function fromRows(rows) {
  const g = grid();
  rows.forEach((r, y) => [...r].forEach((c, x) => c === '#' && put(g, x, y)));
  return g;
}

const CUSTOM = {
  metronome() {
    const g = grid();
    line(g, 9, 2, 3, 20); // lewy bok
    line(g, 13, 2, 19, 20); // prawy bok
    rect(g, 9, 2, 14, 3); // daszek
    rect(g, 2, 20, 21, 21); // podstawa
    rect(g, 6, 15, 17, 16); // okienko skali
    line(g, 11, 16, 17, 3); // wahadło
    rect(g, 13, 8, 16, 10); // ciężarek
    return g;
  },
  falling() {
    const g = grid();
    rect(g, 3, 2, 6, 9);
    rect(g, 10, 6, 13, 12);
    rect(g, 17, 1, 20, 7);
    rect(g, 2, 15, 21, 16);
    rect(g, 2, 15, 3, 22);
    rect(g, 20, 15, 21, 22);
    rect(g, 2, 21, 21, 22);
    rect(g, 8, 15, 9, 22);
    rect(g, 14, 15, 15, 22);
    return g;
  },
  staff() {
    const g = grid();
    for (const y of [4, 9, 14, 19]) rect(g, 1, y, 22, y);
    rect(g, 8, 13, 13, 17);
    clear(g, 8, 13, 8, 13);
    clear(g, 13, 17, 13, 17);
    rect(g, 12, 3, 13, 15);
    rect(g, 14, 3, 15, 4);
    rect(g, 16, 5, 17, 6);
    return g;
  },
  fullscreen() {
    const g = grid();
    for (const [x, y, dx, dy] of [
      [2, 2, 1, 1],
      [21, 2, -1, 1],
      [2, 21, 1, -1],
      [21, 21, -1, -1],
    ]) {
      for (let i = 0; i < 7; i++) {
        put(g, x + dx * i, y);
        put(g, x + dx * i, y + dy);
        put(g, x, y + dy * i);
        put(g, x + dx, y + dy * i);
      }
    }
    return g;
  },
  starFill() {
    return fromRows([
      '........................',
      '...........##...........',
      '...........##...........',
      '..........####..........',
      '..........####..........',
      '.........######.........',
      '.........######.........',
      '.##################.....',
      '.######################.',
      '...##################...',
      '.....##############.....',
      '......############......',
      '......############......',
      '.....##############.....',
      '.....######..######.....',
      '....######....######....',
      '....#####......#####....',
      '...####..........####...',
      '...###............###...',
      '...##..............##...',
      '........................',
      '........................',
      '........................',
      '........................',
    ]);
  },
  triUp() {
    const g = grid();
    for (let i = 0; i < 6; i++) rect(g, 12 - 1 - i, 8 + i, 12 + i, 8 + i);
    return g;
  },
  triDown() {
    const g = grid();
    for (let i = 0; i < 6; i++) rect(g, 12 - 1 - i, 15 - i, 12 + i, 15 - i);
    return g;
  },
  triLeft() {
    const g = grid();
    for (let i = 0; i < 6; i++) rect(g, 8 + i, 12 - 1 - i, 8 + i, 12 + i);
    return g;
  },
  triRight() {
    const g = grid();
    for (let i = 0; i < 6; i++) rect(g, 15 - i, 12 - 1 - i, 15 - i, 12 + i);
    return g;
  },
  pineapple() {
    return fromRows([
      '...........##...........',
      '...##......##......##...',
      '....##.....##.....##....',
      '.....##....##....##.....',
      '......##...##...##......',
      '.......##..##..##.......',
      '.......############.....',
      '......##############....',
      '.....##..........##.....',
      '....##............##....',
      '....##..#.....#...##....',
      '...##..#.#...#.#...##...',
      '...##.#...#.#...#..##...',
      '...##......#.......##...',
      '...##.....#.#......##...',
      '...##....#...#.....##...',
      '...##...#.....#....##...',
      '...##..#.#...#.#...##...',
      '....###...#.#...#.##....',
      '....##.....#......##....',
      '.....##..........##.....',
      '......############......',
      '.......##########.......',
      '........................',
    ]);
  },
  fork() {
    const g = grid();
    rect(g, 7, 2, 8, 13);
    rect(g, 15, 2, 16, 13);
    rect(g, 8, 13, 15, 14);
    rect(g, 9, 14, 14, 15);
    rect(g, 11, 15, 12, 22);
    return g;
  },
  ear() {
    return fromRows([
      '........................',
      '........######..........',
      '......###....###........',
      '.....##........##.......',
      '....##..........##......',
      '....##...####....##.....',
      '...##...##..##...##.....',
      '...##..##....##..##.....',
      '...##..##....##..##.....',
      '...##.......##...##.....',
      '...##......##....##.....',
      '...##.....##....##......',
      '...##.....##...##.......',
      '....##....######........',
      '....##....##............',
      '.....##...##............',
      '......##..##............',
      '.......####.............',
      '........##..............',
      '........................',
      '........................',
      '........................',
      '........................',
      '........................',
    ]);
  },
};

function gridToPath(g) {
  let d = '';
  for (let y = 0; y < 24; y++) {
    let x = 0;
    while (x < 24) {
      if (!g[y][x]) {
        x++;
        continue;
      }
      let w = 1;
      while (x + w < 24 && g[y][x + w]) w++;
      d += `M${x} ${y}h${w}v1h-${w}z`;
      x += w;
    }
  }
  return d;
}

const out = {};
for (const [name, file] of Object.entries(FROM_SET)) {
  const svg = readFileSync(join(SVG_DIR, `${file}.svg`), 'utf8');
  const paths = [...svg.matchAll(/<path[^>]*\sd="([^"]+)"/g)].map((m) => m[1]);
  if (!paths.length) throw new Error(`brak ścieżki w ${file}.svg`);
  out[name] = paths.join('');
}
for (const [name, draw] of Object.entries(CUSTOM)) out[name] = gridToPath(draw());

const body = Object.entries(out)
  .map(([k, d]) => `  ${k}: '${d}',`)
  .join('\n');
const ts = `// Wygenerowane przez scripts/build-icons.mjs — nie edytuj ręcznie.
// Ikony na siatce 24×24; większość z pixelarticons (MIT © Gerrit Halfmann).
export const ICON_PATHS = {
${body}
} as const;

export type IconName = keyof typeof ICON_PATHS;
`;
writeFileSync(new URL('../src/ui/pixel/iconPaths.ts', import.meta.url), ts);

const prevIdx = process.argv.indexOf('--preview');
if (prevIdx > 0) {
  const cells = Object.entries(out)
    .map(
      ([k, d]) =>
        `<div class=c><div><svg width=24 height=24 viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges"><path d="${d}"/></svg><svg width=48 height=48 viewBox="0 0 24 24" fill="currentColor" shape-rendering="crispEdges"><path d="${d}"/></svg></div><span>${k}</span></div>`,
    )
    .join('');
  writeFileSync(
    process.argv[prevIdx + 1],
    `<!doctype html><meta charset=utf-8><style>body{background:#f1e8d4;color:#2b1d14;font:11px monospace;margin:8px}.g{display:grid;grid-template-columns:repeat(10,1fr);gap:4px}.c{display:flex;flex-direction:column;align-items:center;gap:2px;border:1px dashed #2b1d1455;padding:4px}</style><div class=g>${cells}</div>`,
  );
}
console.log(`Ikony: ${Object.keys(out).length}`);

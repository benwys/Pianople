// Ikona aplikacji z jednego pikselowego rysunku: małe urządzenie z ekranem, pokrętłem i klawiszami.
// Zapisuje public/icons/icon.svg, icon-maskable.svg, PNG (wymaga rsvg-convert) i src/ui/pixel/logo.ts (logo w szynie).
// Użycie: node scripts/make-icons.mjs
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const COLORS = {
  k: '#2b1d14', // tusz
  w: '#faf5ea', // obudowa
  l: '#e6dabf', // cień obudowy, krawędzie klawiszy
  y: '#f5c02f', // ekran
  i: '#fdf8ec', // białe klawisze
  t: '#e2482b', // dioda
};
const PARTS = { t: 'led', y: 'screen' };
const BG = '#f5c02f';

const ART = [
  '.kkkkkkkkkkkkkkkkkkkkkkk.',
  'kwwwwwwwwwwwwwwwwwwwwwwwk',
  'kwkkkkkkkkkkkkwwkkkwwwwwk',
  'kwkyyyyyyyyyykwkkwkkwttwk',
  'kwkyyykkkkkkykwkkwkkwttwk',
  'kwkyyykyyyykykwkkkkkwwwwk',
  'kwkyyykyyyykykwwkkkwwwwwk',
  'kwkykkkyykkkykwwwwwwwwwwk',
  'kwkykkyyykkyykwkwkwkwkwwk',
  'kwkyyyyyyyyyykwwkwkwkwkwk',
  'kwkkkkkkkkkkkkwwwwwwwwwwk',
  'klllllllllllllllllllllllk',
  'kkkkkkkkkkkkkkkkkkkkkkkkk',
  'kiikkkikkkiikiikkkikkkiik',
  'kiikkkikkkiikiikkkikkkiik',
  'kiikkkikkkiikiikkkikkkiik',
  'kiiikiiikiiikiiikiiikiiik',
  'kiiikiiikiiikiiikiiikiiik',
  'klllklllklllklllklllklllk',
  '.kkkkkkkkkkkkkkkkkkkkkkk.',
];

const W = ART[0].length + 1; // +1: twardy cień
const H = ART.length + 1;

function runs(rows, keep, dx = 0, dy = 0) {
  let d = '';
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      if (!keep(row[x])) {
        x++;
        continue;
      }
      let n = 1;
      while (x + n < row.length && keep(row[x + n]) && row[x + n] === row[x]) n++;
      d += `M${x + dx} ${y + dy}h${n}v1h-${n}z`;
      x += n;
    }
  });
  return d;
}

const LAYERS = [
  { fill: COLORS.k, d: runs(ART.map((r) => r.replace(/[^.]/g, 'k')), (c) => c === 'k', 1, 1), part: 'shadow' },
  ...Object.entries(COLORS).map(([c, fill]) => ({ fill, d: runs(ART, (ch) => ch === c), part: PARTS[c] })),
].filter((l) => l.d);

function art(cell, ox, oy) {
  return `<g transform="translate(${ox} ${oy}) scale(${cell})" shape-rendering="crispEdges">\n${LAYERS.map((l) => `<path fill="${l.fill}" d="${l.d}"/>`).join('\n')}\n</g>`;
}

/** Ikona `size`×`size` z całkowitym rozmiarem piksela rysunku, wyśrodkowana. */
function icon(size, cell, maskable = false) {
  const ox = Math.round((size - W * cell) / 2);
  const oy = Math.round((size - H * cell) / 2);
  const bg = maskable ? `<rect width="${size}" height="${size}" fill="${BG}"/>` : `<rect width="${size}" height="${size}" rx="${Math.round(size * 0.226)}" fill="${BG}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}">\n${bg}\n${art(cell, ox, oy)}\n</svg>\n`;
}

const dir = new URL('../public/icons/', import.meta.url).pathname;
const tmp = (name) => `${dir}.${name}.svg`;
writeFileSync(dir + 'icon.svg', icon(512, 14));
// maskable: rysunek mieści się w kole bezpiecznej strefy (80 %)
writeFileSync(dir + 'icon-maskable.svg', icon(512, 12, true));
for (const [size, cell] of [
  [192, 5],
  [512, 14],
]) {
  writeFileSync(tmp(size), icon(size, cell));
  execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), '-o', `${dir}icon-${size}.png`, tmp(size)]);
  execFileSync('rm', [tmp(size)]);
}
execFileSync('rsvg-convert', ['-w', '512', '-h', '512', '-o', `${dir}icon-maskable-512.png`, `${dir}icon-maskable.svg`]);

const ts = `// Wygenerowane przez scripts/make-icons.mjs — nie edytuj ręcznie.
// Logo Pianople: urządzenie z ekranem i klawiszami (to samo co ikona aplikacji), siatka ${W}×${H}.
export const LOGO_W = ${W};
export const LOGO_H = ${H};
export const LOGO_LAYERS: { fill: string; d: string; part?: string }[] = [
${LAYERS.map((l) => `  { fill: '${l.fill}', d: '${l.d}'${l.part ? `, part: '${l.part}'` : ''} },`).join('\n')}
];
`;
writeFileSync(new URL('../src/ui/pixel/logo.ts', import.meta.url), ts);
console.log('Ikony i logo gotowe.');

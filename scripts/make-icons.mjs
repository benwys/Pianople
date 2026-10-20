// Generuje ikony PNG z public/icons/icon.svg (wymaga rsvg-convert).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('../public/icons/', import.meta.url).pathname;
const svg = readFileSync(dir + 'icon.svg', 'utf8');
for (const size of [192, 512]) {
  execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), '-o', `${dir}icon-${size}.png`, `${dir}icon.svg`]);
}
// wersja „maskable”: ikona pomniejszona do bezpiecznej strefy na pełnym tle
const maskable = svg
  .replace('<rect width="512" height="512" rx="116" fill="url(#bg)"/>', '<rect width="512" height="512" fill="url(#bg)"/><g transform="translate(51 51) scale(0.8)">')
  .replace('</svg>', '</g></svg>');
writeFileSync(dir + 'icon-maskable.svg', maskable);
execFileSync('rsvg-convert', ['-w', '512', '-h', '512', '-o', `${dir}icon-maskable-512.png`, `${dir}icon-maskable.svg`]);
console.log('Ikony gotowe.');

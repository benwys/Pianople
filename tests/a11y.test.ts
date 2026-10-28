import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ICON_PATHS } from '../src/ui/pixel/iconPaths';
import { Stars } from '../src/ui/Icons';
import { Sheet } from '../src/ui/kit/layout';
import { PAL } from '../src/ui/theme';

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

function token(name: string): string {
  const m = css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`, 'i'));
  if (!m) throw new Error(`brak tokenu --${name}`);
  return m[1].toLowerCase();
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('kontrast tokenów tekstu (1.4.3)', () => {
  const paper = token('paper');
  const paperHi = token('paper-hi');
  const paperLo = token('paper-lo');

  it('tekst informacyjny --ink-3 ma 4,5:1 na każdym papierze', () => {
    for (const bg of [paper, paperHi, paperLo]) expect(contrast(token('ink-3'), bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('ciemne wypełnienia z jasnym tekstem mają 4,5:1', () => {
    expect(contrast(paperHi, token('leaf-dk'))).toBeGreaterThanOrEqual(4.5);
    expect(contrast(paperHi, token('sea-dk'))).toBeGreaterThanOrEqual(4.5);
  });

  it('paleta canvasów zgadza się z tokenami CSS', () => {
    expect(PAL.ink3.toLowerCase()).toBe(token('ink-3'));
    expect(PAL.tomato.toLowerCase()).toBe(token('tomato'));
  });
});

describe('gwiazdki', () => {
  it('zgaszone mają kontur, zapalone pełny kształt', () => {
    const html = renderToStaticMarkup(createElement(Stars, { n: 2, max: 3 }));
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="2 z 3 gwiazdek"');
    expect(html.split(ICON_PATHS.starFill).length - 1).toBe(2);
    expect(html.split(ICON_PATHS.star).length - 1).toBe(1);
  });

  it('przycina wartości spoza zakresu', () => {
    expect(renderToStaticMarkup(createElement(Stars, { n: 7, max: 3 }))).toContain('aria-label="3 z 3 gwiazdek"');
    expect(renderToStaticMarkup(createElement(Stars, { n: -1, max: 3 }))).toContain('aria-label="0 z 3 gwiazdek"');
  });
});

describe('nazwa okna Sheet', () => {
  it('aria-labelledby wskazuje tytuł okna', () => {
    const html = renderToStaticMarkup(createElement(Sheet, { title: 'Wybór części', children: 'treść' }));
    const labelledBy = html.match(/aria-labelledby="([^"]+)"/)?.[1];
    expect(labelledBy).toBeTruthy();
    expect(html).toContain(`id="${labelledBy}"`);
    expect(html).toContain('Wybór części');
  });

  it('okno bez tytułu nie dostaje pustego aria-labelledby', () => {
    const html = renderToStaticMarkup(createElement(Sheet, { children: 'treść' }));
    expect(html).not.toContain('aria-labelledby');
  });
});

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { BarAnalysis } from '../src/engine/analysis';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';
import { BarGrid, barNumberStep, ResultsDetails, showBarNumber, weakestBars } from '../src/ui/ResultsDetails';

function bar(over: Partial<BarAnalysis> & Pick<BarAnalysis, 'bar' | 'accuracy'>): BarAnalysis {
  return { notes: 4, hits: 4, missed: 0, wrong: 0, ...over };
}

function makeSong(r: string): ReturnType<typeof parseSong>['song'] {
  const def: SongDef = {
    id: 'results-details-test',
    title: 'test',
    composer: 'x',
    level: 1,
    category: 'ćwiczenie',
    bpm: 60,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C',
    R: r,
  };
  const parsed = parseSong(def);
  expect(parsed.errors).toEqual([]);
  return parsed.song;
}

describe('siatka taktów w szczegółach', () => {
  it('komórki są przyciskami, a wybrany takt ma duży opis bez title', () => {
    const bars = [
      bar({ bar: 1, accuracy: 1 }),
      bar({ bar: 2, accuracy: 0.5, notes: 4, hits: 2, missed: 1, wrong: 1, meanErrorMs: 20 }),
      bar({ bar: 3, accuracy: 0.7, notes: 4, hits: 3, missed: 1 }),
      bar({ bar: 4, accuracy: 0.8 }),
      bar({ bar: 5, accuracy: 0.4, notes: 4, hits: 1, missed: 2, wrong: 1 }),
    ];
    const html = renderToStaticMarkup(createElement(BarGrid, { bars, selected: 2, onSelect: () => {} }));

    expect(html).toContain('class="rd-bar-detail"');
    expect(html).toContain('Takt 2');
    expect(html).toContain('>50%<');
    expect(html).toContain('2/4');
    expect(html).toContain('+20 ms');
    expect(html).toContain('pominięte');
    expect(html).toContain('pomyłki');
    expect(html).toContain('aria-pressed="true"');
    expect(html).toContain('<button');
    expect(html).not.toContain('role="img"');
    expect(html).not.toContain('title="Takt');
  });

  it('lista pokazuje trzy najsłabsze takty, bez idealnych', () => {
    const bars = [
      bar({ bar: 1, accuracy: 1 }),
      bar({ bar: 2, accuracy: 0.5 }),
      bar({ bar: 3, accuracy: 0.7 }),
      bar({ bar: 4, accuracy: 0.9 }),
      bar({ bar: 5, accuracy: 0.4 }),
      bar({ bar: 6, accuracy: 0.4 }),
    ];
    expect(weakestBars(bars).map((r) => r.bar)).toEqual([5, 6, 2]);
    expect(weakestBars(bars, 2).map((r) => r.bar)).toEqual([5, 6]);
    expect(weakestBars([bar({ bar: 1, accuracy: 1 })])).toEqual([]);

    const html = renderToStaticMarkup(createElement(BarGrid, { bars, selected: null, onSelect: () => {} }));
    const weak = html.slice(html.indexOf('rd-weak-list'), html.indexOf('</div>', html.indexOf('rd-weak-list')));
    expect([...weak.matchAll(/aria-label="Pokaż Takt (\d+)/g)].map((m) => m[1])).toEqual(['5', '6', '2']);
  });

  it('przy >48 taktach numery wracają co kilka komórek', () => {
    expect(barNumberStep(48)).toBe(1);
    expect(barNumberStep(49)).toBeGreaterThan(1);
    expect(showBarNumber(0, 49)).toBe(true);
    expect(showBarNumber(1, 49)).toBe(false);
    expect(showBarNumber(5, 49)).toBe(true);
    expect(showBarNumber(48, 49)).toBe(true);

    const bars = Array.from({ length: 49 }, (_, i) => bar({ bar: i + 1, accuracy: 1 }));
    const html = renderToStaticMarkup(createElement(BarGrid, { bars, selected: null, onSelect: () => {} }));
    const grid = html.slice(html.indexOf('class="rd-bars'), html.indexOf('</div>', html.indexOf('class="rd-bars')));
    const labels = grid.match(/<b>/g) ?? [];
    expect(labels.length).toBeGreaterThan(0);
    expect(labels.length).toBeLessThan(bars.length);
  });
});

describe('krótkie ćwiczenie', () => {
  it('pokazuje podstawowe informacje zamiast ukrywać cały pasek', () => {
    const song = makeSong('C4q D4q |');
    const engine = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    engine.start(0);
    engine.noteOn(song.notes[0].midi, 1);
    engine.noteOn(song.notes[1].midi, 2);

    const html = renderToStaticMarkup(createElement(ResultsDetails, { engine, result: engine.result() }));
    expect(html).toContain('<button type="button" class="rd-cell');
    expect(html).toContain('rd-cell');
    expect(html).not.toContain('role="img"');
    expect(html).toContain('rd-basic');
    expect(html).toContain('Krótkie ćwiczenie');
    expect(html).toContain('2/2');
    expect(html).toContain('aria-label="Takt 1: 100% · trafione 2/2');
  });
});

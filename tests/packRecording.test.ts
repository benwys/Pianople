import { describe, expect, it } from 'vitest';
import { parseChapters, slug, uniqueChapters } from '../scripts/pack/recording';

describe('rozdziały nagrania → utwory pakietu', () => {
  it('Markdown z linkami i zawiniętymi tytułami', () => {
    const md = `[0:00](https://example.com/watch?v=x)  \\- Pierwszy 

[3:49](https://example.com/watch?v=x&t=229s)  \\- Drugi utwór z długim
tytułem  

[1:02:05](https://example.com/watch?v=x&t=3725s&pp=abc)
\\- Pierwszy  
`;
    const ch = parseChapters(md, 4000);
    expect(ch).toEqual([
      { title: 'Pierwszy', start: 0, end: 229 },
      { title: 'Drugi utwór z długim tytułem', start: 229, end: 3725 },
      { title: 'Pierwszy', start: 3725, end: 4000 },
    ]);
    expect(uniqueChapters(ch).map((c) => c.title)).toEqual(['Pierwszy', 'Drugi utwór z długim tytułem']);
  });

  it('zwykłe wiersze „m:ss - Tytuł” i identyfikatory', () => {
    expect(parseChapters('0:00 - A\n1:30 – Bé\n', 100).map((c) => [c.title, c.start, c.end])).toEqual([
      ['A', 0, 90],
      ['Bé', 90, 100],
    ]);
    expect(slug("Journey's End — Łąka")).toBe('journeys-end-laka');
  });
});

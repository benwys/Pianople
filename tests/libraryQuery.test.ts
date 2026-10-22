import { describe, expect, it } from 'vitest';
import { composerKey, composerLabel, facetCounts, filterAndSort, fold, makeEntry, NO_FILTERS, pageRange, songRecords, statusOf } from '../src/data/libraryQuery';
import { difficultyOf, SONGS } from '../src/data/songs';
import { buildSong } from '../src/music/song';
import type { Progress } from '../src/store/progress';

const entries = SONGS.map((d) => makeEntry(buildSong(d), false, difficultyOf(d.id)));
const titles = (list: typeof entries) => list.map((e) => e.song.title);

describe('wyszukiwanie w bibliotece', () => {
  it('ignoruje wielkość liter i polskie znaki', () => {
    expect(fold('Płyń, ŁÓDKO')).toBe('plyn, lodko');
    expect(titles(filterAndSort(entries, { ...NO_FILTERS, query: 'PLYN lodko' }, 'title'))).toEqual(['Płyń, łódko']);
  });

  it('dopasowuje początki słów, nie środek', () => {
    // „lodz” nie może trafiać w „młodzieży” z opisu Albumu dla młodzieży
    expect(filterAndSort(entries, { ...NO_FILTERS, query: 'lodz' }, 'title')).toEqual([]);
    expect(filterAndSort(entries, { ...NO_FILTERS, query: 'mlodz' }, 'title').length).toBeGreaterThan(0);
  });

  it('szuka też po kompozytorze, tytule oryginalnym i tonacji', () => {
    const found = filterAndSort(entries, { ...NO_FILTERS, query: 'beethoven' }, 'title');
    expect(found.length).toBeGreaterThan(0);
    expect(found.every((e) => e.song.composer.includes('Beethoven'))).toBe(true);
    expect(filterAndSort(entries, { ...NO_FILTERS, query: 'hot cross' }, 'title').map((e) => e.song.id)).toEqual(['gorace-buleczki']);
    expect(filterAndSort(entries, { ...NO_FILTERS, query: 'g-dur' }, 'title').every((e) => e.song.keyName === 'G-dur')).toBe(true);
  });
});

describe('sortowanie i filtry', () => {
  it('kompozytor: po nazwisku, melodie ludowe i kolędy na końcu', () => {
    expect(composerKey('Ludwig van Beethoven')).toBe('beethoven ludwig van');
    expect(composerLabel('James Lord Pierpont (1857)')).toBe('Pierpont');
    expect(composerLabel('Kolęda polska')).toBe('Tradycyjne');
    const sorted = filterAndSort(entries, NO_FILTERS, 'composer');
    const firstAnon = sorted.findIndex((e) => composerKey(e.song.composer).startsWith('~'));
    expect(firstAnon).toBeGreaterThan(0);
    expect(sorted.slice(firstAnon).every((e) => composerKey(e.song.composer).startsWith('~'))).toBe(true);
  });

  it('trudność rośnie, tytuły są po polsku alfabetycznie', () => {
    const byDiff = filterAndSort(entries, NO_FILTERS, 'difficulty');
    for (let i = 1; i < byDiff.length; i++) expect(byDiff[i].difficulty).toBeGreaterThanOrEqual(byDiff[i - 1].difficulty);
    const byTitle = titles(filterAndSort(entries, NO_FILTERS, 'title'));
    expect(byTitle).toEqual([...byTitle].sort((a, b) => a.localeCompare(b, 'pl', { sensitivity: 'base', numeric: true })));
  });

  it('postęp łączy warianty rąk i liczy fasety bez własnego filtra', () => {
    const p = { songs: { 'gorace-buleczki|R': { stars: 2, best: 0.8, plays: 3, last: 10 }, 'gorace-buleczki|RL': { stars: 3, best: 0.95, plays: 1, last: 20 } } } as unknown as Progress;
    const rec = songRecords(p);
    expect(rec.get('gorace-buleczki')).toEqual({ stars: 3, plays: 4, last: 20 });
    const withRec = SONGS.map((d) => makeEntry(buildSong(d), false, difficultyOf(d.id), rec.get(d.id)));
    expect(statusOf(withRec.find((e) => e.song.id === 'gorace-buleczki')!)).toBe('mastered');
    const counts = facetCounts(withRec, { ...NO_FILTERS, status: 'mastered' }, 'status');
    expect(counts.get('mastered')).toBe(1);
    expect(counts.get('new')).toBe(SONGS.length - 1);
    expect(filterAndSort(withRec, NO_FILTERS, 'recent')[0].song.id).toBe('gorace-buleczki');
  });

  it('podpis strony pokazuje zakres', () => {
    const byTitle = filterAndSort(entries, NO_FILTERS, 'title');
    expect(pageRange(byTitle.slice(0, 3), 'title')).toMatch(/^[0-9A-ZĄĆĘŁŃÓŚŹŻ]( – [0-9A-ZĄĆĘŁŃÓŚŹŻ])?$/);
    expect(pageRange(byTitle, 'recent')).toBe('');
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { RELEASES, compareVersions, releasesSince } from '../src/data/changelog';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };

describe('Co nowego', () => {
  it('pierwsze wydanie ma wersję z package.json', () => {
    expect(RELEASES[0].version).toBe(pkg.version);
    expect(RELEASES[0].date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(RELEASES[0].items).toHaveLength(6);
  });

  it('porównuje wersje po liczbach', () => {
    expect(compareVersions('0.2.0', '0.1.0')).toBe(1);
    expect(compareVersions('0.1.0', '0.2.0')).toBe(-1);
    expect(compareVersions('0.2.0', '0.2.0')).toBe(0);
    expect(compareVersions('0.10.0', '0.9.0')).toBe(1);
    expect(compareVersions('1.0', '1.0.0')).toBe(0);
  });

  it('zwraca wydania nowsze niż widziane', () => {
    expect(releasesSince()).toEqual([RELEASES[0]]);
    expect(releasesSince('0.1.0')).toEqual(RELEASES.filter((r) => r.version !== '0.1.0'));
    expect(releasesSince('0.2.0')).toEqual([RELEASES[0]]);
    expect(releasesSince(RELEASES[0].version)).toEqual([]);
    expect(releasesSince('99.0.0')).toEqual([]);
  });
});

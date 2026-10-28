import { describe, expect, it } from 'vitest';
import { appStorageBytes, rescueStorageBytes } from '../src/store/storage';

function storageOf(entries: Record<string, string>) {
  const keys = Object.keys(entries);
  return {
    length: keys.length,
    key: (index: number) => keys[index] ?? null,
    getItem: (key: string) => entries[key] ?? null,
  };
}

describe('rozmiar pamięci', () => {
  it('liczy aktywne dane bez kopii ratunkowych i osobno same kopie', () => {
    const dataKey = 'pianople.progress.v1';
    const rescueKey = `${dataKey}.rescue`;
    const storage = storageOf({ [dataKey]: '{"a":1}', [rescueKey]: 'stary', 'inna.aplikacja': 'x' });

    expect(appStorageBytes(storage)).toBe((dataKey.length + 7) * 2);
    expect(rescueStorageBytes(storage)).toBe((rescueKey.length + 5) * 2);
  });

  it('brak pamięci daje zero', () => {
    expect(appStorageBytes(null)).toBe(0);
    expect(rescueStorageBytes(null)).toBe(0);
  });
});

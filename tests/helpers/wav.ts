/// <reference types="node" />
import { readFileSync } from 'node:fs';

/** Plik WAV PCM 16 bit mono → próbki float. */
export function loadWav(url: URL): { sr: number; data: Float32Array } {
  const b = readFileSync(url);
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  let p = 12;
  let sr = 0;
  while (p + 8 <= b.length) {
    const id = b.toString('ascii', p, p + 4);
    const size = v.getUint32(p + 4, true);
    if (id === 'fmt ') sr = v.getUint32(p + 12, true);
    if (id === 'data') {
      const n = Math.floor(size / 2);
      const data = new Float32Array(n);
      for (let i = 0; i < n; i++) data[i] = v.getInt16(p + 8 + i * 2, true) / 32768;
      return { sr, data };
    }
    p += 8 + size + (size & 1);
  }
  throw new Error('Brak danych w pliku WAV.');
}

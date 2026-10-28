/**
 * Część długiego nagrania bez dekodowania całości. `decodeAudioData` dekoduje cały plik naraz (60 min stereo to ok.
 * 1,3 GB), więc z MP3 i WAV czytamy tylko bajty wybranego zakresu. MP3 to niezależne ramki — dekoder zaczyna od
 * pierwszej pełnej ramki wycinka, a początek jest przybliżony (zmienna przepływność). WAV dostaje nagłówek z długością
 * wycinka. MP4, M4A, OGG i FLAC potrzebują do dekodowania indeksu albo nagłówka z całego pliku — wycinek byłby nieczytelny.
 */

export type SliceKind = 'mp3' | 'wav';

export function sliceKind(file: Pick<File, 'name' | 'type'>): SliceKind | null {
  if (/\.mp3$/i.test(file.name) || file.type === 'audio/mpeg') return 'mp3';
  if (/\.wav$/i.test(file.name) || /^audio\/(x-)?wav/.test(file.type)) return 'wav';
  return null;
}

const ascii = (v: DataView, at: number) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));

/** Bajty nagrania od `from` przez `length` sekund (`duration` — długość całości, potrzebna dla MP3). */
export async function readSlice(file: Blob, kind: SliceKind, from: number, length: number, duration: number): Promise<ArrayBuffer> {
  if (kind === 'mp3') {
    const start = Math.max(0, Math.floor((from / duration) * file.size));
    const end = Math.min(file.size, Math.ceil(((from + length) / duration) * file.size));
    return file.slice(start, end).arrayBuffer();
  }
  // WAV: kawałki RIFF do „data”; „fmt ” kopiujemy bez zmian
  const head = new DataView(await file.slice(0, Math.min(file.size, 1 << 16)).arrayBuffer());
  if (head.byteLength < 12 || ascii(head, 0) !== 'RIFF' || ascii(head, 8) !== 'WAVE') throw new Error('To nie jest plik WAV.');
  let fmt: Uint8Array | null = null;
  let at = 12;
  while (at + 8 <= head.byteLength) {
    const id = ascii(head, at);
    const size = head.getUint32(at + 4, true);
    if (id === 'fmt ' && at + 8 + size <= head.byteLength) fmt = new Uint8Array(head.buffer.slice(at, at + 8 + size));
    if (id === 'data') {
      if (!fmt) break;
      const f = new DataView(fmt.buffer);
      const byteRate = f.getUint32(16, true);
      const block = f.getUint16(20, true);
      const dataStart = at + 8;
      const dataEnd = Math.min(file.size, dataStart + size);
      const start = Math.min(dataEnd, dataStart + Math.floor((from * byteRate) / block) * block);
      const bytes = Math.min(dataEnd - start, Math.floor((length * byteRate) / block) * block);
      const out = new Uint8Array(12 + fmt.length + 8 + bytes);
      const v = new DataView(out.buffer);
      out.set([0x52, 0x49, 0x46, 0x46], 0);
      v.setUint32(4, out.length - 8, true);
      out.set([0x57, 0x41, 0x56, 0x45], 8);
      out.set(fmt, 12);
      out.set([0x64, 0x61, 0x74, 0x61], 12 + fmt.length);
      v.setUint32(16 + fmt.length, bytes, true);
      out.set(new Uint8Array(await file.slice(start, start + bytes).arrayBuffer()), 20 + fmt.length);
      return out.buffer;
    }
    at += 8 + size + (size % 2);
  }
  throw new Error('Nie udało się odczytać nagłówka pliku WAV.');
}

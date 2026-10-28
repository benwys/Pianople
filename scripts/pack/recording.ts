import type { TranscribedNote } from '../../src/audio/transcribe/notes';
import { notesToParsedMidi } from '../../src/audio/transcribe/rhythm';
import { midiToSongDef } from '../../src/music/midiToSong';
import type { SongDef } from '../../src/music/types';

/** Utwory z długiego nagrania → prywatny pakiet (docs/pakiety.md). Czyste funkcje; uruchamia je recording.pack.ts. */

export interface Chapter {
  title: string;
  /** Sekundy od początku nagrania. */
  start: number;
  end: number;
}

const TIME = /((?:\d+:)?\d{1,2}:\d{2})/;

function seconds(stamp: string): number {
  return stamp.split(':').reduce((acc, part) => acc * 60 + Number(part), 0);
}

/**
 * Rozdziały z opisu nagrania: „0:00 - Tytuł” w kolejnych wierszach albo w Markdownie z linkami
 * (`[3:49](https://…&t=229s) \- Tytuł`, tytuł może się zawijać na następny wiersz). Koniec rozdziału = początek
 * następnego, ostatni kończy się z nagraniem.
 */
export function parseChapters(text: string, duration: number): Chapter[] {
  const plain = text
    .replace(/\]\([^)]*\)/g, ']')
    .replace(/[[\]\\]/g, '')
    .replace(/\s+/g, ' ');
  const parts = plain.split(new RegExp(`${TIME.source}\\s*[-–—]\\s*`));
  const out: Chapter[] = [];
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const title = parts[i + 1].trim();
    if (title) out.push({ title, start: seconds(parts[i]), end: duration });
  }
  out.sort((a, b) => a.start - b.start);
  for (let i = 0; i + 1 < out.length; i++) out[i].end = out[i + 1].start;
  return out.filter((c) => c.end > c.start);
}

/** Pierwsze wystąpienie każdego tytułu — nagrania „pętla 1 h” powtarzają te same utwory. */
export function uniqueChapters(chapters: Chapter[]): Chapter[] {
  const seen = new Set<string>();
  return chapters.filter((c) => {
    const key = c.title.toLowerCase();
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function slug(title: string): string {
  return title
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Nuty rozdziału → SongDef tak jak w oknie importu nagrania (ręce R/L, siatka „auto”, zapis do zagrania). */
export function songFromNotes(notes: TranscribedNote[], meta: { id: string; title: string; composer: string; description: string }) {
  const { midi, grid } = notesToParsedMidi(notes);
  const r = midiToSongDef(midi, { trackIndices: [0, 1], handByTrack: { 0: 'R', 1: 'L' }, grid: 'auto', title: meta.title, id: meta.id, recording: true });
  const def: SongDef = { ...r.def, composer: meta.composer, description: meta.description };
  return { def, warnings: [...r.warnings, ...r.truncations], beats: grid.beats.length };
}

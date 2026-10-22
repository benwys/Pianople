import type { MidiNote, ParsedMidi } from './midifile';
import { defaultSpelling, spelledOctave } from './theory';
import type { Hand, Level, SongDef } from './types';

export type HandMode = 'R' | 'L' | 'auto';
export type QuantGrid = 'auto' | 8 | 16 | '8t';
export type ResolvedGrid = 8 | 16 | '8t';

export interface MidiToSongOptions {
  /** Indeksy ścieżek do importu; domyślnie wszystkie. */
  trackIndices?: number[];
  /** Ręka dla każdej ścieżki; domyślnie „auto” (podział wg splitMidi). */
  handByTrack?: Record<number, HandMode>;
  /** Granica podziału rąk w trybie „auto” (domyślnie 60 = C4). */
  splitMidi?: number;
  /** Siatka kwantyzacji; „auto” wybiera najdokładniejszą, preferując grubszą. */
  grid?: QuantGrid;
  title?: string;
  fileName?: string;
  /** Identyfikator nowego utworu; domyślnie unikalny `user-…`. */
  id?: string;
}

export interface MidiConversionResult {
  def: SongDef;
  warnings: string[];
  /** Ostrzeżenia o ucięciu nut (limit na rękę) — pokazywane zawsze, poza listą pozostałych ostrzeżeń. */
  truncations: string[];
  grid: ResolvedGrid;
  /** Długość jednej kroku siatki w ćwierćnutach. */
  gridStep: number;
}

interface QNote {
  midi: number;
  velocity: number;
  channel: number;
  track: number;
  hand: Hand;
  startStep: number;
  endStep: number;
}

interface NoteGroup {
  startStep: number;
  endStep: number;
  notes: QNote[];
}

interface Segment {
  startStep: number;
  endStep: number;
  notes: QNote[];
}

interface DurationToken {
  sym: string;
  value: number;
}

const EPS = 1e-6;
const MIN_MIDI = 24;
const MAX_MIDI = 96;
const MAX_NOTES_PER_HAND = 800;
const GRID_STEPS: Record<ResolvedGrid, number> = { 8: 0.5, 16: 0.25, '8t': 1 / 3 };
// Najkrótsza długość dostępna w danej siatce — potrzebna, by odrzucić siatkę, która nie wypełni taktu.
const GRID_MIN_DURATION: Record<ResolvedGrid, number> = { 8: 0.25, 16: 0.25, '8t': 1 / 6 };
const GRID_LABELS: Record<ResolvedGrid, string> = { 8: '1/8', 16: '1/16', '8t': '1/8T' };
// Kolejność od najgrubszej siatki — przy równym błędzie wygrywa grubsza.
const GRID_ORDER: ResolvedGrid[] = [8, '8t', 16];

const DURATIONS: Record<ResolvedGrid, DurationToken[]> = {
  8: [
    { sym: 'w', value: 4 },
    { sym: 'h.', value: 3 },
    { sym: 'h', value: 2 },
    { sym: 'q.', value: 1.5 },
    { sym: 'q', value: 1 },
    { sym: 'e', value: 0.5 },
    { sym: 's', value: 0.25 },
  ],
  16: [
    { sym: 'w', value: 4 },
    { sym: 'h.', value: 3 },
    { sym: 'h', value: 2 },
    { sym: 'q.', value: 1.5 },
    { sym: 'q', value: 1 },
    { sym: 'e.', value: 0.75 },
    { sym: 'e', value: 0.5 },
    { sym: 's', value: 0.25 },
  ],
  '8t': [
    { sym: 'w', value: 4 },
    { sym: 'h.', value: 3 },
    { sym: 'h', value: 2 },
    { sym: 'q.', value: 1.5 },
    { sym: 'h3', value: 4 / 3 },
    { sym: 'q', value: 1 },
    { sym: 'q3', value: 2 / 3 },
    { sym: 'e', value: 0.5 },
    { sym: 'e3', value: 1 / 3 },
    { sym: 's3', value: 1 / 6 },
  ],
};

const MAJOR_KEYS = ['Ces-dur', 'Ges-dur', 'Des-dur', 'As-dur', 'Es-dur', 'B-dur', 'F-dur', 'C-dur', 'G-dur', 'D-dur', 'A-dur', 'E-dur', 'H-dur', 'Fis-dur', 'Cis-dur'];
const MINOR_KEYS = ['as-moll', 'es-moll', 'b-moll', 'f-moll', 'c-moll', 'g-moll', 'd-moll', 'a-moll', 'e-moll', 'h-moll', 'fis-moll', 'cis-moll', 'gis-moll', 'dis-moll', 'ais-moll'];
const LETTERS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function keyNameOf(keySig: number, minor: boolean): string {
  return (minor ? MINOR_KEYS : MAJOR_KEYS)[clamp(keySig, -7, 7) + 7];
}

function pitchToken(midi: number, preferFlats: boolean): string {
  const s = defaultSpelling(midi, preferFlats);
  const acc = s.acc === 1 ? '#' : s.acc === -1 ? 'b' : s.acc === 2 ? '##' : s.acc === -2 ? 'bb' : '';
  return `${LETTERS[s.letter]}${acc}${spelledOctave(midi, s)}`;
}

function baseName(fileName: string): string {
  const name = fileName.split(/[\\/]/).pop() ?? fileName;
  return name.replace(/\.(mid|midi)$/i, '').trim();
}

function importDate(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

function fitsBar(grid: ResolvedGrid, barLength: number): boolean {
  const bars = barLength / GRID_MIN_DURATION[grid];
  return Math.abs(bars - Math.round(bars)) < 1e-6;
}

function chooseGrid(notes: MidiNote[], ppq: number, requested: QuantGrid, barLength: number): ResolvedGrid {
  if (requested !== 'auto') return requested;
  let best: ResolvedGrid | null = null;
  let bestError = Infinity;
  for (const grid of GRID_ORDER) {
    if (!fitsBar(grid, barLength)) continue;
    const step = GRID_STEPS[grid];
    let error = 0;
    for (const n of notes) {
      const beats = n.start / ppq;
      error += Math.abs(Math.round(beats / step) * step - beats);
    }
    if (error < bestError - 1e-9) {
      best = grid;
      bestError = error;
    }
  }
  return best ?? 16;
}

function splitDuration(beats: number, grid: ResolvedGrid): DurationToken[] {
  const out: DurationToken[] = [];
  let left = beats;
  let guard = 0;
  while (left > EPS && guard++ < 64) {
    const token = DURATIONS[grid].find((d) => d.value <= left + EPS);
    if (!token) throw new Error('Nie udało się zapisać rytmu w wybranej siatce kwantyzacji.');
    out.push(token);
    left -= token.value;
  }
  if (left > EPS) throw new Error('Nie udało się zapisać rytmu w wybranej siatce kwantyzacji.');
  return out;
}

/** Usuwa nakładające się wystąpienia tego samego dźwięku (także między rękami). */
function trimSamePitch(notes: QNote[]): QNote[] {
  const byMidi = new Map<number, QNote[]>();
  for (const n of notes) {
    const list = byMidi.get(n.midi) ?? [];
    list.push(n);
    byMidi.set(n.midi, list);
  }
  const out: QNote[] = [];
  for (const list of byMidi.values()) {
    list.sort((a, b) => a.startStep - b.startStep || b.endStep - a.endStep);
    const kept: QNote[] = [];
    for (const n of list) {
      const prev = kept[kept.length - 1];
      if (prev && prev.startStep === n.startStep) {
        // Ten sam dźwięk w tym samym momencie — zostaw dłuższe brzmienie.
        if (n.endStep > prev.endStep) prev.endStep = n.endStep;
        continue;
      }
      if (prev && prev.endStep > n.startStep) prev.endStep = n.startStep;
      kept.push(n);
    }
    out.push(...kept);
  }
  return out.sort((a, b) => a.startStep - b.startStep || a.midi - b.midi || a.hand.localeCompare(b.hand));
}

function makeGroups(notes: QNote[]): NoteGroup[] {
  const byStart = new Map<number, QNote[]>();
  for (const n of notes) {
    const list = byStart.get(n.startStep) ?? [];
    list.push(n);
    byStart.set(n.startStep, list);
  }
  return [...byStart.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([startStep, list]) => {
      list.sort((a, b) => a.midi - b.midi);
      return { startStep, endStep: Math.max(...list.map((n) => n.endStep)), notes: list };
    });
}

/** Dzieli nuty ręki na najwyżej dwa głosy; przy większym nakładaniu skraca wcześniejszą nutę. */
function allocateVoices(groups: NoteGroup[]): NoteGroup[][] {
  const voices: { groups: NoteGroup[]; endStep: number }[] = [];
  for (const group of groups) {
    let index = voices.findIndex((v) => v.endStep <= group.startStep);
    if (index < 0 && voices.length < 2) {
      voices.push({ groups: [], endStep: 0 });
      index = voices.length - 1;
    }
    if (index < 0) {
      index = voices[0].endStep <= voices[1].endStep ? 0 : 1;
      const voice = voices[index];
      const last = voice.groups[voice.groups.length - 1];
      if (last) {
        for (const n of last.notes) if (n.endStep > group.startStep) n.endStep = group.startStep;
        last.notes = last.notes.filter((n) => n.endStep > n.startStep);
        if (last.notes.length) {
          last.endStep = Math.max(...last.notes.map((n) => n.endStep));
        } else {
          voice.groups.pop();
          const previous = voice.groups[voice.groups.length - 1];
          voice.endStep = previous ? previous.endStep : 0;
        }
      }
    }
    voices[index].groups.push(group);
    voices[index].endStep = group.endStep;
  }
  return voices.map((v) => v.groups);
}

function makeSegments(groups: NoteGroup[], totalEndStep: number): Segment[] {
  const out: Segment[] = [];
  let cursor = 0;
  for (const group of groups) {
    if (group.startStep > cursor) {
      out.push({ startStep: cursor, endStep: group.startStep, notes: [] });
      cursor = group.startStep;
    }
    const ends = [...new Set(group.notes.map((n) => n.endStep))].sort((a, b) => a - b);
    for (const endStep of ends) {
      if (endStep > cursor) {
        out.push({ startStep: cursor, endStep, notes: group.notes.filter((n) => n.endStep >= endStep) });
        cursor = endStep;
      }
    }
  }
  if (totalEndStep > cursor) out.push({ startStep: cursor, endStep: totalEndStep, notes: [] });
  return out;
}

function renderVoice(
  segments: Segment[],
  totalEndStep: number,
  step: number,
  barLength: number,
  grid: ResolvedGrid,
  preferFlats: boolean,
): string {
  const totalBeats = totalEndStep * step;
  const bars = Math.ceil(totalBeats / barLength - EPS);
  if (bars <= 0) return '';
  const barStrings: string[] = [];

  for (let b = 0; b < bars; b++) {
    const barStart = b * barLength;
    const barEnd = Math.min(barStart + barLength, totalBeats);
    const tokens: string[] = [];

    for (const segment of segments) {
      const start = Math.max(segment.startStep * step, barStart);
      const end = Math.min(segment.endStep * step, barEnd);
      if (end <= start + EPS) continue;
      const durations = splitDuration(end - start, grid);

      if (segment.notes.length === 0) {
        for (const d of durations) tokens.push(`r${d.sym}`);
        continue;
      }

      const pitches = [...new Set(segment.notes.map((n) => n.midi))].sort((a, b) => a - b).map((m) => pitchToken(m, preferFlats));
      const head = pitches.length === 1 ? pitches[0] : `[${pitches.join(' ')}]`;
      let at = start;
      durations.forEach((d, i) => {
        const tokenEnd = at + d.value;
        const continues = segment.notes.some((n) => n.endStep * step > tokenEnd + EPS);
        const tie = i < durations.length - 1 || continues;
        tokens.push(`${head}${d.sym}${tie ? '~' : ''}`);
        at = tokenEnd;
      });
    }

    barStrings.push(tokens.join(' '));
  }

  return barStrings.join(' | ') + ' |';
}

/**
 * Heurystyka poziomu 1–5: gęstość nut, obecność obu rąk, akordy i rozpiętość.
 * Progi gęstości: <1 nuty/s = 1, <2 = 2, <3,2 = 3, <4,5 = 4, dalej 5.
 */
function estimateLevel(nps: number, bothHands: boolean, maxChord: number, span: number): Level {
  let level: number = nps < 1 ? 1 : nps < 2 ? 2 : nps < 3.2 ? 3 : nps < 4.5 ? 4 : 5;
  if (bothHands && level < 3) level++;
  if (maxChord >= 3 && level < 4) level++;
  if (span > 30 && level < 5) level++;
  return clamp(level, 1, 5) as Level;
}

/**
 * Kwantyzuje wybrane ścieżki i zamienia je na zapis nutowy aplikacji.
 * Zwraca gotowy SongDef (z nowym id) oraz ostrzeżenia do pokazania użytkownikowi.
 */
export function midiToSongDef(parsed: ParsedMidi, options: MidiToSongOptions = {}): MidiConversionResult {
  const warnings: string[] = [];
  const truncations: string[] = [];
  const requested = options.grid ?? 'auto';
  const selected = (options.trackIndices ?? parsed.tracks.map((_, i) => i)).filter((i) => i >= 0 && i < parsed.tracks.length);
  const trackIndices = [...new Set(selected)].sort((a, b) => a - b);
  const selectedNotes = trackIndices.flatMap((i) => parsed.tracks[i].notes);
  const timeSig: [number, number] = parsed.timeSig[0] > 0 && parsed.timeSig[1] > 0 ? [parsed.timeSig[0], parsed.timeSig[1]] : [4, 4];
  const barLength = (timeSig[0] * 4) / timeSig[1];
  const grid = chooseGrid(selectedNotes, parsed.ppq, requested, barLength);
  if (!fitsBar(grid, barLength)) {
    throw new Error(`Siatka ${GRID_LABELS[grid]} nie pasuje do metrum ${timeSig.join('/')} — wybierz inną siatkę kwantyzacji.`);
  }
  const step = GRID_STEPS[grid];
  const splitMidi = options.splitMidi ?? 60;

  let outOfRange = 0;
  let notes: QNote[] = [];
  for (const trackIndex of trackIndices) {
    const mode = options.handByTrack?.[trackIndex] ?? 'auto';
    for (const note of parsed.tracks[trackIndex].notes) {
      if (note.midi < MIN_MIDI || note.midi > MAX_MIDI) {
        outOfRange++;
        continue;
      }
      const startStep = Math.round(note.start / parsed.ppq / step);
      const endStep = Math.max(startStep + 1, Math.round(note.end / parsed.ppq / step));
      notes.push({
        midi: note.midi,
        velocity: note.velocity,
        channel: note.channel,
        track: trackIndex,
        hand: mode === 'auto' ? (note.midi >= splitMidi ? 'R' : 'L') : mode,
        startStep,
        endStep,
      });
    }
  }
  if (outOfRange > 0) warnings.push(`Pominięto ${outOfRange} nut poza zakresem klawiatury (${MIN_MIDI}–${MAX_MIDI}).`);

  notes = trimSamePitch(notes);

  for (const hand of ['R', 'L'] as Hand[]) {
    const handNotes = notes.filter((n) => n.hand === hand).sort((a, b) => a.startStep - b.startStep || a.midi - b.midi);
    if (handNotes.length > MAX_NOTES_PER_HAND) {
      const keep = new Set(handNotes.slice(0, MAX_NOTES_PER_HAND));
      const dropped = handNotes.length - MAX_NOTES_PER_HAND;
      truncations.push(`${hand === 'R' ? 'Prawa' : 'Lewa'} ręka: limit ${MAX_NOTES_PER_HAND} nut — pominięto ${dropped}.`);
      notes = notes.filter((n) => n.hand !== hand || keep.has(n));
    }
  }
  notes.sort((a, b) => a.startStep - b.startStep || a.midi - b.midi || a.hand.localeCompare(b.hand));

  const totalEndStep = Math.max(0, ...notes.map((n) => n.endStep));
  const bpm = Math.round(clamp(parsed.bpm > 0 ? parsed.bpm : 120, 20, 300));
  const keySig = Math.round(clamp(parsed.keySig, -7, 7));
  const keyName = keyNameOf(keySig, parsed.minor);
  const preferFlats = keySig < 0;

  const groupsByHand: Record<Hand, NoteGroup[]> = {
    R: makeGroups(notes.filter((n) => n.hand === 'R')),
    L: makeGroups(notes.filter((n) => n.hand === 'L')),
  };
  const voicesByHand: Record<Hand, string[]> = {
    R: allocateVoices(groupsByHand.R).map((groups) => renderVoice(makeSegments(groups, totalEndStep), totalEndStep, step, barLength, grid, preferFlats)),
    L: allocateVoices(groupsByHand.L).map((groups) => renderVoice(makeSegments(groups, totalEndStep), totalEndStep, step, barLength, grid, preferFlats)),
  };

  let maxChord = 0;
  for (const hand of ['R', 'L'] as Hand[]) for (const group of groupsByHand[hand]) maxChord = Math.max(maxChord, group.notes.length);
  const seconds = totalEndStep > 0 ? (totalEndStep * step * 60) / bpm : 0;
  const nps = seconds > 0 ? notes.length / seconds : 0;
  const span = notes.length ? Math.max(...notes.map((n) => n.midi)) - Math.min(...notes.map((n) => n.midi)) : 0;
  const level = estimateLevel(nps, voicesByHand.R.length > 0 && voicesByHand.L.length > 0, maxChord, span);

  if (notes.length === 0) warnings.push('Wybrane ścieżki nie zawierają nut.');
  if (parsed.tempos.length > 1) warnings.push(`Plik zawiera zmiany tempa — użyto tempa początkowego (${bpm} BPM).`);
  if (parsed.timeSigs.length > 1) warnings.push(`Plik zmienia metrum — użyto pierwszego (${timeSig.join('/')}).`);

  const fileName = options.fileName?.trim() ?? '';
  const sourceName = fileName.split(/[\\/]/).pop() ?? '';
  const defaultTitle = sourceName ? baseName(sourceName) : 'Utwór MIDI';
  const def: SongDef = {
    id: options.id ?? `user-${Date.now().toString(36)}`,
    title: options.title?.trim() || defaultTitle,
    composer: 'Import MIDI',
    level,
    category: 'własne',
    bpm,
    timeSig,
    keySig,
    keyName,
    description: `Zaimportowano z pliku ${sourceName ? `„${sourceName}”` : 'MIDI'} (${importDate()}).`,
  };
  if (voicesByHand.R.length === 1) def.R = voicesByHand.R[0];
  else if (voicesByHand.R.length > 1) def.R = voicesByHand.R;
  if (voicesByHand.L.length === 1) def.L = voicesByHand.L[0];
  else if (voicesByHand.L.length > 1) def.L = voicesByHand.L;

  return { def, warnings, truncations, grid, gridStep: step };
}

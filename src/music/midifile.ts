/** Parser Standard MIDI File (SMF) — tylko to, co potrzebne do importu nut do aplikacji. */

export interface MidiNote {
  midi: number;
  /** Początek i koniec w tickach pliku MIDI. */
  start: number;
  end: number;
  velocity: number;
  /** Kanał MIDI 0–15 (kanał 10 w numeracji użytkownika to tutaj 9). */
  channel: number;
}

export interface MidiTrack {
  name: string;
  notes: MidiNote[];
  /** Pedał prawy (CC 64): zmiany stanu w tickach, rosnąco; brak — ścieżka go nie używa. */
  pedal?: { tick: number; down: boolean }[];
}

export interface TempoEvent {
  tick: number;
  bpm: number;
  usPerQuarter: number;
}

export interface TimeSignatureEvent {
  tick: number;
  numerator: number;
  denominator: number;
}

export interface KeySignatureEvent {
  tick: number;
  /** -7…+7; dodatnie = krzyżyki. */
  sf: number;
  minor: boolean;
}

export interface ParsedMidi {
  format: 0 | 1;
  /** Ticków na ćwierćnutę. */
  ppq: number;
  tracks: MidiTrack[];
  /** Mapa tempa; pierwszy wpis zawsze zaczyna się w ticku 0 (domyślnie 120 BPM). */
  tempos: TempoEvent[];
  /** Mapa metrum; pierwszy wpis zawsze zaczyna się w ticku 0 (domyślnie 4/4). */
  timeSigs: TimeSignatureEvent[];
  /** Mapa tonacji; pierwszy wpis zawsze zaczyna się w ticku 0 (domyślnie C-dur). */
  keySigs: KeySignatureEvent[];
  /** Tempo początku utworu (ćwierćnuty na minutę). */
  bpm: number;
  /** Metrum początku utworu. */
  timeSig: [number, number];
  /** Tonacja początku utworu (-7…+7). */
  keySig: number;
  /** Czy tonacja początku utworu jest molowa. */
  minor: boolean;
}

export interface ParseMidiOptions {
  /** Domyślnie kanał 10 (perkusja) jest pomijany. */
  includeDrums?: boolean;
}

const DEFAULT_TEMPO_US = 500000;
const TRUNCATED = 'Plik MIDI jest uszkodzony: nieoczekiwany koniec danych.';

function readAscii(view: DataView, pos: number, len: number): string {
  let out = '';
  for (let i = 0; i < len; i++) out += String.fromCharCode(view.getUint8(pos + i));
  return out;
}

function readVarLen(view: DataView, pos: number, end: number): { value: number; next: number } {
  let value = 0;
  let p = pos;
  for (let i = 0; i < 4; i++) {
    if (p >= end) throw new Error(TRUNCATED);
    const b = view.getUint8(p++);
    value = (value << 7) | (b & 0x7f);
    if ((b & 0x80) === 0) return { value, next: p };
  }
  throw new Error('Plik MIDI jest uszkodzony: zbyt długi czas delta (VLQ).');
}

function decodeText(view: DataView, pos: number, len: number): string {
  const raw = new Uint8Array(len);
  for (let i = 0; i < len; i++) raw[i] = view.getUint8(pos + i);
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: false }).decode(raw);
    if (!utf8.includes('\uFFFD')) return utf8;
  } catch {
    /* brak TextDecoder — spróbujemy ręcznie */
  }
  try {
    return new TextDecoder('windows-1250').decode(raw);
  } catch {
    let latin = '';
    for (const b of raw) latin += String.fromCharCode(b);
    return latin;
  }
}

function signedByte(value: number): number {
  return value > 127 ? value - 256 : value;
}

/** Parsuje plik MIDI. Rzuca błąd z polskim komunikatem, gdy plik jest niepoprawny lub obcięty. */
export function parseMidi(bytes: Uint8Array, options: ParseMidiOptions = {}): ParsedMidi {
  if (bytes.length < 14) throw new Error('Plik MIDI jest uszkodzony: niepełny nagłówek.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (readAscii(view, 0, 4) !== 'MThd') throw new Error('To nie jest plik MIDI: brak nagłówka MThd.');

  const headerLen = view.getUint32(4);
  if (headerLen < 6 || 8 + headerLen > bytes.length) throw new Error('Plik MIDI jest uszkodzony: niepełny nagłówek.');
  const format = view.getUint16(8);
  const trackCount = view.getUint16(10);
  const division = view.getUint16(12);

  if (format === 2) throw new Error('Format MIDI 2 nie jest obsługiwany — obsługiwane są formaty 0 i 1.');
  if (format !== 0 && format !== 1) throw new Error(`Nieznany format MIDI: ${format}.`);
  if ((division & 0x8000) !== 0) throw new Error('Plik MIDI używa podziału SMPTE, który nie jest obsługiwany.');
  if (division === 0) throw new Error('Plik MIDI ma nieprawidłowy podział czasu (0 PPQ).');

  const tracks: MidiTrack[] = [];
  const tempos: TempoEvent[] = [];
  const timeSigs: TimeSignatureEvent[] = [];
  const keySigs: KeySignatureEvent[] = [];
  const includeDrums = options.includeDrums ?? false;

  const parseTrackChunk = (start: number, end: number) => {
    let pos = start;
    let tick = 0;
    let running: number | null = null;
    let name = '';
    const notes: MidiNote[] = [];
    const pedal: { tick: number; down: boolean }[] = [];
    const active = new Map<number, MidiNote>();

    const closeNote = (channel: number, midi: number, at: number) => {
      const key = (channel << 8) | midi;
      const note = active.get(key);
      if (!note) return;
      active.delete(key);
      notes.push({ ...note, end: Math.max(at, note.start + 1) });
    };

    while (pos < end) {
      const delta = readVarLen(view, pos, end);
      pos = delta.next;
      tick += delta.value;
      if (pos >= end) throw new Error(TRUNCATED);

      let status = view.getUint8(pos);
      if ((status & 0x80) !== 0) {
        pos++;
        // Running status dotyczy tylko komunikatów kanałowych; meta i sysex go kasują,
        // a komunikaty czasu rzeczywistego (0xF8–0xFE) go nie zmieniają.
        if (status < 0xf0) running = status;
        else if (status === 0xff || status < 0xf8) running = null;
      } else {
        if (running === null) throw new Error('Plik MIDI jest uszkodzony: zdarzenie bez statusu (running status).');
        status = running;
      }

      if (status === 0xff) {
        if (pos >= end) throw new Error(TRUNCATED);
        const type = view.getUint8(pos++);
        const len = readVarLen(view, pos, end);
        pos = len.next;
        const dataEnd = pos + len.value;
        if (dataEnd > end) throw new Error(TRUNCATED);

        if (type === 0x51 && len.value >= 3) {
          const us = (view.getUint8(pos) << 16) | (view.getUint8(pos + 1) << 8) | view.getUint8(pos + 2);
          if (us > 0) tempos.push({ tick, bpm: 60_000_000 / us, usPerQuarter: us });
        } else if (type === 0x58 && len.value >= 2) {
          const numerator = view.getUint8(pos);
          const denominator = 2 ** Math.min(7, Math.max(0, view.getUint8(pos + 1)));
          if (numerator > 0) timeSigs.push({ tick, numerator, denominator });
        } else if (type === 0x59 && len.value >= 2) {
          const sf = Math.max(-7, Math.min(7, signedByte(view.getUint8(pos))));
          keySigs.push({ tick, sf, minor: view.getUint8(pos + 1) !== 0 });
        } else if (type === 0x03) {
          name = decodeText(view, pos, len.value);
        }

        pos = dataEnd;
        if (type === 0x2f) break;
        continue;
      }

      if (status === 0xf0 || status === 0xf7) {
        const len = readVarLen(view, pos, end);
        pos = len.next;
        if (pos + len.value > end) throw new Error(TRUNCATED);
        pos += len.value;
        continue;
      }

      if (status >= 0xf1) {
        const dataCount = status === 0xf2 ? 2 : status === 0xf1 || status === 0xf3 ? 1 : 0;
        if (pos + dataCount > end) throw new Error(TRUNCATED);
        pos += dataCount;
        continue;
      }

      const command = status & 0xf0;
      const channel = status & 0x0f;
      const dataCount = command === 0xc0 || command === 0xd0 ? 1 : 2;
      if (pos + dataCount > end) throw new Error(TRUNCATED);
      const d1 = view.getUint8(pos++);
      const d2 = dataCount === 2 ? view.getUint8(pos++) : 0;

      if (channel === 9 && !includeDrums) continue;
      if (command === 0x90 && d2 > 0) {
        closeNote(channel, d1, tick);
        active.set((channel << 8) | d1, { midi: d1, start: tick, end: tick, velocity: d2, channel });
      } else if (command === 0x90 || command === 0x80) {
        closeNote(channel, d1, tick);
      } else if (command === 0xb0 && d1 === 64) {
        // pedał półpłynny (MAESTRO: 0–127) — wciśnięty od połowy, jak w syntezatorach; zapisujemy tylko zmiany
        const down = d2 >= 64;
        if ((pedal[pedal.length - 1]?.down ?? false) !== down) pedal.push({ tick, down });
      }
    }

    for (const note of active.values()) notes.push({ ...note, end: Math.max(tick, note.start + 1) });
    notes.sort((a, b) => a.start - b.start || a.midi - b.midi || a.channel - b.channel);
    tracks.push(pedal.length ? { name, notes, pedal } : { name, notes });
  };

  let pos = 8 + headerLen;
  while (pos < bytes.length) {
    if (pos + 8 > bytes.length) throw new Error('Plik MIDI jest uszkodzony: niepełny nagłówek bloku.');
    const id = readAscii(view, pos, 4);
    const len = view.getUint32(pos + 4);
    const start = pos + 8;
    const end = start + len;
    if (end > bytes.length) throw new Error(TRUNCATED);
    if (id === 'MTrk') parseTrackChunk(start, end);
    pos = end;
  }

  if (tracks.length < trackCount) {
    throw new Error(`Plik MIDI jest uszkodzony: brakuje ścieżek (${tracks.length} z ${trackCount}).`);
  }

  tempos.sort((a, b) => a.tick - b.tick);
  timeSigs.sort((a, b) => a.tick - b.tick);
  keySigs.sort((a, b) => a.tick - b.tick);
  if (tempos.length === 0 || tempos[0].tick > 0) tempos.unshift({ tick: 0, bpm: 120, usPerQuarter: DEFAULT_TEMPO_US });
  if (timeSigs.length === 0 || timeSigs[0].tick > 0) timeSigs.unshift({ tick: 0, numerator: 4, denominator: 4 });
  if (keySigs.length === 0 || keySigs[0].tick > 0) keySigs.unshift({ tick: 0, sf: 0, minor: false });

  return {
    format: format as 0 | 1,
    ppq: division,
    tracks,
    tempos,
    timeSigs,
    keySigs,
    bpm: tempos[0].bpm,
    timeSig: [timeSigs[0].numerator, timeSigs[0].denominator],
    keySig: keySigs[0].sf,
    minor: keySigs[0].minor,
  };
}

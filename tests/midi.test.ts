import { describe, expect, it } from 'vitest';
import { difficultyOf } from '../src/data/songs';
import { removeUserSong, saveUserSong } from '../src/data/userSongs';
import { parseMidi } from '../src/music/midifile';
import { midiToSongDef, type QuantGrid } from '../src/music/midiToSong';
import { parseSong } from '../src/music/song';
import type { Song, SongDef } from '../src/music/types';

interface MidiEvent {
  delta: number;
  data: number[];
}

function be16(n: number): number[] {
  return [(n >> 8) & 0xff, n & 0xff];
}

function be32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function vlq(n: number): number[] {
  const out = [n & 0x7f];
  let v = n >> 7;
  while (v > 0) {
    out.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return out;
}

function ascii(s: string): number[] {
  return [...new TextEncoder().encode(s)];
}

function event(delta: number, ...data: number[]): MidiEvent {
  return { delta, data };
}

function meta(delta: number, type: number, data: number[]): MidiEvent {
  return event(delta, 0xff, type, ...vlq(data.length), ...data);
}

function tempoEvent(delta: number, bpm: number): MidiEvent {
  const us = Math.round(60_000_000 / bpm);
  return meta(delta, 0x51, [(us >> 16) & 0xff, (us >> 8) & 0xff, us & 0xff]);
}

function timeSigEvent(delta: number, numerator: number, denominator: number): MidiEvent {
  return meta(delta, 0x58, [numerator, Math.log2(denominator), 24, 8]);
}

function keySigEvent(delta: number, sf: number, minor = false): MidiEvent {
  return meta(delta, 0x59, [sf & 0xff, minor ? 1 : 0]);
}

function trackName(delta: number, name: string): MidiEvent {
  return meta(delta, 0x03, ascii(name));
}

function noteOn(delta: number, midi: number, velocity = 100, channel = 0): MidiEvent {
  return event(delta, 0x90 | channel, midi, velocity);
}

function noteOff(delta: number, midi: number, channel = 0): MidiEvent {
  return event(delta, 0x80 | channel, midi, 0);
}

function endOfTrack(delta = 0): MidiEvent {
  return meta(delta, 0x2f, []);
}

function track(events: MidiEvent[]): number[] {
  const body = events.flatMap((e) => [...vlq(e.delta), ...e.data]);
  return [...ascii('MTrk'), ...be32(body.length), ...body];
}

function smf(format: number, ppq: number, tracks: number[][]): Uint8Array {
  const header = [...ascii('MThd'), ...be32(6), ...be16(format), ...be16(tracks.length), ...be16(ppq)];
  return new Uint8Array([...header, ...tracks.flat()]);
}

function oneTrack(events: MidiEvent[], ppq = 480): ReturnType<typeof parseMidi> {
  return parseMidi(smf(0, ppq, [track(events)]));
}

function convert(events: MidiEvent[], options: { grid?: QuantGrid; splitMidi?: number; fileName?: string; id?: string } = {}) {
  return midiToSongDef(oneTrack(events), { trackIndices: [0], title: 'Test', id: 'test', ...options });
}

function expectValid(def: SongDef): Song {
  const { song, errors } = parseSong(def);
  expect(errors).toEqual([]);
  return song;
}

describe('parser MIDI', () => {
  it('czyta nagłówek, tempo, metrum, tonację, running status i nuty w formacie 0', () => {
    const midi = oneTrack([
      trackName(0, 'Fortepian'),
      tempoEvent(0, 150),
      timeSigEvent(0, 3, 4),
      keySigEvent(0, -2),
      event(0, 0xf0, 3, 1, 2, 3),
      meta(0, 0x7f, [1, 2]),
      event(0, 0x90, 60, 100),
      event(0, 64, 100),
      event(480, 60, 0),
      event(0, 64, 0),
      endOfTrack(),
    ]);

    expect(midi.format).toBe(0);
    expect(midi.ppq).toBe(480);
    expect(midi.tracks).toHaveLength(1);
    expect(midi.tracks[0].name).toBe('Fortepian');
    expect(midi.bpm).toBeCloseTo(150);
    expect(midi.timeSig).toEqual([3, 4]);
    expect(midi.keySig).toBe(-2);
    expect(midi.minor).toBe(false);
    expect(midi.tracks[0].notes).toEqual([
      { midi: 60, start: 0, end: 480, velocity: 100, channel: 0 },
      { midi: 64, start: 0, end: 480, velocity: 100, channel: 0 },
    ]);
  });

  it('czyta format 1 i łączy metadane z różnych ścieżek', () => {
    const conductor = track([tempoEvent(0, 90), timeSigEvent(0, 6, 8), keySigEvent(0, -3, true), endOfTrack()]);
    const notes = track([trackName(0, 'Prawa'), noteOn(0, 72), noteOff(960, 72), endOfTrack()]);
    const midi = parseMidi(smf(1, 960, [conductor, notes]));

    expect(midi.format).toBe(1);
    expect(midi.tracks).toHaveLength(2);
    expect(midi.tracks[0].notes).toEqual([]);
    expect(midi.tracks[1].name).toBe('Prawa');
    expect(midi.tracks[1].notes[0]).toMatchObject({ midi: 72, start: 0, end: 960 });
    expect(midi.bpm).toBeCloseTo(90);
    expect(midi.timeSig).toEqual([6, 8]);
    expect(midi.keySig).toBe(-3);
    expect(midi.minor).toBe(true);
  });

  it('pomija perkusję (kanał 10), chyba że poproszono o nią wprost', () => {
    const events = [
      noteOn(0, 36, 100, 9),
      noteOff(480, 36, 9),
      noteOn(0, 60, 100, 0),
      noteOff(480, 60, 0),
      endOfTrack(),
    ];
    expect(oneTrack(events).tracks[0].notes.map((n) => n.midi)).toEqual([60]);
    expect(parseMidi(smf(0, 480, [track(events)]), { includeDrums: true }).tracks[0].notes.map((n) => n.midi)).toEqual([36, 60]);
  });

  it('czyta zmiany pedału prawego (CC 64), także półpłynnego, z running status', () => {
    const cc = (delta: number, value: number) => event(delta, 0xb0, 64, value);
    const parsed = oneTrack([
      noteOn(0, 60),
      cc(10, 127),
      event(100, 64, 100), // running status: dalej CC 64 — bez zmiany stanu
      event(100, 64, 20),
      cc(5, 0),
      event(0, 0xb0, 7, 90), // głośność kanału — nie pedał
      cc(100, 70),
      noteOff(200, 60),
      endOfTrack(),
    ]);
    expect(parsed.tracks[0].pedal).toEqual([
      { tick: 10, down: true },
      { tick: 210, down: false },
      { tick: 315, down: true },
    ]);
    expect(oneTrack([noteOn(0, 60), noteOff(480, 60), endOfTrack()]).tracks[0].pedal).toBeUndefined();
  });

  it('rzuca polskie błędy dla śmieci, formatu 2, SMPTE i obciętego pliku', () => {
    expect(() => parseMidi(new Uint8Array([1, 2, 3]))).toThrow(/MIDI/);
    expect(() => parseMidi(new Uint8Array([0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, 0, 96]))).toThrow(/MIDI/);
    expect(() => parseMidi(smf(2, 480, [track([endOfTrack()])]))).toThrow(/Format MIDI 2/);
    expect(() => parseMidi(smf(0, 0xe728, [track([endOfTrack()])]))).toThrow(/SMPTE/);

    const valid = smf(0, 480, [track([endOfTrack()])]);
    expect(() => parseMidi(valid.slice(0, valid.length - 2))).toThrow(/uszkodzon|MIDI/);

    const noRunningStatus = smf(0, 480, [track([event(0, 60, 100), endOfTrack()])]);
    expect(() => parseMidi(noRunningStatus)).toThrow(/running status/);
  });
});

describe('konwersja MIDI na zapis aplikacji', () => {
  it('zamienia gamę C-dur w ćwierćnutach na dokładny zapis', () => {
    const result = convert(
      [
        tempoEvent(0, 120),
        timeSigEvent(0, 4, 4),
        keySigEvent(0, 0),
        noteOn(0, 60),
        noteOff(480, 60),
        noteOn(0, 62),
        noteOff(480, 62),
        noteOn(0, 64),
        noteOff(480, 64),
        noteOn(0, 65),
        noteOff(480, 65),
        noteOn(0, 67),
        noteOff(480, 67),
        noteOn(0, 69),
        noteOff(480, 69),
        noteOn(0, 71),
        noteOff(480, 71),
        noteOn(0, 72),
        noteOff(480, 72),
        endOfTrack(),
      ],
      { fileName: 'Gama.mid' },
    );

    expect(result.grid).toBe(8);
    expect(result.def.R).toBe('C4q D4q E4q F4q | G4q A4q B4q C5q |');
    expect(result.def.L).toBeUndefined();
    expect(result.def.keyName).toBe('C-dur');
    expect(result.def.bpm).toBe(120);
    expect(result.def.timeSig).toEqual([4, 4]);
    expect(result.def.category).toBe('własne');
    expect(result.def.composer).toBe('Import MIDI');
    expect(result.def.description).toContain('Gama.mid');
    expect(result.warnings).toEqual([]);
    const song = expectValid(result.def);
    expect(song.notes).toHaveLength(8);
    expect(song.totalBeats).toBe(8);
    expect(song.hands).toEqual(['R']);
  });

  it('grupuje jednoczesne dźwięki w akord', () => {
    const result = convert([
      tempoEvent(0, 120),
      timeSigEvent(0, 4, 4),
      noteOn(0, 60),
      noteOn(0, 64),
      noteOn(0, 67),
      noteOff(1920, 60),
      noteOff(0, 64),
      noteOff(0, 67),
      endOfTrack(),
    ]);

    expect(result.def.R).toBe('[C4 E4 G4]w |');
    const song = expectValid(result.def);
    expect(song.stats.maxChord).toBe(3);
  });

  it('wstawia pauzę w miejscu ciszy', () => {
    const result = convert([
      tempoEvent(0, 120),
      timeSigEvent(0, 4, 4),
      noteOn(0, 60),
      noteOff(480, 60),
      noteOn(480, 67),
      noteOff(960, 67),
      endOfTrack(),
    ]);

    expect(result.def.R).toBe('C4q rq G4h |');
    expectValid(result.def);
  });

  it('dzieli nutę przez kreskę taktową i łączy łukiem', () => {
    const result = convert(
      [tempoEvent(0, 120), timeSigEvent(0, 4, 4), noteOn(1680, 60), noteOff(960, 60), endOfTrack()],
      { grid: 16 },
    );

    expect(result.def.R).toBe('rh. re C4e~ | C4q. |');
    const song = expectValid(result.def);
    expect(song.notes).toHaveLength(1);
    expect(song.notes[0].start).toBeCloseTo(3.5);
    expect(song.notes[0].dur).toBeCloseTo(2);
  });

  it('rozpoznaje triole ósemkowe i wybiera siatkę 1/8T', () => {
    const events: MidiEvent[] = [tempoEvent(0, 120), timeSigEvent(0, 4, 4)];
    const pitches = [60, 62, 64];
    for (let i = 0; i < 12; i++) {
      events.push(noteOn(0, pitches[i % 3]));
      events.push(noteOff(160, pitches[i % 3]));
    }
    events.push(endOfTrack());

    const result = convert(events);
    expect(result.grid).toBe('8t');
    expect(result.def.R).toBe(
      'C4e3 D4e3 E4e3 C4e3 D4e3 E4e3 C4e3 D4e3 E4e3 C4e3 D4e3 E4e3 |',
    );
    const song = expectValid(result.def);
    expect(song.totalBeats).toBe(4);
    expect(song.notes).toHaveLength(12);
  });

  it('rozdziela nakładające się nuty na dwa głosy', () => {
    const result = convert(
      [
        tempoEvent(0, 120),
        timeSigEvent(0, 4, 4),
        noteOn(0, 60),
        noteOn(480, 64),
        noteOff(480, 60),
        noteOff(480, 64),
        endOfTrack(),
      ],
      { grid: 8 },
    );

    expect(result.def.R).toEqual(['C4h rq |', 'rq E4h |']);
    const song = expectValid(result.def);
    expect(song.notes).toHaveLength(2);
    expect(song.hands).toEqual(['R']);
  });

  it('dzieli ręce na środkowym C i respektuje własny punkt podziału', () => {
    const events = [
      tempoEvent(0, 120),
      timeSigEvent(0, 4, 4),
      noteOn(0, 48),
      noteOn(0, 60),
      noteOn(0, 72),
      noteOff(1920, 48),
      noteOff(0, 60),
      noteOff(0, 72),
      endOfTrack(),
    ];
    const normal = convert(events);
    expect(normal.def.L).toBe('C3w |');
    expect(normal.def.R).toBe('[C4 C5]w |');
    const song = expectValid(normal.def);
    expect(song.hands).toEqual(['R', 'L']);
    expect(song.range).toEqual([48, 72]);

    const splitAt72 = midiToSongDef(oneTrack(events), { trackIndices: [0], splitMidi: 72, grid: 8 });
    expect(splitAt72.def.L).toBe('[C3 C4]w |');
    expect(splitAt72.def.R).toBe('C5w |');
    expectValid(splitAt72.def);
  });

  it('traktuje ciszę przed pierwsza nutą jako pauzy, bez przedtaktu', () => {
    const result = convert([
      tempoEvent(0, 120),
      timeSigEvent(0, 4, 4),
      noteOn(960, 60),
      noteOff(960, 60),
      endOfTrack(),
    ]);

    expect(result.def.R).toBe('rh C4h |');
    const song = expectValid(result.def);
    expect(song.pickup).toBe(0);
    expect(song.notes[0].start).toBe(2);
  });

  it('zamienia tonację molową i bemole na polską nazwę', () => {
    const result = convert([
      tempoEvent(0, 100),
      timeSigEvent(0, 3, 4),
      keySigEvent(0, -3, true),
      noteOn(0, 63),
      noteOff(1440, 63),
      endOfTrack(),
    ]);
    expect(result.def.keyName).toBe('c-moll');
    expect(result.def.keySig).toBe(-3);
    expect(result.def.R).toBe('Eb4h. |');
    expectValid(result.def);
  });

  it('dopasowuje siatkę auto do nietypowego metrum i odrzuca niepasującą siatkę', () => {
    const events = [tempoEvent(0, 120), timeSigEvent(0, 3, 16), noteOn(0, 60), noteOff(360, 60), endOfTrack()];
    const auto = convert(events);
    expect(auto.grid).toBe(8);
    expectValid(auto.def);
    expect(() => convert(events, { grid: '8t' })).toThrow(/nie pasuje do metrum 3\/16/);
  });
});

describe('trudność utworów użytkownika', () => {
  it('wylicza trudność w przedziale poziomu i sprząta po sobie', () => {
    const def: SongDef = {
      id: 'user-test-difficulty',
      title: 'Test',
      composer: 'Import MIDI',
      level: 3,
      category: 'własne',
      bpm: 100,
      timeSig: [4, 4],
      keySig: 0,
      keyName: 'C-dur',
      R: 'C4w |',
    };
    saveUserSong(def);
    try {
      const value = difficultyOf(def.id);
      expect(value).toBeGreaterThanOrEqual(43);
      expect(value).toBeLessThanOrEqual(58);
    } finally {
      removeUserSong(def.id);
    }
    expect(difficultyOf('nie-ma-takiego-utworu')).toBe(0);
  });
});

describe('zapis z nagrania: grywalność, scalone powtórzenia, poziom', () => {
  /** Ścieżka z akordami: każdy element listy to akord (wysokości MIDI) na ćwierćnutę. */
  function chords(list: number[][]): ReturnType<typeof parseMidi> {
    const events: MidiEvent[] = [tempoEvent(0, 100), timeSigEvent(0, 4, 4)];
    for (const c of list) {
      c.forEach((m) => events.push(noteOn(0, m)));
      c.forEach((m, i) => events.push(noteOff(i === 0 ? 480 : 0, m)));
    }
    events.push(endOfTrack());
    return oneTrack(events);
  }
  const handChords = (def: SongDef, hand: 'R' | 'L') => {
    const song = parseSong(def).song;
    const by = new Map<number, number[]>();
    for (const n of song.notes) if (n.hand === hand) by.set(n.start, [...(by.get(n.start) ?? []), n.midi]);
    return [...by.values()];
  };

  it('akord prawej ręki przez dwie oktawy: dół do lewej ręki albo pominięty, góra zostaje', () => {
    const midi = chords([[60, 64, 67, 72, 76, 79, 84], [60, 64, 67]]);
    const plain = midiToSongDef(midi, { handByTrack: { 0: 'R' } });
    expect(Math.max(...handChords(plain.def, 'R').map((c) => c.length))).toBe(7);
    const r = midiToSongDef(midi, { handByTrack: { 0: 'R' }, recording: true });
    for (const hand of ['R', 'L'] as const) {
      for (const c of handChords(r.def, hand)) {
        expect(c.length).toBeLessThanOrEqual(5);
        expect(Math.max(...c) - Math.min(...c)).toBeLessThanOrEqual(14);
      }
    }
    expect(handChords(r.def, 'R')[0]).toContain(84);
    expect(r.warnings.join(' ')).toMatch(/poza zasięgiem dłoni/);
  });

  it('ten sam dźwięk dwa razy w jednej kratce siatki — ostrzeżenie zamiast cichego scalenia', () => {
    const midi = oneTrack([noteOn(0, 60), noteOff(40, 60), noteOn(10, 60), noteOff(430, 60), endOfTrack()]);
    const r = midiToSongDef(midi, { grid: 16 });
    expect(r.warnings.join(' ')).toMatch(/Scalono 1 powtórzeń/);
  });

  it('poziom z złożoności zapisu: prosta melodia nisko, gęste akordy obu rąk wysoko', () => {
    const easy = midiToSongDef(chords([[60], [62], [64], [65], [67], [65], [64], [62]]), { handByTrack: { 0: 'R' } });
    expect(easy.def.level).toBeLessThanOrEqual(2);
    const dense: number[][] = [];
    for (let i = 0; i < 64; i++) dense.push([36 + (i % 5), 48 + (i % 7), 61 + (i % 4), 66 + (i % 6), 70 + (i % 3)]);
    const hard = midiToSongDef(chords(dense), { splitMidi: 60 });
    expect(hard.def.level).toBeGreaterThanOrEqual(3);
  });
});

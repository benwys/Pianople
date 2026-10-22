import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CLASSICAL_SONGS } from '../src/data/library/classical';
import { sliceSong } from '../src/music/slice';
import { parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';

const def = (R: string, L?: string): SongDef => ({
  id: 'marks-test',
  title: 'Znaczniki',
  composer: 'x',
  level: 1,
  category: 'ćwiczenie',
  bpm: 60,
  timeSig: [4, 4],
  keySig: 0,
  keyName: 'C',
  R,
  L,
});

const markerDef = def(
  '!pp C4w | !p !< D4w | !mp E4w | !mf !> F4w | !! !f G4w | !ff A4w',
  'P C3w | * C3w | P C3w | ^ C3w | * C3w | P C3w',
);
const plainDef = def('C4w | D4w | E4w | F4w | G4w | A4w', 'C3w | C3w | C3w | C3w | C3w | C3w');

describe('znaczniki pedału i dynamiki w zapisie', () => {
  it('parsuje pedał, dynamikę i widełki z obu rąk', () => {
    const { song, errors } = parseSong(markerDef);
    expect(errors).toEqual([]);
    expect(song.pedal).toEqual([
      { beat: 0, kind: 'down' },
      { beat: 4, kind: 'up' },
      { beat: 8, kind: 'down' },
      { beat: 12, kind: 'change' },
      { beat: 16, kind: 'up' },
      { beat: 20, kind: 'down' },
    ]);
    expect(song.dynamics?.map((d) => [d.beat, d.level, d.hand])).toEqual([
      [0, 'pp', 'R'],
      [4, 'p', 'R'],
      [8, 'mp', 'R'],
      [12, 'mf', 'R'],
      [16, 'f', 'R'],
      [20, 'ff', 'R'],
    ]);
    expect(song.hairpins).toEqual([
      { start: 4, end: 8, kind: 'cresc', hand: 'R' },
      { start: 12, end: 16, kind: 'dim', hand: 'R' },
    ]);
  });

  it('znaczniki nie zmieniają nut, taktów, statystyk ani totalBeats', () => {
    const marked = parseSong(markerDef).song;
    const plain = parseSong(plainDef).song;
    expect(marked.notes.map((n) => [n.midi, n.start, n.dur, n.hand, n.voice, n.finger])).toEqual(
      plain.notes.map((n) => [n.midi, n.start, n.dur, n.hand, n.voice, n.finger]),
    );
    expect(marked.totalBeats).toBe(24);
    expect(marked.stats).toEqual(plain.stats);
    expect(marked.pickup).toBe(plain.pickup);
    expect(marked.pulse).toBe(plain.pulse);
  });

  it('utwór bez znaczników nie ma pustych pól', () => {
    const { song } = parseSong(plainDef);
    expect(song.pedal).toBeUndefined();
    expect(song.dynamics).toBeUndefined();
    expect(song.hairpins).toBeUndefined();
  });

  it('scala pedał z obu rąk bez duplikatów', () => {
    const { song, errors } = parseSong(def('P C4w | D4w *', 'P C3w | E3w *'));
    expect(errors).toEqual([]);
    expect(song.pedal).toEqual([
      { beat: 0, kind: 'down' },
      { beat: 8, kind: 'up' },
    ]);
  });

  it('zgłasza błędy znaczników z numerem taktu', () => {
    const noP = parseSong(def('C4w | * D4w'));
    expect(noP.errors.some((e) => e.includes('takt 2') && e.includes('*') && e.includes('bez wciśniętego pedału'))).toBe(true);

    const noChange = parseSong(def('C4w | ^ D4w'));
    expect(noChange.errors.some((e) => e.includes('takt 2') && e.includes('^') && e.includes('bez wciśniętego pedału'))).toBe(true);

    const noHairpin = parseSong(def('C4w | !! D4w'));
    expect(noHairpin.errors.some((e) => e.includes('takt 2') && e.includes('!!') && e.includes('bez otwartych widełek'))).toBe(true);

    const unknown = parseSong(def('C4w | !xyz D4w'));
    expect(unknown.errors.some((e) => e.includes('takt 2') && e.includes('nieznany znacznik dynamiki'))).toBe(true);
  });

  it('przedtakt w błędzie znacznika ma numer 0', () => {
    const { errors } = parseSong(def('* C4q | D4w | E4w', 'C3q | C3w | C3w'));
    expect(errors.some((e) => e.includes('takt 0') && e.includes('*'))).toBe(true);
  });
});

describe('sliceSong ze znacznikami', () => {
  const song = parseSong(
    def('!mf C4w | !< D4w | E4w | F4w !!', 'P C3w | D3w | * E3w | F3w'),
  ).song;

  it('przenosi dynamikę obowiązującą na początku wycinka', () => {
    const sliced = sliceSong(song, 2, 3);
    expect(sliced.dynamics).toEqual([{ beat: 4, level: 'mf', hand: 'R' }]);
  });

  it('zamienia pedał wciśnięty przed wycinkiem na down na początku', () => {
    const sliced = sliceSong(song, 2, 3);
    expect(sliced.pedal).toEqual([
      { beat: 4, kind: 'down' },
      { beat: 8, kind: 'up' },
    ]);
  });

  it('przycina widełki do wycinka', () => {
    const sliced = sliceSong(song, 2, 3);
    expect(sliced.hairpins).toEqual([{ start: 4, end: 12, kind: 'cresc', hand: 'R' }]);
  });

  it('utwór bez znaczników po wycięciu nie dostaje pustych pól', () => {
    const plain = parseSong(plainDef).song;
    const sliced = sliceSong(plain, 2, 3);
    expect(sliced.pedal).toBeUndefined();
    expect(sliced.dynamics).toBeUndefined();
    expect(sliced.hairpins).toBeUndefined();
  });
});

describe('romantyczne utwory mają pedał i dynamikę', () => {
  for (const id of ['preludium-e-moll', 'preludium-a-dur', 'preludium-c-moll', 'choral-poranny']) {
    it(`${id} parsuje się bez błędów i ma pedał`, () => {
      const songDef = CLASSICAL_SONGS.find((s) => s.id === id)!;
      const { song, errors } = parseSong(songDef);
      expect(errors).toEqual([]);
      expect(song.pedal?.length).toBeGreaterThan(0);
      expect(song.dynamics?.length).toBeGreaterThan(0);
    });
  }
});

describe('konwerter ly2pianople', () => {
  it('zamienia sustain, dynamikę i widełki na znaczniki z czasem', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pianople-ly-'));
    const file = join(dir, 'marks.ly');
    try {
      writeFileSync(
        file,
        `\\version "2.18.2"
music = \\relative c' {
  \\time 4/4
  c4\\p d e f |
  g\\sustainOn a b c\\sustainOff\\sustainOn |
  d4\\< e f g\\! |
}
`,
      );
      const json = JSON.parse(
        execFileSync(process.execPath, ['scripts/ly2pianople.mjs', file, '--var', 'music', '--json'], {
          cwd: process.cwd(),
          encoding: 'utf8',
        }),
      );
      expect(json.marks).toEqual([
        { start: 0, type: 'dynamic', level: 'p', voice: 0, staff: 'upper' },
        { start: 4, type: 'pedal', kind: 'down', voice: 0, staff: 'upper' },
        { start: 7, type: 'pedal', kind: 'change', voice: 0, staff: 'upper' },
        { start: 8, end: 11, type: 'hairpin', kind: 'cresc', voice: 0, staff: 'upper' },
      ]);

      const text = execFileSync(process.execPath, ['scripts/ly2pianople.mjs', file, '--var', 'music'], {
        cwd: process.cwd(),
        encoding: 'utf8',
      });
      const tokens = text.trim().split(/\s+/);
      expect(tokens).toContain('!p');
      expect(tokens).toContain('P');
      expect(tokens).toContain('^');
      expect(tokens).toContain('!<');
      expect(tokens).toContain('!!');
      expect(tokens.filter((t) => t === 'P')).toHaveLength(1);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('pomija \\slashedGrace, a \\change po nucie dotyczy dopiero następnych nut', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pianople-ly-'));
    const file = join(dir, 'staff.ly');
    try {
      writeFileSync(
        file,
        `\\version "2.18.2"
toUp = \\change Staff = "up"
toDown = \\change Staff = "down"
music = \\relative c' {
  \\time 2/4
  c8 \\slashedGrace d e f g |
  \\toDown c, d e f \\toUp |
  g a b c |
}
`,
      );
      const json = JSON.parse(
        execFileSync(process.execPath, ['scripts/ly2pianople.mjs', file, '--var', 'music', '--json'], {
          cwd: process.cwd(),
          encoding: 'utf8',
        }),
      );
      const events = json.voices[0].events.filter((e: { rest: boolean }) => !e.rest);
      expect(json.totalBeats).toBe(6);
      expect(events.map((e: { midi: number }) => e.midi)).toEqual([60, 64, 65, 67, 60, 62, 64, 65, 67, 69, 71, 72]);
      expect(events.map((e: { staff: string }) => e.staff)).toEqual([
        ...Array(4).fill('upper'),
        ...Array(4).fill('down'),
        ...Array(4).fill('up'),
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

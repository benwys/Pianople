import { describe, expect, it } from 'vitest';
import { resolveSongDef, STAGES, type LessonDef } from '../src/data/curriculum';
import { barOfBeat, barRange, barStart } from '../src/music/bars';
import { buildSong } from '../src/music/song';
import type { Hand, NoteEvent, Song } from '../src/music/types';

/**
 * Testy spójności opisów lekcji z nutami: numery taktów i twierdzenia o dźwiękach.
 * Fragmenty (`excerpt`) mają `barOffset`, więc tekst i pięciolinia mówią numerami z całości.
 */

const ALL = STAGES.flatMap((stage) => stage.lessons);
const BY_ID = new Map(ALL.map((lesson) => [lesson.id, lesson]));

function lessonOf(id: string): LessonDef {
  const lesson = BY_ID.get(id);
  if (!lesson) throw new Error(`Nie ma lekcji ${id}`);
  return lesson;
}

function songOf(id: string): Song {
  return buildSong(resolveSongDef(lessonOf(id)));
}

function lessonText(lesson: LessonDef): string {
  return [lesson.title, lesson.intro, lesson.plan, ...(lesson.tips ?? [])].filter((s): s is string => !!s).join('\n');
}

/**
 * Numery taktów w tekście: zakresy `9–16` (także „takty 1–8”, plany bez słowa „takty”),
 * pojedyncze „w takcie 12”, „w taktach 4 i 8”, „w 12. takcie” oraz liczebniki słowne
 * („w piątym takcie”, „w trzecim i czwartym takcie”). Fingering używa zwykłych myślników,
 * więc en dash nie koliduje z palcowaniem.
 */
const ORDINAL_STEMS: [string, number][] = [
  ['pierwsz', 1],
  ['drug', 2],
  ['trzec', 3],
  ['czwart', 4],
  ['piąt', 5],
  ['szóst', 6],
  ['siódm', 7],
  ['ósm', 8],
  ['dziewiąt', 9],
  ['dziesiąt', 10],
  ['jedenast', 11],
  ['dwunast', 12],
  ['trzynast', 13],
  ['czternast', 14],
  ['piętnast', 15],
  ['szesnast', 16],
];

function ordinalValue(word: string): number | undefined {
  const w = word.toLocaleLowerCase('pl');
  return ORDINAL_STEMS.find(([stem]) => w.startsWith(stem))?.[1];
}

function barRefs(text: string): number[] {
  const out: number[] = [];
  const add = (v: string) => out.push(Number(v));
  for (const m of text.matchAll(/(\d+)\s*–\s*(\d+)/g)) {
    add(m[1]);
    add(m[2]);
  }
  for (const m of text.matchAll(/(?:takt(?:ach|y|u|ów)?|takcie)\s+(\d+)(?!\d)(?!\s*[–-])/gi)) add(m[1]);
  for (const m of text.matchAll(/(?:takt(?:ach|y))\s+(\d+)\s+i\s+(\d+)/gi)) {
    add(m[1]);
    add(m[2]);
  }
  for (const m of text.matchAll(/\bw\s+(\d+)\.\s*takcie/gi)) add(m[1]);
  for (const m of text.matchAll(/(\p{L}+)\s+i\s+(\p{L}+)\s+takcie\b/giu)) {
    for (const word of [m[1], m[2]]) {
      const v = ordinalValue(word);
      if (v !== undefined) out.push(v);
    }
  }
  for (const m of text.matchAll(/(\p{L}+)\s+(?:takcie|taktu|takt)\b/giu)) {
    const v = ordinalValue(m[1]);
    if (v !== undefined) out.push(v);
  }
  return out;
}

describe('opisy lekcji a nuty', () => {
  it('każdy numer taktu w opisie mieści się w zakresie taktów lekcji', () => {
    const bad: string[] = [];
    for (const lesson of ALL) {
      const song = buildSong(resolveSongDef(lesson));
      const { first, last } = barRange(song);
      for (const bar of barRefs(lessonText(lesson))) {
        if (bar < first || bar > last) bad.push(`${lesson.id}: takt ${bar} poza zakresem ${first}–${last}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('fragmenty lekcji zachowują numery i zakres taktów z całego utworu', () => {
    let checked = 0;
    for (const lesson of ALL) {
      const def = resolveSongDef(lesson);
      if (!def.sourceBars) continue;
      const song = buildSong(def);
      const [from, to] = def.sourceBars;
      const expectedFirst = song.pickup > 0 && from === 1 ? 0 : from;
      expect(barRange(song), lesson.id).toEqual({ first: expectedFirst, last: to });
      expect(song.barOffset ?? 0, lesson.id).toBe(expectedFirst > 0 ? expectedFirst - 1 : 0);
      checked++;
    }
    // wszystkie ćwiczenia-fragmenty torów II–IV korzystają z `excerpt`
    expect(checked).toBeGreaterThan(50);
  });
});

interface NoteClaim {
  lesson: string;
  bar: number;
  hand: Hand;
  /** Polskie nazwy z oktawą, np. „Fis2”, „H1”, „B3” (= B♭3). */
  notes: string[];
  /** Wszystkie dźwięki muszą zaczynać się w tym samym miejscu (akord/dwudźwięk). */
  together?: boolean;
  why: string;
}

/** Polska nazwa dźwięku → MIDI (B = B♭, H = B naturalne). */
const PL_PITCH: Record<string, number> = {
  C: 0, Cis: 1, Des: 1,
  D: 2, Dis: 3, Es: 3,
  E: 4, Eis: 5,
  F: 5, Fis: 6, Ges: 6,
  G: 7, Gis: 8, As: 8,
  A: 9, Ais: 10,
  B: 10, H: 11, His: 12,
};

function plMidi(name: string): number {
  const m = /^([A-Za-z]+)(-?\d+)$/.exec(name);
  if (!m) throw new Error(`Nieznana nazwa dźwięku: ${name}`);
  const pitch = PL_PITCH[m[1]];
  if (pitch === undefined) throw new Error(`Nieznana nazwa dźwięku: ${name}`);
  return (Number(m[2]) + 1) * 12 + pitch;
}

function notesInBar(song: Song, bar: number, hand: Hand): NoteEvent[] {
  return song.notes.filter((n) => n.hand === hand && barOfBeat(song, n.start) === bar);
}

/**
 * Twierdzenia z opisów lekcji wysokiego ryzyka (numery taktów z całego utworu).
 * Każdy wpis odpowiada konkretnemu zdaniu z `intro` albo `tips` — zmiana nut lub tekstu ma go złapać.
 */
const NOTE_CLAIMS: NoteClaim[] = [
  // s9-3: „przedtakt, […] dwa krzyżyki — Gis i Fis”
  { lesson: 's9-3', bar: 0, hand: 'R', notes: ['A4'], why: 'przedtakt A' },
  { lesson: 's9-3', bar: 6, hand: 'R', notes: ['Gis4'], why: 'Gis w melodii' },
  { lesson: 's9-3', bar: 14, hand: 'R', notes: ['Gis4', 'Fis4'], why: 'dwa krzyżyki: Gis i Fis' },
  // s13-5: „zaczyna się od Es”, „w takcie 19 […] g-moll (Fis)”, „akord C7”, „od taktu 25 wraca temat”
  { lesson: 's13-5', bar: 17, hand: 'R', notes: ['Es5'], why: 'druga część zaczyna się od Es' },
  { lesson: 's13-5', bar: 19, hand: 'R', notes: ['Fis4'], why: 'Fis w g-moll' },
  { lesson: 's13-5', bar: 23, hand: 'L', notes: ['B3', 'C4'], why: 'akord C7: B i C w lewej' },
  { lesson: 's13-5', bar: 23, hand: 'R', notes: ['E4'], why: 'akord C7: E w prawej' },
  { lesson: 's13-5', bar: 25, hand: 'R', notes: ['F5', 'A5', 'C5'], why: 'powrót tematu od taktu 25' },
  // s19-2: „przedtakt E4”, rytm mazurka (ósemka z kropką + szesnastka)
  { lesson: 's19-2', bar: 0, hand: 'R', notes: ['E4'], why: 'przedtakt E4' },
  { lesson: 's19-2', bar: 1, hand: 'R', notes: ['Cis5', 'D5'], why: 'ósemka z kropką i szesnastka' },
  { lesson: 's19-2', bar: 2, hand: 'R', notes: ['D4', 'Gis4', 'H4'], together: true, why: 'półnutowy akord drugiego taktu' },
  // s21-2: „W pierwszym takcie: c-moll, As-dur”
  { lesson: 's21-2', bar: 1, hand: 'R', notes: ['G3', 'C4', 'Es4', 'G4'], together: true, why: 'pierwszy akord c-moll' },
  { lesson: 's21-2', bar: 1, hand: 'R', notes: ['As3', 'C4', 'Es4', 'As4'], together: true, why: 'drugi akord As-dur' },
  // s22-5: „w takcie 11 harmonia […] G-dur”, „w taktach 12–13 schodzi […] do C2”
  { lesson: 's22-5', bar: 11, hand: 'L', notes: ['G2'], why: 'bas G w harmonii G-dur' },
  { lesson: 's22-5', bar: 12, hand: 'L', notes: ['C3'], why: 'zejście basu przez C3' },
  { lesson: 's22-5', bar: 13, hand: 'L', notes: ['C2'], why: 'niskie C2' },
  // s22-6: „W taktach 21–22 melodia schodzi do […] Fis2 i H1”
  { lesson: 's22-6', bar: 21, hand: 'L', notes: ['Fis2'], why: 'melodia schodzi do Fis2' },
  { lesson: 's22-6', bar: 22, hand: 'L', notes: ['H1'], why: 'najniższy dźwięk H1' },
  // s23-5: „W takcie 16 pojawia się dwudźwięk Fis–A”
  { lesson: 's23-5', bar: 16, hand: 'R', notes: ['Fis4', 'A4'], together: true, why: 'dwudźwięk Fis–A' },
  // s24-4: „W taktach 17–18 […] linia D–E–Fis–E–D”
  { lesson: 's24-4', bar: 17, hand: 'L', notes: ['D3', 'E3', 'Fis3'], why: 'linia D–E–Fis w lewej' },
  { lesson: 's24-4', bar: 17, hand: 'R', notes: ['D4', 'E4', 'Fis4'], why: 'linia D–E–Fis w prawej' },
  { lesson: 's24-4', bar: 18, hand: 'L', notes: ['E3', 'D3'], why: 'powrót E–D w lewej' },
  { lesson: 's24-4', bar: 18, hand: 'R', notes: ['E4', 'D4'], why: 'powrót E–D w prawej' },
  // s24-final: „środkowa część zaczyna się od oktaw obu rąk D–E–Fis–E–D”
  { lesson: 's24-final', bar: 17, hand: 'L', notes: ['D3'], why: 'początek środka w oktawach' },
  { lesson: 's24-final', bar: 17, hand: 'R', notes: ['D4'], why: 'początek środka w oktawach' },
  // s25-4: „W takcie 12 prawa ręka trzyma dwudźwięk Gis–H, a lewa […] szesnastkami D–C–H”
  { lesson: 's25-4', bar: 12, hand: 'R', notes: ['Gis4', 'H4'], together: true, why: 'dwudźwięk Gis–H' },
  { lesson: 's25-4', bar: 12, hand: 'L', notes: ['D4', 'C4', 'H3'], why: 'szesnastki D–C–H' },
  // s26-5: „Takt 13 powtarza motyw…”, „w takcie 14 […] B2 i C3”, „W taktach 14 i 20”
  { lesson: 's26-5', bar: 13, hand: 'L', notes: ['B3', 'G3'], why: 'motyw powtarza pierwszą część' },
  { lesson: 's26-5', bar: 14, hand: 'L', notes: ['B2', 'C3'], why: 'bas schodzi do B2 i C3' },
  { lesson: 's26-5', bar: 20, hand: 'L', notes: ['B2', 'C3'], why: 'to samo w takcie 20' },
  // s27-3: „A–C–E, G–C–E, Fis–A–D, Gis–H–D”, „w taktach 14–16 […] C3 i D3”, „w ostatnim takcie Ais”
  { lesson: 's27-3', bar: 9, hand: 'L', notes: ['A3', 'C4', 'E4'], why: 'rozłożony akord A–C–E' },
  { lesson: 's27-3', bar: 10, hand: 'L', notes: ['G3', 'C4', 'E4'], why: 'rozłożony akord G–C–E' },
  { lesson: 's27-3', bar: 11, hand: 'L', notes: ['Fis3', 'A3', 'D4'], why: 'rozłożony akord Fis–A–D' },
  { lesson: 's27-3', bar: 12, hand: 'L', notes: ['Gis3', 'H3', 'D4'], why: 'rozłożony akord Gis–H–D' },
  { lesson: 's27-3', bar: 14, hand: 'L', notes: ['C3'], why: 'zejście do C3' },
  { lesson: 's27-3', bar: 16, hand: 'L', notes: ['Ais3'], why: 'Ais w ostatnim takcie' },
  // s5-final: „z wycieczką do C w obu powtórzeniach refrenu”
  { lesson: 's5-final', bar: 5, hand: 'L', notes: ['C3'], why: 'wycieczka do C w pierwszym refrenie' },
  { lesson: 's5-final', bar: 13, hand: 'L', notes: ['C3'], why: 'wycieczka do C w drugim refrenie' },
  // s19-5: „W takcie 12 […] Fis7 w lewej ręce i Ais–Cis–E w prawej”
  { lesson: 's19-5', bar: 12, hand: 'L', notes: ['Fis3', 'Cis4', 'E4', 'Fis4'], together: true, why: 'Fis7 w lewej ręce' },
  { lesson: 's19-5', bar: 12, hand: 'R', notes: ['Ais4', 'Cis5', 'E5'], together: true, why: 'Ais–Cis–E w prawej ręce' },
  // s16-4: „W takcie 21 […] górny trzyma G i Fis, dolny gra ósemki Es–D–C”
  { lesson: 's16-4', bar: 21, hand: 'R', notes: ['G5', 'Fis5', 'Es5', 'D5', 'C5'], why: 'dwa głosy w takcie 21' },
  // s17-3: „W taktach 11–12 melodia sięga C6 i D6”
  { lesson: 's17-3', bar: 11, hand: 'R', notes: ['C6'], why: 'najwyższy dźwięk C6' },
  { lesson: 's17-3', bar: 12, hand: 'R', notes: ['D6'], why: 'najwyższy dźwięk D6' },
  // s17-4: „w takcie 32 pojawia się Es”, „W taktach 35–36 […] łamane oktawy G5–G4”
  { lesson: 's17-4', bar: 32, hand: 'R', notes: ['Es5'], why: 'Es w takcie 32' },
  { lesson: 's17-4', bar: 35, hand: 'R', notes: ['G5', 'G4'], why: 'łamane oktawy G5–G4' },
  { lesson: 's17-4', bar: 36, hand: 'R', notes: ['G5', 'G4'], why: 'łamane oktawy G5–G4' },
  // s18-4: „W takcie 23 pojawia się Cis”
  { lesson: 's18-4', bar: 23, hand: 'L', notes: ['Cis4'], why: 'Cis w takcie 23' },
];

it('twierdzenia o dźwiękach w trudnych lekcjach zgadzają się z nutami', () => {
  const bad: string[] = [];
  for (const claim of NOTE_CLAIMS) {
    const notes = notesInBar(songOf(claim.lesson), claim.bar, claim.hand);
    for (const name of claim.notes) {
      const midi = plMidi(name);
      if (!notes.some((n) => n.midi === midi)) bad.push(`${claim.lesson} t. ${claim.bar} ${claim.hand}: brak ${name} — ${claim.why}`);
    }
    if (claim.together) {
      const want = claim.notes.map(plMidi);
      const starts = new Map<number, Set<number>>();
      for (const note of notes) {
        const set = starts.get(note.start) ?? new Set<number>();
        set.add(note.midi);
        starts.set(note.start, set);
      }
      if (![...starts.values()].some((set) => want.every((midi) => set.has(midi)))) {
        bad.push(`${claim.lesson} t. ${claim.bar} ${claim.hand}: ${claim.notes.join('+')} nie brzmi razem — ${claim.why}`);
      }
    }
  }
  expect(bad).toEqual([]);
});

interface RhythmClaim {
  lesson: string;
  bar: number;
  hand: Hand;
  /** Unikalne pary [początek, długość] w takcie, posortowane. */
  pattern: [number, number][];
  why: string;
}

/** Rytm opisany w tekście — łapie klasę „szesnastki zamiast ósemek” bez czytania ze zrozumieniem. */
const RHYTHM_CLAIMS: RhythmClaim[] = [
  { lesson: 's9-3', bar: 2, hand: 'R', pattern: [[0, 1.5], [1.5, 0.5], [2, 1]], why: 'ćwierćnuta z kropką i ósemka' },
  { lesson: 's19-2', bar: 1, hand: 'R', pattern: [[0, 0.75], [0.75, 0.25], [1, 1], [2, 1]], why: 'ósemka z kropką, szesnastka i dwie ćwierćnuty' },
  { lesson: 's19-2', bar: 2, hand: 'R', pattern: [[0, 2], [2, 1]], why: 'półnuta i ćwierćnuta' },
];

it('rytm w twierdzeniach zgadza się z długościami nut', () => {
  const bad: string[] = [];
  for (const claim of RHYTHM_CLAIMS) {
    const song = songOf(claim.lesson);
    const origin = barStart(song, claim.bar);
    const pattern = [
      ...new Map(
        notesInBar(song, claim.bar, claim.hand).map((n) => [
          `${+(n.start - origin).toFixed(6)}:${+n.dur.toFixed(6)}`,
          [+(n.start - origin).toFixed(6), +n.dur.toFixed(6)] as [number, number],
        ]),
      ).values(),
    ].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    if (JSON.stringify(pattern) !== JSON.stringify(claim.pattern)) {
      bad.push(`${claim.lesson} t. ${claim.bar}: rytm ${JSON.stringify(pattern)} ≠ ${JSON.stringify(claim.pattern)} — ${claim.why}`);
    }
  }
  expect(bad).toEqual([]);
});

it('poprawione sformułowania nie wracają do błędnych wersji', () => {
  expect(lessonText(lessonOf('s24-final'))).not.toMatch(/unison/i);
  expect(lessonText(lessonOf('s24-final'))).toContain('oktaw');
  expect(STAGES.find((s) => s.id === 's24')?.goal).not.toMatch(/unison/i);
  expect(lessonText(lessonOf('s5-final'))).toContain('obu powtórzeniach');
  expect(lessonText(lessonOf('s19-2'))).toContain('Każda fraza zaczyna się');
});

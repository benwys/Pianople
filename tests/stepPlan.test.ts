import { describe, expect, it } from 'vitest';
import { SONGS } from '../src/data/songs';
import { buildSong } from '../src/music/song';
import { buildStepPlan, MAX_STEPS, STEP_PASS_STARS } from '../src/music/stepPlan';
import type { Song, SongDef } from '../src/music/types';

function def(over: Partial<SongDef> & Pick<SongDef, 'id'>): SongDef {
  return {
    title: over.id,
    composer: 'test',
    level: 1,
    category: 'ćwiczenie',
    bpm: 100,
    timeSig: [4, 4],
    keySig: 0,
    keyName: 'C-dur',
    ...over,
  };
}

function song(over: Partial<SongDef> & Pick<SongDef, 'id'>): Song {
  return buildSong(def(over));
}

function bars(count: number, bar: string, pickup = ''): string {
  return `${pickup}${Array.from({ length: count }, () => `${bar} |`).join(' ')}`;
}

const VARY = ['C4q D4q E4q F4q', 'D4q E4q F4q G4q', 'E4q F4q G4q A4q', 'F4q G4q A4q B4q', 'G4q A4q B4q C5q', 'A4q B4q C5q D5q', 'B4q C5q D5q E5q'];

/** Kolejne takty różnią się melodią, żeby frazy nie były przypadkiem powtórkami. */
function varied(count: number): string {
  return Array.from({ length: count }, (_, i) => `${VARY[i % VARY.length]} |`).join(' ');
}

function librarySong(id: string): Song {
  const found = SONGS.find((s) => s.id === id);
  if (!found) throw new Error(`Brak utworu ${id}`);
  return buildSong(found);
}

describe('podział na frazy', () => {
  it('dzieli zwykły utwór na frazy po 4 takty', () => {
    const s = song({ id: 'phrases-4', R: 'C4w | D4w | E4w | F4w | G4w | A4w | B4w | C5w |' });
    const plan = buildStepPlan(s);
    expect(plan.phrases.map((p) => [p.from, p.to])).toEqual([
      [1, 4],
      [5, 8],
    ]);
  });

  it('dołącza przedtakt do pierwszej frazy', () => {
    const s = song({ id: 'phrases-pickup', R: 'G4q | C4h D4h | E4w | F4h G4h | A4w | B4w |' });
    expect(s.pickup).toBe(1);
    const plan = buildStepPlan(s);
    expect(plan.phrases.map((p) => [p.from, p.to])).toEqual([
      [0, 3],
      [4, 5],
    ]);
  });

  it('w metrum 3/8 bierze 8 taktów na frazę', () => {
    const s = song({ id: 'phrases-3-8', timeSig: [3, 8], R: bars(16, 'C4e D4e E4e') });
    const plan = buildStepPlan(s);
    expect(plan.phrases.map((p) => [p.from, p.to])).toEqual([
      [1, 8],
      [9, 16],
    ]);
  });

  it('krótką końcówkę dokleja do poprzedniej frazy', () => {
    const nine = song({ id: 'phrases-nine', R: bars(9, 'C4w') });
    expect(buildStepPlan(nine).phrases.map((p) => [p.from, p.to])).toEqual([
      [1, 4],
      [5, 9],
    ]);

    const ten = song({ id: 'phrases-ten', R: bars(10, 'C4w') });
    expect(buildStepPlan(ten).phrases.map((p) => [p.from, p.to])).toEqual([
      [1, 4],
      [5, 8],
      [9, 10],
    ]);
  });

  it('gęste frazy skraca o połowę', () => {
    const s = song({ id: 'phrases-dense', R: bars(8, 'C4e D4e E4e F4e G4e A4e B4e C5e') });
    const plan = buildStepPlan(s);
    expect(plan.phrases).toHaveLength(4);
    expect(plan.phrases.every((p) => p.to - p.from + 1 === 2)).toBe(true);
  });

  it('ponad 12 fraz wydłuża frazę dwukrotnie', () => {
    const s = song({ id: 'phrases-long', R: bars(60, 'C4q D4q E4q F4q') });
    const plan = buildStepPlan(s);
    expect(plan.phrases).toHaveLength(8);
    expect(plan.phrases[0].to - plan.phrases[0].from + 1).toBe(8);
  });
});

describe('powtórki fraz', () => {
  it('fraza identyczna z wcześniejszą nie dostaje własnych kroków', () => {
    const line = 'C4q D4q E4q F4q | G4q A4q B4q C5q | C4h D4h | E4h F4h |';
    const s = song({ id: 'repeat-both', R: `${line} ${line}`, L: `${line} ${line}` });
    const plan = buildStepPlan(s);
    expect(plan.phrases[1].repeatOf).toEqual({ from: 1, to: 4 });
    expect(plan.steps.some((step) => step.kind === 'hand' && step.from === 5)).toBe(false);
    expect(plan.steps.some((step) => step.kind === 'tempo' && step.from === 5)).toBe(false);
    // dwie nowe frazy nie powstają, więc nie ma też kroku łączącego
    expect(plan.steps.some((step) => step.kind === 'join')).toBe(false);
  });

  it('nie uznaje frazy za powtórkę, gdy różni się choć jedna ręka', () => {
    const melody = 'C4q D4q E4q F4q | G4q A4q B4q C5q | C4h D4h | E4h F4h |';
    const s = song({ id: 'repeat-hand-diff', R: `${melody} ${melody}`, L: `${melody} ${bars(4, 'C3w')}` });
    const plan = buildStepPlan(s);
    expect(plan.phrases[1].repeatOf).toBeUndefined();
  });

  it('w „Odzie do radości” fraza 13–16 powtarza frazę 5–8', () => {
    const plan = buildStepPlan(librarySong('oda-do-radosci'));
    expect(plan.phrases.find((p) => p.from === 13 && p.to === 16)?.repeatOf).toEqual({ from: 5, to: 8 });
    expect(plan.steps.some((step) => step.kind !== 'whole' && step.from === 13 && step.to === 16)).toBe(false);
  });

  it('w Menuecie G-dur nie ma powtórek całych fraz — lewa ręka gra inny akompaniament', () => {
    const plan = buildStepPlan(librarySong('menuet-g'));
    expect(plan.phrases).toHaveLength(8);
    // takty 9–12 powtarzają tylko melodię prawej ręki, bas jest inny
    expect(plan.phrases.every((p) => p.repeatOf === undefined)).toBe(true);
  });
});

describe('kroki planu', () => {
  it('utwór jednoręczny: ta ręka czeka i gra w tempie 70%, na końcu 90% i 100%', () => {
    const s = song({ id: 'steps-one-hand', R: bars(4, 'C4q D4q E4q F4q') });
    const plan = buildStepPlan(s);
    expect(plan.steps.map((step) => [step.kind, step.hands, step.mode, step.tempo])).toEqual([
      ['hand', 'R', 'wait', 1],
      ['tempo', 'R', 'tempo', 0.7],
      ['whole', 'R', 'tempo', 0.9],
      ['whole', 'R', 'tempo', 1],
    ]);
    expect(plan.steps[0].id).toBe('hand:1-4:R:wait:100');
    expect(plan.steps[1].sub).toBe('Takty 1–4 · w tempie 70%');
  });

  it('utwór dwuręczny: prawa, lewa, obie i obie w tempie', () => {
    const s = song({ id: 'steps-both', R: bars(4, 'C4q D4q E4q F4q'), L: bars(4, 'C3h D3h') });
    const plan = buildStepPlan(s);
    expect(plan.steps.slice(0, 4).map((step) => [step.kind, step.hands, step.mode, step.tempo])).toEqual([
      ['hand', 'R', 'wait', 1],
      ['hand', 'L', 'wait', 1],
      ['both', 'both', 'wait', 1],
      ['tempo', 'both', 'tempo', 0.7],
    ]);
  });

  it('ręka z najwyżej 2 nutami nie dostaje osobnego kroku', () => {
    const s = song({ id: 'steps-sparse', R: bars(4, 'C4q D4q E4q F4q'), L: 'C3h | D3h | rw | rw |' });
    const plan = buildStepPlan(s);
    expect(plan.steps.some((step) => step.kind === 'hand' && step.hands === 'L')).toBe(false);
    expect(plan.steps.some((step) => step.kind === 'both' && step.mode === 'wait')).toBe(true);
  });

  it('co dwie nowe frazy łączy je w tempie 80%', () => {
    const s = song({
      id: 'steps-join',
      R: 'C4q D4q E4q F4q | G4q A4q B4q C5q | C5h B4h | A4h G4h | D5q C5q B4q A4q | G4q F4q E4q D4q | C4w | C4w |',
      L: bars(8, 'C3w'),
    });
    const plan = buildStepPlan(s);
    const join = plan.steps.find((step) => step.kind === 'join');
    expect(join).toMatchObject({ from: 1, to: 8, hands: 'both', mode: 'tempo', tempo: 0.8 });
    expect(join?.title).toBe('Połącz takty 1–8');
    // łączenie stoi po krokach drugiej frazy, a przed całością
    expect(plan.steps.findIndex((step) => step.kind === 'join')).toBe(8);
  });

  it('id kroków są stabilne i mają stały format', () => {
    const s = song({
      id: 'steps-ids',
      R: 'C4q D4q E4q F4q | G4q A4q B4q C5q | C5h B4h | A4h G4h | D5q C5q B4q A4q | G4q F4q E4q D4q | C4w | C4w |',
      L: bars(8, 'C3w'),
    });
    const first = buildStepPlan(s);
    const second = buildStepPlan(s);
    expect(second).toEqual(first);
    expect(new Set(first.steps.map((step) => step.id)).size).toBe(first.steps.length);
    for (const step of first.steps) expect(step.id).toMatch(/^(hand|both|tempo|join|whole):\d+-\d+:(R|L|both):(wait|tempo):\d+$/);
    expect(first.steps.at(-2)?.id).toBe('whole:1-8:both:tempo:90');
    expect(first.steps.at(-1)?.id).toBe('whole:1-8:both:tempo:100');
  });

  it('ogranicza plan do 30 kroków, zachowując całość na końcu', () => {
    const plan = buildStepPlan(song({ id: 'steps-limit', R: varied(60), L: bars(60, 'C3w') }));
    expect(plan.steps.length).toBeLessThanOrEqual(MAX_STEPS);
    expect(plan.steps.filter((step) => step.kind === 'whole')).toHaveLength(2);
    expect(plan.steps.at(-1)?.tempo).toBe(1);
    expect(plan.steps.some((step) => step.kind === 'both' && step.mode === 'wait')).toBe(false);
    expect(STEP_PASS_STARS).toBe(2);
  });

  it('mieści się w limicie także dla długich utworów z biblioteki', () => {
    for (const id of ['menuet-g', 'preludium-c', 'dla-elizy', 'cicha-noc']) {
      const plan = buildStepPlan(librarySong(id));
      expect(plan.steps.length).toBeLessThanOrEqual(MAX_STEPS);
      expect(plan.steps.at(-1)?.kind).toBe('whole');
    }
  });
});

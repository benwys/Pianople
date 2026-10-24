import { describe, expect, it } from 'vitest';
import { ExerciseEngine } from '../src/engine/ExerciseEngine';
import { parseSong } from '../src/music/song';
import type { SongDef } from '../src/music/types';

const def: SongDef = {
  id: 't',
  title: 't',
  composer: 'x',
  level: 1,
  category: 'ćwiczenie',
  bpm: 60,
  timeSig: [4, 4],
  keySig: 0,
  keyName: 'C',
  R: 'C4q D4q E4q [C4 E4]q |',
  L: 'C3w |',
};
const song = parseSong(def).song;

describe('tryb „czekaj na mnie”', () => {
  it('przechodzi przez kroki i liczy błędy', () => {
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(0);
    expect(e.targets(0).map((n) => n.midi)).toEqual([60]);
    expect(e.noteOn(62, 0.5).kind).toBe('wrong');
    expect(e.noteOn(60, 1).kind).toBe('hit');
    expect(e.noteOn(72, 1.1).kind).toBe('ignored'); // oktawa tuż po trafieniu
    e.noteOn(62, 2);
    e.noteOn(64, 3);
    e.noteOn(64, 4);
    expect(e.done).toBe(false);
    e.noteOn(60, 4.05);
    expect(e.done).toBe(true);
    const r = e.result();
    expect(r.hits).toBe(5);
    expect(r.wrong).toBe(1);
    expect(r.stars).toBe(1);
  });

  it('ignoruje dźwięki drugiej ręki, gdy ćwiczymy jedną', () => {
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'wait', tempo: 1, countIn: false });
    e.start(0);
    expect(e.noteOn(48, 0.2).kind).toBe('ignored');
  });
});

describe('tryb „w tempie”', () => {
  it('ocenia precyzję i oznacza pominięte nuty', () => {
    const e = new ExerciseEngine(song, { hands: 'both', mode: 'tempo', tempo: 1, countIn: false });
    e.start(10);
    const t0 = e.beatToTime(0);
    expect(e.noteOn(60, t0 + 0.03).grade).toBe('perfect');
    expect(e.noteOn(48, t0 + 0.05).grade).toBe('perfect');
    expect(e.noteOn(62, t0 + 1.12).grade).toBe('good');
    expect(e.noteOn(64, t0 + 2 - 0.25).grade).toBe('ok');
    expect(e.noteOn(66, t0 + 2.5).kind).toBe('wrong'); // Fis4 — G4 byłby duodecymą trzymanego C3
    e.update(t0 + 6);
    expect(e.done).toBe(true);
    const r = e.result();
    expect(r.missed).toBe(2);
    expect(r.hits).toBe(4);
    expect(r.accuracy).toBeLessThan(0.7);
  });

  it('pauza nie zalicza nut jako pominiętych', () => {
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'tempo', tempo: 1, countIn: true });
    e.start(0);
    e.pause(1);
    e.update(30);
    expect(e.stats.missed).toBe(0);
    e.resume(30);
    e.update(30.1);
    expect(e.stats.missed).toBe(0);
  });
});

describe('artefakty detektora w trybie „w tempie” (pomiary na nagraniach fortepianu)', () => {
  // start(0): uderzenie b wypada w chwili 0,25 + b s
  const engine = (hands: 'R' | 'both' = 'both') => {
    const e = new ExerciseEngine(song, { hands, mode: 'tempo', tempo: 1, countIn: false });
    e.start(0);
    return e;
  };

  it('drugie wykrycie trafionej, wciąż brzmiącej nuty nie jest błędem', () => {
    const e = engine();
    expect(e.noteOn(60, 0.25).kind).toBe('hit');
    expect(e.noteOn(60, 0.8).kind).toBe('ignored');
    expect(e.result().wrong).toBe(0);
  });

  it('dźwięk wykryty tuż przed oknem nuty, która ma zabrzmieć, czeka na właściwe uderzenie', () => {
    const e = engine();
    expect(e.noteOn(64, 1.85).kind).toBe('ignored');
    expect(e.noteOn(64, 2.25).kind).toBe('hit');
  });

  it('alikwot trzymanej nuty basu jest ignorowany, prawdziwa pomyłka — nie', () => {
    const e = engine();
    expect(e.noteOn(48, 0.25).kind).toBe('hit');
    expect(e.noteOn(67, 2.6).kind).toBe('ignored'); // G4 = duodecyma C3
    expect(e.noteOn(66, 2.6).kind).toBe('wrong'); // Fis4 — nie ma go w nutach
  });

  it('zła oktawa zamiast właściwej nuty jest błędem', () => {
    const e = engine('R');
    expect(e.noteOn(72, 0.25).kind).toBe('wrong');
  });

  it('na pedale trafiona nuta brzmi dalej po zapisanej długości — jej powtórne wykrycie i alikwot nie są błędami', () => {
    const play = (R: string) => {
      const e = new ExerciseEngine(parseSong({ ...def, R, L: 'C3w | C3w |' }).song, {
        hands: 'R',
        mode: 'tempo',
        tempo: 1,
        countIn: false,
      });
      e.start(0);
      expect(e.noteOn(60, 0.25).kind).toBe('hit');
      return [e.noteOn(60, 2.6).kind, e.noteOn(79, 3.6).kind]; // C4 jeszcze raz, G5 = duodecyma C4
    };
    expect(play('P C4q D4q E4q F4q | * G4w |')).toEqual(['ignored', 'ignored']);
    expect(play('C4q D4q E4q F4q | G4w |')).toEqual(['wrong', 'wrong']);
  });
});

/**
 * Sekwencja zdarzeń z nagrania diagnostycznego (Roland FP-10 przez iPhone, lewa ręka, tryb czekania): detektor
 * zgłasza alikwoty nuty basu (7., 5., 2. — D6, Gis5, E4 przy E3) o ramkę wcześniej niż samą nutę.
 */
describe('tryb „czekaj na mnie” — alikwoty pianina cyfrowego', () => {
  const left = parseSong({ ...def, id: 't-l', R: undefined, L: 'E3q D3q C3q D3q |' }).song;
  const wait = () => {
    const e = new ExerciseEngine(left, { hands: 'L', mode: 'wait', tempo: 1, countIn: false });
    e.start(0);
    return e;
  };

  it('alikwoty zgłoszone przed nutą basu nie są błędami', () => {
    const e = wait();
    for (const m of [86, 80, 64]) expect(e.noteOn(m, 1.0).kind).toBe('ignored');
    expect(e.noteOn(52, 1.06).kind).toBe('hit');
    e.update(2);
    expect(e.stats.wrong).toBe(0);
  });

  it('zła oktawa zamiast właściwej nuty jest błędem — po chwili, gdy nuta nie zabrzmiała', () => {
    const e = wait();
    expect(e.noteOn(64, 1.0).kind).toBe('ignored');
    e.update(1.2);
    expect(e.stats.wrong).toBe(0);
    e.update(1.6);
    expect(e.stats.wrong).toBe(1);
    expect(e.wrongLog[0]).toMatchObject({ midi: 64, time: 1.0, step: 0 });
    expect(e.noteOn(52, 2.0).kind).toBe('hit');
  });

  it('alikwot wybrzmiewającej nuty wraca po sekundzie — bez kary; inny dźwięk to błąd', () => {
    const e = wait();
    e.noteOn(52, 1.0);
    expect(e.noteOn(86, 2.4).kind).toBe('ignored');
    expect(e.noteOn(53, 2.5).kind).toBe('wrong');
  });

  it('składowa oktawę niżej przed nutą nie jest błędem', () => {
    const e = wait();
    e.noteOn(52, 1.0);
    expect(e.noteOn(38, 1.7).kind).toBe('ignored');
    expect(e.noteOn(50, 1.75).kind).toBe('hit');
    e.update(3);
    expect(e.stats.wrong).toBe(0);
  });

  it('odroczony błąd liczy się też na końcu ćwiczenia', () => {
    const e = wait();
    e.noteOn(52, 1.0);
    e.noteOn(50, 2.0);
    e.noteOn(48, 3.0);
    expect(e.noteOn(62, 4.0).kind).toBe('ignored'); // D4 — oktawa D3, które ma zabrzmieć
    expect(e.noteOn(50, 4.1).kind).toBe('hit');
    expect(e.done).toBe(true);
    expect(e.stats.wrong).toBe(0);
  });
});

describe('review 0.2: odroczenie i skok zegara', () => {
  const left = parseSong({ ...def, id: 't-l2', R: undefined, L: 'E3q D3q C3q D3q |' }).song;

  it('nuta basu zgłoszona pół sekundy po swoim alikwocie nadal go tłumaczy', () => {
    const e = new ExerciseEngine(left, { hands: 'L', mode: 'wait', tempo: 1, countIn: false });
    e.start(0);
    expect(e.noteOn(86, 1.0).kind).toBe('ignored');
    e.update(1.5);
    expect(e.noteOn(52, 1.5).kind).toBe('hit');
    e.update(2.5);
    expect(e.stats.wrong).toBe(0);
  });

  it('po skoku zegara (nowy kontekst audio) ćwiczenie w tempie liczy dalej', () => {
    const e = new ExerciseEngine(song, { hands: 'R', mode: 'tempo', tempo: 1, countIn: false });
    e.start(300);
    const t0 = e.beatToTime(0);
    expect(e.noteOn(60, t0 + 0.02).kind).toBe('hit');
    // kontekst audio odtworzony: zegar zaczyna od ~0,1 s zamiast od t0 + 0,5
    const delta = 0.1 - (t0 + 0.5);
    e.shiftClock(delta);
    expect(e.noteOn(62, e.beatToTime(1) + 0.01).grade).toBe('perfect');
    e.update(e.beatToTime(6));
    expect(e.done).toBe(true);
    expect(e.stats.wrong).toBe(0);
  });
});

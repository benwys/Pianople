import type { DetectorEvent } from '../../src/audio/PitchDetector';

/**
 * Błędy w strumieniu zdarzeń detektora: dla każdego dźwięku na przemian „on” i „off” (od „on”), czasy jednego dźwięku
 * nie maleją, żadne zdarzenie nie jest późniejsze niż ramka, która je zgłosiła. Pusta lista — strumień poprawny.
 */
export function eventStreamErrors(frames: { time: number; events: DetectorEvent[] }[]): string[] {
  const last = new Map<number, DetectorEvent>();
  const errs: string[] = [];
  const at = (e: DetectorEvent) => `${e.type} ${e.midi} @${e.time.toFixed(4)}`;
  for (const f of frames) {
    for (const e of f.events) {
      const p = last.get(e.midi);
      if (e.time > f.time + 1e-9) errs.push(`${at(e)}: później niż ramka ${f.time.toFixed(4)}`);
      if (p ? p.type === e.type : e.type !== 'on') errs.push(`${at(e)}: po ${p ? at(p) : 'początku'}`);
      if (p && e.time < p.time) errs.push(`${at(e)}: wcześniej niż ${at(p)}`);
      last.set(e.midi, e);
    }
  }
  return errs;
}

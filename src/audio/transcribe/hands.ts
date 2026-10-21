import type { TranscribedNote } from './notes';

/**
 * Podział nut z nagrania na ręce. Stała granica (np. C4) rozdziela melodię schodzącą w dół albo bas
 * idący w górę; tu dla każdej grupy równoczesnych dźwięków wybieramy podział, który mieści się w zasięgu
 * dłoni (≤ decyma), najmniej przesuwa ręce względem poprzednich pozycji i nie zabiera ręce dźwięku,
 * który ona wciąż trzyma.
 */

const SPAN = 14;
/** Koszt (na półton) przekroczenia granicy C4. */
const W = 2;

export function assignHands(notes: TranscribedNote[]): ('R' | 'L')[] {
  const order = notes.map((_, i) => i).sort((a, b) => notes[a].start - notes[b].start || notes[a].midi - notes[b].midi);
  const hands: ('R' | 'L')[] = new Array(notes.length).fill('R');
  let lh = 48;
  let rh = 69;
  // nuty trzymane: [koniec, wysokość, ręka]
  let held: { end: number; midi: number; hand: 'R' | 'L' }[] = [];
  for (let i = 0; i < order.length; ) {
    const t0 = notes[order[i]].start;
    const group: number[] = [];
    while (i < order.length && notes[order[i]].start - t0 < 0.035) group.push(order[i++]);
    group.sort((a, b) => notes[a].midi - notes[b].midi);
    held = held.filter((h) => h.end > t0 + 0.05);
    const p = group.map((g) => notes[g].midi);
    let best = { cost: Infinity, split: 0 };
    for (let split = 0; split <= p.length; split++) {
      const L = p.slice(0, split);
      const R = p.slice(split);
      // ręka razem z dźwiękami, które jeszcze trzyma
      const hl = [...L, ...held.filter((h) => h.hand === 'L').map((h) => h.midi)];
      const hr = [...R, ...held.filter((h) => h.hand === 'R').map((h) => h.midi)];
      let cost = 0;
      for (const [ns, own] of [
        [hl, L],
        [hr, R],
      ] as const) {
        if (!ns.length) continue;
        const span = Math.max(...ns) - Math.min(...ns);
        if (span > SPAN) cost += 40 * (span - SPAN);
        if (own.length > 5) cost += 60 * (own.length - 5);
      }
      if (L.length) cost += Math.abs(L.reduce((a, b) => a + b, 0) / L.length - lh);
      if (R.length) cost += Math.abs(R.reduce((a, b) => a + b, 0) / R.length - rh);
      // ręce się nie krzyżują: lewa poniżej trzymanych dźwięków prawej i odwrotnie
      const rLow = Math.min(...hr, 200);
      const lHigh = Math.max(...hl, -1);
      if (lHigh >= rLow) cost += 30 * (lHigh - rLow + 1);
      // granica C4 jako domyślny podział — przekraczana, gdy wymaga tego zasięg dłoni albo trzymane dźwięki
      for (const m of L) if (m >= 60) cost += W * (m - 59);
      for (const m of R) if (m < 60) cost += W * (60 - m);
      if (cost < best.cost) best = { cost, split };
    }
    const L = p.slice(0, best.split);
    const R = p.slice(best.split);
    group.forEach((g, j) => {
      const hand = j < best.split ? 'L' : 'R';
      hands[g] = hand;
      held.push({ end: notes[g].end, midi: notes[g].midi, hand });
    });
    if (L.length) lh = lh * 0.4 + (L.reduce((a, b) => a + b, 0) / L.length) * 0.6;
    if (R.length) rh = rh * 0.4 + (R.reduce((a, b) => a + b, 0) / R.length) * 0.6;
    // ręce trzymają rozsądny odstęp
    if (rh - lh < 7) {
      const mid = (rh + lh) / 2;
      lh = mid - 3.5;
      rh = mid + 3.5;
    }
  }
  return hands;
}

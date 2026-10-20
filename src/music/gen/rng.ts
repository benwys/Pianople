/** Deterministyczne losowanie: to samo ziarno daje zawsze to samo ćwiczenie (bez Math.random). */
export type Rng = () => number;

/** mulberry32 — szybki 32-bitowy generator o dobrej jakości dla takich zastosowań. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Skrót FNV-1a tekstu — ziarno z identyfikatora ćwiczenia. */
export function hashSeed(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function pick<T>(rng: Rng, items: readonly T[]): T {
  return items[Math.min(items.length - 1, Math.floor(rng() * items.length))];
}

/** Losowanie ważone; wagi ≤ 0 są pomijane. Zwraca undefined, gdy nie ma czego wybrać. */
export function weighted<T>(rng: Rng, items: readonly (readonly [T, number])[]): T | undefined {
  const total = items.reduce((s, [, w]) => s + Math.max(0, w), 0);
  if (total <= 0) return undefined;
  let x = rng() * total;
  for (const [v, w] of items) {
    if (w <= 0) continue;
    x -= w;
    if (x < 0) return v;
  }
  return items.filter(([, w]) => w > 0).at(-1)?.[0];
}

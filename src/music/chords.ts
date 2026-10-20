import { noteName, pitchClass, type NamingSystem } from './theory';

const QUALITIES: { iv: number[]; pl: (root: string) => string }[] = [
  { iv: [0, 4, 7], pl: (r) => `${r}-dur` },
  { iv: [0, 3, 7], pl: (r) => `${r.toLowerCase()}-moll` },
  { iv: [0, 3, 6], pl: (r) => `${r} zmniejszony` },
  { iv: [0, 4, 8], pl: (r) => `${r} zwiększony` },
  { iv: [0, 4, 7, 10], pl: (r) => `${r}7` },
  { iv: [0, 4, 10], pl: (r) => `${r}7` },
  { iv: [0, 4, 7, 11], pl: (r) => `${r}maj7` },
  { iv: [0, 3, 7, 10], pl: (r) => `${r.toLowerCase()}-moll 7` },
  { iv: [0, 3, 6, 9], pl: (r) => `${r}°7` },
  { iv: [0, 3, 6, 10], pl: (r) => `${r}ø7` },
  { iv: [0, 5, 7], pl: (r) => `${r}sus4` },
  { iv: [0, 2, 7], pl: (r) => `${r}sus2` },
  { iv: [0, 7], pl: (r) => `${r}5 (kwinta)` },
];

/** Nazwa współbrzmienia dla zbioru dźwięków (z przewrotem „/bas”), albo null. */
export function chordName(midis: number[], system: NamingSystem): string | null {
  if (midis.length < 2) return null;
  const sorted = [...midis].sort((a, b) => a - b);
  const pcs = [...new Set(sorted.map(pitchClass))];
  if (pcs.length < 2) return null;
  const bass = pitchClass(sorted[0]);
  for (const q of QUALITIES) {
    if (q.iv.length !== pcs.length) continue;
    for (const root of pcs) {
      const iv = pcs.map((p) => (p - root + 12) % 12).sort((a, b) => a - b);
      if (iv.every((v, i) => v === q.iv[i])) {
        const name = q.pl(noteName(root + 60, { system }));
        return bass === root ? name : `${name} / ${noteName(bass + 60, { system })}`;
      }
    }
  }
  if (pcs.length === 2) {
    const d = (pcs[1] - pcs[0] + 12) % 12;
    const names = ['', 'sekunda mała', 'sekunda wielka', 'tercja mała', 'tercja wielka', 'kwarta', 'tryton', 'kwinta', 'seksta mała', 'seksta wielka', 'septyma mała', 'septyma wielka'];
    return names[d] || null;
  }
  return null;
}

import { barOfBeat } from './bars';
import type { DynamicMark, Hairpin, PedalMark } from './marks';
import { parseTrack, type RawPedalMark } from './notation';
import { isBlack } from './theory';
import type { Hand, HandSelection, NoteEvent, Song, SongDef, SongStats, Step } from './types';

const EPS = 1e-6;

export function barLengthOf(timeSig: [number, number]): number {
  return (timeSig[0] * 4) / timeSig[1];
}

export function pulseOf(timeSig: [number, number]): number {
  const [num, den] = timeSig;
  if (den === 8 && num % 3 === 0) return 1.5;
  return 4 / den;
}

export function parseSong(def: SongDef): { song: Song; errors: string[] } {
  const barLength = barLengthOf(def.timeSig);
  const errors: string[] = [];
  const notes: NoteEvent[] = [];
  const hands: Hand[] = [];
  const lengths: number[] = [];
  const pedalRaw: Array<RawPedalMark & { where: string }> = [];
  const dynamicsRaw: DynamicMark[] = [];
  const hairpinsRaw: Hairpin[] = [];
  let pickup: number | null = null;

  for (const hand of ['R', 'L'] as Hand[]) {
    const src = def[hand];
    if (!src) continue;
    hands.push(hand);
    const voices = Array.isArray(src) ? src : [src];
    voices.forEach((voiceSrc, voice) => {
      const parsed = parseTrack(voiceSrc, barLength);
      for (const e of parsed.errors) errors.push(`${def.id} [${hand}${voice + 1}] ${e}`);
      if (pickup === null) pickup = parsed.pickup;
      else if (Math.abs(pickup - parsed.pickup) > EPS) {
        errors.push(`${def.id} [${hand}${voice + 1}] przedtakt ${parsed.pickup} ≠ ${pickup}`);
      }
      lengths.push(parsed.length);
      for (const n of parsed.notes) {
        notes.push({ id: 0, midi: n.midi, start: n.start, dur: n.dur, hand, voice, finger: n.finger, spelling: n.spelling });
      }
      for (const p of parsed.pedal) pedalRaw.push({ ...p, where: `${hand}${voice + 1}` });
      for (const d of parsed.dynamics) dynamicsRaw.push({ ...d, hand });
      for (const h of parsed.hairpins) hairpinsRaw.push({ ...h, hand });
    });
  }

  const totalBeats = Math.max(0, ...lengths);
  if (lengths.some((l) => Math.abs(l - totalBeats) > EPS)) {
    errors.push(`${def.id}: głosy mają różne długości (${lengths.join(', ')})`);
  }
  const songPickup = pickup ?? 0;
  const pedal = validatePedal(def, pedalRaw, songPickup, barLength, totalBeats, errors);
  const dynamics = uniqueMarks(dynamicsRaw, (d) => `${d.beat}:${d.level}:${d.hand}`).sort(
    (a, b) => a.beat - b.beat || a.hand.localeCompare(b.hand),
  );
  const hairpins = uniqueMarks(hairpinsRaw, (h) => `${h.start}:${h.end}:${h.kind}:${h.hand}`).sort(
    (a, b) => a.start - b.start || a.end - b.end || a.hand.localeCompare(b.hand),
  );

  notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
  notes.forEach((n, i) => (n.id = i));

  const range: [number, number] = notes.length
    ? [Math.min(...notes.map((n) => n.midi)), Math.max(...notes.map((n) => n.midi))]
    : [60, 72];

  const song: Song = {
    ...def,
    notes,
    totalBeats,
    barLength,
    pickup: pickup ?? 0,
    pulse: pulseOf(def.timeSig),
    hands,
    range,
    stats: { noteCount: 0, seconds: 0, notesPerSecond: 0, maxChord: 0, blackKeys: 0, span: 0, complexity: 0 },
  };
  if (pedal.length) song.pedal = pedal;
  if (dynamics.length) song.dynamics = dynamics;
  if (hairpins.length) song.hairpins = hairpins;
  song.stats = computeStats(song);
  return { song, errors };
}

function uniqueMarks<T>(items: T[], key: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const k = key(item);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Scala pedał z obu rąk i sprawdza kolejność: `*`/`^` wymagają wciśniętego pedału. */
function validatePedal(
  def: SongDef,
  raw: Array<RawPedalMark & { where: string }>,
  pickup: number,
  barLength: number,
  totalBeats: number,
  errors: string[],
): PedalMark[] {
  const marks = uniqueMarks(raw, (m) => `${m.beat}:${m.kind}`).sort((a, b) => a.beat - b.beat);
  let pressed = false;
  for (const mark of marks) {
    if (mark.kind === 'down') {
      pressed = true;
      continue;
    }
    if (!pressed) {
      const bar = barOfBeat({ pickup, barLength, totalBeats }, mark.beat);
      errors.push(`${def.id} [${mark.where}] takt ${bar}: „${mark.kind === 'up' ? '*' : '^'}” bez wciśniętego pedału`);
    }
    if (mark.kind === 'up') pressed = false;
  }
  return marks.map(({ beat, kind }) => ({ beat, kind }));
}

const cache = new Map<string, Song>();

export function buildSong(def: SongDef): Song {
  const hit = cache.get(def.id);
  if (hit && hit.R === def.R && hit.L === def.L) return hit;
  const { song, errors } = parseSong(def);
  if (errors.length) console.warn(errors.join('\n'));
  cache.set(def.id, song);
  return song;
}

export function filterHands(notes: NoteEvent[], hands: HandSelection): NoteEvent[] {
  return hands === 'both' ? notes : notes.filter((n) => n.hand === hands);
}

/** Grupuje nuty o wspólnym początku w kroki (tryb „czekaj na mnie”). */
export function computeSteps(notes: NoteEvent[]): Step[] {
  const steps: Step[] = [];
  for (const n of notes) {
    const last = steps[steps.length - 1];
    // ten sam dźwięk w obu rękach/głosach zostaje w kroku dwa razy: to dwie oceniane nuty, ale jedno uderzenie
    if (last && Math.abs(last.start - n.start) < EPS) last.notes.push(n);
    else steps.push({ index: steps.length, start: n.start, notes: [n] });
  }
  return steps;
}

/** Ile razy dłoń musi zmienić pozycję (nuty wychodzą poza zasięg ~5 palców). */
function positionShifts(notes: NoteEvent[]): number {
  let shifts = 0;
  for (const hand of ['R', 'L'] as const) {
    let lo = Infinity;
    let hi = -Infinity;
    for (const n of notes) {
      if (n.hand !== hand) continue;
      const nlo = Math.min(lo, n.midi);
      const nhi = Math.max(hi, n.midi);
      if (nhi - nlo > 8) {
        shifts++;
        lo = n.midi;
        hi = n.midi;
      } else {
        lo = nlo;
        hi = nhi;
      }
    }
  }
  return shifts;
}

export function computeStats(song: Song): SongStats {
  const notes = song.notes;
  const seconds = (song.totalBeats * 60) / song.bpm;
  const steps = computeSteps(notes);
  const maxChord = Math.max(0, ...steps.map((s) => s.notes.length));
  let handChord = 0;
  for (const st of steps) {
    for (const h of ['R', 'L']) handChord = Math.max(handChord, st.notes.filter((n) => n.hand === h).length);
  }
  const blackKeys = notes.filter((n) => isBlack(n.midi)).length;
  const span = song.range[1] - song.range[0];
  const nps = seconds > 0 ? notes.length / seconds : 0;
  const minDur = Math.min(4, ...notes.map((n) => n.dur));
  const shiftsPerMin = seconds > 0 ? positionShifts(notes) / (seconds / 60) : 0;
  const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
  const raw =
    clamp(14 * (nps - 1), 0, 50) +
    (song.hands.length > 1 ? 8 : 0) +
    (handChord >= 3 ? 8 : 0) +
    (notes.length ? (blackKeys / notes.length) * 30 : 0) +
    clamp((span - 12) * 0.5, 0, 15) +
    (minDur < 0.5 ? 8 : minDur < 1 ? 3 : 0) +
    clamp(shiftsPerMin * 1.2, 0, 15) +
    clamp(notes.length / 40, 0, 8);
  return {
    noteCount: notes.length,
    seconds,
    notesPerSecond: nps,
    maxChord,
    blackKeys,
    span,
    complexity: Math.round(raw),
  };
}

export function beatsToSeconds(beats: number, bpm: number): number {
  return (beats * 60) / bpm;
}

/** Zakres klawiatury do pokazania: od C do C, min. dwie oktawy. */
export function displayRange(lo: number, hi: number, minWhite = 15): [number, number] {
  const startsAt = (m: number) => ((m % 12) + 12) % 12 === 0;
  const endsAt = startsAt;
  let a = lo;
  let b = hi;
  while (!startsAt(a)) a--;
  while (!endsAt(b)) b++;
  const whiteCount = () => {
    let c = 0;
    for (let m = a; m <= b; m++) if (!isBlack(m)) c++;
    return c;
  };
  let toggle = false;
  while (whiteCount() < minWhite) {
    if (toggle) {
      b++;
      while (!endsAt(b)) b++;
    } else {
      a--;
      while (!startsAt(a)) a--;
    }
    toggle = !toggle;
  }
  return [Math.max(21, a), Math.min(108, b)];
}

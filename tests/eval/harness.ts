/// <reference types="node" />
/**
 * Wspólne elementy ewaluacji detektora: nagłówek raportu (wersja kodu, progi, częstotliwość), brak danych jako błąd,
 * złote liczby z tolerancją per fragment (tests/eval/golden.json) i wyniki do porównania parami (tests/eval/compare.ts).
 *
 *   EVAL_UPDATE=1       — zapisuje bieżące wyniki jako złote (z porównaniem do poprzednich w historii)
 *   EVAL_OUT=plik.json  — dopisuje wyniki per nuta do pliku (porównanie dwóch wersji: npm run eval:compare a.json b.json)
 *   EVAL_ALLOW_MISSING=1 — brak nagrań nie jest błędem (wtedy nic się nie liczy); albo lista zbiorów: maestro,phone,synth
 *   SR=44100            — częstotliwość próbkowania (domyślnie 48 kHz jak w telefonach)
 *   TIMING=50           — ćwiczenie: odchyłki grającego od nut, σ w ms (0 — gra idealnie z nutami)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { expect } from 'vitest';
import { PitchDetector, resolveTuning, tuningHash, type Tuning } from '../../src/audio/PitchDetector';
import { mcnemar, bootstrapDiff, type ClipResult } from './stats';

export const EVAL_SR = Number(process.env.SR ?? 48000);
export const TUNE: Partial<Tuning> | undefined = process.env.TUNE ? (JSON.parse(process.env.TUNE) as Partial<Tuning>) : undefined;
export const POLY = process.env.POLY ? Number(process.env.POLY) : undefined;
const GOLDEN = new URL('./golden.json', import.meta.url);

/** Ustawienia detektora w ewaluacji (progi z `TUNE`, polifonia z `POLY`, inaczej domyślne jak w aplikacji). */
export function detectorOptions(): { tuning?: Partial<Tuning>; maxPolyphony?: number } {
  return { ...(TUNE ? { tuning: TUNE } : {}), ...(POLY ? { maxPolyphony: POLY } : {}) };
}

function git(args: string[]): string {
  try {
    return execFileSync('git', args, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}

/** Wersja kodu: skrót commita, „+zmiany” przy niezatwierdzonych zmianach w src/. */
export function codeVersion(): string {
  const sha = git(['rev-parse', '--short', 'HEAD']) || '?';
  return git(['status', '--porcelain', '--', 'src']) ? `${sha}+zmiany` : sha;
}

/** Nagłówek raportu — wynik da się odtworzyć: kod, progi (odcisk i nadpisania), częstotliwość, polifonia. */
export function reportHeader(rate = `${EVAL_SR} Hz`): string {
  const det = new PitchDetector({ sampleRate: EVAL_SR, ...detectorOptions() });
  const s = det.settings;
  return (
    `kod ${codeVersion()}, progi ${tuningHash(resolveTuning(TUNE))}${TUNE ? ` TUNE=${JSON.stringify(TUNE)}` : ' (domyślne)'}, ` +
    `${rate}, MIDI ${s.minMidi}–${s.maxMidi}, polifonia ${s.maxPolyphony}`
  );
}

/** Pobranie zbiorów, których brak może zgłosić `requireData`. */
export const DATA_HINTS = {
  maestro: 'nagrania MAESTRO: scripts/eval/fetch-maestro.sh (katalog PIANOPLE_EVAL_DIR)',
  phone: 'nagrania diagnostyczne z telefonu: scripts/fetch-diag.sh (katalog PIANOPLE_DIAG_DIR albo PHONE_REC)',
  synth: 'nagrania renderowane próbkami: scripts/eval/render-synth.sh (katalog PIANOPLE_SYNTH_DIR)',
} as const;

/**
 * Brak nagrań to błąd — ewaluacja bez danych nie może „przejść”. `EVAL_ALLOW_MISSING=1` pomija każdy brak,
 * `EVAL_ALLOW_MISSING=synth,phone` tylko wymienione zbiory.
 */
export function requireData<T>(set: keyof typeof DATA_HINTS, items: T[]): T[] {
  const allow = process.env.EVAL_ALLOW_MISSING?.split(',') ?? [];
  if (items.length || allow.includes('1') || allow.includes(set)) return items;
  throw new Error(`Brak danych ewaluacji — ${DATA_HINTS[set]}. EVAL_ALLOW_MISSING=${set} pomija ten zbiór.`);
}

interface Golden {
  sr: number;
  tuningHash: string;
  detector: { minMidi: number; maxMidi: number; maxPolyphony: number };
  updated: string;
  code: string;
  suites: Record<string, Record<string, ClipResult[]>>;
  history: { date: string; code: string; tuningHash: string; suite: string; variant: string; summary: string; vsPrevious?: string }[];
}

export function loadGolden(): Golden | null {
  return existsSync(GOLDEN) ? (JSON.parse(readFileSync(GOLDEN, 'utf8')) as Golden) : null;
}

/** Złote liczby obowiązują tylko dla domyślnej konfiguracji na pełnym zbiorze. */
function comparable(): boolean {
  const env = process.env;
  return !TUNE && !POLY && !env.CLIPS && !env.PHONE_REC && !env.PHONE_LATENCY && env.PHONE_STAMP !== '0' && env.TIMING === undefined;
}

/** Porównywane liczby: więcej = lepiej, mniej = lepiej (ćwiczenie: trafienia w czasie, przedwczesne, zaliczone widma). */
const KEYS = {
  practice: { up: ['hits'], down: ['wrong', 'early', 'phHit'] },
  free: { up: ['tp'], down: ['fp'] },
  phone: { up: ['hits'], down: ['wrong'] },
} as const;
const LABEL: Record<string, string> = { hits: 'trafione', wrong: 'błędne', early: 'przedwczesne', phHit: 'zaliczone widma', tp: 'trafione', fp: 'fałszywe' };
const signed = (x: number) => `${x >= 0 ? '+' : ''}${x}`;

const sum = (r: ClipResult[], k: keyof ClipResult) => r.reduce((a, c) => a + (Number(c[k]) || 0), 0);

/** Tolerancje: per fragment i dla całego wariantu (wynik jest deterministyczny — różnica to zmiana kodu). */
function tolerance(total: number, perClip: boolean): { hits: number; wrong: number } {
  return perClip ? { hits: Math.max(3, Math.ceil(total * 0.015)), wrong: Math.max(2, Math.ceil(total * 0.005)) } : { hits: Math.max(5, Math.ceil(total * 0.004)), wrong: Math.max(3, Math.ceil(total * 0.002)) };
}

/**
 * Porównanie ze złotymi liczbami (albo ich zapis przy EVAL_UPDATE=1). Spadek trafień albo wzrost błędów ponad
 * tolerancję — per fragment lub w sumie — kończy test błędem z listą fragmentów. Wynik lepszy ponad tolerancję
 * tylko przypomina o aktualizacji.
 */
export function checkGolden(suite: 'practice' | 'free' | 'phone', variant: string, results: ClipResult[]): string[] {
  writeOut(suite, variant, results);
  if (!comparable()) return ['(złote liczby pominięte: niestandardowa konfiguracja albo podzbiór)'];
  const golden = loadGolden();
  if (process.env.EVAL_UPDATE) return [updateGolden(golden, suite, variant, results)];
  const old = golden?.suites[suite]?.[variant];
  if (!golden || !old) return [`(brak złotych liczb dla ${suite}/${variant} — EVAL_UPDATE=1 je zapisze)`];
  if (suite !== 'phone') expect(golden.sr, 'złote liczby policzono przy innej częstotliwości').toBe(EVAL_SR);
  const notes: string[] = [];
  const fails: string[] = [];
  const { up, down } = KEYS[suite];
  const keys = [...up, ...down];
  /** Odstępstwa `r` od złotych `g` ponad tolerancję: pogorszenia do `fails`, czy coś jest lepsze. */
  const judge = (who: string, d: Record<string, number>, now: Record<string, number>, tol: { hits: number; wrong: number }) => {
    let better = false;
    for (const k of up) {
      if (d[k] < -tol.hits) fails.push(`${who}: ${LABEL[k]} ${now[k]} (${signed(d[k])}, tolerancja −${tol.hits})`);
      if (d[k] > tol.hits) better = true;
    }
    for (const k of down) {
      if (d[k] > tol.wrong) fails.push(`${who}: ${LABEL[k]} ${now[k]} (${signed(d[k])}, tolerancja +${tol.wrong})`);
      if (d[k] < -tol.wrong) better = true;
    }
    return better;
  };
  for (const r of results) {
    const g = old.find((x) => x.name === r.name);
    if (!g) {
      fails.push(`${r.name}: brak w złotych liczbach`);
      continue;
    }
    const d = Object.fromEntries(keys.map((k) => [k, Number(r[k] ?? 0) - Number(g[k] ?? 0)]));
    const now = Object.fromEntries(keys.map((k) => [k, Number(r[k] ?? 0)]));
    if (judge(r.name, d, now, tolerance(Number(g.total ?? g.ref ?? 0), true))) notes.push(`${r.name}: lepiej niż złote (${keys.map((k) => `${LABEL[k]} ${signed(d[k])}`).join(', ')})`);
  }
  const D = Object.fromEntries(keys.map((k) => [k, sum(results, k) - sum(old, k)]));
  const NOW = Object.fromEntries(keys.map((k) => [k, sum(results, k)]));
  judge('razem', D, NOW, tolerance(sum(old, suite === 'free' ? 'ref' : 'total'), false));
  const diffs = keys.map((k) => `${LABEL[k]} ${signed(D[k])}`);
  if (suite !== 'free') {
    const p = mcnemar(old, results);
    diffs[0] += ` (utracone ${p.lost}, nowe ${p.gained}, McNemar p=${p.p.toFixed(3)})`;
  }
  notes.unshift(`względem złotych: ${diffs.join(', ')}`);
  if (notes.length > 1) notes.push('wyniki lepsze od złotych — warto je zapisać: EVAL_UPDATE=1');
  expect(fails, `${suite}/${variant} gorzej niż złote liczby:\n${fails.join('\n')}`).toEqual([]);
  return notes;
}

function updateGolden(golden: Golden | null, suite: string, variant: string, results: ClipResult[]): string {
  const det = new PitchDetector({ sampleRate: EVAL_SR });
  // nagrania z telefonu mają własną częstotliwość — ich zapis nie unieważnia liczb MAESTRO
  const keep = golden && (golden.sr === EVAL_SR || suite === 'phone');
  const g: Golden = keep ? golden : { sr: EVAL_SR, tuningHash: '', detector: det.settings, updated: '', code: '', suites: {}, history: [] };
  const prev = g.suites[suite]?.[variant];
  let vs: string | undefined;
  if (prev && suite !== 'free') {
    const p = mcnemar(prev, results);
    const [lo, hi] = bootstrapDiff(prev, results);
    vs =
      `trafione ${signed(sum(results, 'hits') - sum(prev, 'hits'))} (utracone ${p.lost}, nowe ${p.gained}, McNemar p=${p.p.toFixed(3)}, CI95 ${(lo * 100).toFixed(2)}..${(hi * 100).toFixed(2)} p.p.), ` +
      KEYS[suite as 'practice' | 'phone'].down.map((k) => `${LABEL[k]} ${signed(sum(results, k) - sum(prev, k))}`).join(', ');
  }
  g.tuningHash = tuningHash(resolveTuning());
  g.detector = { minMidi: det.settings.minMidi, maxMidi: det.settings.maxMidi, maxPolyphony: det.settings.maxPolyphony };
  g.updated = new Date().toISOString().slice(0, 10);
  g.code = codeVersion();
  g.suites[suite] ??= {};
  g.suites[suite][variant] = results;
  const summary =
    suite === 'free'
      ? `tp ${sum(results, 'tp')}/${sum(results, 'ref')}, wykryte ${sum(results, 'est')}`
      : `trafione ${sum(results, 'hits')}/${sum(results, 'total')}, ` + KEYS[suite as 'practice' | 'phone'].down.map((k) => `${LABEL[k]} ${sum(results, k)}`).join(', ');
  g.history.push({ date: g.updated, code: g.code, tuningHash: g.tuningHash, suite, variant, summary, ...(vs ? { vsPrevious: vs } : {}) });
  writeFileSync(GOLDEN, JSON.stringify(g, null, 1) + '\n');
  return `zapisano złote liczby ${suite}/${variant}${vs ? ` — względem poprzednich: ${vs}` : ''}`;
}

/** Wyniki per nuta do porównania parami dwóch wersji (EVAL_OUT). */
function writeOut(suite: string, variant: string, results: ClipResult[]): void {
  const path = process.env.EVAL_OUT;
  if (!path) return;
  const all = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>) : {};
  all[`${suite}/${variant}`] = { code: codeVersion(), sr: EVAL_SR, tuning: TUNE ?? null, clips: results };
  writeFileSync(path, JSON.stringify(all));
}

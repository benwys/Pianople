/**
 * Odtwarzanie nagrań diagnostycznych z telefonu (Ustawienia → Mikrofon → Diagnostyka) przez ten sam detektor
 * i silnik ćwiczeń co w aplikacji:
 *
 *   npm run eval -- tests/eval/phone                        (wszystkie z ~/data/pianople-diag, złote liczby)
 *   PHONE_REC=plik.wav|katalog npm run eval -- tests/eval/phone
 *
 * Najpierw „wiernie” (podpowiedzi z nut dokładnie jak na żywo — sprawdza, czy offline wychodzi to samo), potem
 * w pętli z silnikiem ćwiczeń (jak w aplikacji) — tak sprawdza się zmiany detektora albo progów (`TUNE='{…}'`);
 * wynik pętli dla całego katalogu porównywany ze złotymi liczbami (tests/eval/harness.ts).
 * `PHONE_DEBUG=1` wypisuje decyzje detektora wokół każdej błędnej nuty, `PHONE_SPAN=17.9,18.4` — wszystkie ramki
 * z tego przedziału (zegar AudioContext, jak w raporcie): wybrane dźwięki z siłą, aktywne, zdarzenia, powody odrzucenia.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { it } from 'vitest';
import { decodeDiagWav } from '../../src/audio/diag';
import { noteName } from '../../src/music/theory';
import { matchEvents, replay } from '../helpers/diagReplay';
import { checkGolden, POLY, reportHeader, requireData, TUNE } from './harness';
import type { ClipResult } from './stats';

const REC = process.env.PHONE_REC ?? process.env.PIANOPLE_DIAG_DIR ?? join(homedir(), 'data', 'pianople-diag');
/** `PHONE_LATENCY=0.08` — ustawiona kompensacja zamiast zapisanej (s); `PHONE_STAMP=0` — podpowiedź bez znacznika czasu. */
const LATENCY = process.env.PHONE_LATENCY ? Number(process.env.PHONE_LATENCY) : undefined;
const STAMP = process.env.PHONE_STAMP !== '0';
const DEBUG = !!process.env.PHONE_DEBUG;
const SPAN = process.env.PHONE_SPAN?.split(',').map(Number);

const nm = (m: number) => `${noteName(m, { system: 'pl', octave: true })}(${m})`;
const ms = (s: number) => `${Math.round(s * 1000)}`;

function files(p: string): string[] {
  if (!existsSync(p)) return [];
  if (statSync(p).isDirectory()) return readdirSync(p).filter((f) => f.endsWith('.wav')).sort().map((f) => join(p, f));
  return [p];
}

function pct(p: number, v: number[]): number {
  const s = [...v].sort((x, y) => x - y);
  return s.length ? s[Math.min(s.length - 1, Math.floor(p * (s.length - 1)))] : NaN;
}

function report(path: string, results: ClipResult[]) {
  const { sampleRate, samples, meta } = decodeDiagWav(new Uint8Array(readFileSync(path)));
  const ctx = meta.context as Record<string, unknown>;
  const settings = (ctx.settings ?? {}) as Record<string, unknown>;
  const dur = samples.length / sampleRate;
  const lines: string[] = [];
  const log = (s = '') => lines.push(s);
  log(`\n═══ ${path.split('/').pop()} — ${dur.toFixed(1)} s, ${sampleRate} Hz, wersja ${ctx.appVersion ?? '?'}`);
  log(`    ${String(ctx.userAgent ?? '').slice(0, 110)}`);
  log(
    `    czułość ${meta.init.sensitivity}, A4 ${meta.init.a4}, opóźnienie ${ms(meta.init.latency)} ms; metronom ${settings.metronome ? `wł. (${settings.metronomeVolume})` : 'wył.'}; mikrofon: ${JSON.stringify((ctx.track as { label?: string } | null)?.label ?? '?')}`,
  );
  let peak = 0;
  let clip = 0;
  for (const x of samples) {
    const a = Math.abs(x);
    if (a > peak) peak = a;
    if (a > 0.99) clip++;
  }
  const lv = meta.levels.map((l) => l[1]);
  log(`    poziom: tło (p10) ${pct(0.1, lv).toFixed(0)} dB, mediana ${pct(0.5, lv).toFixed(0)} dB, szczyt ${(20 * Math.log10(peak + 1e-9)).toFixed(1)} dBFS, przesterowane próbki: ${clip}`);
  if (meta.resets?.length) log(`    ponowne uruchomienia mikrofonu w trakcie: ${meta.resets.length}`);

  const live = meta.events;
  const faithful = replay(meta, samples, false, TUNE);
  const liveOn = live.filter((e) => e.type === 'on');
  const offOn = faithful.events.filter((e) => e.type === 'on');
  log(`    detektor: na żywo ${liveOn.length} włączeń, offline ${offOn.length}, zgodnych ${matchEvents(liveOn, offOn)}`);

  if (SPAN) {
    for (const { t, f } of faithful.frames) {
      if (t < SPAN[0] || t > SPAN[1]) continue;
      const det = (f.detected ?? []).map((m, i) => `${m}:${(f.detectedSal![i] * 1000).toFixed(2)}`).join(' ');
      const rej = (f.rejected ?? []).map((x) => `${x.midi}:${x.why}`).join(' ');
      const ev = f.events.map((e) => `${e.type}${e.midi}${e.why ? '/' + e.why : ''}`).join(' ');
      log(`    ${t.toFixed(3)} ${f.levelDb.toFixed(0)} dB det=[${det}] act=[${f.active.join(',')}]${ev ? ' ▶ ' + ev : ''}  ${rej}`);
    }
  }

  const loop = replay(meta, samples, true, { tuning: TUNE, latency: LATENCY, stamp: STAMP, detector: POLY ? { maxPolyphony: POLY } : undefined });
  const notes = meta.marks.filter((m) => m.kind === 'note');
  const clicks = meta.marks.filter((m) => m.kind === 'synth' && m.data?.kind === 'click').map((m) => Number(m.data!.when));
  const synthNotes = meta.marks.filter((m) => m.kind === 'synth' && m.data?.kind !== 'click');
  log(`    syntezator: ${clicks.length} kliknięć metronomu, ${synthNotes.length} dźwięków`);
  // mikrofon słyszy głośnik: opóźnienie kliknięć to kompensacja, jakiej potrzebuje to urządzenie (Ustawienia → Opóźnienie)
  const heard = loop.clicks.filter((c) => c.delay !== null).map((c) => c.delay!);
  if (loop.clicks.length) {
    log(`    kliknięcia w mikrofonie: ${heard.length}/${loop.clicks.length}, opóźnienie mediana ${ms(pct(0.5, heard))} ms (p10 ${ms(pct(0.1, heard))}, p90 ${ms(pct(0.9, heard))}), ustawione ${ms(meta.init.latency)} ms`);
  }
  for (const [i, x] of loop.engines.entries()) {
    const d = x.run.mark.data!;
    const liveNotes = notes.filter((m) => m.t >= x.run.mark.t && m.t <= x.run.end);
    const liveWrong = liveNotes.filter((m) => m.data!.kind === 'wrong');
    const liveHits = liveNotes.filter((m) => m.data!.kind === 'hit').length;
    const st = x.engine.stats;
    const hitsArr = x.engine.notes.map((n) => (x.engine.marks.get(n.id)?.state === 'hit' ? '1' : '0')).join('');
    results.push({ name: `${basename(path, '.wav')}#${i + 1}`, hits: st.hits, total: st.total, wrong: st.wrong, hitsArr });
    log(`\n  ćwiczenie ${i + 1}: ${d.song} takty ${d.from}–${d.to}, ${d.mode === 'wait' ? 'czekaj na mnie' : 'w tempie'} ×${d.tempo}, ręce ${d.hands}${d.auto ? ' (pokaz)' : ''}`);
    log(`    na żywo: trafione ${liveHits}/${st.total}, błędne ${liveWrong.length}   offline: trafione ${st.hits}/${st.total}, błędne ${st.wrong}`);
    const hist = new Map<number, number>();
    for (const w of x.wrong) hist.set(w.midi, (hist.get(w.midi) ?? 0) + 1);
    log(`    błędne wg wysokości: ${[...hist].sort((a, b) => b[1] - a[1]).map(([m, n]) => `${nm(m)}×${n}`).join(' ')}`);
    const played = new Set(x.engine.notes.map((n) => n.midi));
    for (const w of x.wrong) {
      const near = clicks.length ? Math.min(...clicks.map((c) => Math.abs(c - w.time))) : Infinity;
      const hit = [...x.engine.marks.entries()].filter(([, m]) => m.state === 'hit' && m.time !== undefined && Math.abs(m.time - w.time) < 1.5);
      const rel = hit
        .map(([id, m]) => {
          const n = x.engine.notes.find((q) => q.id === id)!;
          return `${w.midi - n.midi >= 0 ? '+' : ''}${w.midi - n.midi}@${ms(w.time - m.time!)}`;
        })
        .slice(-3)
        .join(',');
      log(
        `    ✗ ${nm(w.midi).padEnd(9)} ${w.time.toFixed(3)} s  ${w.why ?? ''}${played.has(w.midi) ? ' [w nutach]' : ''}  klik ${near < 1 ? ms(near) + ' ms' : '—'}  względem trafionych: ${rel || '—'}`,
      );
      if (DEBUG) {
        for (const { t, f } of loop.frames) {
          if (t < w.time - 0.05 || t > w.time + 0.25) continue;
          const rej = (f.rejected ?? []).map((r) => `${r.midi}:${r.why}`).join(' ');
          log(`        ${t.toFixed(3)} det=[${(f.detected ?? []).join(',')}] act=[${f.active.join(',')}] ${f.onset !== undefined ? `onset@${f.onset.toFixed(3)} ` : ''}${rej}`);
        }
      }
    }
  }

  const health = meta.marks.filter((m) => ['mic', 'ctx', 'track', 'vis', 'page', 'device', 'stall', 'recover', 'error'].includes(m.kind));
  if (health.length) {
    log(`\n  dziennik mikrofonu:`);
    for (const h of health) log(`    ${h.t.toFixed(2)} ${h.kind} ${JSON.stringify(h.data ?? {})}`);
  }
  console.log(lines.join('\n'));
}

it('nagrania diagnostyczne z telefonu', () => {
  const list = requireData('phone', files(REC));
  console.log(`telefon — ${reportHeader('częstotliwość z nagrania')}`);
  const results: ClipResult[] = [];
  for (const f of list) report(f, results);
  if (!results.length) return;
  const sum = (k: 'hits' | 'total' | 'wrong') => results.reduce((s, r) => s + r[k]!, 0);
  const notes = checkGolden('phone', 'pętla', results);
  console.log(`\nrazem (pętla z silnikiem): trafione ${sum('hits')}/${sum('total')}, błędne ${sum('wrong')}\n  ${notes.join('\n  ')}`);
});

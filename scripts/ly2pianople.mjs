#!/usr/bin/env node
/*
 * ly2pianople.mjs — prosty konwerter pojedynczego głosu LilyPond na notację Pianople.
 *
 * Użycie:
 *   node scripts/ly2pianople.mjs utwor.ly --var upper [--voice 0] [--staff upper] [--json]
 *
 * Skrypt nie wymaga LilyPonda ani żadnych zależności. Obsługuje podzbiór LilyPonda
 * używany w prostych utworach fortepianowych z Mutopia Project:
 *   - \relative (z akordami, znakami ' i ,) oraz \absolute (bezwzględne),
 *   - wysokości holenderskie (cis, bes) i angielskie (cs, bf) — tryb z \include "english.ly",
 *   - długości w h q e s, kropki, wiązania ~, pauzy r i odstępy s,
 *   - akordy <...>, \tuplet 3/2 i \times 2/3,
 *   - \repeat volta z \alternative (rozwijane) i \repeat unfold,
 *   - \partial, \time, \change Staff, << ... \\ ... >>.
 *   - pedał (\sustainOn, \sustainOff, \sustainOff\sustainOn jako ^) i dynamika (\pp…\ff,
 *     \<, \>, \!) — znaczniki trafiają przed nutę, do której są przypięte w źródle.
 *
 * Wyjście: jedna linia notacji Pianople z kompletnymi taktami (pauzy dopełniające).
 * Dla wyrażeń wielogłosowych wybierz głos przez --voice (numeracja od 0) albo użyj
 * --json, które wypisuje wszystkie głosy z czasami w ćwierćnutach i znacznikami.
 * --staff filtruje nuty po aktualnym staffie (przydatne przy \change Staff).
 *
 * Uwaga: ozdobniki (\grace, \slashedGrace, \acciaccatura, \appoggiatura) są pomijane, tryle i mordenty
 * zamieniane na nutę główną, a łuki i palcowanie ignorowane — tak jak wymaga
 * format Pianople. Skrypt jest narzędziem pomocniczym, nie pełnym parserem LilyPonda.
 */
import { readFileSync } from 'node:fs';

const LETTERS = 'cdefgab';
const NATURAL = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
const DUTCH = { is: 1, es: -1, isis: 2, eses: -2 };
const ENGLISH = { s: 1, f: -1, ss: 2, ff: -2 };
const DUR_NAMES = { 4: 'w', 2: 'h', 1: 'q', 0.5: 'e', 0.25: 's' };
const DYNAMIC_CMDS = { '\\pp': 'pp', '\\p': 'p', '\\mp': 'mp', '\\mf': 'mf', '\\f': 'f', '\\ff': 'ff' };
const PEDAL_CMDS = { '\\sustainOn': 'on', '\\sustainOff': 'off' };
const HAIRPIN_CMDS = { '\\<': 'cresc', '\\>': 'dim' };
const ORNAMENTS = new Set([
  '\\turn', '\\reverseturn', '\\mordent', '\\prall', '\\trill', '\\fermata', '\\shortfermata',
  '\\longfermata', '\\arpeggio', '\\arpeggioBracket', '\\staccato', '\\tenuto', '\\accent',
  '\\portato', '\\upbow', '\\downbow', '\\harmonic', '\\open', '\\stopped', '\\snapPizzicato',
  '\\thumb', '\\dim', '\\cresc', '\\decresc', '\\p', '\\pp',
]);

/** Znacznik nutowy z komendy LilyPonda albo null. */
function markerFor(tok) {
  if (Object.hasOwn(DYNAMIC_CMDS, tok)) return { type: 'dynamic', level: DYNAMIC_CMDS[tok] };
  if (Object.hasOwn(PEDAL_CMDS, tok)) return { type: 'pedal', kind: PEDAL_CMDS[tok] };
  if (Object.hasOwn(HAIRPIN_CMDS, tok)) return { type: 'hairpin', kind: HAIRPIN_CMDS[tok] };
  if (tok === '\\!') return { type: 'hairpinEnd' };
  return null;
}

/** Czy token jest wysokością (a nie identyfikatorem, np. doubleSlurs)? */
function isPitchToken(t) {
  if (!/^[a-g]/.test(t ?? '')) return false;
  let i = 1;
  const m = /^(?:isis|eses|ses|is|es|ss|ff|s|f)/.exec(t.slice(1));
  if (m) i += m[0].length;
  if (t[i] === '!' || t[i] === '?') i++;
  while (t[i] === "'" || t[i] === ',') i++;
  if (t[i] === '!' || t[i] === '?') i++;
  const c = t[i];
  return c === undefined || /[0-9.\-_^*]/.test(c);
}

const stripComments = (src) => {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === '%') {
      while (i < src.length && src[i] !== '\n') i++;
    } else if (c === '"') {
      out += c;
      i++;
      while (i < src.length) {
        out += src[i];
        if (src[i] === '\\' && i + 1 < src.length) {
          out += src[i + 1];
          i += 2;
          continue;
        }
        if (src[i++] === '"') break;
      }
    } else {
      out += c;
      i++;
    }
  }
  return out;
};

function tokenize(src) {
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    if (c === '\\') {
      if (src[i + 1] === '\\') { tokens.push('\\\\'); i += 2; continue; }
      let j = i + 1;
      if (/[A-Za-z]/.test(src[j] ?? '')) {
        while (j < src.length && /[A-Za-z0-9_-]/.test(src[j])) j++;
      } else {
        j++;
      }
      tokens.push(src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"') {
        if (src[j] === '\\') j++;
        j++;
      }
      tokens.push(src.slice(i, Math.min(j + 1, src.length)));
      i = j + 1;
      continue;
    }
    if (c === '#' && src[i + 1] === "'") {
      // #'symbol albo #'(...), #'((...) ...) — nawiasy bilansujemy, samo '#' kończy się na białym znaku
      let j = i + 2;
      while (j < src.length && !/[\s(){}[\]<>]/.test(src[j])) j++;
      if (src[j] === '(') {
        let depth = 0;
        while (j < src.length) {
          if (src[j] === '(') depth++;
          else if (src[j] === ')') {
            depth--;
            if (depth === 0) { j++; break; }
          }
          j++;
        }
      }
      tokens.push(src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '#' && src[i + 1] !== '#') {
      let j = i + 1;
      while (j < src.length && !/[\s{}<>[\]]/.test(src[j])) j++;
      tokens.push(src.slice(i, j));
      i = j;
      continue;
    }
    if (c === '<' || c === '>') {
      if (src[i + 1] === c) { tokens.push(c + c); i += 2; continue; }
      tokens.push(c); i++; continue;
    }
    if ('{}[]()~=|'.includes(c)) { tokens.push(c); i++; continue; }
    let j = i;
    while (j < src.length && !/[\s{}<>[\]()~=|"\\]/.test(src[j])) j++;
    if (j === i) { i++; continue; }
    tokens.push(src.slice(i, j));
    i = j;
  }
  return tokens;
}

/** Wyciąga z pliku definicję `nazwa = ...` (zbalansowane {}, <<>> lub \relative). */
function findDefinition(src, name) {
  const re = new RegExp(`(?:^|\\n)[ \\t]*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[ \\t]*=`, 'm');
  const m = re.exec(src);
  if (!m) return null;
  let i = m.index + m[0].length;
  while (i < src.length && /\s/.test(src[i])) i++;
  const start = i;
  const skipGroup = (open, close) => {
    let depth = 0;
    while (i < src.length) {
      if (src[i] === open) depth++;
      else if (src[i] === close) { depth--; if (depth === 0) { i++; return true; } }
      i++;
    }
    return false;
  };
  if (src.startsWith('\\relative', i) || src.startsWith('\\fixed', i) || src.startsWith('\\absolute', i)) {
    // pomiń komendę i nutę odniesienia, potem pochłoń grupę
    i += src.startsWith('\\absolute', i) ? 9 : src.startsWith('\\relative', i) ? 9 : 6;
    while (i < src.length && /\s/.test(src[i])) i++;
    while (i < src.length && !/[\s{<]/.test(src[i])) i++;
    while (i < src.length && /\s/.test(src[i])) i++;
  }
  if (src[i] === '{') skipGroup('{', '}');
  else if (src.startsWith('<<', i)) { i += 2; let depth = 1; while (i < src.length && depth) { if (src.startsWith('<<', i)) { depth++; i += 2; } else if (src.startsWith('>>', i)) { depth--; i += 2; } else i++; } }
  else {
    // wyrażenie jednolinijkowe, np. \melodyAHead
    while (i < src.length && src[i] !== '\n') i++;
  }
  return src.slice(start, i).trim();
}

class Parser {
  constructor(tokens, opts = {}) {
    this.tokens = tokens;
    this.i = 0;
    this.english = !!opts.english;
    this.staff = opts.staff ?? 'upper';
    this.barLength = opts.barLength ?? 4;
    this.pickup = opts.pickup ?? 0;
    this.prev = opts.prev ?? null; // { letter, octave } where c' = octave 4
    this.defaultDur = 1;
    this.absolute = false;
    this.pendingAlternatives = null;
    this.warnings = [];
    this.defs = opts.defs ?? new Map();
  }

  peek(n = 0) { return this.tokens[this.i + n]; }
  next() { return this.tokens[this.i++]; }
  eof() { return this.i >= this.tokens.length; }

  /** Czyści wyrażenie: zwraca blok { voices: [{events, length, staff}], length }. */
  parseTop() {
    const block = this.parseExpr();
    if (this.i < this.tokens.length) {
      // resztki po wyrażeniu (np. \bar) — ignorujemy
    }
    return block;
  }

  empty() { return { voices: [], length: 0, marks: [] }; }

  /** Blok samego znacznika (pedał/dynamika/widełki) w bieżącej pozycji. */
  markerBlock(mark) {
    return { voices: [], length: 0, marks: [{ ...mark, start: 0 }] };
  }

  /** Składa dwa bloki sekwencyjnie (drugi po pierwszym). */
  seq(a, b) {
    const n = Math.max(a.voices.length, b.voices.length);
    const voices = [];
    for (let v = 0; v < n; v++) {
      const av = a.voices[v];
      const bv = b.voices[v];
      const events = [];
      if (av) events.push(...av.events);
      if (bv) for (const e of bv.events) events.push({ ...e, start: e.start + a.length });
      // znaczniki z bloków bez nut (np. samo `\p`) należą do bieżącej pozycji głosu
      const orphanA = a.voices.length ? [] : (a.marks ?? []);
      const orphanB = b.voices.length ? [] : (b.marks ?? []);
      const marks = [
        ...(av?.marks ?? []),
        ...(bv?.marks ?? []).map((m) => ({ ...m, start: m.start + a.length })),
        ...orphanA.map((m) => ({ ...m })),
        ...orphanB.map((m) => ({ ...m, start: m.start + a.length })),
      ];
      voices.push({ events, length: a.length + b.length, staff: av?.staff ?? bv?.staff ?? this.staff, marks });
    }
    const marks = [...(a.marks ?? []), ...(b.marks ?? []).map((m) => ({ ...m, start: m.start + a.length }))];
    return { voices, length: a.length + b.length, marks };
  }

  /** Wyrównuje długości głosów i zwraca blok o podanej długości. */
  pad(block, length = block.length) {
    for (const v of block.voices) v.length = length;
    block.length = length;
    return block;
  }

  parseExpr() {
    const first = this.peek();
    if (first === undefined) return this.empty();
    if (first === '{') {
      this.next();
      const block = this.parseSequence('}');
      if (this.peek() === '}') this.next();
      return block;
    }
    if (first === '<<') {
      this.next();
      return this.parseParallel();
    }
    if (first === '\\relative' || first === '\\fixed' || first === '\\absolute') {
      const mode = this.next();
      let ref = null;
      if (mode !== '\\absolute') {
        const tok = this.next();
        ref = this.parsePitchToken(tok, null, true);
        if (!ref) this.warn(`nie umiem odczytać nuty odniesienia: ${tok}`);
      }
      const savedPrev = this.prev;
      const savedAbs = this.absolute;
      if (ref) this.prev = { letter: ref.letter, octave: ref.octave };
      this.absolute = mode === '\\absolute';
      const block = this.parseExpr();
      // wyrażenie samodzielne: jego stan nie przecieka na zewnątrz
      this.prev = savedPrev;
      this.absolute = savedAbs;
      return block;
    }
    if (first === '\\tuplet' || first === '\\times') {
      const cmd = this.next();
      const ratio = this.next();
      const [num, den] = ratio.split('/').map(Number);
      // \tuplet 3/2: trzy nuty w czasie dwóch (mnożnik 2/3);
      // \times 2/3: skrócenie zapisanej długości o 2/3.
      const factor = cmd === '\\times' ? num / den : den / num;
      const block = this.parseExpr();
      return this.scaleDurations(block, factor);
    }
    if (first === '\\repeat') return this.parseRepeat();
    if (first === '\\alternative') {
      this.next();
      this.pendingAlternatives = this.parseAlternativeList();
      return this.empty();
    }
    if (first === '\\grace' || first === '\\slashedGrace' || first === '\\acciaccatura' || first === '\\appoggiatura') {
      this.next();
      this.skipGrace();
      return this.empty();
    }
    if (first === '\\afterGrace') {
      this.next();
      const main = this.parseExpr();
      this.skipGrace();
      return main;
    }
    if (first === '\\change') {
      this.next();
      // \change Staff = "lh"
      while (!this.eof() && this.peek() !== '=') this.next();
      if (this.peek() === '=') this.next();
      const val = this.next()?.replace(/"/g, '');
      if (val) this.staff = val;
      return this.parseExpr();
    }
    if (first === '\\context' || first === '\\new') {
      this.next();
      // pomiń \Voice = "nazwa" i wejdź w grupę
      while (!this.eof() && this.peek() !== '{' && this.peek() !== '<<') this.next();
      return this.parseExpr();
    }
    if (first === '\\partial') {
      this.next();
      const d = this.parseDurationToken(this.next());
      if (d) this.pickup = d;
      return this.empty();
    }
    if (first === '\\time') {
      this.next();
      const val = this.next();
      if (val && val.includes('/')) {
        const [num, den] = val.split('/').map(Number);
        if (num && den) this.barLength = (num * 4) / den;
      }
      return this.empty();
    }
    if (first === '\\skip') {
      this.next();
      const d = this.parseDurationToken(this.next()) ?? this.defaultDur;
      return this.restBlock(d, true);
    }
    if (first === '\\bar') {
      this.next();
      this.next();
      return this.empty();
    }
    if (first === '\\key') {
      this.next();
      this.next(); // tonacja
      if (this.peek()?.startsWith('\\')) this.next(); // \major / \minor
      return this.empty();
    }
    if (first === '\\clef') {
      this.next();
      this.next();
      return this.empty();
    }
    if (first === '\\tempo' || first === '\\markup') {
      this.next();
      this.skipCommandArgs(first);
      return this.empty();
    }
    const mark = first?.startsWith('\\') ? markerFor(first) : null;
    if (mark) {
      this.next();
      return this.markerBlock(mark);
    }
    if (first?.startsWith('\\')) {
      if (this.defs.has(first.slice(1))) {
        this.next();
        return this.parseTokens(tokenize(this.defs.get(first.slice(1))));
      }
      // komendy bez wpływu na nuty; część z nich ma argumenty
      this.next();
      if (first === '\\markup' || first === '\\tempo' || first === '\\finger' || first === '\\tweak') this.skipCommandArgs(first);
      if (first === '\\set' || first === '\\override' || first === '\\revert' || first === '\\unset' || first === '\\once') {
        // \set Staff.x = #... / \override X.y = #...
        while (!this.eof() && this.peek() !== '=' && !this.isMusicStart()) this.next();
        if (this.peek() === '=') { this.next(); this.skipValue(); }
      }
      return this.empty();
    }
    if (first === '{' || first === '<<') return this.parseExpr();
    if (first === '|' || first === '~' || first === '}' || first === '>>' || first === '\\\\') {
      this.next();
      return this.empty();
    }
    if (/^[rRs]/.test(first) || isPitchToken(first) || first === '<') {
      return this.parseEvent();
    }
    // identyfikator zmiennej (np. \melodyAHead) albo nieznany symbol
    if (first.startsWith('\\') && this.defs.has(first.slice(1))) {
      this.next();
      return this.parseTokens(this.defs.get(first.slice(1)));
    }
    this.warn(`pomijam symbol: ${first}`);
    this.next();
    return this.empty();
  }

  isMusicStart() {
    const t = this.peek();
    return t === '{' || t === '<<' || t === '<' || t === 'r' || t === 'R' || t === 's' || isPitchToken(t);
  }

  warn(msg) {
    if (this.warnings.length < 40) this.warnings.push(msg);
  }

  skipValue() {
    const t = this.peek();
    if (t === undefined) return;
    if (t.startsWith('#')) { this.next(); return; }
    if (t === '{') { this.next(); let d = 1; while (!this.eof() && d) { const x = this.next(); if (x === '{') d++; else if (x === '}') d--; } return; }
    this.next();
  }

  skipCommandArgs(cmd) {
    if (cmd === '\\markup') {
      const t = this.peek();
      if (t === '{') { this.next(); let d = 1; while (!this.eof() && d) { const x = this.next(); if (x === '{') d++; else if (x === '}') d--; } }
      else this.next();
      return;
    }
    if (cmd === '\\tempo') {
      const t = this.peek();
      if (t === '{') { this.next(); let d = 1; while (!this.eof() && d) { const x = this.next(); if (x === '{') d++; else if (x === '}') d--; } }
      else this.next();
      return;
    }
    if (cmd === '\\tweak') {
      const t = this.peek();
      if (t?.startsWith('#')) this.next();
      const n = this.peek();
      if (n?.startsWith('\\')) { this.next(); this.skipCommandArgs(n); }
      return;
    }
    if (cmd === '\\finger') return;
  }

  skipGrace() {
    const t = this.peek();
    if (t === '{') {
      this.next(); let d = 1;
      while (!this.eof() && d) { const x = this.next(); if (x === '{') d++; else if (x === '}') d--; }
    } else if (t !== undefined) {
      this.next(); // pojedyncza nuta ozdobna
    }
  }

  restBlock(dur, spacer = false) {
    const events = spacer ? [] : [{ start: 0, dur, midi: null, rest: true, staff: this.staff }];
    return { voices: [{ events, length: dur, staff: this.staff, marks: [] }], length: dur, marks: [] };
  }

  scaleDurations(block, factor) {
    for (const v of block.voices) {
      v.events = v.events.map((e) => ({ ...e, start: e.start * factor, dur: e.dur * factor }));
      v.length *= factor;
      v.marks = (v.marks ?? []).map((m) => ({ ...m, start: m.start * factor }));
    }
    block.length *= factor;
    block.marks = (block.marks ?? []).map((m) => ({ ...m, start: m.start * factor }));
    return block;
  }

  parseParallel() {
    // Gałęzie brzmią równocześnie, ale stan \relative płynie w kolejności źródła:
    // druga gałąź liczy oktawy od ostatniej nuty pierwszej gałęzi.
    const branches = [];
    let length = 0;
    while (!this.eof() && this.peek() !== '>>') {
      if (this.peek() === '\\\\') { this.next(); continue; }
      const part = this.parseExpr();
      if (part.voices.length || part.length > 0 || (part.marks ?? []).length) {
        branches.push(part);
        length = Math.max(length, part.length);
      }
    }
    if (this.peek() === '>>') this.next();
    const voices = [];
    const marks = [];
    for (const b of branches) {
      for (const v of b.voices) voices.push(v);
      for (const m of b.marks ?? []) marks.push(m);
    }
    for (const v of voices) v.length = Math.max(v.length, length);
    return { voices, length, marks };
  }

  parseRepeat() {
    this.next(); // \repeat
    const kind = (this.next() ?? '').replace(/"/g, '');
    if (kind === 'volta' || kind === 'unfold') {
      const count = Number(this.next()) || 2;
      const savedPending = this.pendingAlternatives;
      this.pendingAlternatives = null;
      const body = this.parseExpr();
      let alts = this.pendingAlternatives ?? [];
      this.pendingAlternatives = null;
      // alternatywy mogą też stać po zewnętrznym nawiasie (starsze źródła)
      while (!this.eof() && !this.isAlternativeStart()) {
        if (this.peek() === '|') this.next();
        else break;
      }
      if (!alts.length && this.isAlternativeStart()) {
        this.next();
        alts = this.parseAlternativeList();
      }
      this.pendingAlternatives = savedPending;
      if (kind === 'unfold') {
        let out = this.empty();
        for (let i = 0; i < count; i++) out = this.seq(out, body);
        return out;
      }
      const nAlts = alts.length;
      let out = this.empty();
      for (let pass = 0; pass < count; pass++) {
        out = this.seq(out, body);
        const alt = nAlts ? alts[Math.min(pass, nAlts - 1)] : null;
        if (alt) out = this.seq(out, alt);
      }
      return out;
    }
    // \repeat percent / tremolo — pomijamy treść
    const body = this.parseExpr();
    return body;
  }

  isAlternativeStart() { return this.peek() === '\\alternative'; }

  parseAlternativeList() {
    const alts = [];
    if (this.peek() === '{') {
      this.next();
      while (!this.eof() && this.peek() !== '}') alts.push(this.parseExpr());
      if (this.peek() === '}') this.next();
    } else {
      alts.push(this.parseExpr());
    }
    return alts;
  }

  parseSequence(end) {
    let out = this.empty();
    while (!this.eof() && this.peek() !== end) {
      if (this.peek() === '}') break;
      if (this.peek() === '\\\\' && end === '>>') break;
      const part = this.parseExpr();
      out = this.seq(out, part);
    }
    return out;
  }

  parseTokens(tokens) {
    const saved = { tokens: this.tokens, i: this.i };
    this.tokens = tokens;
    this.i = 0;
    let block = this.empty();
    while (!this.eof() && this.peek() !== '}') {
      const part = this.parseExpr();
      block = this.seq(block, part);
    }
    this.tokens = saved.tokens;
    this.i = saved.i;
    return block;
  }

  parseEvent() {
    const tok = this.next();
    if (tok === '<') {
      const pitches = [];
      let chordPrev = this.prev;
      while (!this.eof() && this.peek() !== '>') {
        const t = this.next();
        if (t === '\\\\' || t === '{' || t === '<<') { this.i--; break; }
        if (/^[a-g]/.test(t)) {
          // LilyPond dopuszcza sąsiednie wysokości bez spacji (np. b'fs),
          // więc wyciągamy z tokenu tyle nut, ile się da.
          let rest = t;
          while (rest && /^[a-g]/.test(rest)) {
            const p = this.parsePitchToken(rest, chordPrev);
            if (!p) break;
            pitches.push(p);
            // W akordzie każda następna nuta jest względem poprzedniej,
            // a po akordzie punktem odniesienia jest jego pierwsza nuta.
            chordPrev = { letter: p.letter, octave: p.octave };
            rest = rest.slice(p.end);
          }
        }
      }
      if (this.peek() === '>') this.next();
      const durInfo = this.parseDurationAndDots(this.peek());
      if (durInfo) { this.next(); this.defaultDur = durInfo.dur; }
      const dur = durInfo?.dur ?? this.defaultDur;
      if (this.peek() === '\\rest') {
        this.next();
        return this.restBlock(dur, false);
      }
      // pięciolinia nuty sprzed znaczników: \change zapisany zaraz po niej dotyczy dopiero następnych nut
      const staff = this.staff;
      const { marks, tie } = this.scanPostEvents();
      if (!pitches.length) return { ...this.restBlock(dur, true), marks };
      const events = [];
      for (const p of pitches) {
        events.push({ start: 0, dur, midi: p.midi, name: p.name, octave: p.octave, staff, tie });
      }
      // stan względny po akordzie: pierwsza nuta
      this.prev = { letter: pitches[0].letter, octave: pitches[0].octave };
      return { voices: [{ events, length: dur, staff, marks }], length: dur, marks };
    }
    if (/^[rRs]/.test(tok)) {
      const attached = this.parseDurationAndDots(tok.slice(1));
      let info = attached;
      if (!info) { info = this.parseDurationAndDots(this.peek()); if (info) this.next(); }
      if (info) this.defaultDur = info.dur;
      const dur = info?.dur ?? this.defaultDur;
      const spacer = tok[0] === 's' || tok[0] === 'R';
      const staff = this.staff;
      const { marks } = this.scanPostEvents();
      const events = spacer ? [] : [{ start: 0, dur, midi: null, rest: true, staff }];
      return { voices: [{ events, length: dur, staff, marks }], length: dur, marks };
    }
    // pojedyncza nuta
    const p = this.parsePitchToken(tok, this.prev);
    if (!p) {
      this.warn(`nieznana nuta: ${tok}`);
      return this.empty();
    }
    let info = this.parseDurationAndDots(tok.slice(p.end));
    if (!info) { info = this.parseDurationAndDots(this.peek()); if (info) this.next(); }
    if (info) this.defaultDur = info.dur;
    const dur = info?.dur ?? this.defaultDur;
    // `b4\rest` w LilyPondzie oznacza pauzę, nie dźwięk B.
    if (this.peek() === '\\rest') {
      this.next();
      return this.restBlock(dur, false);
    }
    const staff = this.staff;
    const { marks, tie } = this.scanPostEvents();
    this.prev = { letter: p.letter, octave: p.octave };
    const events = [{ start: 0, dur, midi: p.midi, name: p.name, octave: p.octave, staff, tie }];
    return { voices: [{ events, length: dur, staff, marks }], length: dur, marks };
  }

  /** Znaczniki i łuk zapisane zaraz po nucie — w LilyPondzie należą do jej początku. */
  scanPostEvents() {
    const marks = [];
    let tie = false;
    for (let guard = 0; guard < 64; guard++) {
      const t = this.peek();
      if (t === undefined) break;
      if (t === '~') { tie = true; this.next(); continue; }
      if (t === '|' || t === '}' || t === '>>' || t === '\\\\' || t === '<' || t === '<<' || t === '{') break;
      if (isPitchToken(t) || /^[rRs]/.test(t)) break;
      const mark = t.startsWith('\\') ? markerFor(t) : null;
      if (mark) {
        marks.push({ ...mark, start: 0 });
        this.next();
        continue;
      }
      if (t === '\\markup' || t === '\\tweak' || t === '\\finger' || t === '\\tempo') {
        this.next();
        this.skipCommandArgs(t);
        continue;
      }
      if (t.startsWith('\\')) {
        const cmdName = t.slice(1).replace(/_+$/, '');
        if (this.defs.has(cmdName)) {
          const block = this.parseTokens(tokenize(this.defs.get(cmdName)));
          for (const m of block.marks ?? []) marks.push({ ...m, start: 0 });
          this.next();
          continue;
        }
        if (ORNAMENTS.has(t) || t === '\\(' || t === '\\)') {
          this.next();
          continue;
        }
        break;
      }
      if (/^[-_^.!?0-9()>]+$/.test(t)) {
        this.next();
        continue;
      }
      break;
    }
    return { marks, tie };
  }

  /** Parsuje nutę; prev = {letter, octave} albo null. Zwraca {letter, octave, midi, name}. */
  parsePitchToken(tok, prev, asRef = false) {
    if (!tok || !/^[a-g]/.test(tok)) return null;
    const letter = tok[0];
    let i = 1;
    let acc = 0;
    let accName = '';
    const suffix = this.english ? ENGLISH : DUTCH;
    // najdłuższy pasujący przyrostek; po holendersku As i Es to „as”/„es”, a Asas i Eses to „ases”/„eses”
    const keys = Object.keys(suffix).sort((a, b) => b.length - a.length);
    const short = !this.english && (letter === 'a' || letter === 'e') ? /^(ses|s)(?!is|es)/.exec(tok.slice(1)) : null;
    if (short) {
      acc = short[1] === 'ses' ? -2 : -1;
      accName = acc === -2 ? 'bb' : 'b';
      i += short[1].length;
    }
    for (const k of short ? [] : keys) {
      if (tok.startsWith(k, i)) {
        acc = suffix[k];
        accName = acc > 0 ? (acc === 2 ? '##' : '#') : acc < 0 ? (acc === -2 ? 'bb' : 'b') : '';
        i += k.length;
        break;
      }
    }
    // naturalne / ostrzegawcze
    if (tok[i] === '!' || tok[i] === '?') i++;
    let oct = prev?.octave ?? 4;
    if (this.absolute || !prev) {
      // bez \relative: bezwzględna wysokość LilyPond (c' = C4)
      let marks = 0;
      while (tok[i] === "'" || tok[i] === ',') { marks += tok[i] === "'" ? 1 : -1; i++; }
      oct = 3 + marks;
      if (tok[i] === '!' || tok[i] === '?') i++;
    } else {
      const pIdx = LETTERS.indexOf(prev.letter);
      const cIdx = LETTERS.indexOf(letter);
      let d = cIdx - pIdx;
      if (d > 3) oct -= 1;
      else if (d < -3) oct += 1;
      // znaki ' i , podnoszą/obniżają względem wyliczonej oktawy
      while (tok[i] === "'" || tok[i] === ',') {
        oct += tok[i] === "'" ? 1 : -1;
        i++;
      }
      if (tok[i] === '!' || tok[i] === '?') i++;
    }
    const pc = (NATURAL[letter] + acc + 12) % 12;
    const midi = 12 * (oct + 1) + pc;
    const baseName = letter.toUpperCase() + accName;
    if (asRef) {
      return { letter, octave: oct, midi, name: baseName, acc, pc, end: i };
    }
    return { letter, octave: oct, midi, name: baseName, acc, pc, end: i };
  }

  parseDurationAndDots(tok) {
    if (!tok) return null;
    const m = /^(\d+)(\.{0,3})(?:\*(\d+)\/(\d+))?/.exec(tok);
    if (!m) return null;
    const den = Number(m[1]);
    let dur = 4 / den;
    if (m[3]) dur *= Number(m[3]) / Number(m[4]);
    if (m[2] === '.') dur *= 1.5;
    else if (m[2] === '..') dur *= 1.75;
    else if (m[2] === '...') dur *= 1.875;
    return { dur };
  }

  parseDurationToken(tok) {
    const info = this.parseDurationAndDots(tok);
    return info?.dur ?? null;
  }
}

function countOctaveMarks(tok, i) {
  let n = 0;
  while (tok[i] === "'" || tok[i] === ',') { n += tok[i] === "'" ? 1 : -1; i++; }
  return n;
}

/* ────────────────────────── składanie nut w notację ────────────────────────── */

function durToken(v) {
  for (const t of [0, 1]) {
    for (const [base, name] of Object.entries(DUR_NAMES)) {
      for (let dots = 0; dots <= 2; dots++) {
        let x = Number(base);
        if (dots === 1) x *= 1.5;
        else if (dots === 2) x *= 1.75;
        if (t) x *= 2 / 3;
        if (Math.abs(x - v) < 1e-7) return name + '.'.repeat(dots) + (t ? '3' : '');
      }
    }
  }
  return null;
}

/** Rozkłada długość na sekwencję tokenów (od największej). */
function decompose(v, allowTriplet = true) {
  const out = [];
  let left = v;
  for (let guard = 0; guard < 12 && left > 1e-7; guard++) {
    let best = null;
    for (const [base] of Object.entries(DUR_NAMES)) {
      for (let dots = 0; dots <= 2; dots++) {
        for (const triple of allowTriplet ? [false, true] : [false]) {
          let x = Number(base);
          if (dots === 1) x *= 1.5;
          else if (dots === 2) x *= 1.75;
          if (triple) x *= 2 / 3;
          if (x <= left + 1e-7 && (!best || x > best.x)) best = { x, tok: durToken(x) };
        }
      }
    }
    if (!best) break;
    out.push(best.tok);
    left -= best.x;
  }
  return { tokens: out, left };
}

function pitchName(ev) {
  return `${ev.name}${ev.octave}`;
}

/**
 * Składa surowe znaczniki jednego głosu w gotowe znaki: paruje widełki,
 * zamienia parę sustainOff+sustainOn na zmianę pedału i domyka widełki na końcu.
 */
export function resolveMarks(rawMarks, length, warn = () => {}) {
  const EPS = 1e-6;
  const sorted = [...(rawMarks ?? [])].sort((a, b) => a.start - b.start);
  const out = [];
  let open = null;
  const close = (end, explicit) => {
    if (!open) return;
    if (end > open.start + EPS) out.push({ start: open.start, end, kind: open.kind, type: 'hairpin', explicit });
    open = null;
  };
  for (let i = 0; i < sorted.length; i++) {
    const m = sorted[i];
    if (m.type === 'pedal') {
      const next = sorted[i + 1];
      if (m.kind === 'off' && next?.type === 'pedal' && next.kind === 'on' && Math.abs(next.start - m.start) < EPS) {
        out.push({ start: m.start, kind: 'change', type: 'pedal' });
        i++;
      } else {
        out.push({ start: m.start, kind: m.kind === 'on' ? 'down' : 'up', type: 'pedal' });
      }
    } else if (m.type === 'dynamic') {
      close(m.start, false);
      out.push({ start: m.start, level: m.level, type: 'dynamic' });
    } else if (m.type === 'hairpin') {
      close(m.start, false);
      open = { start: m.start, kind: m.kind };
    } else if (m.type === 'hairpinEnd') {
      if (!open) warn('pomijam \\! bez rozpoczętego widełka');
      else close(m.start, true);
    }
  }
  close(length, false);
  return out.sort((a, b) => a.start - b.start);
}

/** Tokeny Pianople dla gotowych znaczników (widełki dają start i ewentualne `!!`). */
function markTokens(marks) {
  const list = [];
  for (const m of marks) {
    if (m.type === 'pedal') list.push({ beat: m.start, token: m.kind === 'down' ? 'P' : m.kind === 'up' ? '*' : '^' });
    else if (m.type === 'dynamic') list.push({ beat: m.start, token: `!${m.level}` });
    else if (m.type === 'hairpin') {
      list.push({ beat: m.start, token: m.kind === 'cresc' ? '!<' : '!>' });
      if (m.explicit) list.push({ beat: m.end, token: '!!' });
    }
  }
  return list.sort((a, b) => a.beat - b.beat);
}

/**
 * Zamienia zdarzenia jednego głosu na string Pianople.
 * event: {start, dur, midi, name, octave, rest?, staff}
 */
export function eventsToPianople(events, totalBeats, barLength, pickup = 0, marks = []) {
  const EPS = 1e-6;
  const markList = markTokens(marks);
  let markIndex = 0;
  const sorted = [...events].filter((e) => e.midi !== null || e.rest).sort((a, b) => a.start - b.start || a.midi - b.midi);
  const bars = [];
  let start = 0;
  let firstLen = pickup > EPS ? pickup : barLength;
  while (start < totalBeats - EPS) {
    const end = Math.min(start + (bars.length === 0 ? firstLen : barLength), totalBeats);
    if (end - start < EPS) break;
    bars.push([start, end]);
    start = end;
  }
  const barLens = new Set(bars.map(([a, b]) => +(b - a).toFixed(6)));
  if (!bars.length) return '';
  // wykrywanie odcinków, w których nuty mają różną długość (wtedy dzielimy z wiązaniem)
  const out = [];
  const emitMarks = (at) => {
    while (markIndex < markList.length && markList[markIndex].beat <= at + EPS) out.push(markList[markIndex++].token);
  };
  let active = []; // nuty przedłużone przez linię taktu
  for (const [bs, be] of bars) {
    let cur = bs;
    while (cur < be - EPS) {
      emitMarks(cur);
      // nuty zaczynające się teraz
      const starting = sorted.filter((e) => !e.rest && Math.abs(e.start - cur) < EPS);
      const rest = sorted.find((e) => e.rest && Math.abs(e.start - cur) < EPS);
      // aktywne nuty, które jeszcze brzmią
      const sounding = active.filter((a) => a.end > cur + EPS);
      // połącz: nowa nuta zastępuje aktywną o tym samym midi
      const byMidi = new Map();
      for (const a of sounding) byMidi.set(a.midi, { ...a, tie: true });
      for (const s of starting) byMidi.set(s.midi, { midi: s.midi, name: s.name, octave: s.octave, end: Math.min(s.start + s.dur, totalBeats), tie: false });
      const notes = [...byMidi.values()];
      if (!notes.length) {
        // pauza do najbliższej nuty albo końca taktu
        let next = be;
        for (const e of sorted) if (e.start > cur + EPS && e.start < next) next = Math.min(next, e.start);
        const gap = next - cur;
        // Pauzy składamy bez triol, żeby zawsze zapełnić takt dokładnie
        // (triolowa pauza z kropką i łukiem nie jest poprawnym zapisem).
        const dec = decompose(gap, false);
        for (const t of dec.tokens) out.push(`r${t}`);
        let left = dec.left;
        for (let guard = 0; guard < 8 && left > 1e-5; guard++) {
          const t = durToken(Math.min(left, 0.25)) ?? 's';
          out.push(`r${t}`);
          left -= Math.min(left, 0.25);
        }
        cur = next;
        continue;
      }
      // wybierz najkrótszą końcówkę; dłuższe nuty będą wiązane
      const minEnd = Math.min(...notes.map((n) => n.end));
      const segEnd = Math.min(minEnd, be);
      const seg = Math.max(segEnd - cur, EPS);
      const tok = durToken(seg);
      if (tok) {
        const tied = notes.some((n) => n.end > segEnd + EPS);
        // akord zapisujemy w nawiasach; pojedyncza nuta bez
        const text = notes.length > 1 ? `[${notes.map(pitchName).join(' ')}]` : pitchName(notes[0]);
        out.push(text + tok + (tied ? '~' : ''));
      } else {
        // rozbij na mniejsze cząstki (z wiązaniem)
        const parts = decompose(seg, true);
        for (let p = 0; p < parts.tokens.length; p++) {
          const t = parts.tokens[p];
          const text = notes.length > 1 ? `[${notes.map(pitchName).join(' ')}]` : pitchName(notes[0]);
          out.push(text + t + (p < parts.tokens.length - 1 || notes.some((n) => n.end > segEnd + EPS) ? '~' : ''));
        }
      }
      // aktualizuj aktywne
      active = notes.filter((n) => n.end > segEnd + EPS).map((n) => ({ ...n, end: n.end }));
      cur = segEnd;
    }
    emitMarks(be);
    out.push('|');
  }
  emitMarks(totalBeats + EPS);
  return out.join(' ');
}

function mergeTies(events) {
  // Scala nuty połączone łukiem: identyczna wysokość, stykający się czas i flaga ~.
  const out = [];
  for (const e of [...events].sort((a, b) => a.start - b.start || a.midi - b.midi)) {
    const prev = out.find((p) => p.midi === e.midi && p.tie && Math.abs(p.start + p.dur - e.start) < 1e-6);
    if (prev) {
      prev.dur += e.dur;
      prev.tie = e.tie;
    } else out.push({ ...e });
  }
  return out;
}

function staffFilter(block, staff) {
  const events = [];
  for (const v of block.voices) for (const e of v.events) if (e.staff === staff) events.push(e);
  return { events, length: block.length, staff, marks: block.marks ?? [] };
}

function main() {
  const args = process.argv.slice(2);
  if (!args.length || args.includes('--help') || args.includes('-h')) {
    console.log('Użycie: node scripts/ly2pianople.mjs plik.ly --var nazwa [--voice 0] [--staff upper] [--json]');
    process.exit(args.length ? 0 : 1);
  }
  const file = args[0];
  const get = (flag) => {
    const i = args.indexOf(flag);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const name = get('--var');
  if (!name) {
    console.error('Brak --var. Podaj nazwę zmiennej z pliku .ly.');
    process.exit(2);
  }
  const src = stripComments(readFileSync(file, 'utf8'));
  const english = /\\include\s+"english\.ly"/.test(src);
  const defs = new Map();
  const defRe = /(?:^|\n)[ \t]*([A-Za-z][\w-]*)[ \t]*=[ \t]*(?![-=])/g;
  let m;
  while ((m = defRe.exec(src))) {
    const defName = m[1];
    if (['title', 'composer', 'opus', 'source', 'style', 'license', 'maintainer', 'footer', 'copyright', 'tagline'].includes(defName)) continue;
    const def = findDefinition(src, defName);
    if (def) defs.set(defName, def);
  }
  const text = defs.get(name) ?? findDefinition(src, name);
  if (!text) {
    console.error(`Nie znaleziono definicji ${name}.`);
    process.exit(3);
  }
  const parser = new Parser(tokenize(text), { english, defs, staff: get('--staff') ?? 'upper' });
  // ustal domyślne metrum z \time w całym pliku, jeśli w wyrażeniu go nie ma
  const timeMatch = /\\time\s+(\d+)\s*\/\s*(\d+)/.exec(text) ?? /\\time\s+(\d+)\s*\/\s*(\d+)/.exec(src);
  if (timeMatch) parser.barLength = (Number(timeMatch[1]) * 4) / Number(timeMatch[2]);
  const block = parser.parseTop();
  // uzupełnij długości do najdłuższego głosu
  const total = Math.max(block.length, ...block.voices.map((v) => v.length));
  for (const v of block.voices) v.length = total;
  const pickup = parser.pickup;
  const staffWanted = get('--staff');
  const voiceArg = get('--voice');
  const wantJson = args.includes('--json');

  if (wantJson) {
    const voices = block.voices.map((v, i) => {
      const marks = resolveMarks(v.marks ?? [], total, (msg) => parser.warn(msg)).map((m) =>
        m.type === 'hairpin'
          ? { start: m.start, end: m.end, type: m.type, kind: m.kind }
          : m.type === 'pedal'
            ? { start: m.start, type: m.type, kind: m.kind }
            : { start: m.start, type: m.type, level: m.level },
      );
      return {
        index: i,
        staff: v.staff,
        events: mergeTies(v.events).map((e) => ({ start: e.start, dur: e.dur, midi: e.midi, name: e.name, octave: e.octave, rest: e.rest ?? false, staff: e.staff })),
        marks,
      };
    });
    const marks = voices.flatMap((v) => v.marks.map((m) => ({ ...m, voice: v.index, staff: v.staff })));
    console.log(JSON.stringify({ barLength: parser.barLength, pickup, totalBeats: total, voices, marks }, null, 2));
    if (parser.warnings.length) console.error('Ostrzeżenia:\n' + parser.warnings.join('\n'));
    return;
  }

  let candidates = block.voices;
  if (staffWanted) {
    const events = staffFilter(block, staffWanted);
    candidates = [events];
  }
  const idx = voiceArg !== undefined ? Number(voiceArg) : 0;
  const voice = candidates[idx];
  if (!voice) {
    console.error(`Brak głosu ${idx}; dostępne: ${candidates.length}.`);
    process.exit(4);
  }
  const events = mergeTies(voice.events);
  const marks = resolveMarks(voice.marks ?? [], total, (msg) => parser.warn(msg));
  const line = eventsToPianople(events, total, parser.barLength, pickup, marks);
  if (parser.warnings.length) console.error('Ostrzeżenia:\n' + parser.warnings.join('\n'));
  console.log(line);
}

export { Parser, tokenize, findDefinition, stripComments };

if (import.meta.url === `file://${process.argv[1]}`) main();

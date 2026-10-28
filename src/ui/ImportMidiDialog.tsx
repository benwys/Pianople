import { useEffect, useMemo, useRef, useState } from 'react';
import type { DecodedRecording, TranscribeProgress } from '../audio/transcribe';
import type { TranscribedNote } from '../audio/transcribe/notes';
import { notesToParsedMidi } from '../audio/transcribe/rhythm';
import { readSlice, sliceKind, type SliceKind } from '../audio/transcribe/slice';
import { newUserSongId, saveUserSong } from '../data/userSongs';
import { parseMidi, type MidiTrack, type ParsedMidi } from '../music/midifile';
import { midiToSongDef, type HandMode, type QuantGrid, type ResolvedGrid } from '../music/midiToSong';
import { parseSong } from '../music/song';
import { noteName } from '../music/theory';
import type { Song, SongDef } from '../music/types';
import { go } from '../router';
import { settingsStore } from '../store/settings';
import { useStore } from '../store/store';
import { Icon } from './Icons';
import { chunk, PagerNav, Seg, Sheet, Stepper, Toggle, useFitGrid } from './kit';
import './importMidi.css';

interface TrackChoice {
  selected: boolean;
  hand: HandMode;
}

interface PreviewState {
  def: SongDef | null;
  warnings: string[];
  truncations: string[];
  grid: ResolvedGrid | null;
  song: Song | null;
  errors: string[];
  error: string | null;
}

const GRID_LABELS: Record<ResolvedGrid, string> = { 8: '1/8', 16: '1/16', '8t': '1/8 triola' };

const GRID_OPTIONS: { v: QuantGrid; label: string; title: string }[] = [
  { v: 'auto', label: 'auto', title: 'automatyczna' },
  { v: 8, label: '1/8', title: 'ósemki (1/8)' },
  { v: 16, label: '1/16', title: 'szesnastki (1/16)' },
  { v: '8t', label: '1/8T', title: 'triole ósemkowe (1/8T)' },
];

const HAND_OPTIONS: { v: HandMode; label: string; title: string }[] = [
  { v: 'R', label: 'P', title: 'prawa ręka' },
  { v: 'L', label: 'L', title: 'lewa ręka' },
  { v: 'auto', label: 'auto', title: 'podział automatyczny' },
];

type Meter = 'auto' | 3 | 4;

const METER_OPTIONS: { v: Meter; label: string; title: string }[] = [
  { v: 'auto', label: 'auto', title: 'wykryj z nagrania' },
  { v: 4, label: '4/4', title: 'cztery ćwierćnuty w takcie' },
  { v: 3, label: '3/4', title: 'trzy ćwierćnuty w takcie' },
];

// filmy (MP4, MOV) też: przeglądarka dekoduje z nich samą ścieżkę dźwięku
const AUDIO_EXT = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm|mp4|m4v|mov)$/i;
/** Większe pliki odrzucamy przed dekodowaniem — na telefonie zabrakłoby pamięci. */
const MAX_IMPORT_BYTES = 60 * 1024 * 1024;
/** Najdłuższy fragment, jaki wysyłamy do sieci naraz. */
const MAX_FRAGMENT_SECONDS = 4 * 60;
const DEFAULT_FRAGMENT_SECONDS = 3 * 60;
const FRAGMENT_STEP_SECONDS = 5;
/** Nuta zaczęta tuż przed początkiem fragmentu jeszcze w nim brzmi — przesuwamy jej początek. */
const FRAGMENT_LEAD_SECONDS = 0.15;
/** Część długiego nagrania wczytywana naraz — minuta zapasu do limitu, bo długość MP3 z metadanych bywa szacowana. */
const PART_SECONDS = 14 * 60;
const PART_STEP_SECONDS = 60;

/** Długie nagranie (MP3, WAV) czeka na wybór części do wczytania. */
interface LongRecording {
  file: File;
  kind: SliceKind;
  duration: number;
  start: number;
}

export function isAudioFile(file: Pick<File, 'name' | 'type'>): boolean {
  return AUDIO_EXT.test(file.name) || ((file.type.startsWith('audio/') || file.type.startsWith('video/')) && !/midi/.test(file.type));
}

interface Recording {
  notes: TranscribedNote[];
  /** Długość całego nagrania (s). */
  duration: number;
  /** Rozpoznany fragment (s) — dalsze zawężanie nie wychodzi poza niego. */
  fragment: [number, number];
}

interface Progress {
  label: string;
  fraction: number;
}

function clock(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function megabytes(bytes: number): string {
  return `${Math.max(1, Math.ceil(bytes / (1024 * 1024)))} MB`;
}

/** Długość z metadanych pliku — bez dekodowania całości. null, gdy przeglądarka jej nie poda. */
function probeAudioDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    let timer: ReturnType<typeof setTimeout>;
    let settled = false;
    const finish = (duration: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.removeAttribute('src');
      try {
        audio.load();
      } catch {
        /* element i tak jest już odłączony */
      }
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    // Nie każdy format zdradza długość przed dekodowaniem — wtedy po prostu ją dekodujemy.
    timer = setTimeout(() => finish(null), 1000);
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => finish(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => finish(null);
    audio.src = url;
  });
}

function fileBaseName(fileName: string): string {
  const name = fileName.split(/[\\/]/).pop() ?? fileName;
  return name.replace(/\.(mid|midi|mp3|wav|ogg|oga|opus|m4a|aac|flac|webm|mp4|m4v|mov)$/i, '').trim();
}

/** Domyślny fragment: całość do 4 min, inaczej pierwsze 3 min. */
export function defaultFragment(duration: number): [number, number] {
  const length = Number.isFinite(duration) ? Math.max(0, duration) : 0;
  return length <= MAX_FRAGMENT_SECONDS ? [0, length] : [0, DEFAULT_FRAGMENT_SECONDS];
}

/**
 * Nuty w fragmencie [from, to): czasy względem początku fragmentu. Nutę zaczętą mniej niż 0,15 s
 * przed początkiem przesuwamy na początek (jeszcze brzmi); dłuższe wybrzmienia sprzed fragmentu pomijamy.
 */
export function clipFragmentNotes(notes: TranscribedNote[], from: number, to: number): TranscribedNote[] {
  const out: TranscribedNote[] = [];
  for (const note of notes) {
    if (note.start >= to || note.end <= from) continue;
    const late = note.start >= from;
    if (!late && from - note.start >= FRAGMENT_LEAD_SECONDS) continue;
    out.push({
      ...note,
      start: late ? note.start - from : 0,
      end: Math.min(note.end, to) - from,
    });
  }
  return out;
}

/** Szacunek czasu rozpoznawania (ok. 1 s na 1 s nagrania na telefonie) — tylko dla dłuższych fragmentów. */
export function recognitionEstimate(seconds: number): string | null {
  if (!Number.isFinite(seconds) || seconds <= 60) return null;
  return `Rozpoznawanie może potrwać ok. ${Math.max(1, Math.round(seconds / 60))} min.`;
}

/** Numer przebiegu: tylko bieżący przebieg (i jego „Przerwij”) może zmieniać stan okna. */
export class RunGuard {
  private current = 0;

  start(): number {
    return ++this.current;
  }

  cancel(): void {
    this.current++;
  }

  isCurrent(token: number): boolean {
    return token === this.current;
  }
}

function trackRange(track: MidiTrack): [number, number] | null {
  if (!track.notes.length) return null;
  return [Math.min(...track.notes.map((n) => n.midi)), Math.max(...track.notes.map((n) => n.midi))];
}

function trackChannels(track: MidiTrack): number[] {
  return [...new Set(track.notes.map((n) => n.channel + 1))].sort((a, b) => a - b);
}

function formatBars(song: Song): number {
  return song.barLength > 0 ? Math.ceil(song.totalBeats / song.barLength - 1e-6) : 0;
}

export function ImportMidiDialog({ onClose }: { onClose: () => void }) {
  const settings = useStore(settingsStore);
  const [songId] = useState(() => newUserSongId());
  const [fileName, setFileName] = useState('');
  const [midiFile, setMidiFile] = useState<ParsedMidi | null>(null);
  /** Wydekodowane nagranie czeka na wybór fragmentu; po rozpoznaniu zwalniamy je. */
  const [decoded, setDecoded] = useState<DecodedRecording | null>(null);
  const [fragment, setFragment] = useState<[number, number] | null>(null);
  const [long, setLong] = useState<LongRecording | null>(null);
  /** Początek wczytanej części długiego nagrania (s); 0 — całe nagranie. */
  const [offset, setOffset] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [meter, setMeter] = useState<Meter>('auto');
  /** Zawężenie w obrębie rozpoznanego fragmentu (s). */
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [run] = useState(() => new RunGuard());
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [choices, setChoices] = useState<TrackChoice[]>([]);
  const [splitMidi, setSplitMidi] = useState(60);
  const [grid, setGrid] = useState<QuantGrid>('auto');
  const [title, setTitle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [trackPage, setTrackPage] = useState(0);
  const tracksRef = useRef<HTMLDivElement>(null);
  const trackFit = useFitGrid(tracksRef, { minW: 1, minH: 2.5, gap: 0.3, maxCols: 1, maxRows: 10 });

  const nm = (midi: number) => noteName(midi, { system: settings.naming, octave: true });

  // nagranie: nuty z transkrypcji zamienione na „plik MIDI” (uderzenia, metrum, tonacja)
  const parsed = useMemo<ParsedMidi | null>(() => {
    if (!recording) return midiFile;
    const [from, to] = range;
    const notes = clipFragmentNotes(recording.notes, from, to);
    return notesToParsedMidi(notes, { beatsPerBar: meter === 'auto' ? undefined : meter }).midi;
  }, [midiFile, recording, meter, range]);

  useEffect(
    () => () => {
      run.cancel();
      abortRef.current?.abort();
    },
    [run],
  );

  const preview = useMemo<PreviewState | null>(() => {
    if (!parsed) return null;
    const handByTrack: Record<number, HandMode> = {};
    choices.forEach((choice, i) => (handByTrack[i] = choice.hand));
    const trackIndices = choices.flatMap((choice, i) => (choice.selected ? [i] : []));
    try {
      const result = midiToSongDef(parsed, { trackIndices, handByTrack, splitMidi, grid, title, fileName, id: songId, recording: !!recording });
      if (recording) {
        result.def.composer = 'Transkrypcja nagrania';
        result.def.description = `Nuty rozpoznane automatycznie z nagrania „${fileName}”${offset ? ` (część od ${clock(offset + recording.fragment[0])})` : ''}. Transkrypcja bywa niedokładna — przy szybkich i gęstych fragmentach sprawdź nuty ze słuchu.`;
      }
      const { song, errors } = parseSong(result.def);
      return { def: result.def, warnings: result.warnings, truncations: result.truncations, grid: result.grid, song, errors, error: null };
    } catch (e) {
      return {
        def: null,
        warnings: [],
        truncations: [],
        grid: null,
        song: null,
        errors: [],
        error: e instanceof Error ? e.message : 'Nie udało się przetworzyć pliku MIDI.',
      };
    }
  }, [parsed, recording, choices, splitMidi, grid, title, fileName, songId, offset]);

  const trackRows = useMemo(() => parsed?.tracks.map((track, index) => ({ track, index })) ?? [], [parsed]);
  const trackPages = chunk(trackRows, trackFit.per);
  const trackPageSafe = Math.min(trackPage, trackPages.length - 1);

  useEffect(() => {
    if (trackPage > trackPages.length - 1) setTrackPage(Math.max(0, trackPages.length - 1));
  }, [trackPage, trackPages.length]);

  /** Plik audio → 22 050 Hz mono (albo tylko część `part` długiego nagrania). Model ładujemy dopiero po wyborze fragmentu. */
  async function decodeFile(file: File, part?: LongRecording) {
    const abort = new AbortController();
    abortRef.current = abort;
    const token = run.start();
    setProgress({ label: 'Dekodowanie nagrania', fraction: 0 });
    try {
      // TensorFlow.js ładuje się razem z dekoderem; sam model — dopiero przy rozpoznawaniu
      const { decodeRecording, MAX_AUDIO_SECONDS } = await import('../audio/transcribe');
      if (!run.isCurrent(token) || abort.signal.aborted) return;
      let bytes: ArrayBuffer;
      if (part) {
        bytes = await readSlice(file, part.kind, part.start, PART_SECONDS, part.duration);
      } else {
        // limit 15 min sprawdzamy z metadanych, żeby zbyt długiego pliku nie dekodować w całości
        const hinted = await probeAudioDuration(file);
        if (!run.isCurrent(token) || abort.signal.aborted) return;
        // 5 s zapasu: długość VBR z metadanych bywa szacowana, a i tak sprawdzimy ją po dekodowaniu
        if (hinted !== null && hinted > MAX_AUDIO_SECONDS + 5) {
          const kind = sliceKind(file);
          if (kind) setLong({ file, kind, duration: hinted, start: 0 });
          else setError(`Nagranie jest za długie (${Math.round(hinted / 60)} min) — limit to ${MAX_AUDIO_SECONDS / 60} minut, a z tego formatu nie da się wczytać samej części. Podziel nagranie albo zapisz je jako MP3.`);
          return;
        }
        if (file.size > MAX_IMPORT_BYTES) {
          setError(`Plik jest za duży (${megabytes(file.size)}) — limit to ${MAX_IMPORT_BYTES / (1024 * 1024)} MB. Wybierz krótsze nagranie albo zapisz sam dźwięk (MP3).`);
          return;
        }
        bytes = await file.arrayBuffer();
      }
      if (!run.isCurrent(token) || abort.signal.aborted) return;
      const result = await decodeRecording(bytes, {
        signal: abort.signal,
        onProgress: (p: TranscribeProgress) => {
          if (run.isCurrent(token) && !abort.signal.aborted) setProgress({ label: 'Dekodowanie nagrania', fraction: p.fraction });
        },
      });
      if (!run.isCurrent(token) || abort.signal.aborted) return;
      setDecoded(result);
      setFragment(defaultFragment(result.duration));
      setOffset(part?.start ?? 0);
      setLong(null);
    } catch (e) {
      if (!run.isCurrent(token) || abort.signal.aborted) return;
      setError(e instanceof Error ? e.message : 'Nie udało się odczytać nagrania.');
    } finally {
      if (run.isCurrent(token)) {
        if (abortRef.current === abort) abortRef.current = null;
        setProgress(null);
      }
    }
  }

  /** Rozpoznaje tylko wybrany fragment; czasy nut zostają względem początku nagrania. */
  async function recognize() {
    if (!decoded || !fragment) return;
    const [from, to] = fragment;
    if (to <= from) return;
    abortRef.current?.abort();
    const abort = new AbortController();
    abortRef.current = abort;
    const token = run.start();
    setError(null);
    setProgress({ label: 'Rozpoznawanie nut', fraction: 0 });
    try {
      const { transcribeSamples } = await import('../audio/transcribe');
      if (!run.isCurrent(token) || abort.signal.aborted) return;
      const result = await transcribeSamples(decoded.audio, {
        from,
        to,
        signal: abort.signal,
        onProgress: (p: TranscribeProgress) => {
          if (!run.isCurrent(token) || abort.signal.aborted) return;
          setProgress({ label: p.stage === 'notes' ? 'Zapis nut' : 'Rozpoznawanie nut', fraction: p.fraction });
        },
      });
      if (!run.isCurrent(token) || abort.signal.aborted) return;
      if (!result.notes.length) {
        setError('W wybranym fragmencie nie rozpoznano dźwięków pianina.');
        return;
      }
      setRecording({ notes: result.notes, duration: result.duration, fragment: [from, to] });
      setRange([from, to]);
      setChoices([
        { selected: true, hand: 'R' },
        { selected: true, hand: 'L' },
      ]);
      // dalsze zawężanie korzysta już tylko z rozpoznanych nut — cały sygnał można zwolnić
      setDecoded(null);
    } catch (e) {
      if (!run.isCurrent(token) || abort.signal.aborted) return;
      setError(e instanceof Error ? e.message : 'Nie udało się rozpoznać nut z nagrania.');
    } finally {
      if (run.isCurrent(token)) {
        if (abortRef.current === abort) abortRef.current = null;
        setProgress(null);
      }
    }
  }

  function cancelRecording() {
    run.cancel();
    abortRef.current?.abort();
    abortRef.current = null;
    setProgress(null);
    setError(null);
    // przerwane dekodowanie nie ma czego pokazać; przerwane rozpoznawanie wraca do wyboru fragmentu
    if (!decoded && !long) {
      setFileName('');
      setTitle('');
    }
  }

  function pickAnotherFile() {
    run.cancel();
    abortRef.current?.abort();
    abortRef.current = null;
    setProgress(null);
    setDecoded(null);
    setFragment(null);
    setLong(null);
    setOffset(0);
    setRecording(null);
    setMidiFile(null);
    setChoices([]);
    setRange([0, 0]);
    setFileName('');
    setTitle('');
    setError(null);
    setLoading(false);
    fileInputRef.current?.click();
  }

  async function loadFile(file: File) {
    run.cancel();
    abortRef.current?.abort();
    abortRef.current = null;
    const token = run.start();
    setProgress(null);
    setLoading(true);
    setError(null);
    setMidiFile(null);
    setDecoded(null);
    setFragment(null);
    setLong(null);
    setOffset(0);
    setRecording(null);
    setMeter('auto');
    setChoices([]);
    setRange([0, 0]);
    setTrackPage(0);
    setFileName(file.name);
    setTitle(fileBaseName(file.name));
    if (isAudioFile(file)) {
      setLoading(false);
      await decodeFile(file);
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!run.isCurrent(token)) return;
      const midi = parseMidi(bytes);
      const hasNotes = midi.tracks.some((t) => t.notes.length > 0);
      const noteTracks = midi.tracks.flatMap((track, i) => (track.notes.length > 0 ? [i] : []));
      if (!run.isCurrent(token)) return;
      setMidiFile(midi);
      setChoices(
        midi.tracks.map((track, i) => {
          const pos = noteTracks.indexOf(i);
          const hand: HandMode = noteTracks.length === 1 ? 'auto' : pos === 0 ? 'R' : pos === 1 ? 'L' : 'auto';
          return { selected: track.notes.length > 0, hand };
        }),
      );
      if (!hasNotes) setError('Ten plik MIDI nie zawiera nut do zaimportowania.');
    } catch (e) {
      if (!run.isCurrent(token)) return;
      setError(e instanceof Error ? e.message : 'Nie udało się odczytać pliku MIDI.');
    } finally {
      if (run.isCurrent(token)) setLoading(false);
    }
  }

  function setTrack(index: number, patch: Partial<TrackChoice>) {
    setChoices((prev) => prev.map((choice, i) => (i === index ? { ...choice, ...patch } : choice)));
  }

  const durationSec = Math.max(0, Math.ceil(decoded?.duration ?? 0));
  const fragmentLength = fragment ? Math.max(0, fragment[1] - fragment[0]) : 0;
  const estimate = recognitionEstimate(fragmentLength);

  function setFragmentStart(value: number) {
    if (!fragment) return;
    const start = Math.max(0, Math.min(value, Math.max(0, durationSec - FRAGMENT_STEP_SECONDS)));
    const end = Math.min(durationSec, Math.max(Math.min(fragment[1], start + MAX_FRAGMENT_SECONDS), start + FRAGMENT_STEP_SECONDS));
    setFragment([start, end]);
  }

  function setFragmentEnd(value: number) {
    if (!fragment) return;
    const end = Math.max(0, Math.min(value, durationSec));
    const start = Math.max(0, Math.min(fragment[0], Math.max(0, end - FRAGMENT_STEP_SECONDS)), end - MAX_FRAGMENT_SECONDS);
    setFragment([start, end]);
  }

  function save() {
    if (!preview?.def || !preview.song || preview.song.notes.length === 0 || preview.errors.length > 0) return;
    const def: SongDef = { ...preview.def, id: newUserSongId() };
    saveUserSong(def);
    onClose();
    go(`/utwor/${def.id}`);
  }

  const canSave = !!preview?.def && !!preview.song && preview.song.notes.length > 0 && preview.errors.length === 0 && !preview.error;
  const bars = preview?.song ? formatBars(preview.song) : 0;
  const visibleTracks = trackPages[trackPageSafe] ?? [];
  const recFrom = recording?.fragment[0] ?? 0;
  const recTo = recording?.fragment[1] ?? 0;

  return (
    <Sheet fixed title="Import MIDI lub nagrania" onClose={onClose} className="mi-dialog">
      <div className="mi-body">
        <div className="mi-left">
          <div className="mi-file-row">
            <label className="btn sm mi-file">
              <Icon name="file" /> Wybierz plik
              <input
                ref={fileInputRef}
                className="mi-file-input"
                type="file"
                accept=".mid,.midi,audio/midi,audio/x-midi,.mp3,.wav,.ogg,.oga,.opus,.m4a,.aac,.flac,.webm,.mp4,.m4v,.mov,audio/*,video/mp4,video/quicktime"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (file) void loadFile(file);
                }}
              />
            </label>
            <span className="mi-file-name" title={fileName}>
              {fileName || 'plik .mid albo nagranie (MP3, MP4, WAV…)'}
            </span>
          </div>
          {loading && <p className="mi-loading">Wczytywanie pliku…</p>}
          {progress && (
            <div className="mi-progress" role="status" aria-live="polite">
              <span className="mi-progress-label">
                {progress.label}… {progress.fraction > 0 ? `${Math.round(progress.fraction * 100)}%` : ''}
              </span>
              <div className="mi-progress-bar" aria-hidden>
                <i style={{ width: `${Math.round(progress.fraction * 100)}%` }} />
              </div>
              <button className="btn ghost sm" onClick={cancelRecording}>
                Przerwij
              </button>
              <span className="mi-hint">Nagranie nie opuszcza urządzenia — nuty rozpoznaje sieć neuronowa w przeglądarce.</span>
            </div>
          )}
          {error && (
            <span className="tag tomato mi-error" role="alert" title={error}>
              {error}
            </span>
          )}

          {long && !progress && (
            <div className="well mi-fragment">
              <span className="label">Którą część wczytać?</span>
              <p className="mi-sub">
                Nagranie ma {clock(long.duration)} — naraz wczytuję {PART_SECONDS / 60} min: {clock(long.start)}–{clock(Math.min(long.duration, long.start + PART_SECONDS))}
              </p>
              <div className="mi-range">
                <Stepper
                  size="sm"
                  label="od"
                  value={long.start}
                  min={0}
                  max={Math.max(0, Math.floor((long.duration - PART_STEP_SECONDS) / PART_STEP_SECONDS) * PART_STEP_SECONDS)}
                  step={PART_STEP_SECONDS}
                  onChange={(start) => setLong({ ...long, start })}
                  format={clock}
                  ariaLabel="Początek części"
                />
              </div>
              <div className="mi-fragment-actions">
                <button className="btn primary sm" onClick={() => void decodeFile(long.file, long)}>
                  <Icon name="upload" /> Wczytaj część
                </button>
                <button className="btn ghost sm" onClick={pickAnotherFile}>
                  <Icon name="file" /> Inny plik
                </button>
              </div>
            </div>
          )}

          {decoded && fragment && !progress && !recording && (
            <div className="well mi-fragment">
              <span className="label">Który fragment rozpoznać?</span>
              <p className="mi-sub">
                {offset ? `Część ${clock(offset)}–${clock(offset + decoded.duration)}` : `Długość nagrania ${clock(decoded.duration)}`} · fragment {clock(fragmentLength)}
              </p>
              <div className="mi-range">
                <Stepper
                  size="sm"
                  label="od"
                  value={fragment[0]}
                  min={0}
                  max={Math.max(0, Math.min(durationSec - FRAGMENT_STEP_SECONDS, fragment[1] - FRAGMENT_STEP_SECONDS))}
                  step={FRAGMENT_STEP_SECONDS}
                  onChange={setFragmentStart}
                  format={clock}
                  ariaLabel="Początek fragmentu"
                />
                <Stepper
                  size="sm"
                  label="do"
                  value={fragment[1]}
                  min={Math.min(durationSec, fragment[0] + FRAGMENT_STEP_SECONDS)}
                  max={durationSec}
                  step={FRAGMENT_STEP_SECONDS}
                  onChange={setFragmentEnd}
                  format={clock}
                  ariaLabel="Koniec fragmentu"
                />
              </div>
              {estimate && <p className="mi-estimate">{estimate}</p>}
              <div className="mi-fragment-actions">
                <button className="btn primary sm" onClick={() => void recognize()} disabled={fragmentLength <= 0}>
                  <Icon name="notes" /> Rozpoznaj nuty
                </button>
                <button className="btn ghost sm" onClick={pickAnotherFile}>
                  <Icon name="file" /> Inny plik
                </button>
              </div>
            </div>
          )}

          {recording && (
            <div className="well mi-recording">
              <span className="label">Nagranie</span>
              <p className="mi-sub">
                {clock(recording.duration)} · fragment {clock(recFrom)}–{clock(recTo)} · dźwięki: {recording.notes.length}
              </p>
              <p className="mi-hint">
                Tempo, metrum i tonację wykryto automatycznie. Jeśli takty wyglądają źle, zmień metrum albo siatkę kwantyzacji.
              </p>
            </div>
          )}

          {recording && (
            <div className="mi-field">
              <span className="label">Fragment nagrania</span>
              <div className="mi-range">
                <Stepper
                  size="sm"
                  label="od"
                  value={range[0]}
                  min={recFrom}
                  max={Math.max(recFrom, range[1] - FRAGMENT_STEP_SECONDS)}
                  step={FRAGMENT_STEP_SECONDS}
                  onChange={(v) => setRange([v, range[1]])}
                  format={clock}
                  ariaLabel="Początek fragmentu"
                />
                <Stepper
                  size="sm"
                  label="do"
                  value={range[1]}
                  min={Math.min(recTo, range[0] + FRAGMENT_STEP_SECONDS)}
                  max={recTo}
                  step={FRAGMENT_STEP_SECONDS}
                  onChange={(v) => setRange([range[0], v])}
                  format={clock}
                  ariaLabel="Koniec fragmentu"
                />
              </div>
            </div>
          )}

          {recording && (
            <div className="mi-field">
              <span className="label">Metrum</span>
              <Seg size="sm" full value={meter} onChange={setMeter} label="Metrum" options={METER_OPTIONS} />
            </div>
          )}

          {!recording && trackRows.length > 0 && (
            <div className="mi-tracks-head">
              <span className="label">Ścieżki</span>
              <span className="tag mi-count">{trackRows.length}</span>
            </div>
          )}

          <div className="mi-tracks" ref={tracksRef} hidden={!!recording || !!decoded}>
            {visibleTracks.length > 0 ? (
              visibleTracks.map(({ track, index }) => {
                const range = trackRange(track);
                const channels = trackChannels(track);
                const choice = choices[index] ?? { selected: false, hand: 'auto' as HandMode };
                const info = [
                  `${track.notes.length} nut`,
                  range ? `${nm(range[0])}–${nm(range[1])}` : '',
                  channels.length ? `kanał ${channels.join(', ')}` : 'brak nut',
                ]
                  .filter(Boolean)
                  .join(' · ');
                return (
                  <div key={index} className={`mi-track ${choice.selected ? 'on' : ''}`} title={info}>
                    <Toggle
                      className="mi-track-toggle"
                      on={choice.selected}
                      disabled={track.notes.length === 0}
                      onChange={(selected) => setTrack(index, { selected })}
                      label={
                        <span className="mi-track-label">
                          <span className="mi-track-name">{track.name || `Ścieżka ${index + 1}`}</span>
                          <small className="mi-track-info">{info}</small>
                        </span>
                      }
                    />
                    <Seg
                      className="mi-hand"
                      size="sm"
                      value={choice.hand}
                      disabled={!choice.selected}
                      onChange={(hand) => setTrack(index, { hand })}
                      label={`Ręka dla ścieżki ${index + 1}`}
                      options={HAND_OPTIONS}
                    />
                  </div>
                );
              })
            ) : (
              <p className="mi-placeholder">{progress ? '' : 'Wybierz plik MIDI albo nagranie pianina (MP3, MP4, WAV, M4A, OGG, FLAC).'}</p>
            )}
          </div>

          {!recording && trackPages.length > 1 && (
            <PagerNav className="mi-pager" count={trackPages.length} page={trackPageSafe} onPage={setTrackPage} />
          )}
        </div>

        <div className="mi-right">
          <div className="mi-field">
            <label className="label" htmlFor="mi-title-input">
              Tytuł utworu
            </label>
            <input
              id="mi-title-input"
              className="mi-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Tytuł utworu"
            />
          </div>

          {!recording && !decoded && (
            <div className="mi-field">
              <span className="label">Podział rąk</span>
              <Stepper
                size="sm"
                label="od"
                value={splitMidi}
                min={36}
                max={84}
                onChange={setSplitMidi}
                format={nm}
                ariaLabel="Dźwięk podziału rąk"
              />
              <span className="mi-hint">Od tego dźwięku w górę gra prawa ręka, poniżej lewa.</span>
            </div>
          )}

          <div className="mi-field">
            <span className="label">Siatka kwantyzacji</span>
            <Seg size="sm" full value={grid} onChange={setGrid} label="Siatka kwantyzacji" options={GRID_OPTIONS} />
          </div>

          <div className="well mi-preview" role="group" aria-label="Podgląd importu">
            <div className="mi-preview-head">
              <span className="label">Podgląd</span>
              {preview?.grid && <span className="tag mi-grid-tag">{GRID_LABELS[preview.grid]}</span>}
            </div>
            {preview?.def && preview.song ? (
              <>
                <dl className="kv mi-kv">
                  <dt>Takty</dt>
                  <dd>{bars}</dd>
                  <dt>Nuty</dt>
                  <dd>{preview.song.notes.length}</dd>
                </dl>
                <p className="mi-sub">
                  {nm(preview.song.range[0])}–{nm(preview.song.range[1])} · {preview.def.bpm} BPM · {preview.def.timeSig.join('/')} · {preview.def.keyName} ·{' '}
                  poziom {preview.def.level}
                  {preview.grid ? ` · siatka ${GRID_LABELS[preview.grid]}` : ''}
                </p>
              </>
            ) : (
              <p className="mi-placeholder">
                {decoded ? 'Rozpoznaj fragment, aby zobaczyć podgląd.' : 'Wybierz plik, aby zobaczyć podgląd.'}
              </p>
            )}
            {preview?.error && (
              <span className="tag tomato mi-error" role="alert">
                {preview.error}
              </span>
            )}
            {preview?.errors.length ? (
              <span className="tag tomato mi-error" role="alert">
                Błąd zapisu nut: {preview.errors.join('; ')}
              </span>
            ) : null}
            {preview?.truncations.length ? (
              <p className="mi-truncation faint clamp-2" role="status" title={preview.truncations.join(' ')}>
                {preview.truncations.join(' ')} {recording ? 'Wybierz krótszy fragment.' : 'Podziel plik na mniejsze części.'}
              </p>
            ) : null}
            {preview?.warnings.length ? (
              <div className="mi-warnings">
                {preview.warnings.slice(0, 2).map((warning, i) => (
                  <span key={`${i}-${warning}`} className="tag mi-warning" title={warning}>
                    {warning}
                  </span>
                ))}
                {preview.warnings.length > 2 && <span className="tag mi-warning">+{preview.warnings.length - 2}</span>}
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <div className="mi-foot">
        <span className="mi-foot-note">
          {preview?.def && canSave ? 'Gotowe do zapisu' : recording ? 'Sprawdź podgląd' : decoded ? 'Wybierz fragment i rozpoznaj nuty' : 'Wybierz ścieżki i sprawdź podgląd'}
        </span>
        <button className="btn primary sm" onClick={save} disabled={!canSave}>
          <Icon name="check" /> Zapisz w bibliotece
        </button>
        <button className="btn ghost sm" onClick={onClose}>
          Anuluj
        </button>
      </div>
    </Sheet>
  );
}

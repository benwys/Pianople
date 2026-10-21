import { useEffect, useMemo, useRef, useState } from 'react';
import type { TranscribedNote } from '../audio/transcribe/notes';
import { notesToParsedMidi } from '../audio/transcribe/rhythm';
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

const AUDIO_EXT = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/i;

function isAudioFile(file: File): boolean {
  return AUDIO_EXT.test(file.name) || (file.type.startsWith('audio/') && !/midi/.test(file.type));
}

interface Recording {
  notes: TranscribedNote[];
  duration: number;
}

interface Progress {
  label: string;
  fraction: number;
}

function clock(sec: number): string {
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function fileBaseName(fileName: string): string {
  const name = fileName.split(/[\\/]/).pop() ?? fileName;
  return name.replace(/\.(mid|midi|mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/i, '').trim();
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
  const [recording, setRecording] = useState<Recording | null>(null);
  const [meter, setMeter] = useState<Meter>('auto');
  /** Fragment nagrania (s). */
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [progress, setProgress] = useState<Progress | null>(null);
  const abortRef = useRef<AbortController | null>(null);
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
    const notes = recording.notes
      .filter((n) => n.start >= from && n.start < to)
      .map((n) => ({ ...n, start: n.start - from, end: Math.min(n.end, to) - from }));
    return notesToParsedMidi(notes, { beatsPerBar: meter === 'auto' ? undefined : meter }).midi;
  }, [midiFile, recording, meter, range]);

  useEffect(() => () => abortRef.current?.abort(), []);

  const preview = useMemo<PreviewState | null>(() => {
    if (!parsed) return null;
    const handByTrack: Record<number, HandMode> = {};
    choices.forEach((choice, i) => (handByTrack[i] = choice.hand));
    const trackIndices = choices.flatMap((choice, i) => (choice.selected ? [i] : []));
    try {
      const result = midiToSongDef(parsed, { trackIndices, handByTrack, splitMidi, grid, title, fileName, id: songId });
      if (recording) {
        result.def.composer = 'Transkrypcja nagrania';
        result.def.description = `Nuty rozpoznane automatycznie z nagrania „${fileName}”. Transkrypcja bywa niedokładna — przy szybkich i gęstych fragmentach sprawdź nuty ze słuchu.`;
      }
      const { song, errors } = parseSong(result.def);
      return { def: result.def, warnings: result.warnings, grid: result.grid, song, errors, error: null };
    } catch (e) {
      return { def: null, warnings: [], grid: null, song: null, errors: [], error: e instanceof Error ? e.message : 'Nie udało się przetworzyć pliku MIDI.' };
    }
  }, [parsed, recording, choices, splitMidi, grid, title, fileName, songId]);

  const trackRows = useMemo(() => parsed?.tracks.map((track, index) => ({ track, index })) ?? [], [parsed]);
  const trackPages = chunk(trackRows, trackFit.per);
  const trackPageSafe = Math.min(trackPage, trackPages.length - 1);

  useEffect(() => {
    if (trackPage > trackPages.length - 1) setTrackPage(Math.max(0, trackPages.length - 1));
  }, [trackPage, trackPages.length]);

  async function loadRecording(file: File) {
    const abort = new AbortController();
    abortRef.current = abort;
    setProgress({ label: 'Dekodowanie nagrania', fraction: 0 });
    try {
      // TensorFlow.js i model ładujemy dopiero teraz — nie obciążają reszty aplikacji
      const { transcribeAudio } = await import('../audio/transcribe');
      const result = await transcribeAudio(await file.arrayBuffer(), {
        signal: abort.signal,
        onProgress: (p) =>
          setProgress({ label: p.stage === 'decode' ? 'Dekodowanie nagrania' : p.stage === 'model' ? 'Rozpoznawanie nut' : 'Zapis nut', fraction: p.fraction }),
      });
      if (abort.signal.aborted) return;
      if (!result.notes.length) {
        setError('W tym nagraniu nie rozpoznano dźwięków pianina.');
        return;
      }
      setRecording({ notes: result.notes, duration: result.duration });
      setRange([0, Math.ceil(result.duration)]);
      setChoices([
        { selected: true, hand: 'R' },
        { selected: true, hand: 'L' },
      ]);
    } catch (e) {
      if (abort.signal.aborted) return;
      setError(e instanceof Error ? e.message : 'Nie udało się rozpoznać nut z nagrania.');
    } finally {
      if (abortRef.current === abort) abortRef.current = null;
      setProgress(null);
    }
  }

  function cancelRecording() {
    abortRef.current?.abort();
    abortRef.current = null;
    setProgress(null);
    setFileName('');
    setTitle('');
  }

  async function loadFile(file: File) {
    abortRef.current?.abort();
    setLoading(true);
    setError(null);
    setMidiFile(null);
    setRecording(null);
    setMeter('auto');
    setChoices([]);
    setTrackPage(0);
    setFileName(file.name);
    setTitle(fileBaseName(file.name));
    if (isAudioFile(file)) {
      setLoading(false);
      await loadRecording(file);
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const midi = parseMidi(bytes);
      const hasNotes = midi.tracks.some((t) => t.notes.length > 0);
      const noteTracks = midi.tracks.flatMap((track, i) => (track.notes.length > 0 ? [i] : []));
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
      setError(e instanceof Error ? e.message : 'Nie udało się odczytać pliku MIDI.');
    } finally {
      setLoading(false);
    }
  }

  function setTrack(index: number, patch: Partial<TrackChoice>) {
    setChoices((prev) => prev.map((choice, i) => (i === index ? { ...choice, ...patch } : choice)));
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

  return (
    <Sheet fixed title="Import MIDI lub nagrania" onClose={onClose} className="mi-dialog">
      <div className="mi-body">
        <div className="mi-left">
          <div className="mi-file-row">
            <label className="btn sm mi-file">
              <Icon name="file" /> Wybierz plik
              <input
                className="mi-file-input"
                type="file"
                accept=".mid,.midi,audio/midi,audio/x-midi,.mp3,.wav,.ogg,.oga,.opus,.m4a,.aac,.flac,.webm,audio/*"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (file) void loadFile(file);
                }}
              />
            </label>
            <span className="mi-file-name" title={fileName}>
              {fileName || 'plik .mid albo nagranie (MP3, WAV…)'}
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

          {recording && (
            <div className="well mi-recording">
              <span className="label">Nagranie</span>
              <p className="mi-sub">
                {clock(recording.duration)} min · rozpoznane dźwięki: {recording.notes.length}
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
                  min={0}
                  max={Math.max(0, range[1] - 5)}
                  step={5}
                  onChange={(v) => setRange([v, range[1]])}
                  format={clock}
                  ariaLabel="Początek fragmentu"
                />
                <Stepper
                  size="sm"
                  label="do"
                  value={range[1]}
                  min={range[0] + 5}
                  max={Math.ceil(recording.duration)}
                  step={5}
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

          <div className="mi-tracks" ref={tracksRef} hidden={!!recording}>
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
              <p className="mi-placeholder">{progress ? '' : 'Wybierz plik MIDI albo nagranie pianina (MP3, WAV, M4A, OGG, FLAC).'}</p>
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

          {!recording && (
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
              <p className="mi-placeholder">Wybierz plik, aby zobaczyć podgląd.</p>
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
        <span className="mi-foot-note">{preview?.def && canSave ? 'Gotowe do zapisu' : recording ? 'Sprawdź podgląd' : 'Wybierz ścieżki i sprawdź podgląd'}</span>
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

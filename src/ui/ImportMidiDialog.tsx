import { useEffect, useMemo, useRef, useState } from 'react';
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

function fileBaseName(fileName: string): string {
  const name = fileName.split(/[\\/]/).pop() ?? fileName;
  return name.replace(/\.(mid|midi)$/i, '').trim();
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
  const [parsed, setParsed] = useState<ParsedMidi | null>(null);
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

  const preview = useMemo<PreviewState | null>(() => {
    if (!parsed) return null;
    const handByTrack: Record<number, HandMode> = {};
    choices.forEach((choice, i) => (handByTrack[i] = choice.hand));
    const trackIndices = choices.flatMap((choice, i) => (choice.selected ? [i] : []));
    try {
      const result = midiToSongDef(parsed, { trackIndices, handByTrack, splitMidi, grid, title, fileName, id: songId });
      const { song, errors } = parseSong(result.def);
      return { def: result.def, warnings: result.warnings, grid: result.grid, song, errors, error: null };
    } catch (e) {
      return { def: null, warnings: [], grid: null, song: null, errors: [], error: e instanceof Error ? e.message : 'Nie udało się przetworzyć pliku MIDI.' };
    }
  }, [parsed, choices, splitMidi, grid, title, fileName, songId]);

  const trackRows = useMemo(() => parsed?.tracks.map((track, index) => ({ track, index })) ?? [], [parsed]);
  const trackPages = chunk(trackRows, trackFit.per);
  const trackPageSafe = Math.min(trackPage, trackPages.length - 1);

  useEffect(() => {
    if (trackPage > trackPages.length - 1) setTrackPage(Math.max(0, trackPages.length - 1));
  }, [trackPage, trackPages.length]);

  async function loadFile(file: File) {
    setLoading(true);
    setError(null);
    setParsed(null);
    setChoices([]);
    setTrackPage(0);
    setFileName(file.name);
    setTitle(fileBaseName(file.name));
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const midi = parseMidi(bytes);
      const hasNotes = midi.tracks.some((t) => t.notes.length > 0);
      const noteTracks = midi.tracks.flatMap((track, i) => (track.notes.length > 0 ? [i] : []));
      setParsed(midi);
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
    <Sheet fixed title="Import MIDI" onClose={onClose} className="mi-dialog">
      <div className="mi-body">
        <div className="mi-left">
          <div className="mi-file-row">
            <label className="btn sm mi-file">
              <Icon name="file" /> Wybierz plik
              <input
                className="mi-file-input"
                type="file"
                accept=".mid,.midi,audio/midi,audio/x-midi"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.currentTarget.value = '';
                  if (file) void loadFile(file);
                }}
              />
            </label>
            <span className="mi-file-name" title={fileName}>
              {fileName || 'wybierz plik .mid'}
            </span>
          </div>
          {loading && <p className="mi-loading">Wczytywanie pliku…</p>}
          {error && (
            <span className="tag tomato mi-error" role="alert" title={error}>
              {error}
            </span>
          )}

          {trackRows.length > 0 && (
            <div className="mi-tracks-head">
              <span className="label">Ścieżki</span>
              <span className="tag mi-count">{trackRows.length}</span>
            </div>
          )}

          <div className="mi-tracks" ref={tracksRef}>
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
              <p className="mi-placeholder">Wybierz plik, aby zobaczyć ścieżki.</p>
            )}
          </div>

          {trackPages.length > 1 && (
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
              <p className="mi-placeholder">Wybierz plik MIDI, aby zobaczyć podgląd.</p>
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
        <span className="mi-foot-note">{preview?.def && canSave ? 'Gotowe do zapisu' : 'Wybierz ścieżki i sprawdź podgląd'}</span>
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

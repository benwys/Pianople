import { useMemo, useState } from 'react';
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

function fileBaseName(fileName: string): string {
  const name = fileName.split(/[\\/]/).pop() ?? fileName;
  return name.replace(/\.(mid|midi)$/i, '').trim();
}

function parseGrid(value: string): QuantGrid {
  if (value === 'auto') return 'auto';
  if (value === '8t') return '8t';
  return value === '16' ? 16 : 8;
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

  async function loadFile(file: File) {
    setLoading(true);
    setError(null);
    setParsed(null);
    setChoices([]);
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

  return (
    <div className="overlay mi-overlay">
      <div className="dialog wide mi-dialog" role="dialog" aria-modal="true" aria-labelledby="mi-title">
        <div className="mi-head">
          <h2 id="mi-title">Importuj MIDI</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Zamknij">
            <Icon name="close" />
          </button>
        </div>

        <div className="mi-body">
          <div className="mi-pane">
            <label className="btn mi-file">
              <Icon name="notes" /> Wybierz plik MIDI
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
            {fileName && <div className="mi-file-name">{fileName}</div>}
            {loading && <p className="muted">Wczytywanie pliku…</p>}
            {error && (
              <p className="mi-error" role="alert">
                {error}
              </p>
            )}

            {parsed && parsed.tracks.length > 0 && (
              <>
                <div className="mi-label">Ścieżki w pliku</div>
                <div className="mi-tracks">
                  {parsed.tracks.map((track, i) => {
                    const range = trackRange(track);
                    const channels = trackChannels(track);
                    const choice = choices[i] ?? { selected: false, hand: 'auto' as HandMode };
                    return (
                      <div key={i} className={`mi-track ${choice.selected ? 'on' : ''}`}>
                        <label className="mi-check">
                          <input
                            type="checkbox"
                            checked={choice.selected}
                            disabled={track.notes.length === 0}
                            onChange={(e) => setTrack(i, { selected: e.target.checked })}
                          />
                          <span className="mi-track-name">{track.name || `Ścieżka ${i + 1}`}</span>
                        </label>
                        <div className="mi-track-info">
                          {track.notes.length} nut
                          {range ? ` · ${nm(range[0])}–${nm(range[1])}` : ''}
                          {channels.length ? ` · kanał ${channels.join(', ')}` : ' · brak nut'}
                        </div>
                        <select
                          className="chip select mi-hand"
                          value={choice.hand}
                          disabled={!choice.selected}
                          aria-label={`Ręka dla ścieżki ${i + 1}`}
                          onChange={(e) => setTrack(i, { hand: e.target.value as HandMode })}
                        >
                          <option value="R">prawa</option>
                          <option value="L">lewa</option>
                          <option value="auto">auto</option>
                        </select>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="mi-pane">
            <label className="mi-field">
              <span className="mi-label">Tytuł utworu</span>
              <input className="mi-input" type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Tytuł utworu" />
            </label>

            <label className="mi-field">
              <span className="mi-label">Podział rąk: {nm(splitMidi)}</span>
              <input type="range" min={36} max={84} step={1} value={splitMidi} onChange={(e) => setSplitMidi(Number(e.target.value))} />
            </label>

            <label className="mi-field">
              <span className="mi-label">Siatka kwantyzacji</span>
              <select className="chip select mi-select" value={String(grid)} onChange={(e) => setGrid(parseGrid(e.target.value))}>
                <option value="auto">automatyczna</option>
                <option value="8">ósemki (1/8)</option>
                <option value="16">szesnastki (1/16)</option>
                <option value="8t">triole ósemkowe (1/8T)</option>
              </select>
            </label>

            <div className="mi-preview">
              <div className="mi-label">Podgląd</div>
              {preview?.def && preview.song ? (
                <>
                  <div className="mi-stats">
                    <span>
                      <b>{bars}</b> taktów
                    </span>
                    <span>
                      <b>{preview.song.notes.length}</b> nut
                    </span>
                    <span>
                      zakres <b>{nm(preview.song.range[0])}–{nm(preview.song.range[1])}</b>
                    </span>
                  </div>
                  <div className="mi-line">
                    Tempo: <b>{preview.def.bpm} BPM</b> · metrum: <b>{preview.def.timeSig.join('/')}</b> · tonacja: <b>{preview.def.keyName}</b>
                  </div>
                  <div className="mi-line">
                    Poziom: <b>{preview.def.level}</b> · siatka: <b>{preview.grid ? GRID_LABELS[preview.grid] : '—'}</b>
                  </div>
                </>
              ) : (
                <p className="muted">Wybierz plik MIDI, aby zobaczyć podgląd.</p>
              )}

              {preview?.error && (
                <p className="mi-error" role="alert">
                  {preview.error}
                </p>
              )}
              {preview?.errors.length ? <p className="mi-error">Błąd zapisu nut: {preview.errors.join('; ')}</p> : null}
              {preview?.warnings.map((warning, i) => (
                <p key={`${i}-${warning}`} className="mi-warning">
                  {warning}
                </p>
              ))}
            </div>
          </div>
        </div>

        <div className="mi-foot">
          <button className="btn primary big" onClick={save} disabled={!canSave}>
            <Icon name="check" /> Dodaj do biblioteki
          </button>
          <button className="btn big" onClick={onClose}>
            Anuluj
          </button>
        </div>
      </div>
    </div>
  );
}

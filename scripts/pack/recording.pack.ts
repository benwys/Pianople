/// <reference types="node" />
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { it } from 'vitest';
import { MODEL_SAMPLE_RATE, runModel } from '../../src/audio/transcribe/basicPitch';
import { posteriorToNotes, type Posteriorgram } from '../../src/audio/transcribe/notes';
import { TUNED_NOTE_PARAMS } from '../../src/audio/transcribe/params';
import { parseSong } from '../../src/music/song';
import { nodeModel } from '../../tests/helpers/model';
import { parseChapters, slug, songFromNotes, uniqueChapters } from './recording';

/**
 * Nagranie z rozdziałami → prywatny pakiet utworów (docs/pakiety.md):
 *
 *   PACK_REC=nagranie.mp4 PACK_CHAPTERS=rozdzialy.md PACK_OUT=~/pakiety PACK_ID=moje PACK_NAME="Moje" npm run pack:recording
 *
 * Opcjonalnie PACK_COMPOSER (podpis utworów) i PACK_ALL=1 (także powtórzone tytuły). Wyniki sieci (~1,2 s na sekundę
 * nagrania na CPU) zostają w POST_CACHE (domyślnie ~/data/post-cache/packs), więc ponowne przeliczenie po zmianie silnika
 * trwa sekundy. Pakiet zawiera tylko nuty — nagrania nie opuszczają dysku.
 */

const env = (name: string) => {
  const v = process.env[name];
  if (!v) throw new Error(`Brak ${name} — zob. komentarz w scripts/pack/recording.pack.ts`);
  return v.replace(/^~(?=\/)/, homedir());
};

function decode(path: string, from: number, to: number): Float32Array {
  const args = ['-loglevel', 'error', '-ss', String(from), '-to', String(to), '-i', path, '-vn', '-ac', '1', '-ar', String(MODEL_SAMPLE_RATE), '-f', 'f32le', '-'];
  const buf = execFileSync('ffmpeg', args, { maxBuffer: 1 << 30 });
  return new Float32Array(buf.buffer, buf.byteOffset, buf.byteLength >> 2).slice();
}

function loadPost(file: string): Posteriorgram | null {
  if (!existsSync(file)) return null;
  const b = readFileSync(file);
  const a = new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const T = a[0];
  const rest = new Float32Array(a.buffer, (1 + T) * 8);
  return { T, frameSec: 256 / MODEL_SAMPLE_RATE, times: a.subarray(1, 1 + T), frames: rest.subarray(0, T * 88), onsets: rest.subarray(T * 88, 2 * T * 88) };
}

function savePost(file: string, post: Posteriorgram) {
  const head = new Float64Array(1 + post.T);
  head[0] = post.T;
  head.set(post.times, 1);
  const body = new Float32Array(2 * post.T * 88);
  body.set(post.frames, 0);
  body.set(post.onsets, post.T * 88);
  writeFileSync(file, Buffer.concat([Buffer.from(head.buffer), Buffer.from(body.buffer)]));
}

it('nagranie → pakiet', async () => {
  const rec = env('PACK_REC');
  const out = env('PACK_OUT');
  const packId = env('PACK_ID');
  const name = process.env.PACK_NAME ?? packId;
  const composer = process.env.PACK_COMPOSER ?? 'Transkrypcja nagrania';
  const cache = join(process.env.POST_CACHE ?? join(homedir(), 'data', 'post-cache'), 'packs');
  mkdirSync(cache, { recursive: true });
  mkdirSync(out, { recursive: true });

  const duration = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', rec]).toString());
  const all = parseChapters(readFileSync(env('PACK_CHAPTERS'), 'utf8'), duration);
  const chapters = process.env.PACK_ALL ? all : uniqueChapters(all);
  if (!chapters.length) throw new Error('Nie znaleziono rozdziałów (wiersze „0:00 - Tytuł”).');

  let model: Awaited<ReturnType<typeof nodeModel>> | null = null;
  const songs = [];
  const rows: string[] = [];
  for (const [i, ch] of chapters.entries()) {
    const id = `${packId}-${slug(ch.title)}`;
    const postFile = join(cache, `${basename(rec)}-${ch.start}-${ch.end}.bin`);
    let post = loadPost(postFile);
    if (!post) {
      model ??= await nodeModel();
      post = await runModel(model, decode(rec, ch.start, ch.end));
      savePost(postFile, post);
    }
    const notes = posteriorToNotes(post, TUNED_NOTE_PARAMS);
    const { def, warnings } = songFromNotes(notes, {
      id,
      title: ch.title,
      composer,
      description: `Transkrypcja automatyczna nagrania (rozdział ${i + 1}, ${Math.floor(ch.start / 60)}:${String(Math.round(ch.start % 60)).padStart(2, '0')}). Nuty bywają niedokładne — sprawdzaj je ze słuchu.`,
    });
    const { song, errors } = parseSong(def);
    if (errors.length) throw new Error(`${ch.title}: ${errors[0]}`);
    const { category: _c, ...entry } = def;
    songs.push(entry);
    rows.push(
      `${ch.title.padEnd(28)} ${String(def.bpm).padStart(3)} BPM ${def.timeSig.join('/')} ${def.keyName.padEnd(8)} poz. ${def.level}  ${song.stats.noteCount} nut / ${notes.length}` +
        (warnings.length ? `  ⚠ ${warnings.join(' ')}` : ''),
    );
  }
  const file = `${packId}.json`;
  writeFileSync(join(out, file), JSON.stringify({ id: packId, name, songs }, null, 1));
  const indexFile = join(out, 'index.json');
  const index = existsSync(indexFile) ? (JSON.parse(readFileSync(indexFile, 'utf8')) as { packs: string[] }) : { packs: [] };
  if (!index.packs.includes(file)) index.packs.push(file);
  writeFileSync(indexFile, JSON.stringify(index));
  console.log(`${join(out, file)}: ${songs.length} utworów\n${rows.join('\n')}`);
});

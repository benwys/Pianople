/// <reference types="node" />
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { MODEL_SAMPLE_RATE, runModel } from '../../src/audio/transcribe/basicPitch';
import type { Posteriorgram } from '../../src/audio/transcribe/notes';
import { nodeModel } from '../helpers/model';
import { decodeAudio, type EvalClip } from './maestro';

/** Posteriorgramy sieci zapisane obok nagrań (sieć na CPU liczy ~1,4 s na sekundę nagrania). */
export const CACHE_DIR = process.env.POST_CACHE ?? join(homedir(), 'data', 'post-cache');

function path(clip: EvalClip, tag: string) {
  return `${CACHE_DIR}/${clip.name}${tag ? '.' + tag : ''}.bin`;
}

export function loadPost(clip: EvalClip, tag = ''): Posteriorgram | null {
  const f = path(clip, tag);
  if (!existsSync(f)) return null;
  const b = readFileSync(f);
  const a = new Float64Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const T = a[0];
  const times = a.subarray(1, 1 + T);
  const rest = new Float32Array(a.buffer, (1 + T) * 8);
  return { T, frameSec: 256 / MODEL_SAMPLE_RATE, times, frames: rest.subarray(0, T * 88), onsets: rest.subarray(T * 88, 2 * T * 88) };
}

export async function computePost(clip: EvalClip, tag = '', filter?: string): Promise<Posteriorgram> {
  const cached = loadPost(clip, tag);
  if (cached) return cached;
  const audio = decodeAudio(clip.audio, MODEL_SAMPLE_RATE, { filter });
  const post = await runModel(await nodeModel(), audio);
  mkdirSync(CACHE_DIR, { recursive: true });
  const head = new Float64Array(1 + post.T);
  head[0] = post.T;
  head.set(post.times, 1);
  const body = new Float32Array(2 * post.T * 88);
  body.set(post.frames, 0);
  body.set(post.onsets, post.T * 88);
  writeFileSync(path(clip, tag), Buffer.concat([Buffer.from(head.buffer), Buffer.from(body.buffer)]));
  return post;
}

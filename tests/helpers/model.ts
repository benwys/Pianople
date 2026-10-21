/// <reference types="node" />
import { readFileSync } from 'node:fs';
import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import { loadModel } from '../../src/audio/transcribe/basicPitch';

/** Model Basic Pitch z public/ (w Node: backend CPU, pliki z dysku). */
export async function nodeModel() {
  await tf.setBackend('cpu');
  const dir = new URL('../../public/models/basic-pitch/', import.meta.url).pathname;
  const mj = JSON.parse(readFileSync(dir + 'model.json', 'utf8'));
  const w = readFileSync(dir + 'group1-shard1of1.bin');
  return loadModel(
    tf.io.fromMemory({
      modelTopology: mj.modelTopology,
      weightSpecs: mj.weightsManifest[0].weights,
      weightData: w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength),
      format: mj.format,
    }),
  );
}

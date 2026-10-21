// Renderuje pliki MIDI bankiem brzmień SF2 (spessasynth_core): node render-sf2.mjs <bank.sf2> <a.mid> <a.wav> [<b.mid> <b.wav>…]
import * as fs from 'node:fs/promises';
import { BasicMIDI, SoundBankLoader, SpessaSynthProcessor, SpessaSynthSequencer, audioToWav } from 'spessasynth_core';
const [sfPath, ...pairs] = process.argv.slice(2);
const sf = await fs.readFile(sfPath);
const soundBank = SoundBankLoader.fromArrayBuffer(sf.buffer.slice(sf.byteOffset, sf.byteOffset + sf.byteLength));
for (let i = 0; i < pairs.length; i += 2) {
  const mid = await fs.readFile(pairs[i]);
  const midi = BasicMIDI.fromArrayBuffer(mid.buffer.slice(mid.byteOffset, mid.byteOffset + mid.byteLength));
  const sr = 44100;
  const synth = new SpessaSynthProcessor(sr, { eventsEnabled: false });
  synth.soundBankManager.addSoundBank(soundBank, 'main');
  await synth.processorInitialized;
  synth.setSystemParameter('autoAllocateVoices', true);
  const seq = new SpessaSynthSequencer(synth);
  seq.skipToFirstNoteOn = false;
  seq.loadNewSongList([midi]);
  seq.play();
  const n = Math.ceil(sr * (midi.duration + 1.5));
  const L = new Float32Array(n), R = new Float32Array(n);
  for (let f = 0; f < n; f += 128) { seq.processTick(); synth.process(L, R, f, Math.min(128, n - f)); }
  await fs.writeFile(pairs[i + 1], new Uint8Array(audioToWav([L, R], sr)));
  console.log(pairs[i + 1], midi.duration.toFixed(1));
}

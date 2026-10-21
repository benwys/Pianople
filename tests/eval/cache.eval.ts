/// <reference types="node" />
import { it } from 'vitest';
import { computePost } from './cache';
import { evalClips, SYNTH_DIR, VAL_DIR } from './maestro';

// Wylicza brakujące posteriorgramy (npm run eval -- cache); CLIPS=a,b ogranicza listę.
it('posteriorgramy', async () => {
  for (const clip of [...evalClips(), ...evalClips(VAL_DIR), ...evalClips(SYNTH_DIR)]) {
    const t0 = Date.now();
    await computePost(clip);
    console.log(clip.name, ((Date.now() - t0) / 1000).toFixed(1), 's');
  }
});

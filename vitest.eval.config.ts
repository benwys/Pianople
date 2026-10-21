import { defineConfig } from 'vitest/config';

// Ewaluacja transkrypcji na nagraniach (npm run eval) — wymaga ffmpeg i plików z scripts/fetch-eval-audio.sh.
export default defineConfig({
  test: { environment: 'node', include: ['tests/eval/**/*.eval.ts'], testTimeout: 600000, fileParallelism: false },
});

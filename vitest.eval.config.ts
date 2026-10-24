import { defineConfig } from 'vitest/config';

// Ewaluacja transkrypcji na nagraniach (npm run eval) — wymaga ffmpeg i nagrań (scripts/eval/fetch-maestro.sh,
// scripts/fetch-diag.sh); brak danych jest błędem — EVAL_ALLOW_MISSING=1 pomija (tests/eval/harness.ts).
export default defineConfig({
  test: { environment: 'node', include: ['tests/eval/**/*.eval.ts'], testTimeout: 600000, fileParallelism: false },
});

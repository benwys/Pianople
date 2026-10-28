import { defineConfig } from 'vitest/config';

// Prywatne pakiety z nagrań (npm run pack:recording) — wymaga ffmpeg; parametry w scripts/pack/recording.pack.ts.
export default defineConfig({
  test: { environment: 'node', include: ['scripts/pack/**/*.pack.ts'], testTimeout: 0, disableConsoleIntercept: true },
});

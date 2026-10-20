/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `--mode phone`: HTTPS + nasłuch w sieci LAN, bo mikrofon w telefonie wymaga bezpiecznego kontekstu.
export default defineConfig(({ mode }) => {
  const phone = mode === 'phone';
  return {
    base: './',
    plugins: [react(), ...(phone ? [basicSsl()] : [])],
    server: { host: phone ? true : undefined },
    preview: { host: phone ? true : undefined },
    // worklet mikrofonu musi być osobnym plikiem (nie data: URL) — Safari nie ładuje modułów z data:
    build: { target: 'es2020', chunkSizeWarningLimit: 900, assetsInlineLimit: (file: string) => (file.endsWith('.js') ? false : undefined) },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
      testTimeout: 60000,
    },
  };
});

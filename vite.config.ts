/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import basicSsl from '@vitejs/plugin-basic-ssl';

// Wersja aplikacji z package.json — „Co nowego” pokazuje się raz po jej zmianie.
const APP_VERSION = (JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }).version;

// Pliki builda dla service workera (public/sw.js): `eager` zapisuje od razu, więc aplikacja działa offline od pierwszego
// uruchomienia; `lazy` (import nagrań, ładowany dynamicznie) dopiero przy użyciu, ale też nie jest usuwany jako stary.
// Bez .woff: każda obsługiwana przeglądarka bierze .woff2.
const precacheList = (): Plugin => ({
  name: 'pianople-precache',
  apply: 'build',
  enforce: 'post',
  generateBundle(_options, bundle) {
    const eager: string[] = [];
    const lazy: string[] = [];
    for (const [file, out] of Object.entries(bundle)) {
      if (!file.startsWith('assets/') || file.endsWith('.woff')) continue;
      (out.type === 'chunk' && out.isDynamicEntry ? lazy : eager).push(file);
    }
    const source = JSON.stringify({ eager: eager.sort(), lazy: lazy.sort() });
    this.emitFile({ type: 'asset', fileName: 'precache.json', source });
  },
});

// `--mode phone`: HTTPS + nasłuch w sieci LAN, bo mikrofon w telefonie wymaga bezpiecznego kontekstu.
export default defineConfig(({ mode }) => {
  const phone = mode === 'phone';
  return {
    base: './',
    define: { __APP_VERSION__: JSON.stringify(APP_VERSION) },
    plugins: [react(), precacheList(), ...(phone ? [basicSsl()] : [])],
    // nagrania diagnostyczne: lokalny serwer odbioru (scripts/diag-server.py), jak Tailscale Serve na Raspberry Pi
    server: { host: phone ? true : undefined, proxy: { '/diag': 'http://127.0.0.1:8787' } },
    preview: { host: phone ? true : undefined, proxy: { '/diag': 'http://127.0.0.1:8787' } },
    // worklet mikrofonu musi być osobnym plikiem (nie data: URL) — Safari nie ładuje modułów z data:
    build: { target: 'es2020', chunkSizeWarningLimit: 900, assetsInlineLimit: (file: string) => (file.endsWith('.js') ? false : undefined) },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
      testTimeout: 60000,
    },
  };
});

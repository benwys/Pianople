# Pianople

A piano learning assistant that listens. Stand your phone in landscape on the piano's music rest: Pianople hears what
you play through the microphone, lights up the keys in real time and guides you through exercises, from middle C to
*Für Elise*. It also runs on a laptop with the computer keyboard, a mouse, a USB-MIDI piano or the built-in
demo mode. Your guide is Pino, a pixel-art pineapple (Pianople is almost *pineapple*).

The interface is currently in Polish.

![Player in demo mode: Minuet in G with falling notes](docs/screenshots/player-falling-notes.png)

<table>
  <tr>
    <td><img src="docs/screenshots/player-staff.png" alt="Staff view while playing"></td>
    <td><img src="docs/screenshots/home.png" alt="Home screen with the daily plan"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/learning-path.png" alt="Learning path"></td>
    <td><img src="docs/screenshots/note-reading.png" alt="Note reading game with Pino"></td>
  </tr>
</table>

*Screenshots taken at iPhone 14 landscape size (844 × 390).*

## Features

- **Listens to a real piano.** Polyphonic pitch detection runs in the browser (Web Audio, AudioWorklet, Web Worker).
  It uses the score you are playing to tell real notes from overtones, octaves and the metronome click.
  A calibration wizard measures background noise, tuning and latency.
- **Works with any input.** Microphone, Web MIDI, computer keyboard or the on-screen keyboard.
- **Learning path.** 4 tracks and 27 stages from the first notes to Chopin preludes and Schumann's *Album for the
  Young*. Each stage ends with a piece.
- **Library of 62 public-domain pieces.** Classical pieces, folk songs and Polish carols in 5 levels, each with its
  source and license shown in the app.
- **Practice tools.** Falling notes or a staff, "wait for me" and "in tempo" modes, bar loops with gradual speed-up,
  step-by-step plans for every piece, a daily plan with spaced repetition, and a breakdown of timing and the hardest
  notes after each run.
- **Training games.** Note reading, ear training, and generated technique and sight-reading exercises.
- **Import your own music.** Import MIDI files, or piano recordings (MP3, WAV, OGG, M4A, FLAC) transcribed on the
  device with the [Basic Pitch](https://github.com/spotify/basic-pitch) model in TensorFlow.js.
- **Offline PWA.** All progress stays in the browser, with full backup and restore to a single JSON file.

## Getting started

Requires Node.js 22 or newer.

```bash
npm install
npm run dev
```

On a phone the microphone needs HTTPS. This starts the dev server on your local network with a self-signed
certificate. Open `https://<computer-ip>:5173` on the phone and accept the certificate warning.

```bash
npm run dev:phone
```

Build the static production app (an offline-capable PWA) into `dist/`. It can be served from any static HTTPS host.

```bash
npm run build
```

## Development

```bash
npm test            # unit tests: notation, exercise engine, detector, games, import, storage
npm run typecheck
npm run smoke       # UI smoke test of every route at phone and laptop sizes (needs Chrome/Chromium and a build)
npm run eval        # detector and transcription measurements, see docs/ewaluacja.md
```

New pieces can be converted from a subset of LilyPond with `node scripts/ly2pianople.mjs piece.ly --var upper`.

Further documentation is in Polish under [`docs/`](docs/): architecture, design system, evaluation, release checklist
and the source and license of every piece.

## Limitations

- The detector is measured on real piano recordings (MAESTRO) with simulated phone, reverb and noise, and on an
  iPhone 14 recording next to a digital piano. Other phones and acoustic pianos still need testing.
- Very low notes (below A2) are hard to detect through phone microphones.
- Progress is stored locally in the browser. Use the full backup to move it to another device.

## License

The code is released under the [MIT License](LICENSE).

Music content has its own licenses: every composition is in the public domain, and some transcriptions are under
CC BY-SA (Wikipedia, Mutopia Project). The source and license of each piece are listed in
[docs/tresci.md](docs/tresci.md) and in the piece's `source` field. The Basic Pitch model in
`public/models/basic-pitch/` is licensed under Apache 2.0. Fonts are under the SIL Open Font License,
and icons come from [pixelarticons](https://github.com/halfmage/pixelarticons) (MIT).

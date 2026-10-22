import { useEffect, useRef, useState } from 'react';
import { audio } from '../audio/AudioEngine';
import { diagFileName, encodeDiagWav, type DiagCapture } from '../audio/diag';
import { settingsStore } from '../store/settings';
import { clock } from './DiagHost';
import { plural } from './format';
import { Icon } from './Icons';
import { Sheet } from './kit';
import { MicChip, micLevel, useDiagState, useMicState } from './MicChip';
import { toast } from './toast';
import './diagnostics.css';

const MAX_SECONDS = 120;

type Sending = { state: 'idle' } | { state: 'sending'; progress: number } | { state: 'sent'; name: string } | { state: 'failed'; why: string };

/** Nagranie diagnostyczne: dźwięk z mikrofonu i decyzje detektora w jednym pliku do odtworzenia offline. */
export default function DiagnosticsSheet({ onClose }: { onClose: () => void }) {
  const mic = useMicState();
  const diag = useDiagState();
  const [capture, setCapture] = useState<DiagCapture | null>(() => (audio.diagState === 'ready' ? audio.peekCapture() : null));
  const [stopping, setStopping] = useState(false);
  const [sending, setSending] = useState<Sending>({ state: 'idle' });
  const [secs, setSecs] = useState(0);
  const [heard, setHeard] = useState(0);
  const meter = useRef<HTMLElement>(null);
  const micReady = mic === 'on' && !audio.loopback;

  // nagranie skończyło się samo (limit) przy otwartym oknie
  useEffect(() => {
    if (diag === 'ready' && !capture) setCapture(audio.peekCapture());
  }, [diag, capture]);

  useEffect(() => {
    if (diag !== 'recording') return;
    let raf = 0;
    let shown = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const v = micLevel();
      shown = v > shown ? v : shown * 0.9 + v * 0.1;
      if (meter.current) meter.current.style.transform = `scaleX(${shown.toFixed(3)})`;
    };
    raf = requestAnimationFrame(loop);
    const tick = window.setInterval(() => setSecs(Math.max(0, audio.now() - audio.diagStartedAt)), 250);
    const off = audio.onFrame((f) => {
      const n = f.events.filter((e) => e.type === 'on').length;
      if (n) setHeard((h) => h + n);
    });
    return () => {
      cancelAnimationFrame(raf);
      window.clearInterval(tick);
      off();
    };
  }, [diag]);

  const start = () => {
    const s = settingsStore.get();
    const ok = audio.startDiagnostics(MAX_SECONDS, {
      appVersion: __APP_VERSION__,
      route: location.hash,
      settings: { sensitivity: s.sensitivity, a4: s.a4, latencyMs: s.latencyMs, metronome: s.metronome, metronomeVolume: s.metronomeVolume, synthForMidi: s.synthForMidi },
      screen: { w: window.innerWidth, h: window.innerHeight, dpr: window.devicePixelRatio },
    });
    if (!ok) {
      toast('Najpierw włącz mikrofon.');
      return;
    }
    setCapture(null);
    setSending({ state: 'idle' });
    setSecs(0);
    setHeard(0);
  };

  const stop = async () => {
    setStopping(true);
    const c = await audio.stopDiagnostics();
    setStopping(false);
    setCapture(c);
    if (!c) toast('Nic nie nagrałem — mikrofon nie podawał dźwięku.');
  };

  const discard = () => {
    audio.discardDiagnostics();
    setCapture(null);
    setSending({ state: 'idle' });
  };

  const file = () => {
    const name = diagFileName(new Date(String(capture!.meta.context.startedAt ?? Date.now())));
    return new File([encodeDiagWav(capture!) as BlobPart], name, { type: 'audio/wav' });
  };

  const save = async () => {
    if (!capture) return;
    const f = file();
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.canShare?.({ files: [f] })) {
      try {
        await navigator.share({ files: [f], title: f.name });
        return;
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return;
      }
    }
    const url = URL.createObjectURL(f);
    const a = document.createElement('a');
    a.href = url;
    a.download = f.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    toast('Zapisano nagranie diagnostyczne.');
  };

  const send = () => {
    if (!capture) return;
    const f = file();
    setSending({ state: 'sending', progress: 0 });
    const xhr = new XMLHttpRequest();
    xhr.open('POST', new URL('diag/upload', location.href).href);
    xhr.setRequestHeader('Content-Type', 'audio/wav');
    xhr.setRequestHeader('X-Pianople-Name', f.name);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) setSending({ state: 'sending', progress: e.loaded / e.total });
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        let name = f.name;
        try {
          name = (JSON.parse(xhr.responseText) as { name?: string }).name ?? name;
        } catch {
          /* odpowiedź bez JSON-a */
        }
        setSending({ state: 'sent', name });
        audio.markCaptureSent();
        toast('Wysłano nagranie diagnostyczne.');
      } else {
        setSending({ state: 'failed', why: xhr.status === 404 || xhr.status === 405 ? 'Serwer nie przyjmuje nagrań — zapisz plik.' : `Błąd serwera (${xhr.status}).` });
      }
    };
    xhr.onerror = () => setSending({ state: 'failed', why: 'Brak połączenia z serwerem — zapisz plik.' });
    xhr.send(f);
  };

  const size = capture ? capture.samples.length * 2 + 4096 : 0;
  const length = capture ? capture.samples.length / capture.meta.sampleRate : 0;

  return (
    <Sheet title="Nagranie diagnostyczne" onClose={onClose} fixed className="dg-sheet">
      {diag === 'recording' ? (
        <>
          <div className="dg-live">
            <span className="lcd dg-time">
              {clock(secs)} / {clock(MAX_SECONDS)}
            </span>
            <span className="dg-meter" aria-hidden="true">
              <i ref={meter} />
            </span>
            <span className="dg-heard">
              Usłyszane dźwięki: <b>{heard}</b>
            </span>
          </div>
          <p className="dg-text">Zagraj teraz lekcję albo utwór, w którym pojawiają się błędy. Okno możesz zamknąć — nagrywanie trwa, a kropka REC w rogu je przywraca.</p>
          <div className="row dg-actions">
            <button className="btn primary" onClick={() => void stop()} disabled={stopping}>
              <Icon name="check" /> Zakończ
            </button>
            <button className="btn ghost" onClick={discard} disabled={stopping}>
              Przerwij
            </button>
          </div>
        </>
      ) : capture ? (
        <>
          <div className="dg-live">
            <span className="lcd dg-time">{clock(length)}</span>
            <span className="dg-heard">
              {formatMb(size)} · {count(capture.meta.events.filter((e) => e.type === 'on').length, 'dźwięk', 'dźwięki', 'dźwięków')} ·{' '}
              {count(capture.meta.marks.filter((m) => m.kind === 'note').length, 'ocena', 'oceny', 'ocen')}
            </span>
          </div>
          {sending.state === 'sending' ? (
            <div className="dg-progress" role="progressbar" aria-valuenow={Math.round(sending.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
              <i style={{ transform: `scaleX(${sending.progress.toFixed(3)})` }} />
              <span>Wysyłam… {Math.round(sending.progress * 100)}%</span>
            </div>
          ) : (
            <p className="dg-text">
              {sending.state === 'sent'
                ? `Wysłane (${sending.name}). Możesz nagrać kolejne.`
                : sending.state === 'failed'
                  ? sending.why
                  : 'Wyślij nagranie na serwer, z którego działa aplikacja, albo zapisz plik u siebie. Plik zawiera tylko dźwięk z mikrofonu i dane detektora.'}
            </p>
          )}
          <div className="row dg-actions">
            {sending.state === 'sent' ? (
              <button className="btn primary" onClick={start} disabled={!micReady}>
                <Icon name="mic" /> Nagraj kolejne
              </button>
            ) : (
              <button className="btn primary" onClick={send} disabled={sending.state === 'sending'}>
                <Icon name="upload" /> Wyślij
              </button>
            )}
            <button className="btn ghost" onClick={() => void save()} disabled={sending.state === 'sending'}>
              <Icon name="download" /> Zapisz plik
            </button>
            <button className="btn ghost" onClick={discard} disabled={sending.state === 'sending'}>
              <Icon name="trash" /> Usuń
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="dg-text">
            Nagram do 2 minut dźwięku z mikrofonu razem z tym, co usłyszał detektor i jak ćwiczenie oceniło każdy dźwięk. Z takiego pliku da się odtworzyć
            błędy rozpoznawania i poprawić detektor.
          </p>
          <p className="dg-text dg-muted">Włącz nagrywanie, zamknij okno i zagraj lekcję, w której pojawiają się błędy. Potem wróć tu przez kropkę REC w rogu.</p>
          <div className="row dg-actions">
            <button className="btn primary" onClick={start} disabled={!micReady}>
              <span className="led rec" aria-hidden="true" /> Nagrywaj
            </button>
            {!micReady && (
              <>
                <MicChip />
                <span className="dg-muted">{mic === 'on' ? 'Wyłącz tryb pokazowy.' : 'Najpierw włącz mikrofon.'}</span>
              </>
            )}
          </div>
        </>
      )}
    </Sheet>
  );
}

const count = (n: number, one: string, few: string, many: string) => `${n} ${plural(n, one, few, many)}`;

function formatMb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
}

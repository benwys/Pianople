#!/usr/bin/env python3
"""Odbiór nagrań diagnostycznych Pianople na Raspberry Pi (tylko biblioteka standardowa).

Słucha na 127.0.0.1:8787; Tailscale Serve przekazuje do niego ścieżkę /diag aplikacji:

    sudo tailscale serve --bg --set-path /diag http://127.0.0.1:8787

POST /diag/upload (albo /upload) z plikiem WAV z blokiem „pnpl” → ~/pianople-diag/inbox/<czas>-<losowe>.wav.
Katalog jest przycinany do 3 GB (najstarsze nagrania znikają pierwsze). Uruchamia go scripts/deploy-diag.sh (cron @reboot).
"""

import json
import os
import re
import secrets
import socket
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

INBOX = Path.home() / "pianople-diag" / "inbox"
MAX_BYTES = 64 * 1024 * 1024
MAX_DIR_BYTES = 3 * 1024 * 1024 * 1024
SOCKET_TIMEOUT = 30
PORT = int(os.environ.get("PIANOPLE_DIAG_PORT", "8787"))

# nagłówki trafiają do logu i nazw — bez znaków sterujących, spacji i cudzysłowów
_SAFE = re.compile(r"[^A-Za-z0-9._@-]+")


def _clean(value: str, limit: int = 120) -> str:
    return _SAFE.sub("_", value)[:limit]


def valid_wav(head: bytes) -> bool:
    """Pierwsze 12 bajtów: RIFF/WAVE (szybkie odrzucenie śmieci przed zapisem)."""
    return len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WAVE"


def has_pnpl(path: Path) -> bool:
    """Czy plik ma nagłówek RIFF/WAVE i niepusty blok „pnpl” w granicach pliku."""
    try:
        size = path.stat().st_size
        with path.open("rb") as f:
            head = f.read(12)
            if not valid_wav(head):
                return False
            pos = 12
            while pos + 8 <= size:
                f.seek(pos)
                chunk = f.read(8)
                if len(chunk) < 8:
                    return False
                cid = chunk[:4]
                length = int.from_bytes(chunk[4:], "little")
                if cid == b"pnpl":
                    return length > 0 and pos + 8 + length <= size
                pos += 8 + length + (length & 1)
            return False
    except OSError:
        return False


def prune_inbox() -> None:
    """Ponad 3 GB: usuwa najstarsze pliki .wav (po czasie modyfikacji), aż katalog zmieści się w limicie."""
    files: list[tuple[float, int, Path]] = []
    total = 0
    for path in INBOX.glob("*.wav"):
        try:
            st = path.stat()
        except OSError:
            continue
        files.append((st.st_mtime, st.st_size, path))
        total += st.st_size
    if total <= MAX_DIR_BYTES:
        return
    for _, size, path in sorted(files):
        if total <= MAX_DIR_BYTES:
            break
        try:
            path.unlink()
        except OSError:
            continue
        total -= size


def cleanup_parts(max_age: float = 3600) -> None:
    """Osierocone pliki .part po zabitym procesie albo zerwanym połączeniu."""
    now = time.time()
    for path in INBOX.glob("*.part"):
        try:
            if now - path.stat().st_mtime > max_age:
                path.unlink(missing_ok=True)
        except OSError:
            continue


class Handler(BaseHTTPRequestHandler):
    server_version = "pianople-diag/1"
    # wolny klient nie może trzymać wątku i pliku .part w nieskończoność
    timeout = SOCKET_TIMEOUT

    def _json(self, code: int, body: dict) -> None:
        data = json.dumps(body).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self) -> None:
        if self.path.rstrip("/") in ("/health", "/diag/health"):
            files = sorted(INBOX.glob("*.wav"))
            self._json(200, {"ok": True, "files": len(files)})
        else:
            self._json(404, {"ok": False})

    def do_POST(self) -> None:
        if self.path.rstrip("/") not in ("/upload", "/diag/upload"):
            self._json(404, {"ok": False})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            length = 0
        if length <= 44 or length > MAX_BYTES:
            self._json(413 if length > MAX_BYTES else 400, {"ok": False, "error": "size"})
            return
        INBOX.mkdir(parents=True, exist_ok=True)
        name = time.strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(3) + ".wav"
        tmp = INBOX / (name + ".part")
        left = length
        head = b""
        try:
            with open(tmp, "wb") as f:
                while left > 0:
                    chunk = self.rfile.read(min(65536, left))
                    if not chunk:
                        break
                    if len(head) < 12:
                        head += chunk[: 12 - len(head)]
                    f.write(chunk)
                    left -= len(chunk)
        except (OSError, socket.timeout) as e:
            # timeout, zerwane połączenie albo pełny dysk — po sobie sprzątamy
            tmp.unlink(missing_ok=True)
            try:
                self._json(408 if isinstance(e, socket.timeout) else 500, {"ok": False, "error": "io"})
            except OSError:
                pass
            return
        if left > 0 or not valid_wav(head):
            tmp.unlink(missing_ok=True)
            self._json(400, {"ok": False, "error": "incomplete" if left > 0 else "not-wav"})
            return
        if not has_pnpl(tmp):
            tmp.unlink(missing_ok=True)
            self._json(400, {"ok": False, "error": "not-diag"})
            return
        try:
            tmp.rename(INBOX / name)
        except OSError:
            tmp.unlink(missing_ok=True)
            self._json(500, {"ok": False, "error": "io"})
            return
        prune_inbox()
        who = _clean(self.headers.get("Tailscale-User-Login", "?"))
        orig = _clean(self.headers.get("X-Pianople-Name", ""))
        try:
            with open(INBOX.parent / "uploads.log", "a") as log:
                log.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {name} {length} {who} {orig}\n")
        except OSError:
            # brak miejsca na log nie może zepsuć odpowiedzi — plik już jest zapisany
            pass
        self._json(200, {"ok": True, "name": name})

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))


if __name__ == "__main__":
    INBOX.mkdir(parents=True, exist_ok=True)
    cleanup_parts()
    prune_inbox()
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

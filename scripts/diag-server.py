#!/usr/bin/env python3
"""Odbiór nagrań diagnostycznych Pianople na Raspberry Pi (tylko biblioteka standardowa).

Słucha na 127.0.0.1:8787; Tailscale Serve przekazuje do niego ścieżkę /diag aplikacji:

    sudo tailscale serve --bg --set-path /diag http://127.0.0.1:8787

POST /diag/upload (albo /upload) z plikiem WAV z blokiem „pnpl” → ~/pianople-diag/inbox/<czas>-<losowe>.wav.
Uruchamia go scripts/deploy-diag.sh (cron @reboot).
"""

import json
import os
import secrets
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

INBOX = Path.home() / "pianople-diag" / "inbox"
MAX_BYTES = 64 * 1024 * 1024
PORT = int(os.environ.get("PIANOPLE_DIAG_PORT", "8787"))


def valid_wav(head: bytes) -> bool:
    return len(head) >= 12 and head[:4] == b"RIFF" and head[8:12] == b"WAVE"


class Handler(BaseHTTPRequestHandler):
    server_version = "pianople-diag/1"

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
        with open(tmp, "wb") as f:
            while left > 0:
                chunk = self.rfile.read(min(65536, left))
                if not chunk:
                    break
                if len(head) < 12:
                    head += chunk[: 12 - len(head)]
                f.write(chunk)
                left -= len(chunk)
        if left > 0 or not valid_wav(head):
            tmp.unlink(missing_ok=True)
            self._json(400, {"ok": False, "error": "incomplete" if left > 0 else "not-wav"})
            return
        tmp.rename(INBOX / name)
        who = self.headers.get("Tailscale-User-Login", "?")
        orig = self.headers.get("X-Pianople-Name", "")
        with open(INBOX.parent / "uploads.log", "a") as log:
            log.write(f"{time.strftime('%Y-%m-%d %H:%M:%S')} {name} {length} {who} {orig}\n")
        self._json(200, {"ok": True, "name": name})

    def log_message(self, fmt: str, *args) -> None:
        sys.stderr.write("%s %s\n" % (self.log_date_time_string(), fmt % args))


if __name__ == "__main__":
    INBOX.mkdir(parents=True, exist_ok=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()

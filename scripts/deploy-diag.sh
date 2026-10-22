#!/usr/bin/env bash
# Serwer odbioru nagrań diagnostycznych na Raspberry Pi: ~/pianople-diag/server.py na 127.0.0.1:8787, start z crona.
# Tailscale Serve musi raz dostać ścieżkę /diag (wymaga sudo na Pi):
#   ssh -t bw@rp4 'sudo tailscale serve --bg --set-path /diag http://127.0.0.1:8787'
set -euo pipefail

host="${PIANOPLE_HOST:-bw@rp4}"
cd "$(dirname "$0")/.."

ssh "$host" 'mkdir -p pianople-diag/inbox && cat > pianople-diag/server.py' < scripts/diag-server.py
ssh "$host" 'set -e
  cd pianople-diag
  # pkill -f trafiłby też tę powłokę (ma nazwę skryptu w poleceniu) — zatrzymujemy po numerze procesu
  [ -f server.pid ] && kill "$(cat server.pid)" 2>/dev/null || true
  setsid nohup python3 "$HOME/pianople-diag/server.py" >> server.log 2>&1 < /dev/null &
  echo $! > server.pid
  line="@reboot cd \$HOME/pianople-diag && python3 server.py >> server.log 2>&1 & echo \$! > server.pid"
  { crontab -l 2>/dev/null | grep -v "pianople-diag" || true; echo "$line"; } | crontab -
  sleep 1
  curl -fsS http://127.0.0.1:8787/health && echo
  tailscale serve status 2>&1 || true'

#!/usr/bin/env bash
# DevPulse - install everything and start the app with sample data (macOS / Linux).
set -euo pipefail
cd "$(dirname "$0")"

PY=$(command -v python3 || command -v python || true)
[ -n "$PY" ] || { echo "Python 3.11+ is required: https://www.python.org/downloads/"; exit 1; }
command -v npm >/dev/null || { echo "Node.js is required: https://nodejs.org/"; exit 1; }

if [ ! -f backend/.venv/.installed ]; then
  echo "[1/3] Installing backend (Python) packages..."
  [ -d backend/.venv ] || "$PY" -m venv backend/.venv
  backend/.venv/bin/python -m pip install --disable-pip-version-check -q -r backend/requirements.txt
  touch backend/.venv/.installed
fi
[ -f backend/.env ] || cp backend/.env.example backend/.env
[ -f frontend/.env ] || cp frontend/.env.example frontend/.env

if [ ! -d frontend/node_modules ]; then
  echo "[2/3] Installing frontend (npm) packages..."
  (cd frontend && npm install)
fi

echo "[3/3] Starting DevPulse... (press Ctrl+C to stop)"
(cd backend && exec .venv/bin/python -m uvicorn app.main:app --port 8000) &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT INT TERM
for _ in $(seq 1 30); do
  curl -sf http://127.0.0.1:8000/api/health >/dev/null 2>&1 && break
  sleep 0.5
done
cd frontend
if [ -n "${DEVPULSE_NO_OPEN:-}" ]; then npm run dev; else npm run dev -- --open; fi

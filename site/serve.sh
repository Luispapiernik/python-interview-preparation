#!/usr/bin/env bash
# Serve the study hub over http://localhost (needed only for the offline Python runner).
PORT="${1:-8765}"
cd "$(dirname "$0")"
echo "Study hub: http://localhost:${PORT}   (Ctrl+C to stop)"
python3 -m http.server "$PORT"

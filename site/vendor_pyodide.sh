#!/usr/bin/env bash
# Download Pyodide's core files into site/assets/pyodide/ so the Python runner works offline.
# Afterwards open the hub through ./site/serve.sh (http://localhost) — browsers can't load
# WebAssembly from file:// pages, so double-clicking index.html will keep using the CDN.
set -euo pipefail
VER="${1:-0.27.7}"
DEST="$(cd "$(dirname "$0")" && pwd)/assets/pyodide"
BASE="https://cdn.jsdelivr.net/pyodide/v${VER}/full"
mkdir -p "$DEST"
for f in pyodide.js pyodide.asm.js pyodide.asm.wasm python_stdlib.zip pyodide-lock.json; do
  echo "→ $f"; curl -fL --retry 3 -o "$DEST/$f" "$BASE/$f"
done
echo "Vendored Pyodide $VER (standard library only) into $DEST"
echo "Now run: ./site/serve.sh   and open http://localhost:8765"

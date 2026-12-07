#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
OUT_DIR="$ROOT/dist/firefox"

rm -rf "$OUT_DIR"
mkdir -p "$OUT_DIR/sidepanel"

cp "$ROOT/manifest.firefox.json" "$OUT_DIR/manifest.json"
cp "$ROOT/background.js" "$OUT_DIR/background.js"
cp "$ROOT/content.js" "$OUT_DIR/content.js"
cp "$ROOT/styles.css" "$OUT_DIR/styles.css"
cp "$ROOT/sidepanel/sidepanel.html" "$OUT_DIR/sidepanel/sidepanel.html"
cp "$ROOT/sidepanel/sidepanel.js" "$OUT_DIR/sidepanel/sidepanel.js"

echo "Build Firefox gerado em: $OUT_DIR"

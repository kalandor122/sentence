#!/usr/bin/env bash
# Build the Linux desktop binary and put the Tectonic sidecar where the binary
# expects it. `tauri build --no-bundle` does not copy externalBin next to the
# app, which AGENTS.md documents as a manual step after every build.
set -euo pipefail

cd "$(dirname "$0")/.."

missing=()
pkg-config --exists javascriptcoregtk-4.1 || missing+=("webkit2gtk-4.1")
[ -d node_modules ] || missing+=("node_modules (run npm install)")
command -v cargo >/dev/null || missing+=("cargo")
[ -f src-tauri/binaries/tectonic-x86_64-unknown-linux-gnu ] || missing+=("tectonic sidecar (run bash scripts/fetch-tectonic.sh)")

if [ ${#missing[@]} -gt 0 ]; then
  printf 'missing prerequisites:\n'
  for m in "${missing[@]}"; do printf '  - %s\n' "$m"; done
  exit 1
fi

WEBKIT_DISABLE_DMABUF_RENDERER=1 WEBKIT_DISABLE_COMPOSITING_MODE=1 \
  npx tauri build --no-bundle

cp -f src-tauri/binaries/tectonic-x86_64-unknown-linux-gnu src-tauri/target/release/tectonic
chmod +x src-tauri/target/release/tectonic src-tauri/target/release/sentence

printf '\nbuilt: %s\nsidecar: %s\n' \
  "$(pwd)/src-tauri/target/release/sentence" \
  "$(pwd)/src-tauri/target/release/tectonic"

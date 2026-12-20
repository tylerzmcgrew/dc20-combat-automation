#!/usr/bin/env bash
# Runs the rules tests. Uses node if installed, else Foundry's own runtime (Electron run as Node).
cd "$(dirname "$0")"
if command -v node >/dev/null; then exec node --test tests/*.test.mjs; fi
FVTT="${FOUNDRY_BIN:-$(ls -d ~/Downloads/FoundryVTT-Linux-*/foundryvtt 2>/dev/null | tail -1)}"
[ -x "$FVTT" ] || { echo "Need node, or set FOUNDRY_BIN to the foundryvtt binary"; exit 1; }
ELECTRON_RUN_AS_NODE=1 exec "$FVTT" --test tests/*.test.mjs

#!/usr/bin/env bash
# 拡張機能と自動化スクリプトを Windows 側の自動化ディレクトリへコピーする。
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
WIN="/mnt/c/Users/arajun/AppData/Local/DliteAutomation"

mkdir -p "$WIN/extension"
cp "$ROOT/manifest.json" "$ROOT/content.js" "$ROOT/bridge.js" \
   "$ROOT/background.js" "$ROOT/page_outline.js" \
   "$ROOT/popup.html" "$ROOT/popup.css" "$ROOT/popup.js" \
   "$ROOT/who_settings.js" "$ROOT/who_settings.css" \
   "$WIN/extension/"
cp "$ROOT/tools/edge/edge_automation.py" "$WIN/edge_automation.py"
cp "$ROOT/tools/edge/create_test_shortcut.ps1" "$WIN/create_test_shortcut.ps1"

echo "synced: $WIN/extension"
echo "script:  $WIN/edge_automation.py"
echo "shortcut: $WIN/create_test_shortcut.ps1"

#!/bin/bash
# Render each card of the demo chat to PNG with headless Chromium. Usage: test/shoot.sh OUTDIR [card ids...]
OUT="$1"; shift
CHROME="${CHROME:-$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IDS="$@"
[ -z "$IDS" ] && IDS=$(node -e "global.document=undefined;for(const f of ['lexicon','parser','analyze','cards'])require('$ROOT/js/'+f+'.js');console.log(WCards.CARDS.map(c=>c.id).join(' '))")
mkdir -p "$OUT"
for id in $IDS; do
  "$CHROME" --headless --disable-gpu --hide-scrollbars --allow-file-access-from-files --window-size=1080,1920 \
    --screenshot="$OUT/$id.png" "file://$ROOT/index.html#demo&card=$id" >/dev/null 2>&1 &
done
wait
ls "$OUT" | wc -l

#!/bin/bash
# Make contact sheets (5 cards per row, 10 per sheet) from a folder of card PNGs. Usage: test/sheet.sh DIR
DIR="$1"
CHROME="${CHROME:-$HOME/Library/Caches/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-mac-arm64/chrome-headless-shell}"
FILES=( $(cd "$DIR" && ls *.png | grep -v '^sheet') )
n=0; s=0
while [ $n -lt ${#FILES[@]} ]; do
  html="$DIR/sheet$s.html"
  echo '<body style="margin:0;background:#888;display:grid;grid-template-columns:repeat(5,300px);gap:6px">' > "$html"
  for f in "${FILES[@]:$n:10}"; do echo "<div style='font:12px sans-serif'><img src='$f' style='width:300px;display:block'>$f</div>" >> "$html"; done
  "$CHROME" --headless --hide-scrollbars --allow-file-access-from-files --window-size=1524,1100 --screenshot="$DIR/sheet$s.png" "file://$html" >/dev/null 2>&1
  n=$((n+10)); s=$((s+1))
done

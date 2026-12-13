#!/usr/bin/env bash
# Rebuilds the README pictures in docs/ from the demo page (made-up data):
# phone-sized screenshots in headless Chromium, put together with ImageMagick.
# Needs python3, chromium/chrome (or CHROME=...) and ImageMagick (magick or convert).
set -eu
cd "$(dirname "$0")/.."
CHROME=${CHROME:-$(command -v chromium || command -v chromium-browser || command -v google-chrome || true)}
IM=$(command -v magick || command -v convert)
PORT=${PORT:-8767}
tmp=$(mktemp -d)
python3 -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
srv=$!
trap 'kill $srv; rm -rf "$tmp"' EXIT
for _ in $(seq 50); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 0.1; done

shot() { # name, demo url options
  "$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=2 \
    --window-size=390,760 --virtual-time-budget=3000 --screenshot="$tmp/$1.png" \
    "http://127.0.0.1:$PORT/demo/?$2" >/dev/null 2>&1
  # rounded corners and a soft shadow, like a phone screen (780x1520 pixels)
  "$IM" "$tmp/$1.png" \
    \( +clone -alpha extract -fill black -colorize 100 -fill white -draw "roundrectangle 0,0 779,1519 44,44" \) \
    -alpha off -compose CopyOpacity -composite -compose Over \
    \( +clone -background '#00000040' -shadow 60x14+0+8 \) +swap -background none -layers merge +repage \
    "$tmp/$1-r.png"
}

shot list ""
shot suggest "q=mi"
shot dark "lang=sk&dark=1&basket=1"
shot edit "sheet=item"
shot sections "sheet=cats"
shot ask "ask=Batteries%20AA&q="

"$IM" "$tmp/list-r.png" "$tmp/suggest-r.png" "$tmp/dark-r.png" -background none +smush 40 \
  -bordercolor none -border 24 -strip docs/screens.png
# the sidebar page on a desktop screen
"$CHROME" --headless=new --no-sandbox --disable-gpu --hide-scrollbars --force-device-scale-factor=1.5 \
  --window-size=1200,720 --virtual-time-budget=3000 --screenshot="$tmp/panel.png" \
  "http://127.0.0.1:$PORT/demo/?panel=1" >/dev/null 2>&1
"$IM" "$tmp/panel.png" -strip docs/panel.png
for n in edit sections ask; do "$IM" "$tmp/$n-r.png" -strip "docs/$n.png"; done
ls -la docs

#!/usr/bin/env bash
# Runs every automated check: ASCII check, ruff (lint and format), the
# integration tests with pytest-homeassistant-custom-component, a syntax check
# of the frontend modules and the browser tests in headless Chromium.
# Uses .venv if it exists, else the python3 on PATH. Set it up with:
#   uv venv -p 3.14 .venv && uv pip install -p .venv/bin/python -r requirements_test.txt
# Needs node and chromium/chrome (or set CHROME=/path/to/browser).
# Exit code 1 on any failure.
set -u
cd "$(dirname "$0")/.."
PY=${PY:-$( [ -x .venv/bin/python ] && echo .venv/bin/python || command -v python3 )}
RUFF=${RUFF:-"uvx -q ruff@0.14.0"}
fail=0

files=$(git ls-files --cached --others --exclude-standard | grep -vE '^LICENSE$|/translations/[^/]+\.json$')
if LC_ALL=C grep -nI '[^[:print:][:space:]]' $files; then echo "FAIL not ASCII"; fail=1; else echo "PASS ascii"; fi

if $RUFF check . && $RUFF format --check . >/dev/null; then echo "PASS ruff"; else echo "FAIL ruff"; fail=1; fi

if "$PY" -m pytest -q -p no:cacheprovider; then echo "PASS pytest"; else echo "FAIL pytest"; fail=1; fi
for f in custom_components/basket/frontend/*.js demo/*.js; do
  node --check --input-type=module < "$f" || { echo "FAIL syntax $f"; fail=1; }
done
[ $fail -eq 0 ] && echo "PASS syntax"

CHROME=${CHROME:-$(command -v chromium || command -v chromium-browser || command -v google-chrome || command -v google-chrome-stable || true)}
[ -n "$CHROME" ] || { echo "FAIL no chromium/chrome found (set CHROME=...)"; exit 1; }
PORT=${PORT:-8765}
"$PY" -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
srv=$!
trap 'kill $srv 2>/dev/null' EXIT
for _ in $(seq 50); do curl -s -o /dev/null "http://127.0.0.1:$PORT/" && break; sleep 0.1; done
for t in card-test app-test; do
  # Count PASS/FAIL only in the <pre> block: the page's own script contains the word FAIL.
  out=$("$CHROME" --headless=new --no-sandbox --disable-gpu --virtual-time-budget=20000 \
    --dump-dom "http://127.0.0.1:$PORT/tests/$t.html" 2>/dev/null \
    | sed -n '/<pre id="out">/,/<\/pre>/p' | sed 's/.*<pre id="out">//; s/<[^>]*>//g' | grep -E '^(PASS|FAIL)')
  pass=$(grep -c '^PASS' <<<"$out"); bad=$(grep -c '^FAIL' <<<"$out")
  grep '^FAIL' <<<"$out"
  echo "$t: $pass passed, $bad failed"
  if [ "$bad" -ne 0 ] || [ "$pass" -eq 0 ]; then fail=1; fi
done
exit $fail

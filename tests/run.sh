#!/usr/bin/env bash
# Runs every automated check: ASCII check, ruff (lint and format), the
# integration tests with pytest-homeassistant-custom-component.
# Uses .venv if it exists, else the python3 on PATH. Set it up with:
#   uv venv -p 3.14 .venv && uv pip install -p .venv/bin/python -r requirements_test.txt
# Exit code 1 on any failure.
set -u
cd "$(dirname "$0")/.."
PY=${PY:-$( [ -x .venv/bin/python ] && echo .venv/bin/python || command -v python3 )}
RUFF=${RUFF:-"uvx -q ruff@0.14.0"}
fail=0

files=$(git ls-files --cached --others --exclude-standard | grep -v '^LICENSE$')
if LC_ALL=C grep -n '[^[:print:][:space:]]' $files; then echo "FAIL not ASCII"; fail=1; else echo "PASS ascii"; fi

if $RUFF check . && $RUFF format --check . >/dev/null; then echo "PASS ruff"; else echo "FAIL ruff"; fail=1; fi

if "$PY" -m pytest -q -p no:cacheprovider; then echo "PASS pytest"; else echo "FAIL pytest"; fail=1; fi
exit $fail

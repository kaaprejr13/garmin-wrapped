#!/bin/bash
# Double-click this file on a Mac to start Garmin Wrapped.
cd "$(dirname "$0")" || exit 1

PY=""
for p in .venv/bin/python python3 python3.14 python3.13 python3.12 python3.11 \
         /Library/Frameworks/Python.framework/Versions/Current/bin/python3 /opt/homebrew/bin/python3 /usr/local/bin/python3; do
  if "$p" -c 'import sys; sys.exit(sys.version_info < (3, 11))' >/dev/null 2>&1; then PY="$p"; break; fi
done

if [ -z "$PY" ]; then
  echo
  echo "  Garmin Wrapped needs Python 3.11 or newer, and this Mac doesn't have it yet."
  echo "  The download page opens now. Install Python, then double-click this file again."
  echo
  open "https://www.python.org/downloads/"
  read -r -p "  Press Enter to close. "
  exit 1
fi

echo
echo "  Garmin Wrapped is starting. Your browser opens by itself."
echo "  Keep this window open while you use it. Close it to stop the app."
echo
"$PY" start.py "$@" || read -r -p "  Something went wrong. The message above says what. Press Enter to close. "

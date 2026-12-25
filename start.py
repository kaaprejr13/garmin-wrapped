"""Start Garmin Wrapped:  python start.py   (macOS: python3 start.py)

The first start sets up a private Python environment in .venv, which needs internet.
"""
import hashlib
import os
import socket
import subprocess
import sys
import threading
import time
import urllib.request
import venv
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
VENV = ROOT / ".venv"
PYTHON = VENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
PORT = 8026


def prepare() -> None:
    wanted = hashlib.sha256((ROOT / "requirements.txt").read_bytes()).hexdigest()
    stamp = VENV / "installed.txt"
    if PYTHON.exists() and stamp.exists() and stamp.read_text() == wanted:
        return
    print("Setting up. This happens once and takes a minute or two ...")
    if not PYTHON.exists():
        venv.create(VENV, with_pip=True)
    subprocess.run([str(PYTHON), "-m", "pip", "install", "--quiet", "--disable-pip-version-check",
                    "-r", str(ROOT / "requirements.txt")], check=True)
    stamp.write_text(wanted)


def ours(port: int) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/api/status", timeout=2) as r:
            return b'"has_key"' in r.read()
    except OSError:
        return False


def free(port: int) -> bool:
    with socket.socket() as s:
        return s.connect_ex(("127.0.0.1", port)) != 0


def main() -> None:
    if sys.version_info < (3, 11):
        sys.exit("Garmin Wrapped needs Python 3.11 or newer: https://www.python.org/downloads/")
    show = "--no-browser" not in sys.argv
    if "--serve" not in sys.argv:
        try:
            prepare()
        except subprocess.CalledProcessError:
            sys.exit("Setup failed. Check your internet connection and start again.")
        try:
            sys.exit(subprocess.run([str(PYTHON), str(ROOT / "start.py"), "--serve", *sys.argv[1:]]).returncode)
        except KeyboardInterrupt:
            sys.exit(0)

    port = PORT
    while not free(port):
        if ours(port):
            print(f"Already running at http://127.0.0.1:{port}")
            if show:
                webbrowser.open(f"http://127.0.0.1:{port}")
            return
        port += 1

    import uvicorn
    url = f"http://127.0.0.1:{port}"

    def open_when_ready() -> None:
        for _ in range(60):
            if ours(port):
                webbrowser.open(url)
                return
            time.sleep(0.25)
    if show:
        threading.Thread(target=open_when_ready, daemon=True).start()
    print(f"Garmin Wrapped is running at {url}\nClose this window or press Ctrl+C to stop.")
    uvicorn.run("backend.main:app", host="127.0.0.1", port=port, log_level="warning", access_log=False, app_dir=str(ROOT))


if __name__ == "__main__":
    main()

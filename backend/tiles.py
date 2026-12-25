"""Map background from OpenStreetMap: the app's only outside request besides Garmin.

The browser never contacts anyone; this module fetches a tile once, keeps it on disk and
serves it from there. Offline there is simply no background and routes are drawn on plain.
"""
from __future__ import annotations

import threading
import time
from pathlib import Path

import requests

URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png"
MAX_ZOOM = 17
KEEP_S = 60 * 24 * 3600


class Tiles:
    def __init__(self, cache: Path):
        self.cache = cache
        self._http = requests.Session()
        self._http.headers["User-Agent"] = "GarminWrapped/1.0 (personal app running on one computer)"
        self._two = threading.Semaphore(2)  # OpenStreetMap asks for few parallel downloads
        self._offline_until = 0.0

    def get(self, z: int, x: int, y: int) -> Path | None:
        if not (0 <= z <= MAX_ZOOM and 0 <= x < 2**z and 0 <= y < 2**z):
            return None
        file = self.cache / str(z) / str(x) / f"{y}.png"
        if file.exists() and time.time() - file.stat().st_mtime < KEEP_S:
            return file
        old = file if file.exists() else None
        if time.monotonic() < self._offline_until:
            return old
        with self._two:
            if file.exists() and not old:  # fetched while waiting
                return file
            try:
                r = self._http.get(URL.format(z=z, x=x, y=y), timeout=8)
                r.raise_for_status()
            except requests.RequestException:
                self._offline_until = time.monotonic() + 20
                return old
        if not r.content.startswith(b"\x89PNG"):
            return old
        file.parent.mkdir(parents=True, exist_ok=True)
        temp = file.with_suffix(f".{threading.get_ident()}.part")
        temp.write_bytes(r.content)
        temp.replace(file)
        return file

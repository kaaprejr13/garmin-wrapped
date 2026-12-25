"""The user's own photos: matched to a chapter by the date they were taken."""
from __future__ import annotations

import hashlib
import threading
from dataclasses import dataclass
from datetime import date, datetime
from pathlib import Path

from PIL import Image, ImageOps, ImageStat

try:
    from pillow_heif import register_heif_opener
    register_heif_opener()  # iPhone photos
except ImportError:
    pass

SUFFIXES = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif"}
FULL, THUMB = 2560, 480


@dataclass(frozen=True)
class Photo:
    id: str
    file: Path
    taken: date | None  # from EXIF only: a file's own date changes when it is copied
    wide: bool


class Album:
    def __init__(self, folder: Path, cache: Path):
        self.folder, self.cache = folder, cache
        self._seen: dict[tuple, Photo | None] = {}
        self._bright: dict[Path, float] = {}
        self._lock = threading.Lock()

    def photos(self) -> list[Photo]:
        if not self.folder.is_dir():
            return []
        with self._lock:
            found = []
            for file in sorted(self.folder.rglob("*")):
                if file.suffix.lower() not in SUFFIXES or not file.is_file():
                    continue
                key = (file, file.stat().st_mtime_ns)
                if key not in self._seen:
                    self._seen[key] = _read(file, self.folder)
                if self._seen[key]:
                    found.append(self._seen[key])
            return found

    def get(self, photo_id: str) -> Photo | None:
        return next((p for p in self.photos() if p.id == photo_id), None)

    def choose(self, days: list[date], favourite: date | None, override: str | None, used: set[str] = frozenset()) -> Photo | None:
        """The user's pick, else the photo taken closest to one of the screen's days, fresh ones first."""
        photos = self.photos()
        for p in photos:
            if p.id == override:
                return p

        def distance(p: Photo) -> int:
            return min(abs((p.taken - d).days) for d in days)
        near = [p for p in photos if p.taken and days and distance(p) <= 31]  # "a photo from that time"
        if not near:
            return None
        return min(near, key=lambda p: (p.id in used, distance(p), abs((p.taken - favourite).days) if favourite else 0, not p.wide, p.id))

    def assign(self, screens: list[tuple[str, list[date], date | None]], overrides: dict[str, str]) -> dict[str, dict]:
        """{screen: photo}. Each screen gets a different photo as long as there are enough."""
        out, used = {}, set()
        for screen, days, favourite in screens:
            p = self.choose(days, favourite, overrides.get(screen), used)
            if p:
                used.add(p.id)
                out[screen] = {"id": p.id, "brightness": self.brightness(p), "chosen": p.id == overrides.get(screen)}
        return out

    def rendered(self, photo: Photo, size: int) -> Path:
        """A browser-friendly JPEG without EXIF, so no location travels with it."""
        out = self.cache / f"{photo.id}_{photo.file.stat().st_mtime_ns}_{size}.jpg"
        if not out.exists():
            self.cache.mkdir(parents=True, exist_ok=True)
            with Image.open(photo.file) as im:
                im = ImageOps.exif_transpose(im).convert("RGB")
                im.thumbnail((size, size), Image.Resampling.LANCZOS)
                clean = Image.frombytes("RGB", im.size, im.tobytes())
            temp = out.with_suffix(f".{threading.get_ident()}.part")
            clean.save(temp, "JPEG", quality=86, progressive=True)
            temp.replace(out)
        return out

    def brightness(self, photo: Photo) -> float:
        """0 dark to 1 bright. The page darkens bright photos more to keep text readable."""
        file = self.rendered(photo, THUMB)
        if file not in self._bright:
            with Image.open(file) as im:
                self._bright[file] = round(ImageStat.Stat(im.convert("L")).mean[0] / 255, 3)
        return self._bright[file]

def _read(file: Path, folder: Path) -> Photo | None:
    try:
        with Image.open(file) as im:
            exif = im.getexif()
            stamp = exif.get_ifd(0x8769).get(0x9003) or exif.get(0x0132)
            turned = exif.get(0x0112) in (5, 6, 7, 8)
            w, h = im.size
    except Exception:  # an unreadable picture is skipped, whatever is wrong with it
        return None
    try:
        taken = datetime.strptime(str(stamp).strip("\0 ")[:10], "%Y:%m:%d").date()
    except ValueError:
        taken = None
    name = file.relative_to(folder).as_posix()
    return Photo(hashlib.sha1(name.encode()).hexdigest()[:16], file, taken, (h > w) if turned else (w > h))

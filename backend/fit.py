"""A small reader for the parts of Garmin FIT files this app needs."""
from __future__ import annotations

import io
import math
import struct
import zipfile
from collections import Counter
from pathlib import Path

FIT_EPOCH = 631065600  # 1989-12-31 in Unix time
MAX_POINTS = 1500
MAX_FIT_BYTES = 100_000_000


def messages(data: bytes, wanted: set[int]):
    """Yield (global_message_number, {field_number: raw_bytes}, endian)."""
    if len(data) < 14 or data[8:12] != b".FIT":
        raise ValueError("not a FIT file")
    pos = data[0]
    end = min(len(data), pos + struct.unpack_from("<I", data, 4)[0])
    defs: dict[int, tuple] = {}
    while pos < end:
        head = data[pos]
        pos += 1
        if not head & 0x80 and head & 0x40:  # definition message
            endian = ">" if data[pos + 1] else "<"
            number = struct.unpack_from(endian + "H", data, pos + 2)[0]
            count = data[pos + 4]
            pos += 5
            fields = [(data[pos + i * 3], data[pos + i * 3 + 1]) for i in range(count)]
            pos += count * 3
            extra = 0
            if head & 0x20:  # developer fields
                n = data[pos]
                pos += 1
                extra = sum(data[pos + i * 3 + 1] for i in range(n))
                pos += n * 3
            defs[head & 0x0F] = (number, endian, fields, extra)
            continue
        local = (head >> 5) & 0x03 if head & 0x80 else head & 0x0F
        if local not in defs:
            raise ValueError("damaged FIT file")
        number, endian, fields, extra = defs[local]
        if number in wanted:
            out = {}
            for field, size in fields:
                out[field] = data[pos:pos + size]
                pos += size
            pos += extra
            yield number, out, endian
        else:
            pos += sum(size for _, size in fields) + extra


def _uint(raw: bytes | None, endian: str) -> int | None:
    """An unsigned value, or None when absent or marked invalid (all bits set)."""
    code = {2: "H", 4: "I"}.get(len(raw or b""))
    if not code:
        return None
    value = struct.unpack(endian + code, raw)[0]
    return None if value == (1 << (8 * len(raw))) - 1 else value


def track(data: bytes) -> list[list]:
    """[[lat, lon, elevation_m | None, distance_m, unix_time | None], ...], thinned to MAX_POINTS."""
    pts: list[list] = []
    walked = 0.0
    for _, f, e in messages(data, {20}):
        if len(f.get(0, b"")) != 4 or len(f.get(1, b"")) != 4:
            continue
        lat, lon = (struct.unpack(e + "i", f[i])[0] for i in (0, 1))
        if 0x7FFFFFFF in (lat, lon) or (lat, lon) == (0, 0):
            continue
        lat, lon = lat * 180 / 2**31, lon * 180 / 2**31
        height = _uint(f.get(78), e)
        if height is None:
            height = _uint(f.get(2), e)
        when, dist = _uint(f.get(253), e), _uint(f.get(5), e)
        if pts:
            walked += haversine_m(pts[-1][0], pts[-1][1], lat, lon)
        pts.append([lat, lon, None if height is None else height / 5 - 500,
                    walked if dist is None else dist / 100, None if when is None else when + FIT_EPOCH])
    if len(pts) > MAX_POINTS:
        step = (len(pts) - 1) / (MAX_POINTS - 1)
        pts = [pts[round(i * step)] for i in range(MAX_POINTS)]
    return [[round(p[0], 6), round(p[1], 6), None if p[2] is None else round(p[2], 1), round(p[3]), p[4]] for p in pts]


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    p1, p2 = math.radians(lat1), math.radians(lat2)
    h = (math.sin((p2 - p1) / 2) ** 2
         + math.cos(p1) * math.cos(p2) * math.sin(math.radians(lon2 - lon1) / 2) ** 2)
    return 2 * 6_371_000 * math.asin(math.sqrt(h))


def inspect(data: bytes) -> dict:
    """Count GPS points and strength sets in one FIT file."""
    res: Counter = Counter()
    for number, f, e in messages(data, {20, 225}):
        if number == 20:
            res["records"] += 1
            if len(f.get(0, b"")) == 4 and struct.unpack(e + "i", f[0])[0] != 0x7FFFFFFF:
                res["gps_points"] += 1
        elif f.get(5, b"\xff")[0] == 1:  # set_type 1 = active, 0 = rest
            res["active_sets"] += 1
            for field, name in ((3, "sets_with_reps"), (4, "sets_with_weight"), (7, "sets_with_exercise")):
                raw = f.get(field, b"")
                if len(raw) >= 2 and struct.unpack_from(e + "H", raw)[0] != 0xFFFF:
                    res[name] += 1
    return dict(res)


def from_download(body: bytes) -> tuple[str, bytes | None]:
    """Garmin sends a ZIP. Return what it held and the FIT bytes, if any."""
    if body[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(body)) as z:
            for info in z.infolist():
                if info.filename.lower().endswith(".fit") and info.file_size < MAX_FIT_BYTES:
                    return "zip with .fit", z.read(info)
            return "zip with " + ", ".join(sorted({Path(n).suffix or "?" for n in z.namelist()})), None
    return ("bare .fit", body) if body[8:12] == b".FIT" else ("unknown format", None)

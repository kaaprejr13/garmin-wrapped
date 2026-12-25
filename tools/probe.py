"""Ask the Garmin Personal API what it really returns for one year.

Run from the project folder:  python tools/probe.py

Reads GARMIN_PERSONAL_API_KEY from .env. Prints counts and coverage only: never the
key, the token, coordinates or individual health values. Raw answers are kept in
data/probe/ (ignored by git) so the app can be built against real shapes.
"""
from __future__ import annotations

import json
import struct
import sys
import time
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
from backend import fit as fitfile  # noqa: E402

BASE = "https://personal.connectapi.garmin.com"
TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token"
YEAR = 2026
PAGE = 99
PAUSE_S = 0.6  # Garmin publishes no numbers, so stay gentle
MAX_FIT = 10


class ProbeStop(Exception):
    """A problem that makes further requests pointless."""


def read_key(env_file: Path) -> str:
    if env_file.exists():
        for line in env_file.read_text(encoding="utf-8-sig").splitlines():
            name, sep, value = line.partition("=")
            if sep and name.strip() == "GARMIN_PERSONAL_API_KEY":
                value = value.strip().strip("\"'")
                if value:
                    return value
    raise ProbeStop("No key found. Paste it after GARMIN_PERSONAL_API_KEY= in the .env file and save.")


class Api:
    def __init__(self, key: str, base: str = BASE, pause: float = PAUSE_S):
        self.base, self.pause = base, pause
        self.http = requests.Session()
        self.calls = 0
        self.statuses: Counter = Counter()
        self.limit_headers: dict[str, str] = {}
        r = self.http.post(
            base + TOKEN_PATH,
            headers={"Authorization": f"ApiKey {key}", "Accept": "*/*"},
            timeout=30,
        )
        if r.status_code in (401, 403):
            raise ProbeStop(f"Garmin refused the key (HTTP {r.status_code}). It may be expired, deleted or cut off when pasting.")
        if not r.ok:
            raise ProbeStop(f"Token request failed with HTTP {r.status_code}.")
        self.token = r.text.strip().strip('"')

    def get(self, path: str, params: dict | None = None, binary: bool = False):
        """Return (status, body). Body is None for empty or failed answers."""
        time.sleep(self.pause)
        r = self.http.get(
            self.base + path,
            params=params,
            headers={"Authorization": f"Bearer {self.token}", "Accept": "*/*" if binary else "application/json"},
            timeout=60,
        )
        self.calls += 1
        self.statuses[r.status_code] += 1
        for name, value in r.headers.items():
            if "ratelimit" in name.lower().replace("-", "") or name.lower() == "retry-after":
                self.limit_headers[name] = value
        if r.status_code == 429:
            raise ProbeStop(f"Rate limited after {self.calls} calls. Headers: {self.limit_headers or 'none'}")
        if r.status_code == 401:
            raise ProbeStop("The access token stopped working (HTTP 401).")
        if not r.ok or not r.content:
            return r.status_code, None
        if binary:
            return r.status_code, r.content
        try:
            return r.status_code, r.json()
        except ValueError:
            return r.status_code, None


# ------------------------------------------------------------------- coverage

def dig(obj, path: str):
    for part in path.split("."):
        if not isinstance(obj, dict):
            return None
        obj = obj.get(part)
    return obj


def coverage(rows: list, day_field: str, path: str) -> dict:
    """Days with a value, first and last such day, and days per month."""
    days = sorted({str(r[day_field])[:10] for r in rows
                   if isinstance(r, dict) and r.get(day_field) and dig(r, path) is not None})
    months = Counter(d[5:7] for d in days)
    return {"days": len(days), "first": days[0] if days else None, "last": days[-1] if days else None,
            "per_month": [months.get(f"{m:02d}", 0) for m in range(1, 13)]}


def chunks(start: date, end: date, size: int):
    while start <= end:
        stop = min(end, start + timedelta(days=size - 1))
        yield start.isoformat(), stop.isoformat()
        start = stop + timedelta(days=1)


def summarise_activities(acts: list) -> dict:
    by_type: dict[str, dict] = defaultdict(lambda: Counter())
    split_types = defaultdict(set)
    starts, midnight = Counter(), 0
    for a in acts:
        kind = (a.get("activityType") or {}).get("typeKey", "unknown")
        t = by_type[kind]
        t["count"] += 1
        t["with_gps"] += a.get("startLatitude") is not None
        t["with_sets"] += bool(a.get("summarizedExerciseSets"))
        t["manual"] += bool(a.get("manualActivity") or a.get("isManualActivity"))
        for s in a.get("splitSummaries") or []:
            if s.get("splitType"):
                split_types[kind].add(s["splitType"])
        start = str(a.get("startTimeLocal", "")).replace("T", " ")[:19]
        starts[start[:16]] += 1
        try:
            s = datetime.fromisoformat(start)
            secs = a.get("elapsedDuration") or a.get("duration") or 0
            midnight += (s + timedelta(seconds=secs)).date() != s.date()
        except ValueError:
            pass
    ordered = sorted(str(a.get("startTimeLocal")) for a in acts)
    return {"total": len(acts), "first": ordered[0][:10] if ordered else None, "last": ordered[-1][:10] if ordered else None,
            "by_type": {k: dict(v) for k, v in sorted(by_type.items(), key=lambda kv: -kv[1]["count"])},
            "split_types": {k: sorted(v) for k, v in split_types.items()},
            "same_start_minute": sum(n - 1 for n in starts.values() if n > 1), "across_midnight": midnight}


def run(api: Api, out: Path, today: date) -> dict:
    out.mkdir(parents=True, exist_ok=True)

    def keep(name: str, body) -> None:
        (out / f"{name}.json").write_text(json.dumps(body, ensure_ascii=False), encoding="utf-8")

    first, last = date(YEAR, 1, 1), min(today, date(YEAR, 12, 31))
    a, b = first.isoformat(), last.isoformat()
    report: dict = {"range": [a, b], "health": {}, "http": {}}

    print("Activities ...")
    acts: list = []
    while True:
        status, body = api.get("/activitylist-service/activities/search/activities",
                               {"start": len(acts), "limit": PAGE, "startDate": a, "endDate": b, "sortOrder": "asc"})
        report["http"]["activities"] = status
        page = body if isinstance(body, list) else []
        acts += page
        if not page:  # not "shorter than PAGE": Garmin may cap pages below what we ask
            break
    keep("activities", acts)
    report["activities"] = summarise_activities(acts)

    print("Daily summaries ...")
    status, body = api.get("/usersummary-service/v2/dailysummaries", {"startDate": a, "endDate": b})
    keep("daily", body)
    report["http"]["daily"] = status
    rows = (body or {}).get("data") or []
    for label, path in (("steps", "movement.steps.value"), ("resting heart rate", "heartRate.restingValue"),
                        ("stress", "stress.avgLevel"), ("Body Battery", "bodyBattery.maxValue"),
                        ("respiration", "respiration.avgValue"), ("Pulse Ox", "pulseOx.avgValue")):
        report["health"][label] = coverage(rows, "calendarDate", path)

    print("Sleep ...")
    rows = []
    for s, e in chunks(first, last, 31):
        status, body = api.get("/sleep-service/sleep/dailySleepSummariesByDate", {"startDate": s, "endDate": e})
        report["http"]["sleep"] = status
        rows += body if isinstance(body, list) else []
    keep("sleep", rows)
    report["health"]["sleep duration"] = coverage(rows, "calendarDate", "sleepTimeSeconds")
    report["health"]["sleep score"] = coverage(rows, "calendarDate", "sleepScores")

    print("HRV ...")
    rows = []
    for s, e in chunks(first, last, 28):
        status, body = api.get(f"/hrv-service/hrv/daily/{s}/{e}")
        report["http"]["hrv"] = status
        rows += (body or {}).get("hrvSummaries") or []
    keep("hrv", rows)
    report["health"]["HRV"] = coverage(rows, "calendarDate", "lastNightAvg")

    print("VO2 max and weight ...")
    status, body = api.get(f"/metrics-service/metrics/maxmet/daily/{a}/{b}")
    keep("vo2max", body)
    report["http"]["vo2max"] = status
    for sport, label in (("generic", "VO2 max (running)"), ("cycling", "VO2 max (cycling)")):
        rows = [r[sport] for r in body or [] if isinstance(r, dict) and r.get(sport)]
        report["health"][label] = coverage(rows, "calendarDate", "vo2MaxValue")
    status, body = api.get(f"/weight-service/weight/range/{a}/{b}", {"includeAll": "true"})
    keep("weight", body)
    report["http"]["weight"] = status
    report["health"]["weight"] = coverage((body or {}).get("dailyWeightSummaries") or [], "summaryDate", "latestWeight.weight")

    print("FIT files ...")
    report["fit"] = []
    seen: set[str] = set()
    for act in acts:  # oldest first, so this also tests January files
        kind = (act.get("activityType") or {}).get("typeKey", "unknown")
        if kind in seen or len(seen) >= MAX_FIT:
            continue
        seen.add(kind)
        status, body = api.get(f"/download-service/files/activity/{act['activityId']}", binary=True)
        row = {"type": kind, "date": str(act.get("startTimeLocal"))[:10], "http": status}
        if body:
            row["format"], fit = fitfile.from_download(body)
            if fit:
                (out / f"{kind}.fit").write_bytes(fit)
                try:
                    row.update(fitfile.inspect(fit))
                except (ValueError, IndexError, struct.error) as err:
                    row["error"] = str(err)
        report["fit"].append(row)

    report["rate"] = {"calls": api.calls, "statuses": dict(api.statuses), "headers": api.limit_headers}
    keep("report", report)
    return report


def show(rep: dict) -> None:
    act = rep["activities"]
    print(f"\n=== Activities {rep['range'][0]} to {rep['range'][1]} ===")
    print(f"{act['total']} activities, first {act['first']}, last {act['last']}")
    for kind, n in act["by_type"].items():
        print(f"  {kind:32} {n['count']:4}  gps {n.get('with_gps', 0):4}  sets {n.get('with_sets', 0):3}  manual {n.get('manual', 0):3}")
    print("  split types:", act["split_types"] or "none")
    print(f"  possible duplicates {act['same_start_minute']}, across midnight {act['across_midnight']}")
    print("\n=== Health: days with a value, then Jan..Dec ===")
    for name, c in rep["health"].items():
        print(f"  {name:20} {c['days']:4}  {c['first'] or '-':10}  {c['per_month']}")
    print("\n=== FIT files, one per sport ===")
    for row in rep["fit"]:
        print("  ", row)
    print("\n=== HTTP ===")
    print("  last status per endpoint:", rep["http"])
    print("  ", rep["rate"])


if __name__ == "__main__":
    try:
        show(run(Api(read_key(ROOT / ".env")), ROOT / "data" / "probe", date.today()))
    except ProbeStop as stop:
        sys.exit(f"\nStopped: {stop}")
    except requests.RequestException as err:
        sys.exit(f"\nStopped: could not reach Garmin ({type(err).__name__}).")

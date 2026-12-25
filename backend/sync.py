"""Copy one year from Garmin into the store.

Every step saves as it goes, so a stopped sync continues where it was. Old, finished
date ranges are skipped next time; the last few days are always fetched again because
watches upload late.
"""
from __future__ import annotations

import struct
import threading
import time
import zipfile
from datetime import date, datetime, timedelta
from pathlib import Path
from typing import Callable

from . import fit, stats
from .garmin import Garmin, GarminError, KeyRejected, NotAvailable, RateLimited, ServerTrouble
from .store import Store

PAGE = 99
SETTLED_AFTER_DAYS = 3
DEFAULT_WAITS = (60, 120, 300, 600, 900)  # when Garmin gives no Retry-After


class Stopped(Exception):
    pass


def chunks(start: date, end: date, size: int):
    while start <= end:
        stop = min(end, start + timedelta(days=size - 1))
        yield start, stop
        start = stop + timedelta(days=1)


class Syncer:
    """Runs one sync at a time in a background thread and reports progress."""

    def __init__(self, store: Store, fit_dir: Path, year: int):
        self.store, self.fit_dir, self.year = store, fit_dir, year
        self._lock = threading.Lock()
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._state = {"state": "idle", "step": "", "done": 0, "total": 0, "warnings": [], "error": None,
                       "key_rejected": False, "resume_at": None}

    def status(self) -> dict:
        with self._lock:
            return {**self._state, "warnings": list(self._state["warnings"])}

    def _set(self, **changes) -> None:
        with self._lock:
            self._state.update(changes)

    def start(self, api: Garmin) -> bool:
        with self._lock:
            if self._thread and self._thread.is_alive():
                return False
            self._stop.clear()
            self._state.update(state="running", step="Connecting to Garmin", done=0, total=0, warnings=[],
                               error=None, key_rejected=False, resume_at=None)
            self._thread = threading.Thread(target=self._guarded, args=(api,), daemon=True)
            self._thread.start()
            return True

    def stop(self) -> None:
        self._stop.set()

    def join(self, timeout: float | None = None) -> None:
        if self._thread:
            self._thread.join(timeout)

    def _guarded(self, api: Garmin) -> None:
        try:
            self.run(api, date.today())
            self._set(state="done", step="Up to date", resume_at=None)
        except Stopped:
            self._set(state="stopped", step="Stopped", resume_at=None)
        except GarminError as err:
            self._set(state="error", error=str(err), key_rejected=isinstance(err, KeyRejected), resume_at=None)
        except Exception as err:  # never leave the progress bar hanging
            self._set(state="error", error=f"Something went wrong in the app itself ({type(err).__name__}).", resume_at=None)

    # ------------------------------------------------------------------ steps

    def run(self, api: Garmin, today: date) -> None:
        first, last = date(self.year, 1, 1), min(today, date(self.year, 12, 31))
        if last < first:
            raise GarminError(f"{self.year} hasn't started yet.")
        self._try(api.connect)

        ranges = []
        for kind, size in (("sleep", 31), ("hrv", 28)):
            for a, b in chunks(first, last, size):
                if not self.store.get_mark(f"{kind}:{a}:{b}"):
                    ranges.append((kind, a, b))
        self._set(total=5 + len(ranges))

        self._step("Reading your activity list", lambda: self._types(api), "activity types")
        self._activities(api, first, last)  # essential: a failure here ends the sync
        self._tick()
        todo = [a for a in self.store.tracks_todo() if stats.has_route(a)]
        self._set(total=5 + len(ranges) + len(todo))

        a, b = first.isoformat(), last.isoformat()
        self._step("Steps, stress and heart rate", lambda: self._daily(api, a, b), "daily summaries")
        self._step("VO2 max", lambda: self._vo2max(api, a, b), "VO2 max")
        self._step("Weight", lambda: self._weight(api, a, b), "weight")
        for kind, s, e in ranges:
            name = "Sleep" if kind == "sleep" else "HRV"
            self._step(f"{name}, {s:%B}", lambda: self._health(api, kind, s, e, today), f"{name} from {s} to {e}")
        for i, act in enumerate(todo, 1):
            self._step(f"Route {i} of {len(todo)}", lambda: self._track(api, act), "some routes")
        self.store.mark("last_sync", datetime.now().isoformat(timespec="seconds"))

    def _step(self, label: str, work: Callable, what: str) -> None:
        """One optional step. If Garmin can't deliver it, note that and carry on; it is retried next sync."""
        self._set(step=label)
        try:
            self._try(work)
        except (ServerTrouble, NotAvailable) as err:
            with self._lock:
                note = f"Skipped {what}: {err}"
                if note not in self._state["warnings"]:
                    self._state["warnings"].append(note)
        self._tick()

    def _tick(self) -> None:
        with self._lock:
            self._state["done"] += 1

    def _try(self, work: Callable):
        """Run work, waiting out rate limits and short outages."""
        limited = failed = 0
        while True:
            if self._stop.is_set():
                raise Stopped
            try:
                return work()
            except RateLimited as err:
                if limited >= len(DEFAULT_WAITS):
                    raise GarminError("Garmin's limit is still active. Your progress is saved: sync again later.") from None
                self._wait(DEFAULT_WAITS[limited] if err.wait_s is None else err.wait_s + 1)
                limited += 1
            except ServerTrouble:
                failed += 1
                if failed >= 3:
                    raise
                self._wait(2 ** failed)

    def _wait(self, seconds: float) -> None:
        self._set(state="waiting", resume_at=time.time() + seconds)
        if self._stop.wait(seconds):
            raise Stopped
        self._set(state="running", resume_at=None)

    def _types(self, api: Garmin) -> None:
        rows = api.get("/activity-service/activity/activityTypes/simple") or []
        parents = {r["key"]: r.get("parent") for r in rows if r.get("key")}
        if parents:
            self.store.mark("type_parents", parents)

    def _activities(self, api: Garmin, first: date, last: date) -> None:
        self._set(step="Reading your activity list")
        seen: set[int] = set()
        start = 0
        while True:
            page = self._try(lambda: api.get(
                "/activitylist-service/activities/search/activities",
                {"start": start, "limit": PAGE, "startDate": first.isoformat(), "endDate": last.isoformat(),
                 "sortOrder": "asc"})) or []
            fresh = [r for r in page if int(r["activityId"]) not in seen]
            if not fresh:  # empty page, or a server that ignores "start"
                break
            self.store.save_activities(fresh)
            seen |= {int(r["activityId"]) for r in fresh}
            start += len(page)
        self.store.keep_only(seen)

    def _daily(self, api: Garmin, a: str, b: str) -> None:
        body = api.get("/usersummary-service/v2/dailysummaries", {"startDate": a, "endDate": b}) or {}
        self.store.save_days("daily", body.get("data") or [], "calendarDate")

    def _vo2max(self, api: Garmin, a: str, b: str) -> None:
        rows = api.get(f"/metrics-service/metrics/maxmet/daily/{a}/{b}") or []
        for sport in ("generic", "cycling"):
            self.store.save_days(f"vo2max_{sport}", [r[sport] for r in rows if r.get(sport)], "calendarDate")

    def _weight(self, api: Garmin, a: str, b: str) -> None:
        body = api.get(f"/weight-service/weight/range/{a}/{b}", {"includeAll": "false"}) or {}
        self.store.save_days("weight", body.get("dailyWeightSummaries") or [], "summaryDate")

    def _health(self, api: Garmin, kind: str, s: date, e: date, today: date) -> None:
        if kind == "sleep":
            rows = api.get("/sleep-service/sleep/dailySleepSummariesByDate",
                           {"startDate": s.isoformat(), "endDate": e.isoformat()}) or []
        else:
            rows = (api.get(f"/hrv-service/hrv/daily/{s}/{e}") or {}).get("hrvSummaries") or []
        self.store.save_days(kind, rows, "calendarDate")
        if e <= today - timedelta(days=SETTLED_AFTER_DAYS):
            self.store.mark(f"{kind}:{s}:{e}")

    def _track(self, api: Garmin, act: dict) -> None:
        activity_id = int(act["activityId"])
        file = self.fit_dir / f"{activity_id}.fit"
        try:
            if file.exists():
                data = file.read_bytes()
            else:
                body = api.download(activity_id)
                try:
                    _, data = fit.from_download(body)
                except zipfile.BadZipFile:  # damaged on the way: worth another try, now or next sync
                    raise ServerTrouble("A downloaded file was damaged.") from None
                if data:
                    file.parent.mkdir(parents=True, exist_ok=True)
                    temp = file.with_suffix(".part")
                    temp.write_bytes(data)
                    temp.replace(file)
        except NotAvailable:
            data = None
        try:
            points = fit.track(data) if data else []
        except (ValueError, IndexError, struct.error):  # complete but unreadable: don't try again every sync
            points = []
        self.store.save_track(activity_id, points, "done" if points else "none")

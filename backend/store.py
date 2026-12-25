"""SQLite cache. Raw Garmin answers are stored, so stats can change without a new sync."""
from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from pathlib import Path

SCHEMA = """
CREATE TABLE IF NOT EXISTS activities (
    id INTEGER PRIMARY KEY, start_local TEXT NOT NULL, raw TEXT NOT NULL, track_state TEXT NOT NULL DEFAULT 'todo');
CREATE TABLE IF NOT EXISTS tracks (activity_id INTEGER PRIMARY KEY, points TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS days (kind TEXT NOT NULL, day TEXT NOT NULL, raw TEXT NOT NULL, PRIMARY KEY (kind, day));
CREATE TABLE IF NOT EXISTS marks (name TEXT PRIMARY KEY, value TEXT NOT NULL);
"""


class Store:
    def __init__(self, file: Path):
        self.file = file
        file.parent.mkdir(parents=True, exist_ok=True)
        with self._db() as db:
            db.executescript(SCHEMA)

    @contextmanager
    def _db(self):
        db = sqlite3.connect(self.file, timeout=30)
        try:
            with db:
                yield db
        finally:
            db.close()

    # activities -----------------------------------------------------------
    def save_activities(self, rows: list[dict]) -> None:
        """Insert or refresh. A finished track stays finished."""
        with self._db() as db:
            db.executemany(
                "INSERT INTO activities (id, start_local, raw) VALUES (?, ?, ?) "
                "ON CONFLICT (id) DO UPDATE SET start_local = excluded.start_local, raw = excluded.raw",
                [(int(r["activityId"]), str(r.get("startTimeLocal") or ""), json.dumps(r)) for r in rows])

    def keep_only(self, ids: set[int]) -> int:
        """Drop activities that were deleted in Garmin Connect."""
        with self._db() as db:
            gone = [(i,) for (i,) in db.execute("SELECT id FROM activities") if i not in ids]
            db.executemany("DELETE FROM activities WHERE id = ?", gone)
            db.executemany("DELETE FROM tracks WHERE activity_id = ?", gone)
        return len(gone)

    def activities(self) -> list[dict]:
        with self._db() as db:
            return [json.loads(raw) for (raw,) in db.execute("SELECT raw FROM activities ORDER BY start_local, id")]

    def count(self) -> int:
        with self._db() as db:
            return db.execute("SELECT COUNT(*) FROM activities").fetchone()[0]

    # tracks ---------------------------------------------------------------
    def tracks_todo(self) -> list[dict]:
        with self._db() as db:
            return [json.loads(raw) for (raw,) in
                    db.execute("SELECT raw FROM activities WHERE track_state = 'todo' ORDER BY start_local, id")]

    def save_track(self, activity_id: int, points: list | None, state: str) -> None:
        with self._db() as db:
            if points:
                db.execute("INSERT OR REPLACE INTO tracks VALUES (?, ?)", (activity_id, json.dumps(points)))
            db.execute("UPDATE activities SET track_state = ? WHERE id = ?", (state, activity_id))

    def track(self, activity_id: int) -> list | None:
        with self._db() as db:
            row = db.execute("SELECT points FROM tracks WHERE activity_id = ?", (activity_id,)).fetchone()
        return json.loads(row[0]) if row else None

    def track_ids(self) -> set[int]:
        with self._db() as db:
            return {i for (i,) in db.execute("SELECT activity_id FROM tracks")}

    def clear(self) -> None:
        with self._db() as db:
            for table in ("activities", "tracks", "days", "marks"):
                db.execute(f"DELETE FROM {table}")
    # health days ----------------------------------------------------------
    def save_days(self, kind: str, rows: list[dict], day_field: str) -> None:
        with self._db() as db:
            db.executemany("INSERT OR REPLACE INTO days VALUES (?, ?, ?)",
                           [(kind, str(r[day_field])[:10], json.dumps(r)) for r in rows if r and r.get(day_field)])

    def days(self, kind: str) -> dict[str, dict]:
        with self._db() as db:
            return {d: json.loads(raw) for d, raw in
                    db.execute("SELECT day, raw FROM days WHERE kind = ? ORDER BY day", (kind,))}

    # marks: finished chunks, last sync, activity type parents ---------------
    def mark(self, name: str, value="1") -> None:
        with self._db() as db:
            db.execute("INSERT OR REPLACE INTO marks VALUES (?, ?)", (name, json.dumps(value)))

    def get_mark(self, name: str, default=None):
        with self._db() as db:
            row = db.execute("SELECT value FROM marks WHERE name = ?", (name,)).fetchone()
        return json.loads(row[0]) if row else default

"""A made-up year, so the app can be looked at without a Garmin key.

This data is invented and always shown with a "Sample data" label. It lives in its own
database (data/sample.db) and never mixes with real activities.
"""
from __future__ import annotations

import math
import random
from datetime import date, datetime, timedelta
from pathlib import Path

from .store import Store

VERSION = 6
AS_OF = date(2026, 12, 20)
HIGHLIGHT = "Sample grand loop"
# rides per month, January to December, and how long they tend to be
RIDES = (3, 3, 6, 8, 10, 11, 12, 10, 9, 6, 3, 2)
LENGTH_KM = (28, 30, 38, 46, 55, 62, 66, 64, 52, 42, 32, 28)
HOME = (46.05, 14.51)
GYM = [("SQUAT", "BARBELL_BACK_SQUAT", 4, 8, 70), ("BENCH_PRESS", "BARBELL_BENCH_PRESS", 4, 8, 55), ("ROW", "BARBELL_ROW", 3, 10, 50),
       ("DEADLIFT", "ROMANIAN_DEADLIFT", 3, 8, 80), ("LUNGE", "DUMBBELL_LUNGE", 3, 12, 24), ("PLANK", "PLANK", 3, 1, 0),
       ("SHOULDER_PRESS", "DUMBBELL_SHOULDER_PRESS", 3, 10, 32), ("CALF_RAISE", "STANDING_CALF_RAISE", 3, 15, 40)]


def build(store: Store) -> None:
    rng = random.Random(2026)
    rows: list[dict] = []
    places: dict[int, tuple[float, float]] = {}

    def add(kind: str, start: datetime, hours: float, km: float | None = None, gain: float | None = None,
            gps: bool = True, name: str = "Sample activity", near: tuple = HOME, spread: float = 0.05, **more) -> None:
        moving = round(hours * 3600)
        activity_id = 1000 + len(rows)
        rows.append({"activityId": activity_id, "activityName": name, "activityType": {"typeKey": kind},
                     "startTimeLocal": start.isoformat(sep=" ", timespec="seconds"), "duration": moving, "movingDuration": moving,
                     "elapsedDuration": round(moving * 1.12), "distance": km and round(km * 1000), "elevationGain": gain and round(gain),
                     "elevationLoss": gain and round(gain), "hasPolyline": gps, **more})
        if gps:
            places[activity_id] = (near[0] + rng.uniform(-spread, spread), near[1] + rng.uniform(-spread, spread) * 1.4)

    for month, (count, typical) in enumerate(zip(RIDES, LENGTH_KM), 1):
        for day in sorted(rng.sample(range(1, 29 if month < 12 else 20), count)):
            start = datetime(2026, month, day, rng.choice((9, 10, 16, 17)), rng.randrange(60))
            winter = month in (1, 2, 11, 12)
            kind = rng.choices(("road_biking", "gravel_cycling", "indoor_cycling"), (2, 2, 6) if winter else (7, 3, 0.4))[0]
            if kind == "indoor_cycling":
                add(kind, start, rng.uniform(0.7, 1.2), rng.uniform(20, 34), gps=False, name="Sample trainer ride")
                continue
            km = typical * rng.uniform(0.6, 1.5)
            add(kind, start, km / (rng.uniform(24, 28) if kind == "road_biking" else rng.uniform(18, 21)), km, km * rng.uniform(6, 14),
                name="Sample road ride" if kind == "road_biking" else "Sample gravel ride")
    add("road_biking", datetime(2026, 6, 30, 7, 12), 6.1, 148.0, 1910.0, name=HIGHLIGHT, near=(46.12, 14.62), spread=0)
    for i in range(7):
        runs = rng.randint(11, 18)
        add("resort_skiing", datetime(2026, 1, 17) + timedelta(days=(0, 1, 7, 14, 21, 28, 35)[i], hours=9, minutes=20), 5.2, 38, 4300,
            name="Sample ski day", near=(46.38, 13.77), spread=0.01, maxSpeed=rng.uniform(16, 21),
            splitSummaries=[{"splitType": "SKI_RUN_SPLIT", "noOfSplits": runs, "duration": runs * 260, "distance": runs * 1500},
                            {"splitType": "SKI_LIFT_SPLIT", "noOfSplits": runs, "duration": runs * 520, "distance": runs * 1100}])
    for i in range(18):
        add("tennis_v2", datetime(2026, 4 + i // 3, 3 + 7 * (i % 3), 19, 0), rng.uniform(1.1, 1.8), gps=False, name="Sample match")
    for i in range(22):
        km = rng.uniform(5, 12)
        add("trail_running" if i % 5 == 4 else "running", datetime(2026, 2, 4, 18, 10) + timedelta(days=14 * i + i % 3), km / 10.6, km,
            km * rng.uniform(4, 12), name="Sample run", spread=0.015,
            **{f"fastestSplit_{m}": round(m / 1000 * rng.uniform(285, 330) * (m / 1000) ** 0.06) for m in (1000, 5000, 10000) if km * 1000 >= m})
    for i in range(14):
        hike = i % 3 == 0
        km = rng.uniform(9, 16) if hike else rng.uniform(4, 7)
        add("hiking" if hike else "walking", datetime(2026, 1, 11, 13, 0) + timedelta(days=24 * i), km / (3.4 if hike else 4.9), km,
            km * (62 if hike else 8), name="Sample hike" if hike else "Sample walk", near=(46.3, 14.2) if hike else HOME, spread=0.03)
    for i in range(6):
        add("disc_golf", datetime(2026, 5, 9, 11, 0) + timedelta(days=17 * i), rng.uniform(1.4, 2.1), 4.6, 70, name="Sample round", spread=0.01)
    for i in range(4):
        sets = [{"category": c, "subCategory": sub, "sets": n, "reps": n * reps, "maxWeight": kg * 1000 or None,
                 "volume": n * reps * kg * 1000, "duration": n * 45000} for c, sub, n, reps, kg in rng.sample(GYM, 5)]
        add("strength_training", datetime(2026, 11, 3, 18, 0) + timedelta(days=9 * i), 0.9, gps=False, name="Sample gym session", summarizedExerciseSets=sets)
    add("stand_up_paddleboarding_v2", datetime(2026, 7, 26, 10, 0), 1.3, 4.1, name="Sample paddle", near=(46.36, 14.09), spread=0)

    store.save_activities(rows)
    for r in rows:
        if r["hasPolyline"]:
            star = r["activityName"] == HIGHLIGHT
            store.save_track(r["activityId"], loop_track(r["distance"] / 1000, r["elevationGain"] or 1, r["startTimeLocal"], r["duration"],
                                                         900 if star else 260, places[r["activityId"]], r["activityId"]), "done")
    _health(store, rng)
    store.mark("sample_version", VERSION)


def _health(store: Store, rng: random.Random) -> None:
    sleep, hrv, daily, vo2, weight = [], [], [], [], []
    drift, day, n = 0.0, date(2026, 1, 1), 0
    while day <= AS_OF:
        drift = 0.93 * drift + rng.gauss(0, 0.35)
        season = math.sin((n - 80) / 365 * 2 * math.pi)
        iso = day.isoformat()
        if rng.random() > 0.04:  # a few nights without the watch
            hours = 7.3 + 0.35 * drift + (0.6 if day.weekday() >= 5 else 0) + rng.gauss(0, 0.45)
            sleep.append({"calendarDate": iso, "sleepTimeSeconds": int(hours * 3600),
                          "sleepScores": {"overall": {"value": max(35, min(97, round(77 + 6 * drift + rng.gauss(0, 6))))}}})
            hrv.append({"calendarDate": iso, "lastNightAvg": round(52 + 4 * season + 4 * drift + rng.gauss(0, 3))})
        daily.append({"calendarDate": iso, "movement": {"steps": {"value": int(max(1500, rng.gauss(8600 + 900 * season, 2700)))}},
                      "heartRate": {"restingValue": round(51 - 2.2 * season - 1.3 * drift + rng.gauss(0, 1.1))},
                      "stress": {"avgLevel": round(max(12, 31 - 3 * season - 3 * drift + rng.gauss(0, 4)))},
                      "bodyBattery": {"maxValue": round(min(100, max(40, 82 + 5 * drift + rng.gauss(0, 6))))}})
        if n % 6 == 0:
            vo2.append({"calendarDate": iso, "vo2MaxValue": round(49 + 2 * season)})
        if n % 9 == 0:
            weight.append({"summaryDate": iso, "latestWeight": {"weight": round(76.5 - 0.8 * season + rng.gauss(0, 0.3), 1)}})
        day += timedelta(days=1)
        n += 1
    store.save_days("sleep", sleep, "calendarDate")
    store.save_days("hrv", hrv, "calendarDate")
    store.save_days("daily", daily, "calendarDate")
    store.save_days("vo2max_generic", vo2, "calendarDate")
    store.save_days("weight", weight, "summaryDate")


def loop_track(km: float, gain_m: float, start: str, seconds: float, n: int = 900, centre: tuple = HOME, seed: int = 0) -> list[list]:
    """A closed, wobbly loop with the asked length and climbing."""
    rng = random.Random(seed)
    waves = [(f, size * rng.uniform(0.6, 1.4), rng.uniform(0, 6.28)) for f, size in ((2, 0.24), (3, 0.16), (5, 0.1), (9, 0.045), (17, 0.022), (31, 0.01))]
    turn, stretch = rng.uniform(0, 6.28), rng.uniform(1.0, 1.7)
    xy = []
    for i in range(n):
        a = 2 * math.pi * i / (n - 1)
        r = 1 + sum(size * math.sin(f * a + p) for f, size, p in waves)
        x, y = r * math.cos(a), stretch * r * math.sin(a)
        xy.append((x * math.cos(turn) - y * math.sin(turn), x * math.sin(turn) + y * math.cos(turn)))
    steps = [0.0] + [math.dist(xy[i - 1], xy[i]) for i in range(1, n)]
    scale = km * 1000 / sum(steps)
    bumps = [(f, size * rng.uniform(0.7, 1.3), rng.uniform(0, 6.28)) for f, size in ((1, 0.8), (3, 1.0), (7, 0.55), (13, 0.25))]
    height = [sum(size * math.sin(f * 2 * math.pi * i / (n - 1) + p) for f, size, p in bumps) for i in range(n)]
    lift = gain_m / sum(max(0.0, height[i] - height[i - 1]) for i in range(1, n))
    low, t0, walked, out = min(height), datetime.fromisoformat(start).timestamp(), 0.0, []
    for i, (x, y) in enumerate(xy):
        walked += steps[i] * scale
        out.append([round(centre[0] + y * scale / 111_320, 6), round(centre[1] + x * scale / (111_320 * math.cos(math.radians(centre[0]))), 6),
                    round(290 + (height[i] - low) * lift, 1), round(walked), int(t0 + seconds * i / (n - 1))])
    return out


def open_store(file: Path) -> Store:
    store = Store(file)
    if store.get_mark("sample_version") != VERSION:
        store.clear()
        build(store)
    return store

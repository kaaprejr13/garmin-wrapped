"""Every number on screen comes from here.

Conventions
- Metric units. Days and weeks are local time, weeks start on Monday.
- An activity belongs to the day it started, also when it runs past midnight.
- A missing value stays None. It is never replaced by 0.
"""
from __future__ import annotations

import re
from collections import defaultdict
from dataclasses import dataclass, field, replace
from datetime import date, datetime, timedelta

CHAPTER_MIN = 5
TRIGLAV_M = 2864
MIN_NIGHTS_PER_WEEK = 3  # fewer than this and a "best week" would be luck

RIDE_KINDS = {
    "road_biking": "Road", "track_cycling": "Road", "gravel_cycling": "Gravel", "cyclocross": "Gravel",
    "mountain_biking": "Mountain", "downhill_biking": "Mountain", "enduro_mtb": "Mountain",
    "indoor_cycling": "Indoor", "virtual_ride": "Indoor", "e_bike_fitness": "E-bike", "e_bike_mountain": "E-bike",
}
KIND_ORDER = ("Road", "Gravel", "Indoor", "Mountain", "E-bike", "Other")  # fixed, so neighbours keep distinct colours
GROUP_OF_TYPE = {
    **{k: "cycling" for k in (*RIDE_KINDS, "cycling", "recumbent_cycling", "bmx", "bike_commuting")},
    **{k: "walking" for k in ("walking", "casual_walking", "speed_walking", "hiking", "rucking")},
    **{k: "skiing" for k in ("resort_skiing", "resort_skiing_snowboarding", "resort_skiing_snowboarding_ws")},
    **{k: "running" for k in ("running", "street_running", "trail_running", "track_running", "treadmill_running",
                              "indoor_running", "virtual_run", "ultra_run", "obstacle_run")},
    "tennis": "tennis", "tennis_v2": "tennis", "disc_golf": "disc_golf", "golf": "golf",
    "strength_training": "strength",
}
GROUP_OF_PARENT = {"cycling": "cycling", "walking": "walking", "hiking": "walking", "running": "running"}
TITLES = {"cycling": "Cycling", "walking": "Walking and hiking", "skiing": "Alpine skiing", "running": "Running",
          "tennis": "Tennis", "disc_golf": "Disc golf", "golf": "Golf", "strength": "Gym"}


@dataclass(frozen=True)
class Activity:
    id: int
    name: str
    type_key: str
    group: str
    start: datetime
    elapsed_s: float
    duration_s: float
    distance_m: float | None = None
    gain_m: float | None = None
    loss_m: float | None = None
    max_speed_ms: float | None = None
    has_gps: bool = False
    splits: tuple = field(default=(), hash=False)
    sets: tuple = field(default=(), hash=False)
    fastest: tuple = ()  # ((metres, seconds), ...)

    @property
    def day(self) -> date:
        return self.start.date()

    @property
    def end(self) -> datetime:
        return self.start + timedelta(seconds=self.elapsed_s)


def group_of(type_key: str, parents: dict | None = None) -> str:
    if type_key in GROUP_OF_TYPE:
        return GROUP_OF_TYPE[type_key]
    return GROUP_OF_PARENT.get((parents or {}).get(type_key), type_key)


def title_of(group: str) -> str:
    return TITLES.get(group) or re.sub(r"_v\d+$", "", group).replace("_", " ").strip().capitalize()


def has_route(raw: dict) -> bool:
    """The API documents hasPolyline but doesn't send it. A start position means there was GPS."""
    return bool(raw.get("hasPolyline")) or raw.get("startLatitude") is not None


def _positive(value) -> float | None:
    return float(value) if isinstance(value, (int, float)) and value > 0 else None


def parse(raw: dict, parents: dict | None = None) -> Activity | None:
    """One Garmin activity. None when it has no usable start time."""
    try:
        start = datetime.fromisoformat(str(raw.get("startTimeLocal", "")).replace("T", " ")[:19])
        activity_id = int(raw["activityId"])
    except (ValueError, KeyError, TypeError):
        return None
    key = (raw.get("activityType") or {}).get("typeKey") or "other"
    timer = _positive(raw.get("duration"))
    elapsed = _positive(raw.get("elapsedDuration")) or timer or 0.0
    group, splits = group_of(key, parents), tuple(raw.get("splitSummaries") or ())
    moving = _positive(raw.get("movingDuration")) if group in TRAVEL or group == "skiing" else None
    duration = moving or timer or elapsed
    distance = _positive(raw.get("distance")) if group not in STATIONARY else None
    if group == "skiing" and run_splits(splits):  # effort is the way down, not the chairlift
        duration = _positive(sum(float(s.get("duration") or 0) for s in run_splits(splits))) or duration
        distance = _positive(sum(float(s.get("distance") or 0) for s in run_splits(splits)))
    return Activity(
        id=activity_id, name=str(raw.get("activityName") or ""), type_key=key, group=group, start=start,
        elapsed_s=max(elapsed, timer or 0.0), duration_s=duration, distance_m=distance,
        gain_m=_positive(raw.get("elevationGain")), loss_m=_positive(raw.get("elevationLoss")),
        max_speed_ms=_positive(raw.get("maxSpeed")), has_gps=has_route(raw), splits=splits,
        sets=tuple(raw.get("summarizedExerciseSets") or ()),
        fastest=tuple((m, float(raw[f"fastestSplit_{m}"])) for m in FASTEST_M.get(group, ()) if _positive(raw.get(f"fastestSplit_{m}"))))

def load(raws: list[dict], year: int, parents: dict | None = None) -> list[Activity]:
    """Parsed, limited to the year, without duplicates, oldest first."""
    acts = [a for a in (parse(r, parents) for r in raws) if a and a.start.year == year]
    return without_duplicates(acts)


def without_duplicates(acts: list[Activity]) -> list[Activity]:
    """Two devices recording one outing: same sport, and overlapping for over half of the shorter one.

    The recording with GPS wins, then the one with more distance, then the longer one.
    """
    kept: list[Activity] = []
    for a in sorted(acts, key=lambda x: (not x.has_gps, -(x.distance_m or 0), -x.duration_s, x.id)):
        if not any(a.group == k.group and _overlap_s(a, k) > 0.5 * min(a.elapsed_s, k.elapsed_s) for k in kept):
            kept.append(a)
    return sorted(kept, key=lambda x: (x.start, x.id))


def _overlap_s(a: Activity, b: Activity) -> float:
    return (min(a.end, b.end) - max(a.start, b.start)).total_seconds()


# ----------------------------------------------------------------- the basics

def total(acts: list[Activity], name: str) -> float | None:
    values = [v for v in (getattr(a, name) for a in acts) if v is not None]
    return sum(values) if values else None


def effort(acts: list[Activity], name: str) -> list[Activity]:
    """Chairlifts add distance and climbing that nobody did, so skiing is left out of those two."""
    return [a for a in acts if a.group != "skiing"] if name in ("distance_m", "gain_m") else acts


def totals(acts: list[Activity]) -> dict:
    return {"count": len(acts), "active_days": len({a.day for a in acts}), "duration_s": total(acts, "duration_s"),
            "distance_m": total(effort(acts, "distance_m"), "distance_m"), "gain_m": total(effort(acts, "gain_m"), "gain_m")}

def longest_streak(acts: list[Activity]) -> dict | None:
    """Most days in a row with at least one activity. The earliest one wins a tie."""
    days = sorted({a.day for a in acts})
    best: tuple[int, date, date] | None = None
    start = None
    for i, d in enumerate(days):
        if i == 0 or d - days[i - 1] != timedelta(days=1):
            start = d
        length = (d - start).days + 1
        if best is None or length > best[0]:
            best = (length, start, d)
    return {"days": best[0], "from": best[1].isoformat(), "to": best[2].isoformat()} if best else None


def monday_of(d: date) -> date:
    return d - timedelta(days=d.weekday())


def by_month(acts: list[Activity], name: str) -> list[float]:
    months = [0.0] * 12
    for a in acts:
        months[a.start.month - 1] += getattr(a, name) or 0
    return months


def biggest_week(acts: list[Activity], name: str = "duration_s") -> dict | None:
    weeks: dict[date, float] = defaultdict(float)
    for a in acts:
        weeks[monday_of(a.day)] += getattr(a, name) or 0
    return _peak({k.isoformat(): v for k, v in weeks.items()}, "monday")


def biggest_month(acts: list[Activity], name: str = "duration_s") -> dict | None:
    return _peak({m: v for m, v in enumerate(by_month(acts, name), 1)}, "month")


def _peak(values: dict, label: str) -> dict | None:
    if not values or max(values.values()) <= 0:
        return None
    key = max(values, key=lambda k: values[k])
    return {label: key, "value": values[key]}


def brief(a: Activity) -> dict:
    return {"id": a.id, "name": a.name, "date": a.day.isoformat(), "time": a.start.strftime("%H:%M"), "type_key": a.type_key,
            "group": a.group, "distance_m": a.distance_m, "loss_m": a.loss_m, "top_speed_kmh": a.max_speed_ms * 3.6 if a.max_speed_ms else None,
            "gain_m": a.gain_m, "duration_s": a.duration_s, "elapsed_s": a.elapsed_s, "has_gps": a.has_gps,
            "speed_kmh": a.distance_m / a.duration_s * 3.6 if a.distance_m and a.duration_s and a.group in TRAVEL else None}


def most(acts: list[Activity], name: str) -> Activity | None:
    ranked = [a for a in acts if getattr(a, name)]
    return max(ranked, key=lambda a: getattr(a, name)) if ranked else None


def records(acts: list[Activity]) -> dict:
    """The skiing group never counts for climbing: a lift did that."""
    def of(group: str) -> list[Activity]:
        return [a for a in acts if a.group == group]
    found = {"longest_ride": most(of("cycling"), "distance_m"), "longest_run": most(of("running"), "distance_m"),
             "most_climbing": most([a for a in acts if a.group != "skiing"], "gain_m"),
             "longest_day": None}
    out = {k: brief(v) if v else None for k, v in found.items()}
    days: dict[str, float] = defaultdict(float)
    for a in acts:
        days[a.day.isoformat()] += a.duration_s
    out["longest_day"] = _peak(days, "date")
    out["longest_streak"], out["fastest_runs"] = longest_streak(acts), fastest(acts, "running")
    out["biggest_week"], out["biggest_month"] = biggest_week(acts), biggest_month(acts)
    return out


# ------------------------------------------------------------------- chapters

def chapters(acts: list[Activity], minimum: int = CHAPTER_MIN) -> dict:
    """Sports with enough sessions get a chapter, most time first. The rest share one card."""
    groups: dict[str, list[Activity]] = defaultdict(list)
    for a in acts:
        groups[a.group].append(a)
    rows = [{"id": g, "title": title_of(g), "count": len(v), "duration_s": total(v, "duration_s")}
            for g, v in groups.items()]
    rows.sort(key=lambda r: (-(r["duration_s"] or 0), r["id"]))
    return {"chapters": [r for r in rows if r["count"] >= minimum],
            "also_did": [r for r in rows if r["count"] < minimum]}


def pick_highlight(acts: list[Activity], wanted: str = "") -> tuple[Activity | None, bool]:
    """(activity, chosen by the user). wanted is part of a name, a date, or "My title @ 2026-07-10".

    Falls back to the longest one.
    """
    wanted, _, day = (part.strip() for part in wanted.partition("@"))
    if day or re.fullmatch(r"\d{4}-\d{2}-\d{2}", wanted):
        on_day = [a for a in acts if a.day.isoformat() == (day or wanted)]
        if on_day:
            best = max(on_day, key=lambda a: (a.distance_m or 0, a.duration_s))
            return (replace(best, name=wanted) if day and wanted else best), True
    wanted = wanted.casefold()
    named = [a for a in acts if wanted and wanted in a.name.casefold()]
    if named:
        return max(named, key=lambda a: (a.distance_m or 0, a.duration_s)), True
    return most(acts, "distance_m") or most(acts, "duration_s"), False


TRAVEL = ("cycling", "running", "walking")  # moving time, speed and pace mean something here
STATIONARY = ("tennis", "strength")  # the watch counts steps on court as distance

FASTEST_M = {"running": (1000, 5000, 10000, 21098, 42195), "cycling": (40000,)}

METRIC = {"cycling": "distance_m", "running": "distance_m", "walking": "distance_m", "skiing": "loss_m"}
KINDS = {
    "cycling": (RIDE_KINDS, KIND_ORDER),
    "running": ({"trail_running": "Trail", "ultra_run": "Trail", "treadmill_running": "Indoor", "indoor_running": "Indoor",
                 "virtual_run": "Indoor", "track_running": "Track"}, ("Road", "Trail", "Indoor", "Track")),
    "walking": ({"hiking": "Hikes", "rucking": "Hikes"}, ("Walks", "Hikes")),
}
DEFAULT_KIND = {"cycling": "Other", "running": "Road", "walking": "Walks"}


def with_title(acts: list[Activity], wanted: str) -> list[Activity]:
    """Give the highlight the title its owner chose, on every screen."""
    star, chosen = pick_highlight(acts, wanted)
    return [replace(a, name=star.name) if chosen and a.id == star.id else a for a in acts]


def sport(acts: list[Activity], group: str, wanted: str = "") -> dict:
    """Everything one sport's screens show. What a sport can't have stays None."""
    mine = [a for a in acts if a.group == group]
    metric = METRIC.get(group, "duration_s")
    if total(mine, metric) is None:
        metric = "duration_s"
    kinds = []
    if group in KINDS:
        names, order = KINDS[group]
        split: dict[str, list[Activity]] = defaultdict(list)
        for a in mine:
            split[names.get(a.type_key, DEFAULT_KIND[group])].append(a)
        kinds = [{"name": k, "count": len(split[k]), "distance_m": total(split[k], "distance_m") or 0.0,
                  "duration_s": total(split[k], "duration_s") or 0.0} for k in order if split[k]]
    outside = [a for a in mine if a.distance_m and RIDE_KINDS.get(a.type_key) not in ("Indoor", "E-bike")]
    speed = sum(a.distance_m for a in outside) / sum(a.duration_s for a in outside) if outside and group in TRAVEL else None
    gain = total(mine, "gain_m") if group != "skiing" else None
    star, chosen = pick_highlight(mine, wanted)
    climb, fast, long = most(mine, "gain_m"), most(mine, "max_speed_ms"), most(mine, "duration_s")
    weekdays, hours = [0] * 7, [0] * 24
    for a in mine:
        weekdays[a.start.weekday()] += 1
        hours[a.start.hour] += 1
    return {
        **totals(mine), "distance_m": total(mine, "distance_m"), "gain_m": gain, "loss_m": total(mine, "loss_m"),
        "metric": metric, "metric_total": total(mine, metric), "months": by_month(mine, metric),
        "biggest_month": biggest_month(mine, metric), "biggest_week": biggest_week(mine, metric),
        "active_months": len({a.start.month for a in mine}), "kinds": kinds, "cumulative": cumulative(mine, metric),
        "speed_kmh": speed * 3.6 if speed else None, "pace_s_km": 1000 / speed if speed else None,
        "triglavs": gain / TRIGLAV_M if gain else None, "most_climbing": brief(climb) if climb and gain else None,
        "longest": brief(most(mine, "distance_m")) if most(mine, "distance_m") else None,
        "longest_time": brief(long) if long else None, "average_s": (total(mine, "duration_s") or 0) / len(mine) if mine else None,
        "top_speed_kmh": fast.max_speed_ms * 3.6 if fast else None, "weekdays": weekdays, "hours": hours,
        "highlight": {**brief(star), "chosen": chosen} if star else None,
        "ski": skiing(mine) if group == "skiing" else None, "fastest": fastest(mine, group),
    }


def cumulative(acts: list[Activity], name: str) -> list[dict]:
    """The running total at the end of every day with an activity."""
    running, out = 0.0, []
    for a in acts:
        running += getattr(a, name) or 0
        point = {"date": a.day.isoformat(), "total": running}
        if out and out[-1]["date"] == point["date"]:
            out[-1] = point
        else:
            out.append(point)
    return out


def fastest(acts: list[Activity], group: str) -> list[dict]:
    """The quickest stretch of each distance inside any outing, as Garmin measured it."""
    out = []
    for metres in FASTEST_M.get(group, ()):
        runs = [(dict(a.fastest)[metres], a) for a in acts if a.group == group and metres in dict(a.fastest)]
        if runs:
            seconds, a = min(runs, key=lambda r: (r[0], r[1].start))
            out.append({"metres": metres, "seconds": seconds, "pace_s_km": seconds / metres * 1000, "activity": brief(a)})
    return out


def skiing(ski: list[Activity]) -> dict:
    runs = [s for a in ski for s in run_splits(a.splits)]
    days, down = len({a.day for a in ski}), total(ski, "loss_m")
    return {"runs": sum(int(s.get("noOfSplits") or 0) for s in runs) or None, "descent_per_day_m": down / days if down else None,
            "lifts_left_out": bool(ski) and all(run_splits(a.splits) for a in ski)}


def run_splits(splits) -> list[dict]:
    """Garmin's downhill parts of a ski day. Lift rides come as separate splits."""
    return [s for s in splits if "SKI" in str(s.get("splitType", "")).upper() and "RUN" in str(s.get("splitType", "")).upper()]


# ------------------------------------------------------------- the whole year

def first_day(acts: list[Activity], year: int) -> date:
    """Where the data begins: 1 January, unless Garmin has nothing until later than mid-January."""
    start = date(year, 1, 1)
    return acts[0].day if acts and (acts[0].day - start).days > 14 else start


def weekly(acts: list[Activity], as_of: date, name: str = "duration_s", since: date | None = None) -> list[dict]:
    """Every week from the first one with data, quiet weeks included."""
    weeks: dict[date, float] = defaultdict(float)
    for a in acts:
        weeks[monday_of(a.day)] += getattr(a, name) or 0
    day, out = monday_of(since or date(as_of.year, 1, 1)), []
    while day <= as_of:
        out.append({"monday": day.isoformat(), "value": weeks.get(day, 0.0)})
        day += timedelta(days=7)
    return out


def calendar_days(acts: list[Activity]) -> dict[str, dict]:
    """Minutes per day and the sport that took most of them."""
    days: dict[str, dict[str, float]] = defaultdict(lambda: defaultdict(float))
    for a in acts:
        days[a.day.isoformat()][a.group] += a.duration_s / 60
    return {d: {"minutes": sum(g.values()), "group": max(g, key=lambda k: g[k])} for d, g in days.items()}


def months(acts: list[Activity], as_of: date, since: date | None = None) -> list[dict]:
    """The twelve months. Months before the data begins or still to come are marked, not shown as quiet."""
    out = []
    for m in range(1, 13):
        mine = [a for a in acts if a.start.month == m]
        groups: dict[str, float] = defaultdict(float)
        for a in mine:
            groups[a.group] += a.duration_s
        long = most(mine, "duration_s")
        out.append({"month": m, "started": (since or as_of.replace(month=1)).month <= m <= as_of.month, **totals(mine),
                    "top": max(groups, key=lambda g: groups[g]) if groups else None, "longest": brief(long) if long else None})
    return out


def replay(acts: list[Activity], as_of: date) -> dict:
    """Running totals at the end of each day, so the slider never has to add anything up."""
    names = ("duration_s", "distance_m", "gain_m")
    by_day: dict[date, list[Activity]] = defaultdict(list)
    for a in acts:
        by_day[a.day].append(a)
    run = {"count": 0, "active_days": 0, **{n: 0.0 for n in names}}
    out: dict[str, list] = {k: [] for k in run}
    day = date(as_of.year, 1, 1)
    while day <= as_of:
        today = by_day.get(day, [])
        run["count"] += len(today)
        run["active_days"] += bool(today)
        for n in names:
            run[n] += total(effort(today, n), n) or 0
        for k, v in run.items():
            out[k].append(round(v, 1))
        day += timedelta(days=1)
    return out


# ------------------------------------------------------------------ persona

PERSONAS = {  # id: (name, what is measured, needed value)
    "goat": ("the Mountain Goat", "Metres climbed per hour", 200),
    "weekend": ("the Weekend Escapist", "Share of hours on Saturday and Sunday", 0.55),
    "early": ("the Early Bird", "Share of starts before 9:00", 0.4),
    "late": ("the Evening Shift", "Share of starts after 17:00", 0.5),
    "specialist": ("the One-Track Mind", "Share of hours in one sport", 0.7),
    "hauler": ("the Long Hauler", "Share of hours in sessions over 3 h", 0.4),
    "metronome": ("the Metronome", "Share of weeks with 2 or more active days", 0.85),
}
FREE_SPIRIT = "the Free Spirit"


def persona(acts: list[Activity], as_of: date, minimum: int = 10) -> dict | None:
    """The type whose bar is cleared by the widest margin; nobody's bar cleared means Free Spirit."""
    if len(acts) < minimum:
        return None
    time = total(acts, "duration_s") or 1
    climbers = [a for a in acts if a.gain_m and a.group != "skiing"]
    groups: dict[str, float] = defaultdict(float)
    weeks: dict[date, set] = defaultdict(set)
    for a in acts:
        groups[a.group] += a.duration_s
        weeks[monday_of(a.day)].add(a.day)
    first = monday_of(acts[0].day)
    span = (monday_of(as_of) - first).days // 7 + 1
    values = {
        "goat": sum(a.gain_m for a in climbers) / (sum(a.duration_s for a in climbers) / 3600) if climbers else 0,
        "weekend": sum(a.duration_s for a in acts if a.start.weekday() >= 5) / time,
        "early": sum(a.start.hour < 9 for a in acts) / len(acts),
        "late": sum(a.start.hour >= 17 for a in acts) / len(acts),
        "specialist": max(groups.values()) / time,
        "hauler": sum(a.duration_s for a in acts if a.duration_s >= 3 * 3600) / time,
        "metronome": sum(len(d) >= 2 for d in weeks.values()) / max(span, 1),
    }
    rules = [{"id": k, "name": n, "label": label, "value": values[k], "needed": need, "score": values[k] / need}
             for k, (n, label, need) in PERSONAS.items()]
    rules.sort(key=lambda r: -r["score"])
    won = rules[0] if rules[0]["score"] >= 1 else None
    return {"id": won["id"] if won else "free", "name": won["name"] if won else FREE_SPIRIT, "rules": rules}


# ------------------------------------------------------------------ muscles

MUSCLES = {  # Garmin exercise category: the muscles that do most of the work
    "BENCH_PRESS": ("chest", "triceps"), "PUSH_UP": ("chest", "triceps"), "FLYE": ("chest",),
    "SHOULDER_PRESS": ("shoulders", "triceps"), "LATERAL_RAISE": ("shoulders",), "SHOULDER_STABILITY": ("shoulders",),
    "SHRUG": ("traps",), "ROW": ("back", "biceps"), "PULL_UP": ("back", "biceps"), "CURL": ("biceps",),
    "TRICEPS_EXTENSION": ("triceps",), "DEADLIFT": ("glutes", "hamstrings", "lower_back"), "HYPEREXTENSION": ("lower_back",),
    "SQUAT": ("quads", "glutes"), "LUNGE": ("quads", "glutes"), "LEG_CURL": ("hamstrings",), "HIP_RAISE": ("glutes", "hamstrings"),
    "HIP_SWING": ("glutes", "hamstrings"), "HIP_STABILITY": ("glutes",), "CALF_RAISE": ("calves",), "PLYO": ("quads", "calves"),
    "OLYMPIC_LIFT": ("quads", "glutes", "traps"), "CORE": ("abs",), "CRUNCH": ("abs",), "SIT_UP": ("abs",), "PLANK": ("abs", "obliques"),
    "LEG_RAISE": ("abs",), "CHOP": ("obliques",), "CARRY": ("forearms", "traps"),
}


SUB_MUSCLES = {"GLUTE_BRIDGE": ("glutes", "hamstrings")}  # for BANDED_EXERCISES, which says nothing by itself


def muscles(acts: list[Activity]) -> dict | None:
    """Sets per muscle. Garmin doesn't record effort, so every logged set counts as a hard set."""
    work: dict[str, int] = defaultdict(int)
    moves: dict[str, dict] = {}
    sessions, sets, reps, volume, monthly = set(), 0, 0, 0.0, [0] * 12
    gym_time = total([a for a in acts if a.group == "strength"], "duration_s")
    for a in acts:
        for s in a.sets:
            category = str(s.get("category") or "").upper()
            worked = MUSCLES.get(category) or SUB_MUSCLES.get(str(s.get("subCategory") or "").upper())
            if not worked:
                continue
            n = int(s.get("sets") or 1)
            sessions.add(a.id)
            sets += n
            monthly[a.start.month - 1] += n
            reps += int(s.get("reps") or 0)
            volume += float(s.get("volume") or 0) / 1000  # grams to kg
            for m in worked:
                work[m] += n
            key = str(s.get("subCategory") or category)
            move = moves.setdefault(key, {"name": key.replace("_", " ").capitalize(), "sets": 0, "reps": 0, "max_kg": None})
            move["sets"] += n
            move["reps"] += int(s.get("reps") or 0)
            if s.get("maxWeight"):
                move["max_kg"] = max(move["max_kg"] or 0, float(s["maxWeight"]) / 1000)
    if not sets:
        return None
    return {"sessions": len(sessions), "gym_time_s": gym_time, "sets": sets, "reps": reps, "volume_kg": volume or None, "months": monthly,
            "by_muscle": dict(sorted(work.items(), key=lambda kv: (-kv[1], kv[0]))),
            "exercises": sorted(moves.values(), key=lambda m: (-m["sets"], m["name"]))}

# --------------------------------------------------------------- body metrics

def weekly_trend(values: dict[str, float | None], higher_is_better: bool) -> dict | None:
    """Weekly means with best and worst week. None when there is nothing to show."""
    weeks: dict[date, list[float]] = defaultdict(list)
    for day, v in values.items():
        if v is not None:
            weeks[monday_of(date.fromisoformat(day))].append(v)
    if not weeks:
        return None
    rows = [{"monday": m.isoformat(), "mean": sum(v) / len(v), "days": len(v)} for m, v in sorted(weeks.items())]
    solid = [r for r in rows if r["days"] >= MIN_NIGHTS_PER_WEEK]
    ranked = sorted(solid, key=lambda r: r["mean"], reverse=higher_is_better)
    count = sum(r["days"] for r in rows)
    return {"weeks": rows, "days": count, "mean": sum(r["mean"] * r["days"] for r in rows) / count,
            "best": ranked[0] if len(ranked) > 1 else None, "worst": ranked[-1] if len(ranked) > 1 else None}


BODY = (  # id, label, unit, stored kind, path, higher is better (None: just high and low)
    ("sleep", "Sleep", "h", "sleep", "sleepTimeSeconds", True),
    ("hrv", "HRV", "ms", "hrv", "lastNightAvg", True),
    ("rhr", "Resting heart rate", "bpm", "daily", "heartRate.restingValue", False),
    ("stress", "Stress", "", "daily", "stress.avgLevel", False),
    ("battery", "Body Battery peak", "", "daily", "bodyBattery.maxValue", True),
    ("steps", "Steps", "", "daily", "movement.steps.value", None),
    ("vo2run", "VO2 max, running", "", "vo2max_generic", "vo2MaxValue", None),
    ("vo2bike", "VO2 max, cycling", "", "vo2max_cycling", "vo2MaxValue", None),
    ("weight", "Weight", "kg", "weight", "latestWeight.weight", None),
)


def dig(obj, path: str):
    for part in path.split("."):
        if not isinstance(obj, dict):
            return None
        obj = obj.get(part)
    return obj


def body(days: dict[str, dict[str, dict]]) -> dict | None:
    """Weekly trends of whatever the watch recorded. days: {kind: {date: raw answer}}"""
    metrics, first = [], []
    for key, label, unit, kind, path, better in BODY:
        values = {}
        for day, raw in days.get(kind, {}).items():
            v = dig(raw, path)
            if not isinstance(v, (int, float)) or v <= 0:  # Garmin uses 0 and negatives for "no reading"
                continue
            if key == "rhr" and not (dig(raw, "movement.steps.value") or (dig(raw, "stress.avgLevel") or 0) > 0):
                continue  # no watch worn that day: Garmin then reports the lowest pulse of a ride instead
            if key == "sleep":
                v = v / 3600
            if key == "weight" and v > 1000:  # some accounts answer in grams
                v = v / 1000
            values[day] = float(v)
        trend = weekly_trend(values, better is not False)
        if trend:
            first += [min(values)] if key != "weight" else []
            metrics.append({"id": key, "label": label, "unit": unit, "judged": better is not None, **trend})
    if not metrics:
        return None
    first = first or [m["weeks"][0]["monday"] for m in metrics]
    scores = [v for v in (dig(r, "sleepScores.overall.value") for r in days.get("sleep", {}).values())
              if isinstance(v, (int, float)) and v > 0]
    return {"metrics": metrics, "since": min(first), "sleep_score": sum(scores) / len(scores) if scores else None, "nights": len(scores)}

"""Puts the year together: which screens exist, in which order, with their numbers and headlines."""
from __future__ import annotations

from datetime import date

from . import headlines, stats
from .store import Store

ROUTE_POINTS = 160
HIDDEN_M = 500  # cut from both ends of a route before it is shared


def activities(db: Store, year: int) -> list[stats.Activity]:
    return stats.load(db.activities(), year, db.get_mark("type_parents"))


def year(db: Store, year_: int, as_of: date, wanted: str, lang: str = "en") -> dict:
    acts = stats.with_title(activities(db, year_), wanted)
    split = stats.chapters(acts)
    totals = stats.totals(acts)
    sports = {c["id"]: stats.sport(acts, c["id"], wanted) for c in split["chapters"]}
    tracks = db.track_ids()
    routes = sum(a.id in tracks for a in acts)
    body = stats.body({k: db.days(k) for k in ("sleep", "hrv", "daily", "vo2max_generic", "vo2max_cycling", "weight")})
    muscles, persona = stats.muscles(acts), stats.persona(acts, as_of)
    since = stats.first_day(acts, year_)
    records, months = stats.records(acts), stats.months(acts, as_of, since)
    everyone = split["chapters"] + split["also_did"]
    star, chosen = stats.pick_highlight([a for a in acts if a.group != "skiing"], wanted)
    lines = {
        "opening": headlines.opening(totals, year_, lang), "totals": headlines.totals(totals, lang),
        **{f"sport-{g}": headlines.sport(g, s, lang) for g, s in sports.items()},
        "also": headlines.also(split["also_did"], lang), "records": headlines.records(records, lang), "routes": headlines.routes(routes, lang),
        "body": headlines.body(body, lang), "muscles": headlines.muscles(muscles, lang), "months": headlines.months(months, lang),
        "persona": headlines.persona(persona, lang), "closing": headlines.closing(totals, year_, lang),
    }
    top = max(everyone, key=lambda r: r["duration_s"] or 0) if everyone else None
    extra = {"overview": headlines.overview(totals, top, lang), "replay": headlines.replay(totals, lang)}
    return {
        "year": year_, "since": since.isoformat(), "as_of": as_of.isoformat(), "totals": totals,
        "story": [k for k, line in lines.items() if line],  # no data, no sentence, no screen
        "headlines": {k: v for k, v in {**lines, **extra}.items() if v},
        "sports": sports, "chapters": split["chapters"], "also_did": split["also_did"],
        "records": records, "months": months, "weeks": stats.weekly(acts, as_of, since=since), "calendar": stats.calendar_days(acts),
        "highlight": {**stats.brief(star), "chosen": chosen} if star else None,
        "body": body, "muscles": muscles, "persona": persona, "replay": stats.replay(acts, as_of),
        "span_days": (acts[-1].day - acts[0].day).days + 1 if acts else 0, "days_so_far": (as_of - since).days + 1,
        "also_sessions": sum(c["count"] for c in split["also_did"]), "without_gps": len(acts) - routes,
        "routes": routes, "activities": [{**stats.brief(a), "has_track": a.id in tracks} for a in acts],
    }


def photo_days(acts: list[stats.Activity], data: dict) -> list[tuple[str, list[date], date | None]]:
    """For every screen the days a photo should come from, and the best day among them."""
    every = sorted({a.day for a in acts})
    star = date.fromisoformat(data["highlight"]["date"]) if data["highlight"] else None
    out = []
    for screen in dict.fromkeys([*(f"sport-{g}" for g in data["sports"]), *data["story"], "overview", "replay"]):
        if screen.startswith("sport-"):
            group = screen.removeprefix("sport-")
            best = data["sports"][group]["highlight"]
            out.append((screen, sorted({a.day for a in acts if a.group == group}), date.fromisoformat(best["date"]) if best else None))
        elif screen == "records" and data["records"]["longest_day"]:
            day = date.fromisoformat(data["records"]["longest_day"]["date"])
            out.append((screen, [day], day))
        else:
            out.append((screen, every, star))
    return out


def trim_ends(points: list[list], metres: float = HIDDEN_M) -> list[list]:
    """Drop the first and last part of a route, and anything that passes close to those two places again."""
    from .fit import haversine_m
    if len(points) < 2:
        return []
    start, end = points[0][3], points[-1][3]
    a, b = points[0], points[-1]
    return [p for p in points if p[3] - start >= metres and end - p[3] >= metres
            and haversine_m(p[0], p[1], a[0], a[1]) >= metres * 0.4 and haversine_m(p[0], p[1], b[0], b[1]) >= metres * 0.4]


def routes(db: Store, year_: int, trim: bool) -> list[dict]:
    """All tracks in date order, thinned for one map."""
    out = []
    for a in activities(db, year_):
        points = db.track(a.id)
        if points and trim:
            points = trim_ends(points)
        if not points or len(points) < 2:
            continue
        step = max(1, len(points) // ROUTE_POINTS)
        thin = points[::step] + ([points[-1]] if (len(points) - 1) % step else [])
        out.append({"id": a.id, "group": a.group, "date": a.day.isoformat(), "points": [[round(p[0], 5), round(p[1], 5)] for p in thin]})
    return out

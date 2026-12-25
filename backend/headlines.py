"""Headlines: templates picked by the data. Two sentences, the second in the accent colour.

Rules: a template is only offered when its numbers exist and the comparison holds.
Amounts are rounded like on the cards. Comparisons are rounded down, so no claim is too big. Nothing here
comments on low numbers, weight or missed days, and missing data gives None.
"""
from __future__ import annotations

import calendar
import zlib
from math import floor

from .stats import TRIGLAV_M, title_of

COAST_KM = 46.6  # length of the Slovenian coast
MARATHON_KM = 42.195
EVEREST_M = 8849
FOOTBALL_MATCH_H = 1.5
FILM_H = 2

Line = tuple[str, str]


def pick(variants: list[Line], seed: str) -> Line:
    """The same data always gives the same variant, so the text doesn't change on reload."""
    return variants[zlib.crc32(seed.encode()) % len(variants)]


def _done(options: list[Line], rule: str, seed: str) -> dict:
    white, accent = pick(options, seed)
    return {"white": white, "accent": accent, "rule": rule}


def _s(n: int, one: str, many: str | None = None) -> str:
    return f"{n:,} {one if n == 1 else many or one + 's'}"


def _hm(seconds: float) -> str:
    minutes = round(seconds / 60)
    h, m = divmod(minutes, 60)
    return f"{h} h {m:02d}" if h else f"{m} min"


def _month(m: int) -> str:
    return calendar.month_name[m]


# --------------------------------------------------------------- sport chapters

def cycling(s: dict) -> dict | None:
    if not s.get("count"):
        return None
    km = round((s["distance_m"] or 0) / 1000)
    gain, peak = s["gain_m"] or 0, s["biggest_month"]
    share = peak["value"] / s["distance_m"] if peak and s["distance_m"] and s.get("metric", "distance_m") == "distance_m" else 0
    seed = f"cycling{s['count']}{km}"
    if gain >= 3 * TRIGLAV_M:
        times = floor(gain / TRIGLAV_M)
        return _done([("Up was a theme.", f"That's {times} times up Triglav from sea level."),
                      ("Gravity filed a complaint.", f"You climbed Triglav {times} times over, from sea level."),
                      ("The hills know your name.", f"{times} Triglavs from sea level, with a saddle.")], "climbing", seed)
    if share >= 0.3 and s["active_months"] >= 4:
        month, pct = _month(peak["month"]), floor(share * 100)
        return _done([(f"{month} did the heavy lifting.", f"{pct}% of the year's kilometres in one month."),
                      (f"{month} got carried away.", f"It took {pct}% of the year's kilometres.")], "one big month", seed)
    if km >= 3 * COAST_KM:
        times = floor((s["distance_m"] or 0) / 1000 / COAST_KM)
        return _done([(f"{km:,} km on two wheels.", f"That's the Slovenian coast, {times} times over."),
                      ("The bike got out a lot.", f"{km:,} km, or {times} Slovenian coasts end to end.")], "distance", seed)
    return _time(s, seed, "ride", "in the saddle")


def _time(s: dict, seed: str, one: str, where: str) -> dict:
    exact = (s["duration_s"] or 0) / 3600
    hours = round(exact)
    if exact >= 3:
        matches = floor(exact / FOOTBALL_MATCH_H)
        return _done([(f"{_s(s['count'], one)} in the book.", f"{hours} hours, or {matches} football matches without the referee."),
                      (f"{hours} hours {where}.", f"That's {matches} football matches, with better views.")], "time", seed)
    return _done([("It happened.", f"{_s(s['count'], one)}, all of them yours."),
                  ("On the record.", f"{_s(s['count'], one)}, written down for good.")], "plain", seed)


def running(s: dict) -> dict | None:
    if not s.get("count"):
        return None
    km = (s["distance_m"] or 0) / 1000
    seed = f"running{s['count']}{floor(km)}"
    if km >= 2 * MARATHON_KM:
        n = floor(km / MARATHON_KM)
        return _done([("Your shoes have opinions.", f"{n} marathons' worth of them."),
                      ("One foot, then the other.", f"Repeat for {round(km):,} km, or {n} marathons."),
                      (f"{round(km):,} km on foot, in a hurry.", f"That's {n} marathons, minus the medals.")], "marathons", seed)
    return _time(s, seed, "run", "of running")


def walking(s: dict) -> dict | None:
    if not s.get("count"):
        return None
    km = (s["distance_m"] or 0) / 1000
    seed = f"walking{s['count']}{floor(km)}"
    if km >= COAST_KM:
        n = floor(km / COAST_KM)
        return _done([("The scenic route, on purpose.", f"{round(km):,} km, or the Slovenian coast {_times(n)}."),
                      ("Slow travel, taken seriously.", f"You walked the length of the Slovenian coast {_times(n)}.")], "distance", seed)
    return _time(s, seed, "outing", "on foot")


def _times(n: int) -> str:
    return {1: "once", 2: "twice"}.get(n, f"{n} times")


def skiing(s: dict) -> dict | None:
    if not s.get("count"):
        return None
    down, seed = s["loss_m"] or 0, f"skiing{s['count']}{s['loss_m']}"
    if down >= 2 * EVEREST_M:
        n = floor(down / EVEREST_M)
        return _done([("Down was the plan.", f"{n} Everests of descent, summit to sea."),
                      ("Gravity did its share.", f"You skied down {n} Everests. The lifts did the other part.")], "everests", seed)
    if down >= TRIGLAV_M:
        n = floor(down / TRIGLAV_M)
        return _done([("Down was the plan.", f"Triglav to sea level, {_times(n)}."),
                      ("Gravity did its share.", f"You skied the height of Triglav {_times(n)}.")], "triglavs", seed)
    return _done([("Snow was found.", f"{_s(s['active_days'], 'day')} of it."),
                  ("The skis got out.", f"{_s(s['active_days'], 'day')} on the slopes.")], "days", seed)


def tennis(s: dict) -> dict | None:
    if not s.get("count"):
        return None
    exact, seed = (s["duration_s"] or 0) / 3600, f"tennis{s['count']}"
    hours = round(exact)
    if exact >= 4:
        n = floor(exact / FILM_H)
        return _done([("Net gains.", f"{hours} hours on court, or {n} films with more running."),
                      ("The ball kept coming back.", f"For {hours} hours. That's {n} films, all of them action.")], "time", seed)
    return _time(s, seed, "session", "on court")


def disc_golf(s: dict) -> dict | None:
    if not s.get("count"):
        return None
    hours, seed = round((s["duration_s"] or 0) / 3600), f"disc{s['count']}"
    return _done([("The trees were warned.", f"{_s(s['count'], 'round')} of disc golf in {_s(hours, 'hour')}."),
                  ("A walk, with throwing.", f"{_s(s['count'], 'round')} of disc golf.")] if hours else
                 [("A walk, with throwing.", f"{_s(s['count'], 'round')} of disc golf.")], "rounds", seed)


def strength(s: dict) -> dict | None:
    if not s.get("count"):
        return None
    return _done([("Heavy things were moved.", f"{_s(s['count'], 'gym session')}, and everything was put back."),
                  ("The floor held.", f"{_s(s['count'], 'gym session')} of picking things up.")], "sessions", f"gym{s['count']}")


def sport(group: str, s: dict) -> dict | None:
    own = {"cycling": cycling, "running": running, "walking": walking, "skiing": skiing, "tennis": tennis,
           "disc_golf": disc_golf, "strength": strength}.get(group)
    if own:
        return own(s)
    if not s.get("count"):
        return None
    return _done([(f"{title_of(group)}, {_times(s['count'])}.", f"{_hm(s['duration_s'] or 0)} well spent."),
                  (f"{title_of(group)} made the cut.", f"{_s(s['count'], 'session')}, {_hm(s['duration_s'] or 0)}.")], "generic", group)


# ----------------------------------------------------------------- whole year

def opening(t: dict, year: int) -> dict | None:
    if not t["count"]:
        return None
    return _done([(f"This was your {year}.", f"{_s(t['count'], 'activity', 'activities')}, start to finish."),
                  (f"{year}, best enjoyed sitting down.", "You've moved enough."),
                  ("Previously, on your year.", f"{_s(t['count'], 'episode')}, no filler.")], "opening", f"open{t['count']}")


def totals(t: dict) -> dict | None:
    exact = (t["duration_s"] or 0) / 3600
    hours = round(exact)
    if not t["count"]:
        return None
    if exact >= 72:
        days = floor(exact / 24)
        return _done([("You kept moving.", f"{hours} hours, or {days} days and nights in a row."),
                      ("Sitting still was optional.", f"{hours} hours of motion. That's {days} full days.")], "days", f"tot{hours}")
    return _done([("It adds up.", f"{_s(t['count'], 'activity', 'activities')} on {_s(t['active_days'], 'day')}.")], "plain", "t")


def overview(t: dict, top: dict | None) -> dict | None:
    if not t["count"] or not top:
        return None
    share = floor(100 * (top["duration_s"] or 0) / t["duration_s"]) if t["duration_s"] else 0
    return _done([(f"{_s(t['active_days'], 'active day')}.", f"{top['title']} took {share}% of the time.")], "overview", "o")


def also(rows: list[dict]) -> dict | None:
    if not rows:
        return None
    n = len(rows)
    return _done([("There was more.", f"{_s(n, 'other sport')} made a guest appearance."),
                  ("And now, the supporting cast.", f"{_s(n, 'sport')} in smaller roles.")], "also", f"also{n}")


def records(r: dict) -> dict | None:
    if not r["longest_day"]:
        return None
    long, streak = r["longest_day"]["value"], r["longest_streak"]["days"]
    options = [("Some days got out of hand.", f"The longest had {_hm(long)} of movement."),
               ("The highlights reel.", f"Your longest day: {_hm(long)} on the move.")]
    if streak >= 4:
        options.append((f"{streak} days without a break.", f"And one day with {_hm(long)} of movement."))
    return _done(options, "records", f"rec{long}{streak}")


def routes(n: int) -> dict | None:
    if not n:
        return None
    return _done([("Every line is somewhere you went.", f"{_s(n, 'route')}, in order of appearance."),
                  ("Proof you left the house.", f"{_s(n, 'route')} of it.")], "routes", f"r{n}")


def body(b: dict | None) -> dict | None:
    if not b:
        return None
    by = {m["id"]: m for m in b["metrics"]}
    if "sleep" in by:
        mean = _hm(by["sleep"]["mean"] * 3600)
        return _done([("Your body kept notes.", f"It slept {mean} a night on average."),
                      ("The night shift was busy.", f"{mean} of sleep on an average night.")], "sleep", mean)
    if "rhr" in by:
        return _done([("Your heart kept count.", f"{round(by['rhr']['mean'])} beats a minute at rest, on average.")], "rhr", "h")
    first = b["metrics"][0]
    return _done([("Your body kept notes.", f"{first['label']} on {_s(first['days'], 'day')}.")], "other", "b")


REGION = {"quads": "Legs", "hamstrings": "Legs", "glutes": "Legs", "calves": "Legs", "chest": "Chest and arms", "triceps": "Chest and arms",
          "shoulders": "Shoulders", "traps": "Back", "back": "Back", "biceps": "Back and arms", "lower_back": "Back", "abs": "The core",
          "obliques": "The core", "forearms": "Grip"}


def muscles(m: dict | None) -> dict | None:
    if not m:
        return None
    top, n = next(iter(m["by_muscle"].items()))
    return _done([(f"{REGION[top]} did the talking.", f"{_s(n, 'hard set')} for {top.replace('_', ' ')}."),
                  (f"{REGION[top]} got the memo.", f"{_s(n, 'hard set')} landed on {top.replace('_', ' ')}.")], "muscles", f"{top}{n}")


def months(rows: list[dict]) -> dict | None:
    best = max(rows, key=lambda r: r["duration_s"] or 0)
    if not best["duration_s"]:
        return None
    name, hours = _month(best["month"]), _hm(best["duration_s"])
    return _done([(f"{name} had the most to say.", f"{hours} on the move."),
                  (f"{name} went all in.", f"{hours}, more than any other month.")], "months", name)


PERSONA_LINES = {
    "goat": "If there is a flat way, you haven't noticed it.", "weekend": "Monday to Friday is just the approach.",
    "early": "The sun has filed a noise complaint.", "late": "Your day starts when the office ends.",
    "specialist": "Why try everything when you've found the thing?", "hauler": "Short sessions are for warming up.",
    "metronome": "Week after week, set your watch by it.", "free": "The plan is that there is no plan.",
}


def persona(p: dict | None) -> dict | None:
    return {"white": f"You are {p['name']}.", "accent": PERSONA_LINES[p["id"]], "rule": p["id"]} if p else None


def replay(t: dict) -> dict | None:
    return _done([("Watch it build.", "One day at a time, from the very first one.")], "replay", "r") if t["count"] else None


def closing(t: dict, year: int) -> dict | None:
    if not t["count"]:
        return None
    return _done([(f"That's {year}, all wrapped.", f"{_s(t['active_days'], 'active day')} and one you."),
                  ("Roll the credits.", f"Starring you, in {_s(t['count'], 'activity', 'activities')}.")], "closing", f"c{t['count']}")

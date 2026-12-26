from datetime import date, datetime, timedelta

import pytest

from backend import headlines, stats


def raw(i, start, key="road_biking", hours=1.0, km=None, gain=None, gps=True, name="Ride", **more):
    return {"activityId": i, "activityName": name, "startTimeLocal": start, "activityType": {"typeKey": key},
            "duration": hours * 3600, "elapsedDuration": hours * 3600, "distance": None if km is None else km * 1000,
            "elevationGain": gain, "hasPolyline": gps, **more}


def load(*rows, parents=None):
    return stats.load(list(rows), 2026, parents)


# totals, missing values ----------------------------------------------------------

def test_totals_add_up_and_missing_is_not_zero():
    acts = load(raw(1, "2026-03-01 10:00:00", km=30, gain=200), raw(2, "2026-03-01 18:00:00", km=12.5),
                raw(3, "2026-03-02 10:00:00", "tennis_v2", 1.5, gps=False))
    t = stats.totals(acts)
    assert (t["count"], t["active_days"], t["duration_s"], t["distance_m"], t["gain_m"]) == (3, 2, 3.5 * 3600, 42500, 200)
    assert stats.totals([a for a in acts if a.group == "tennis"])["distance_m"] is None


def test_moving_time_is_used_when_garmin_has_it():
    a, = load(raw(1, "2026-03-01 10:00:00", hours=2, movingDuration=5400))
    assert a.duration_s == 5400 and a.elapsed_s == 7200


def test_other_years_and_broken_rows_are_left_out():
    assert load(raw(1, "2025-12-31 23:00:00"), raw(2, "2027-01-01 00:00:00"), raw(3, ""), {"activityId": 4}) == []


def test_empty_year():
    assert stats.totals([])["duration_s"] is None
    assert stats.longest_streak([]) is None
    assert stats.chapters([]) == {"chapters": [], "also_did": []}
    assert headlines.cycling(stats.sport([], "cycling")) is None
    assert stats.records([])["longest_day"] is None


# duplicates ----------------------------------------------------------------------

def test_watch_and_bike_computer_count_once_and_gps_wins():
    acts = load(raw(1, "2026-05-01 10:00:00", "cycling", 2, km=50, gps=False), raw(2, "2026-05-01 10:01:30", hours=2, km=49.8))
    assert [a.id for a in acts] == [2]


def test_back_to_back_or_different_sports_are_not_duplicates():
    acts = load(raw(1, "2026-05-01 10:00:00", km=20), raw(2, "2026-05-01 11:00:00", km=20),
                raw(3, "2026-05-01 10:10:00", "walking", km=2))
    assert len(acts) == 3


# midnight, streaks, weeks ------------------------------------------------------------

def test_activity_across_midnight_belongs_to_its_start_day():
    acts = load(raw(1, "2026-06-30 23:30:00", hours=2, km=40))
    assert acts[0].day.isoformat() == "2026-06-30" and acts[0].end.day == 1
    assert stats.by_month(acts, "distance_m")[5] == 40000 and stats.by_month(acts, "distance_m")[6] == 0
    assert stats.longest_streak(acts)["days"] == 1


def test_streak_crosses_months_and_ignores_doubles():
    days = ["2026-01-15", "2026-01-30", "2026-01-31", "2026-01-31", "2026-02-01", "2026-02-10", "2026-02-11"]
    acts = load(*[raw(i, f"{d} {8 + i:02d}:00:00", hours=0.5) for i, d in enumerate(days)])
    assert stats.longest_streak(acts) == {"days": 3, "from": "2026-01-30", "to": "2026-02-01"}


def test_weeks_start_on_monday():
    # 5 April 2026 is a Sunday, 6 April a Monday
    acts = load(raw(1, "2026-04-05 10:00:00", km=50), raw(2, "2026-04-06 10:00:00", km=30), raw(3, "2026-04-12 10:00:00", km=30))
    assert stats.biggest_week(acts, "distance_m") == {"monday": "2026-04-06", "value": 60000}


def test_first_week_can_begin_in_the_old_year():
    assert stats.biggest_week(load(raw(1, "2026-01-01 10:00:00", km=5)), "distance_m")["monday"] == "2025-12-29"


# chapters --------------------------------------------------------------------------

def many(n, key, first_id, hours=1.0, **kw):
    t0 = datetime(2026, 1, 15, 9) + timedelta(days=first_id)  # each batch gets its own days
    return [raw(first_id + i, str(t0 + timedelta(days=i)), key, hours, **kw) for i in range(n)]


def test_five_sessions_make_a_chapter_and_four_do_not():
    r = stats.chapters(load(*many(5, "tennis_v2", 1), *many(4, "disc_golf", 100)))
    assert [c["id"] for c in r["chapters"]] == ["tennis"]
    assert [(c["title"], c["count"]) for c in r["also_did"]] == [("Disc golf", 4)]


def test_ride_types_share_a_chapter_and_so_do_walks_and_hikes():
    r = stats.chapters(load(*many(2, "road_biking", 1), *many(2, "gravel_cycling", 10), *many(1, "indoor_cycling", 20),
                            *many(3, "walking", 30, 0.5), *many(2, "hiking", 40, 0.5)))
    assert {c["id"]: c["count"] for c in r["chapters"]} == {"cycling": 5, "walking": 5} and r["also_did"] == []


def test_unknown_type_uses_garmins_parent_or_becomes_its_own_sport():
    assert stats.group_of("moon_biking", {"moon_biking": "cycling"}) == "cycling"
    assert stats.group_of("stand_up_paddleboarding_v2") == "stand_up_paddleboarding_v2"
    assert stats.title_of("curling") == "Curling"


def test_longest_time_comes_first():
    r = stats.chapters(load(*many(9, "tennis_v2", 1, 1), *many(5, "resort_skiing", 50, 5)))
    assert [c["id"] for c in r["chapters"]] == ["skiing", "tennis"]


# sports ------------------------------------------------------------------------------

def test_cycling_numbers():
    s = stats.sport(load(raw(1, "2026-01-20 10:00:00", "indoor_cycling", 1, km=30, gps=False),
                           raw(2, "2026-07-04 08:00:00", hours=4, km=100, gain=1432, name="Island trip"),
                           raw(3, "2026-07-04 18:00:00", hours=1, km=20, gain=1432),
                           raw(4, "2026-08-01 08:00:00", "gravel_cycling", 5, km=120, gain=500), raw(5, "2026-08-02 08:00:00", "tennis")),
                    "cycling", "island")
    assert s["count"] == 4 and s["distance_m"] == 270000
    assert [(p["date"], p["total"]) for p in s["cumulative"]] == [("2026-01-20", 30000), ("2026-07-04", 150000), ("2026-08-01", 270000)]
    assert [(k["name"], k["distance_m"]) for k in s["kinds"]] == [("Road", 120000), ("Gravel", 120000), ("Indoor", 30000)]
    assert s["speed_kmh"] == pytest.approx(24)  # 240 km in 10 h, trainer left out
    assert s["triglavs"] == pytest.approx(3364 / 2864)
    assert s["highlight"]["id"] == 2 and s["highlight"]["chosen"] is True
    assert s["longest"]["id"] == 4 and s["most_climbing"]["gain_m"] == 1432


def test_highlight_falls_back_to_the_longest_ride():
    s = stats.sport(load(raw(1, "2026-01-20 10:00:00", km=30), raw(2, "2026-02-20 10:00:00", km=60)), "cycling", "nowhere")
    assert s["highlight"]["id"] == 2 and s["highlight"]["chosen"] is False


def test_rides_without_distance_or_gps():
    s = stats.sport(load(*many(5, "indoor_cycling", 1, gps=False)), "cycling")
    assert s["distance_m"] is None and s["metric"] == "duration_s" and s["triglavs"] is None and s["speed_kmh"] is None
    assert headlines.cycling(s)["rule"] == "time"


def test_skiing_reports_descent_and_leaves_lifts_out_of_climbing_records():
    ski = raw(1, "2026-02-01 09:00:00", "resort_skiing", 6, km=40, gain=6000, elevationLoss=6100, maxSpeed=20,
              splitSummaries=[{"splitType": "SKI_RUN_SPLIT", "noOfSplits": 14, "duration": 5000, "distance": 21000},
                              {"splitType": "SKI_LIFT_SPLIT", "noOfSplits": 14, "duration": 9000}])
    acts = load(ski, raw(2, "2026-03-01 09:00:00", km=30, gain=400))
    s = stats.sport(acts, "skiing")
    assert s["loss_m"] == 6100 and s["top_speed_kmh"] == 72 and s["ski"] == {"runs": 14, "descent_per_day_m": 6100, "lifts_left_out": True}
    assert s["duration_s"] == 5000 and s["distance_m"] == 21000 and s["gain_m"] is None and s["metric"] == "loss_m"
    assert stats.records(acts)["most_climbing"]["id"] == 2
    t = stats.totals(acts)  # lifts don't add distance or climbing to the year
    assert t["distance_m"] == 30000 and t["gain_m"] == 400 and t["duration_s"] == 8600


def test_ski_day_without_splits_says_so():
    s = stats.sport(load(raw(1, "2026-02-01 09:00:00", "resort_skiing", 6, km=40, elevationLoss=6100)), "skiing")
    assert s["duration_s"] == 6 * 3600 and s["ski"] == {"runs": None, "descent_per_day_m": 6100, "lifts_left_out": False}


def test_tennis_counts_time_not_distance():
    s = stats.sport(load(*many(5, "tennis_v2", 1, 1.5, gps=False)), "tennis")
    assert s["metric"] == "duration_s" and s["metric_total"] == 5 * 5400 and s["average_s"] == 5400
    assert s["distance_m"] is None and s["pace_s_km"] is None and s["hours"][9] == 5 and sum(s["weekdays"]) == 5

def test_records():
    r = stats.records(load(raw(1, "2026-03-01 08:00:00", hours=3, km=80), raw(2, "2026-03-01 17:00:00", "running", 1, km=10),
                           raw(3, "2026-04-10 17:00:00", "trail_running", 2, km=15)))
    assert r["longest_ride"]["id"] == 1 and r["longest_run"]["id"] == 3 and r["most_climbing"] is None
    assert r["longest_day"] == {"date": "2026-03-01", "value": 4 * 3600}
    assert r["biggest_month"] == {"month": 3, "value": 4 * 3600}


# body --------------------------------------------------------------------------------

def test_weekly_trend_needs_three_days_for_best_and_worst():
    v = {f"2026-01-{d:02d}": 60.0 for d in range(5, 12)} | {f"2026-01-{d:02d}": 50.0 for d in range(12, 15)} | {"2026-01-19": 10.0, "2026-01-20": None}
    t = stats.weekly_trend(v, higher_is_better=True)
    assert t["best"]["monday"] == "2026-01-05" and t["worst"]["monday"] == "2026-01-12" and t["days"] == 11
    assert stats.weekly_trend(v, higher_is_better=False)["best"]["monday"] == "2026-01-12"


def test_no_hrv_or_sleep_gives_nothing():
    assert stats.weekly_trend({}, True) is None and stats.weekly_trend({"2026-01-01": None}, True) is None


# headlines -----------------------------------------------------------------------------

def base(**kw):
    return {"count": 20, "distance_m": 100_000.0, "duration_s": 36_000.0, "gain_m": None, "biggest_month": None, "active_months": 5, **kw}


@pytest.mark.parametrize("change, rule, expected", [
    ({"gain_m": 2864 * 8 + 2000}, "climbing", "8"),
    ({"biggest_month": {"month": 7, "value": 41_900.0}}, "one big month", "41%"),
    ({"distance_m": 273_000.0}, "distance", "5 "),  # 5.86 coasts, rounded down
    ({"distance_m": None}, "time", "10 hours"),
    ({"distance_m": None, "duration_s": 3600.0, "count": 1}, "plain", "1 ride,"),
])
def test_headline_rules(change, rule, expected):
    s = base(**change)
    h = headlines.cycling(s)
    assert h["rule"] == rule
    assert expected in h["white"] + " " + h["accent"]


def test_all_variants_have_two_sentences_and_stay_the_same():
    for n in range(5, 60):
        s = base(count=n, gain_m=30_000.0)
        h = headlines.cycling(s)
        assert h == headlines.cycling(s) and h["white"].endswith(".") and h["accent"].endswith(".") and "None" not in str(h)

# what the real API sends -------------------------------------------------------------

def test_gps_is_recognised_by_the_start_position():
    real = {k: v for k, v in raw(1, "2026-08-15 04:22:29", km=182.8).items() if k != "hasPolyline"}
    assert load({**real, "startLatitude": 46.05})[0].has_gps is True and load(real)[0].has_gps is False


def test_moving_time_and_distance_are_ignored_on_a_tennis_court():
    a, = load(raw(1, "2026-10-08 19:02:51", "tennis_v2", 1, km=0.5, movingDuration=300))
    assert a.duration_s == 3600 and a.distance_m is None
    g, = load(raw(1, "2026-10-27 15:48:35", "disc_golf", 1.4, km=3.4, movingDuration=1800))
    assert g.duration_s == 1.4 * 3600 and g.distance_m == 3400 and stats.brief(g)["speed_kmh"] is None


def test_resting_heart_rate_needs_a_worn_watch():
    ride_only = {"heartRate": {"restingValue": 104}, "stress": {"avgLevel": -1}}
    worn = {"heartRate": {"restingValue": 47}, "movement": {"steps": {"value": 8000}}}
    b = stats.body({"daily": {"2026-08-15": ride_only, "2026-10-01": worn}})
    rhr = next(m for m in b["metrics"] if m["id"] == "rhr")
    assert rhr["mean"] == 47 and rhr["days"] == 1 and b["since"] == "2026-10-01"


def test_data_that_starts_in_may():
    acts = load(raw(1, "2026-05-09 15:00:00", km=44), raw(2, "2026-06-01 10:00:00", km=20))
    since, as_of = stats.first_day(acts, 2026), date(2026, 7, 15)
    assert since == date(2026, 5, 9) and stats.weekly(acts, as_of, since=since)[0]["monday"] == "2026-05-04"
    assert [m["month"] for m in stats.months(acts, as_of, since) if m["started"]] == [5, 6, 7]
    assert stats.first_day(load(raw(1, "2026-01-14 15:00:00")), 2026) == date(2026, 1, 1) and stats.first_day([], 2026) == date(2026, 1, 1)


def test_highlight_by_date_with_an_own_title():
    acts = load(raw(1, "2026-08-15 04:22:29", km=182.8, name="Road Cycling"), raw(2, "2026-08-17 10:00:00", km=300, name="Island"))
    star, chosen = stats.pick_highlight(acts, "Island trip @ 2026-08-15")
    assert (star.id, star.name, chosen) == (1, "Island trip", True)
    assert stats.pick_highlight(acts, "2026-08-15")[0].name == "Road Cycling"
    assert [a.name for a in stats.with_title(acts, "Island trip @ 2026-08-15")] == ["Island trip", "Island"]
    assert stats.with_title(acts, "") == acts
    assert stats.pick_highlight(acts, "Trip @ 2026-01-01")[0].id == 2  # nothing that day: the longest


# the whole year ------------------------------------------------------------------------

AS_OF = date(2026, 3, 20)


def test_replay_ends_on_the_same_totals_as_the_year():
    acts = load(*many(5, "road_biking", 1, km=20, gain=100), raw(90, "2026-03-20 23:30:00", "resort_skiing", 2, km=9), raw(91, "2026-01-16 18:00:00", "tennis_v2"))
    r, t = stats.replay(acts, AS_OF), stats.totals(acts)
    assert len(r["count"]) == 31 + 28 + 20 and r["count"][0] == 0
    assert (r["count"][-1], r["active_days"][-1], r["distance_m"][-1], r["duration_s"][-1]) == (7, 6, t["distance_m"], t["duration_s"])
    assert all(b >= a for a, b in zip(r["duration_s"], r["duration_s"][1:]))


def test_weekly_has_every_week_and_months_know_what_has_not_started():
    acts = load(raw(1, "2026-01-14 10:00:00", hours=2))
    w = stats.weekly(acts, AS_OF)
    assert w[0]["monday"] == "2025-12-29" and w[-1]["monday"] == "2026-03-16" and sum(x["value"] for x in w) == 7200 and len(w) == 12
    m = stats.months(acts, AS_OF)
    assert [x["started"] for x in m] == [True] * 3 + [False] * 9 and m[0]["top"] == "cycling" and m[1]["count"] == 0 and m[1]["top"] is None


def test_calendar_names_the_sport_with_most_time():
    c = stats.calendar_days(load(raw(1, "2026-03-01 08:00:00", "walking", 0.5), raw(2, "2026-03-01 17:00:00", "tennis_v2", 1.5)))
    assert c == {"2026-03-01": {"minutes": 120, "group": "tennis"}}


def test_persona_needs_a_cleared_bar_and_explains_itself():
    t0 = datetime(2026, 1, 3, 10)  # a Saturday
    weekends = load(*[raw(i, str(t0 + timedelta(days=7 * i)), ("road_biking", "tennis_v2")[i % 2], 2, km=30) for i in range(11)])
    p = stats.persona(weekends, AS_OF)
    assert p["id"] == "weekend" and p["rules"][0]["value"] == 1 and p["rules"][0]["needed"] == 0.55
    assert stats.persona(weekends[:5], AS_OF) is None
    mixed = [raw(i, str(datetime(2026, 1, 5, 12) + timedelta(days=9 * i)), ("road_biking", "tennis_v2", "walking")[i % 3], 1) for i in range(12)]
    assert stats.persona(load(*mixed), date(2026, 6, 1))["name"] == stats.FREE_SPIRIT


def test_every_persona_has_a_line():
    assert set(headlines.PERSONA_LINES) == set(stats.PERSONAS) | {"free"}
    assert set(headlines.REGION) >= {m for ms in stats.MUSCLES.values() for m in ms}


def test_muscles_count_sets_and_skip_what_is_unknown():
    sets = [{"category": "SQUAT", "subCategory": "GOBLET_SQUAT", "sets": 3, "reps": 24, "volume": 480000, "maxWeight": 20000},
            {"category": "CALF_RAISE", "sets": 2, "reps": 30}, {"category": "UNKNOWN", "sets": 9},
            {"category": "BANDED_EXERCISES", "subCategory": "GLUTE_BRIDGE", "sets": 1, "reps": 6}, {"category": None}]
    m = stats.muscles(load(raw(1, "2026-02-01 09:00:00", "strength_training", gps=False, summarizedExerciseSets=sets),
                           raw(2, "2026-02-03 09:00:00", "strength_training", gps=False)))
    assert m["sessions"] == 1 and m["sets"] == 6 and m["volume_kg"] == 480 and m["by_muscle"] == {"glutes": 4, "quads": 3, "calves": 2, "hamstrings": 1}
    assert m["exercises"][0] == {"name": "Goblet squat", "sets": 3, "reps": 24, "max_kg": 20}
    assert stats.muscles(load(raw(2, "2026-02-03 09:00:00", "strength_training"))) is None and headlines.muscles(None) is None


def test_body_reads_what_exists_and_ignores_no_reading():
    days = {"sleep": {"2026-01-05": {"sleepTimeSeconds": 27000, "sleepScores": {"overall": {"value": 80}}}, "2026-01-06": {"sleepTimeSeconds": 0}},
            "daily": {"2026-01-05": {"stress": {"avgLevel": -1}, "heartRate": {"restingValue": 48}, "movement": {"steps": {"value": 9000}}}},
            "weight": {"2026-01-05": {"latestWeight": {"weight": 75500}}, "2026-01-06": {"latestWeight": {"weight": 75.5}}}}
    b = stats.body(days)
    assert {m["id"]: m["mean"] for m in b["metrics"]} == {"sleep": 7.5, "rhr": 48, "steps": 9000, "weight": 75.5} and b["sleep_score"] == 80
    assert stats.body({}) is None and headlines.body(None) is None


@pytest.mark.parametrize("group, s, words", [
    ("running", {"distance_m": 42195.0 * 4 + 40000}, "4 marathons"), ("walking", {"distance_m": 46600.0 * 2.9}, "twice"),
    ("skiing", {"loss_m": 8849.0 * 3.9}, "3 Everests"), ("skiing", {"loss_m": 2864.0 * 1.5}, "once"), ("tennis", {"duration_s": 25.5 * 3600}, "12 films"),
])
def test_comparisons_are_rounded_down(group, s, words):
    full = {"count": 9, "active_days": 9, "distance_m": None, "duration_s": 3600.0, "loss_m": None, "gain_m": None, "biggest_month": None, "active_months": 3, **s}
    h = headlines.sport(group, full)
    assert words in h["white"] + " " + h["accent"]


def test_unheard_of_sport_still_gets_a_sentence():
    h = headlines.sport("curling_v2", {"count": 6, "duration_s": 7200})
    assert "Curling" in h["white"] and "2 h 00" in h["accent"]


# fastest times ----------------------------------------------------------------------------

def test_fastest_times_come_from_any_run_and_name_it():
    acts = load(raw(1, "2026-10-06 16:00:00", "running", km=7.5, fastestSplit_1000=272.4, fastestSplit_5000=1573.0),
                raw(2, "2026-10-10 16:00:00", "trail_running", km=7.5, fastestSplit_1000=277.0, fastestSplit_5000=1530.0, fastestSplit_10000=None),
                raw(3, "2026-10-11 16:00:00", km=80, fastestSplit_1000=60.0, fastestSplit_40000=4800.0))
    f = stats.fastest(acts, "running")
    assert [(x["metres"], x["seconds"], x["activity"]["id"]) for x in f] == [(1000, 272.4, 1), (5000, 1530, 2)] and f[1]["pace_s_km"] == 306
    assert stats.records(acts)["fastest_runs"] == f and stats.sport(acts, "cycling")["fastest"][0]["seconds"] == 4800
    assert stats.fastest(acts, "tennis") == [] and stats.sport([], "running")["fastest"] == []


# Slovenian --------------------------------------------------------------------------------

@pytest.mark.parametrize("n, expected", [(1, "dan"), (2, "dneva"), (3, "dnevi"), (4, "dnevi"), (5, "dni"), (11, "dni"), (12, "dni"),
                                         (100, "dni"), (101, "dan"), (102, "dneva"), (103, "dnevi"), (111, "dni")])
def test_slovenian_plurals(n, expected):
    assert headlines.form(n, *headlines.DNI) == expected


def every_headline(lang):
    """Each headline function over a wide range of data."""
    full = {"count": 9, "active_days": 9, "distance_m": None, "duration_s": 3600.0, "loss_m": None, "gain_m": None, "biggest_month": None, "active_months": 5}
    for n in (1, 2, 3, 5, 12, 101, 102):
        t = {"count": n, "active_days": n, "duration_s": n * 40000.0}
        month = {"month": n % 12 + 1, "value": 60_000.0}
        for group, more in [("cycling", {"gain_m": 9000.0 * n}), ("cycling", {"distance_m": 150_000.0, "biggest_month": month}), ("cycling", {"distance_m": 150_000.0 * n}),
                            ("cycling", {"duration_s": 9000.0 * n}), ("cycling", {}), ("running", {"distance_m": 85_000.0 * n}), ("running", {"duration_s": 20000.0}),
                            ("walking", {"distance_m": 47_000.0 * n}), ("skiing", {"loss_m": 18_000.0 * n}), ("skiing", {"loss_m": 2_900.0 * min(n, 6)}), ("skiing", {}),
                            ("tennis", {"duration_s": 15_000.0 * n}), ("tennis", {}), ("disc_golf", {"duration_s": 9000.0 * n}), ("disc_golf", {"duration_s": 60.0}),
                            ("strength", {}), ("curling", {})]:
            yield headlines.sport(group, {**full, "count": n, "active_days": n, **more}, lang)
        yield from (headlines.opening(t, 2026, lang), headlines.totals(t, lang), headlines.totals({**t, "duration_s": 60.0}, lang), headlines.closing(t, 2026, lang),
                    headlines.overview(t, {"id": "cycling", "title": "Cycling", "duration_s": 100.0}, lang), headlines.also([{}] * n, lang), headlines.routes(n, lang), headlines.replay(t, lang),
                    headlines.records({"longest_day": {"value": 5000.0 * n}, "longest_streak": {"days": n}}, lang),
                    headlines.months([{"month": n % 12 + 1, "duration_s": 5000.0}], lang))
        for m in headlines.REGION:
            yield headlines.muscles({"by_muscle": {m: n}}, lang)
        for key in ("sleep", "rhr", "stress"):
            yield headlines.body({"metrics": [{"id": key, "label": "Stress", "mean": 7.3 if key == "sleep" else 47, "days": n}]}, lang)
    for p in headlines.PERSONA_LINES:
        yield headlines.persona({"id": p, "name": "the X"}, lang)


def test_both_languages_always_have_the_same_rules_and_whole_sentences():
    english, slovene = list(every_headline("en")), list(every_headline("sl"))
    assert [h["rule"] for h in english] == [h["rule"] for h in slovene]
    for h in slovene:
        text = f"{h['white']} {h['accent']}"
        assert h["white"][-1] in ".!?" and h["accent"][-1] in ".!?" and "None" not in text
        assert not any(w in text.split() for w in ("the", "of", "and", "hours", "days", "with", "you")), text


def test_slovenian_never_guesses_a_gender():
    import re
    guess = re.compile(r"\bsi (\w+(al|el|il|la|šel|šla))\b|\b(prehodil|pretekel|prekolesaril|dosegel|plezal)", re.I)
    assert not [h for h in every_headline("sl") if guess.search(h["white"] + " " + h["accent"])]

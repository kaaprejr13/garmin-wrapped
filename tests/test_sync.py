import io
import struct
import zipfile
from datetime import date

import pytest

from backend import config, fit
from backend.garmin import GarminError, KeyRejected, NotAvailable, RateLimited, ServerTrouble, retry_after
from backend.store import Store
from backend.sync import Syncer

TODAY = date(2026, 3, 10)


def make_fit(points):
    d = b"\x40\x00\x00" + struct.pack("<H", 20) + bytes([5, 0, 4, 0x85, 1, 4, 0x85, 2, 2, 0x84, 5, 4, 0x86, 253, 4, 0x86])
    for i, (lat, lon, height) in enumerate(points):
        d += b"\x00" + struct.pack("<iiHII", round(lat * 2**31 / 180), round(lon * 2**31 / 180), (height + 500) * 5, i * 1000, 1000 + i)
    d += b"\x00" + struct.pack("<iiHII", 0x7FFFFFFF, 0x7FFFFFFF, 0xFFFF, 0xFFFFFFFF, 2000)  # no signal
    return bytes([14, 0x20]) + struct.pack("<HI", 2100, len(d)) + b".FIT\0\0" + d + b"\0\0"


def zipped(data, name="1.fit"):
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w") as z:
        z.writestr(name, data)
    return b.getvalue()


class FakeGarmin:
    def __init__(self, n=120):
        self.acts = [{"activityId": i, "startTimeLocal": f"2026-01-{i % 28 + 1:02d} 10:00:00", **({"startLatitude": 45.0} if i <= 3 else {})} for i in range(1, n + 1)]
        self.calls, self.fail = [], {}

    def connect(self):
        self._maybe("connect")

    def _maybe(self, path):
        self.calls.append(path)
        for part, errors in self.fail.items():
            if part in path and errors:
                raise errors.pop(0)

    def get(self, path, params=None):
        self._maybe(path)
        if "search" in path:
            return self.acts[params["start"]:params["start"] + 50]  # smaller pages than asked for
        if "activityTypes" in path:
            return [{"key": "road_biking", "parent": "cycling"}]
        if "dailysummaries" in path:
            return {"data": [{"calendarDate": "2026-01-01"}]}
        if "sleep" in path:
            return [{"calendarDate": params["startDate"], "sleepTimeSeconds": 1}]
        return None  # HRV, VO2 max and weight: no data

    def download(self, i):
        self._maybe(f"download/{i}")
        if i == 2:
            return zipped(make_fit([(45.0, 14.5, 10)])[:33])  # cut off inside a definition
        return zipped(make_fit([(45.0, 14.5, 10), (45.01, 14.5, 60)])) if i != 3 else zipped(b"<gpx/>", "3.gpx")


@pytest.fixture
def setup(tmp_path):
    store = Store(tmp_path / "t.db")
    syncer = Syncer(store, tmp_path / "fit", 2026)
    waits = []
    syncer._wait = waits.append
    return store, syncer, waits


def test_full_sync_with_small_pages_and_no_hrv(setup):
    store, syncer, _ = setup
    syncer.run(FakeGarmin(), TODAY)
    s = syncer.status()
    assert store.count() == 120 and s["done"] == s["total"] and s["warnings"] == []
    assert store.days("hrv") == {} and store.get_mark("last_sync")
    assert store.track(1)[0][:3] == [45.0, 14.5, 10.0] and len(store.track(1)) == 2 and store.track(2) is None and store.track(3) is None


def test_second_sync_only_repeats_recent_days_and_notices_changes(setup):
    store, syncer, _ = setup
    api = FakeGarmin()
    syncer.run(api, TODAY)
    api.calls.clear()
    api.acts = [{**a, "activityName": "renamed"} for a in api.acts[1:]]
    syncer.run(api, TODAY)
    assert not [c for c in api.calls if "download" in c]
    assert sum("dailySleepSummaries" in c for c in api.calls) == 1 and sum("/hrv/" in c for c in api.calls) == 1
    assert store.count() == 119 and store.activities()[0]["activityName"] == "renamed" and store.track(1) is None


def test_rate_limit_waits_as_told_then_continues(setup):
    store, syncer, waits = setup
    api = FakeGarmin()
    api.fail = {"dailysummaries": [RateLimited(30), RateLimited(None)]}
    syncer.run(api, TODAY)
    assert waits == [31, 120] and store.days("daily")


def test_stopping_half_way_resumes_without_repeating(setup):
    store, syncer, _ = setup
    api = FakeGarmin()
    api.fail = {"download/2": [KeyRejected("expired")]}
    with pytest.raises(KeyRejected):
        syncer.run(api, TODAY)
    assert store.count() == 120 and store.track(1)
    api.calls.clear()
    syncer.run(api, TODAY)
    assert [c for c in api.calls if "download" in c] == ["download/2", "download/3"]


def test_one_broken_category_does_not_stop_the_rest(setup):
    store, syncer, _ = setup
    api = FakeGarmin()
    api.fail = {"/weight/": [ServerTrouble("HTTP 500")] * 3, "/hrv/": [NotAvailable("HTTP 403")]}
    syncer.run(api, TODAY)
    assert len(syncer.status()["warnings"]) == 2 and store.track(1)


def test_failed_activity_list_is_an_error_and_deletes_nothing(setup):
    store, syncer, _ = setup
    api = FakeGarmin()
    syncer.run(api, TODAY)
    api.fail = {"search": [ServerTrouble("x")] * 3}
    with pytest.raises(GarminError):
        syncer.run(api, TODAY)
    assert store.count() == 120


def test_background_run_reports_a_refused_key(setup):
    _, syncer, _ = setup
    api = FakeGarmin()
    api.fail = {"connect": [KeyRejected("Garmin refused this key.")]}
    assert syncer.start(api)
    syncer.join(10)
    assert syncer.status()["state"] == "error" and syncer.status()["key_rejected"]


def test_damaged_download_is_tried_again_next_time(setup, monkeypatch):
    store, syncer, waits = setup
    api = FakeGarmin()
    good = api.download
    monkeypatch.setattr(api, "download", lambda i: good(i)[:60] if i == 1 else good(i))
    syncer.run(api, TODAY)
    assert store.track(1) is None and len(syncer.status()["warnings"]) == 1 and waits == [2, 4]
    monkeypatch.setattr(api, "download", good)
    syncer.run(api, TODAY)
    assert store.track(1)


def test_long_track_is_thinned_but_keeps_both_ends():
    pts = fit.track(make_fit([(45 + i / 10000, 14.5, 100) for i in range(4000)]))
    assert len(pts) == fit.MAX_POINTS and pts[0][0] == 45.0 and pts[-1][0] == pytest.approx(45.3999)


def test_damaged_file_raises():
    with pytest.raises((ValueError, IndexError, struct.error)):
        fit.track(b"not a fit file at all")


def test_retry_after():
    assert retry_after("60") == 60 and retry_after(None) is None and retry_after("soon") is None
    assert retry_after("Wed, 21 Oct 2015 07:28:00 GMT") == 0


def test_key_is_saved_beside_other_lines_and_bad_ones_are_refused(tmp_path):
    env = tmp_path / ".env"
    env.write_text("OTHER=1\nGARMIN_PERSONAL_API_KEY=old\n", encoding="utf-8")
    config.write_key("  new-key-12345 ", env)
    assert config.read_key(env) == "new-key-12345" and "OTHER=1" in env.read_text() and "old" not in env.read_text()
    for bad in ("", "short", "two words here", "line\nbreak-123"):
        with pytest.raises(ValueError):
            config.write_key(bad, env)

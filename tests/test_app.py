from datetime import date

import pytest
import requests
from fastapi.testclient import TestClient
from PIL import Image

from backend import config, main, sample, story
from backend.fit import haversine_m
from backend.garmin import KeyRejected
from backend.photos import Album
from backend.tiles import Tiles

web = TestClient(main.app, base_url="http://127.0.0.1:8026")


def picture(file, taken=None, size=(300, 200), colour=(200, 200, 200)):
    im, exif = Image.new("RGB", size, colour), Image.Exif()
    if taken:
        exif.get_ifd(0x8769)[0x9003] = f"{taken} 12:00:00"
    exif.get_ifd(0x8825)[1] = "N"  # a GPS tag that must not get out
    file.parent.mkdir(parents=True, exist_ok=True)
    im.save(file, exif=exif)


# server ------------------------------------------------------------------------

def test_starts_empty_without_a_key():
    s = web.get("/api/status").json()
    assert s["has_key"] is False and s["activities"] == 0 and s["sync"]["state"] == "idle"
    y = web.get("/api/year").json()
    assert y["story"] == [] and y["headlines"] == {} and y["persona"] is None and y["body"] is None  # no data, no sentences
    assert web.post("/api/sync").status_code == 400


def test_other_sites_and_hosts_are_refused():
    assert web.get("/api/status", headers={"host": "evil.example"}).status_code == 403
    assert web.post("/api/sync", headers={"origin": "https://evil.example"}).status_code == 403
    assert web.post("/api/sync", headers={"origin": "http://127.0.0.1:8026"}).status_code == 400  # reaches the app
    assert "default-src 'self'" in web.get("/api/status").headers["content-security-policy"]


def test_a_refused_key_is_not_saved_or_repeated(monkeypatch):
    class Refuses:
        def __init__(self, key): pass
        def connect(self): raise KeyRejected("Garmin refused this key.")
    monkeypatch.setattr(main, "Garmin", Refuses)
    r = web.post("/api/key", json={"key": "secret-abc-123"})
    assert r.status_code == 400 and "refused" in r.json()["detail"] and "secret" not in r.text
    assert config.read_key() is None


def test_sample_year_is_labelled_and_stays_apart():
    y = web.get("/api/year?sample=true").json()
    s = y["sports"]["cycling"]
    assert web.get("/api/year?sample=true&lang=sl").json()["headlines"]["replay"]["white"] == "Poglej, kako raste."
    assert web.get("/api/year?sample=true&lang=xx").status_code == 422
    assert y["sample"] is True and s["highlight"]["name"] == sample.HIGHLIGHT and y["photos"] == {}
    assert s["cumulative"][-1]["total"] == pytest.approx(s["distance_m"]) and sum(s["months"]) == pytest.approx(s["distance_m"])
    assert sum(k["count"] for k in s["kinds"]) == s["count"] and sum(w["value"] for w in y["weeks"]) == pytest.approx(y["totals"]["duration_s"])
    assert sum(c["count"] for c in y["chapters"] + y["also_did"]) == y["totals"]["count"] == len(y["activities"])
    assert y["replay"]["count"][-1] == y["totals"]["count"]
    assert main.store.count() == 0


def test_story_order_and_chapters_come_from_the_data():
    y = web.get("/api/year?sample=true").json()
    sports = [s for s in y["story"] if s.startswith("sport-")]
    assert set(sports) == {"sport-cycling", "sport-skiing", "sport-tennis", "sport-walking", "sport-running", "sport-disc_golf"}
    assert y["story"] == ["opening", "totals", *sports, "also", "records", "routes", "body", "muscles", "months", "persona", "closing"]
    assert [c["title"] for c in y["also_did"]] == ["Gym", "Stand up paddleboarding"]


def test_shared_routes_hide_both_ends():
    y = web.get("/api/year?sample=true").json()
    star = y["highlight"]["id"]
    full = web.get(f"/api/activity/{star}?sample=true").json()["track"]
    cut = web.get(f"/api/activity/{star}?sample=true&trim=true").json()["track"]
    assert cut[0][3] >= 500 and full[-1][3] - cut[-1][3] >= 500
    home = full[0]
    assert min(haversine_m(home[0], home[1], p[0], p[1]) for p in cut) >= 200
    assert len(web.get("/api/routes?sample=true&trim=true").json()) == y["routes"]
    assert story.trim_ends([[46.0, 14.5, 1, 0, 0], [46.0001, 14.5, 1, 90, 1]]) == []


def test_map_tiles_are_checked_cached_and_optional(tmp_path, monkeypatch):
    t, asked = Tiles(tmp_path), []

    class Answer:
        content = b"\x89PNG..."
        def raise_for_status(self): pass
    monkeypatch.setattr(t._http, "get", lambda url, timeout: asked.append(url) or Answer())
    assert t.get(3, 9, 0) is None and t.get(30, 0, 0) is None and asked == []
    assert t.get(3, 4, 2).read_bytes() == b"\x89PNG..." and t.get(3, 4, 2) and len(asked) == 1

    def offline(url, timeout):
        asked.append(url)
        raise requests.ConnectionError
    monkeypatch.setattr(t._http, "get", offline)
    assert t.get(3, 5, 2) is None and t.get(3, 6, 2) is None and len(asked) == 2  # doesn't keep trying

# photos --------------------------------------------------------------------------

def test_photo_is_picked_by_exif_date_and_can_be_overridden(tmp_path):
    picture(tmp_path / "p" / "june.jpg", "2026:06:29")
    picture(tmp_path / "p" / "sub" / "january.jpg", "2026:01:02")
    picture(tmp_path / "p" / "undated.png")
    (tmp_path / "p" / "broken.jpg").write_bytes(b"nope")
    album = Album(tmp_path / "p", tmp_path / "cache")
    days = [date(2026, 6, 30), date(2026, 8, 1)]
    assert len(album.photos()) == 3
    best = album.choose(days, date(2026, 6, 30), None)
    assert best.file.name == "june.jpg"
    undated = next(p for p in album.photos() if p.taken is None)
    assert album.choose(days, None, undated.id) == undated
    assert album.choose([date(2026, 10, 1)], None, None) is None  # nothing from around then: gradient


def test_served_photo_carries_no_exif_and_bright_is_brighter(tmp_path):
    picture(tmp_path / "p" / "a.jpg", "2026:06:29", (4000, 3000), (250, 250, 250))
    picture(tmp_path / "p" / "b.jpg", "2026:06:29", colour=(20, 20, 20))
    album = Album(tmp_path / "p", tmp_path / "cache")
    a, b = album.photos()
    with Image.open(album.rendered(a, 2560)) as im:
        assert im.size == (2560, 1920) and not dict(im.getexif())
    assert album.brightness(a) > 0.9 and album.brightness(b) < 0.1


def test_screens_get_different_photos(tmp_path):
    for i, day in enumerate(("2026:06:28", "2026:06:29", "2026:06:30")):
        picture(tmp_path / "p" / f"{i}.jpg", day)
    album = Album(tmp_path / "p", tmp_path / "cache")
    d = date(2026, 6, 30)
    got = album.assign([(s, [d], d) for s in ("a", "b", "c", "d")], {})
    assert len({got[s]["id"] for s in "abc"}) == 3 and got["d"]["id"] == got["a"]["id"]


def test_photo_choice_through_the_page():
    picture(config.PHOTOS / "ride.jpg", "2026:06:30")
    photo = lambda: web.get("/api/year?sample=true").json()["photos"]["sport-cycling"]
    try:
        pid = web.get("/api/photos").json()[0]["id"]
        assert photo() == {"id": pid, "brightness": pytest.approx(0.78, abs=0.02), "chosen": False}
        assert web.put("/api/photo", json={"screen": "sport-cycling", "photo_id": pid}).status_code == 200 and photo()["chosen"] is True
        assert web.put("/api/photo", json={"screen": "sport-cycling", "photo_id": "nope"}).status_code == 404
        assert web.get(f"/api/photos/{pid}?thumb=true").headers["content-type"] == "image/jpeg"
    finally:
        web.put("/api/photo", json={"screen": "sport-cycling", "photo_id": None})
        (config.PHOTOS / "ride.jpg").unlink()

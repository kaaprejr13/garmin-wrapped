"""The local web server. Listens on this computer only."""
from __future__ import annotations

from datetime import date
from functools import lru_cache
from typing import Literal
from urllib.parse import urlsplit

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from . import config, sample, stats, story
from .garmin import Garmin, GarminError
from .photos import FULL, THUMB, Album
from .store import Store
from .sync import Syncer
from .tiles import Tiles

LOCAL_HOSTS = {"127.0.0.1", "localhost"}
CSP = ("default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; "
       "frame-ancestors 'none'; base-uri 'none'; form-action 'self'")

app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
store = Store(config.DATA / "garmin.db")
syncer = Syncer(store, config.DATA / "fit", config.YEAR)
album = Album(config.PHOTOS, config.DATA / "photo_cache")
tiles = Tiles(config.DATA / "tiles")


@app.middleware("http")
async def local_only(request: Request, call_next):
    """Refuse other hosts and other sites, so a web page you visit can't talk to this app."""
    origin = request.headers.get("origin")
    if request.url.hostname not in LOCAL_HOSTS or (
            origin and request.method != "GET" and urlsplit(origin).netloc != request.headers.get("host")):
        return JSONResponse({"detail": "This app only answers its own page."}, status_code=403)
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = CSP
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/") and "cache-control" not in response.headers:
        response.headers["Cache-Control"] = "no-store"
    return response


class KeyIn(BaseModel):
    key: str


class PhotoIn(BaseModel):
    screen: str
    photo_id: str | None

class HighlightIn(BaseModel):
    text: str


@lru_cache(maxsize=1)
def sample_store() -> Store:
    return sample.open_store(config.DATA / "sample.db")


def source(use_sample: bool) -> tuple[Store, date, str]:
    """(store, last day covered, wanted highlight)"""
    if use_sample:
        return sample_store(), sample.AS_OF, sample.HIGHLIGHT
    synced = str(store.get_mark("last_sync") or "")[:10]
    last = date.fromisoformat(synced) if synced else date.today()
    return store, min(last, date(config.YEAR, 12, 31)), config.read_settings()["highlight"]


@app.get("/api/status")
def status():
    return {"year": config.YEAR, "has_key": bool(config.read_key()), "activities": store.count(),
            "last_sync": store.get_mark("last_sync"), "sync": syncer.status(), "highlight": config.read_settings()["highlight"]}


@app.post("/api/key")
def save_key(body: KeyIn):
    """Try the key first, so a typo is noticed now and a working key is never replaced by a broken one."""
    try:
        key = config.clean_key(body.key)
        api = Garmin(key)
        api.connect()
        config.write_key(key)
    except (ValueError, GarminError) as err:
        raise HTTPException(400, str(err)) from None
    syncer.start(api)
    return {"ok": True}


@app.post("/api/sync")
def start_sync():
    key = config.read_key()
    if not key:
        raise HTTPException(400, "Paste your Garmin key first.")
    syncer.start(Garmin(key))
    return syncer.status()


@app.post("/api/sync/stop")
def stop_sync():
    syncer.stop()
    return {"ok": True}


@app.get("/api/year")
def whole_year(sample: bool = False, lang: Literal["en", "sl"] = "en"):
    """Everything the story and the dashboard show, except the routes themselves."""
    db, as_of, wanted = source(sample)
    data = story.year(db, config.YEAR, as_of, wanted, lang)
    screens = story.photo_days(story.activities(db, config.YEAR), data)
    return {**data, "sample": sample, "photos": album.assign(screens, config.read_settings()["photos"])}


@app.get("/api/routes")
def all_routes(sample: bool = False, trim: bool = False):
    return story.routes(source(sample)[0], config.YEAR, trim)


@app.get("/api/activity/{activity_id}")
def one_activity(activity_id: int, sample: bool = False, trim: bool = False):
    db = source(sample)[0]
    found = next((a for a in story.activities(db, config.YEAR) if a.id == activity_id), None)
    if not found:
        raise HTTPException(404, "That activity isn't here any more.")
    track = db.track(activity_id)
    return {**stats.brief(found), "track": story.trim_ends(track) if track and trim else track}


@app.get("/api/tile/{z}/{x}/{y}")
def tile(z: int, x: int, y: int):
    file = tiles.get(z, x, y)
    if not file:
        raise HTTPException(404, "No map here.")
    return FileResponse(file, media_type="image/png", headers={"Cache-Control": "max-age=86400"})


@app.put("/api/photo")
def choose_photo(body: PhotoIn):
    settings = config.read_settings()
    if body.photo_id is None:
        settings["photos"].pop(body.screen, None)
    elif album.get(body.photo_id):
        settings["photos"][body.screen[:60]] = body.photo_id
    else:
        raise HTTPException(404, "That photo is no longer in the photos folder.")
    config.write_settings(settings)
    return {"ok": True}

@app.put("/api/highlight")
def choose_highlight(body: HighlightIn):
    config.write_settings({**config.read_settings(), "highlight": body.text.strip()[:120]})
    return {"ok": True}


@app.get("/api/photos")
def list_photos():
    return [{"id": p.id, "taken": p.taken and p.taken.isoformat()} for p in album.photos()]


@app.get("/api/photos/{photo_id}")
def photo_file(photo_id: str, thumb: bool = False):
    photo = album.get(photo_id)
    if not photo:
        raise HTTPException(404, "No such photo.")
    return FileResponse(album.rendered(photo, THUMB if thumb else FULL), media_type="image/jpeg")


@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT"])
def unknown(rest: str):
    raise HTTPException(404, "Not found.")


if config.DIST.is_dir():
    app.mount("/", StaticFiles(directory=config.DIST, html=True))
else:
    @app.get("/")
    def not_built():
        return Response("The web pages are missing (frontend/dist).", media_type="text/plain", status_code=503)

"""Client for the official Garmin Connect Personal API. Nothing here logs the key or token."""
from __future__ import annotations

import time
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime

import requests

BASE = "https://personal.connectapi.garmin.com"
TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token"
TOKEN_LIFE_S = 23 * 3600  # Garmin allows 24 h at most; renew a little early


class GarminError(Exception):
    """A message that is safe to show to the user."""


class KeyRejected(GarminError):
    pass


class RateLimited(GarminError):
    def __init__(self, wait_s: float | None):
        super().__init__("Garmin asked us to slow down.")
        self.wait_s = wait_s


class ServerTrouble(GarminError):
    pass


class NotAvailable(GarminError):
    """This one resource can't be had (400, 403, 404). Others may still work."""


class Garmin:
    def __init__(self, key: str, base: str = BASE, pause_s: float = 0.6):
        self._key, self._base, self._pause = key, base, pause_s
        self._http = requests.Session()
        self._token: str | None = None
        self._token_at = self._last_call = 0.0

    def connect(self) -> None:
        """Swap the key for an access token. There is no refresh token, so this is also the renewal."""
        r = self._send("POST", TOKEN_PATH, {"Authorization": f"ApiKey {self._key}", "Accept": "*/*"})
        if r.status_code in (400, 401, 403):
            raise KeyRejected("Garmin refused this key. It has probably expired or been deleted. "
                              "Create a new one in Garmin Connect and paste it here.")
        self._check(r)
        token = r.text.strip().strip('"')
        if not token:
            raise ServerTrouble("Garmin sent an empty access token.")
        self._token, self._token_at = token, time.monotonic()

    def get(self, path: str, params: dict | None = None):
        """Parsed JSON, or None when Garmin has nothing for this request."""
        r = self._authorised(path, params, "application/json")
        if not r.content:
            return None
        try:
            return r.json()
        except ValueError:
            raise ServerTrouble("Garmin sent an answer that isn't valid JSON.") from None

    def download(self, activity_id: int) -> bytes:
        return self._authorised(f"/download-service/files/activity/{int(activity_id)}", None, "*/*").content

    def _authorised(self, path: str, params: dict | None, accept: str) -> requests.Response:
        if not self._token or time.monotonic() - self._token_at > TOKEN_LIFE_S:
            self.connect()
        for fresh in (False, True):
            r = self._send("GET", path, {"Authorization": f"Bearer {self._token}", "Accept": accept}, params)
            if r.status_code != 401:
                break
            if not fresh:  # revoked early: try once more with a new token
                self.connect()
        else:
            raise KeyRejected("Garmin stopped accepting this key while syncing. Create a new one and paste it here.")
        self._check(r)
        return r

    def _send(self, method: str, path: str, headers: dict, params: dict | None = None) -> requests.Response:
        time.sleep(max(0.0, self._last_call + self._pause - time.monotonic()))
        try:
            return self._http.request(method, self._base + path, headers=headers, params=params, timeout=60)
        except requests.RequestException:
            raise ServerTrouble("Couldn't reach Garmin. Check your internet connection.") from None
        finally:
            self._last_call = time.monotonic()

    @staticmethod
    def _check(r: requests.Response) -> None:
        if r.status_code == 429:
            raise RateLimited(retry_after(r.headers.get("Retry-After")))
        if r.status_code >= 500:
            raise ServerTrouble(f"Garmin had a problem (HTTP {r.status_code}).")
        if not r.ok:
            raise NotAvailable(f"Garmin declined a request (HTTP {r.status_code}).")


def retry_after(value: str | None) -> float | None:
    if not value:
        return None
    try:
        return max(0.0, float(value))
    except ValueError:
        pass
    try:
        when = parsedate_to_datetime(value)
        return max(0.0, (when - datetime.now(timezone.utc)).total_seconds())
    except (TypeError, ValueError):
        return None

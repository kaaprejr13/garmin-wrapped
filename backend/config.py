"""Paths, the API key in .env, and the user's own choices in data/settings.json."""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOME = Path(os.environ.get("GARMIN_WRAPPED_HOME") or ROOT)  # tests use a throwaway folder
DATA = HOME / "data"
PHOTOS = HOME / "photos"
ENV_FILE = HOME / ".env"
SETTINGS_FILE = DATA / "settings.json"
DIST = ROOT / "frontend" / "dist"
YEAR = 2026
KEY_NAME = "GARMIN_PERSONAL_API_KEY"


def read_key(env_file: Path = ENV_FILE) -> str | None:
    if not env_file.exists():
        return None
    for line in env_file.read_text(encoding="utf-8-sig").splitlines():
        name, sep, value = line.partition("=")
        if sep and name.strip() == KEY_NAME:
            return value.strip().strip("\"'") or None
    return None


def clean_key(key: str) -> str:
    key = key.strip()
    if not re.fullmatch(r"[\x21-\x7e]{8,4096}", key):
        raise ValueError("That doesn't look like a complete key. Copy it again, without spaces or line breaks.")
    return key


def write_key(key: str, env_file: Path = ENV_FILE) -> None:
    key = clean_key(key)
    lines = env_file.read_text(encoding="utf-8-sig").splitlines() if env_file.exists() else []
    kept = [ln for ln in lines if ln.partition("=")[0].strip() != KEY_NAME]
    _replace(env_file, "\n".join([*kept, f"{KEY_NAME}={key}"]) + "\n")
    if os.name == "posix":
        env_file.chmod(0o600)


def read_settings(file: Path = SETTINGS_FILE) -> dict:
    try:
        saved = json.loads(file.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        saved = {}
    return {"highlight": str(saved.get("highlight") or ""), "photos": dict(saved.get("photos") or {})}


def write_settings(settings: dict, file: Path = SETTINGS_FILE) -> None:
    file.parent.mkdir(parents=True, exist_ok=True)
    _replace(file, json.dumps(settings, ensure_ascii=False, indent=2))


def _replace(file: Path, text: str) -> None:
    """Write next to the target first, so a crash never leaves half a file."""
    temp = file.with_name(file.name + ".tmp")
    temp.write_text(text, encoding="utf-8")
    temp.replace(file)

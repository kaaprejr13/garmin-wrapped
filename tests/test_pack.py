import importlib.util
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("pack_for_friend", ROOT / "tools" / "pack_for_friend.py")
packer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(packer)


def test_a_friends_copy_never_holds_the_key_data_or_photos(tmp_path):
    root = tmp_path / "app"
    for name in ("README.md", "Start Garmin Wrapped.command", "start.py", "backend/main.py", "frontend/dist/index.html", "frontend/dist/assets/a.js",
                 ".env", "data/garmin.db", "data/settings.json", "photos/me.jpg", "reference/v.mp4", ".venv/x.py", "backend/secret.db"):
        (root / name).parent.mkdir(parents=True, exist_ok=True)
        (root / name).write_text("x")
    packer.pack(tmp_path / "out.zip", root)
    z = zipfile.ZipFile(tmp_path / "out.zip")
    names = [n.removeprefix("Garmin Wrapped/") for n in z.namelist()]
    assert z.getinfo("Garmin Wrapped/Start Garmin Wrapped.command").external_attr >> 16 & 0o111  # can be started on a Mac
    assert sorted(names) == ["README.md", "Start Garmin Wrapped.command", "backend/main.py", "frontend/dist/assets/a.js", "frontend/dist/index.html",
                             "photos/put your photos here.txt", "start.py"]


def test_starters_have_the_line_endings_their_system_needs():
    assert b"\r" not in (ROOT / "Start Garmin Wrapped.command").read_bytes()
    bat = (ROOT / "Start Garmin Wrapped.bat").read_bytes()
    assert bat.count(b"\n") == bat.count(b"\r\n")

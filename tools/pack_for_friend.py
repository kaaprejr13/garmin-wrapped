"""Make a ZIP of the app for a friend:  python tools/pack_for_friend.py

Only the files listed here go in. Your key, your Garmin data and your photos are never
on the list, so they can't slip through.
"""
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INCLUDE = ["README.md", "docs/images/*.jpg", "LICENSE", "READ ME FIRST.txt", "PREBERI NAJPREJ.txt", "Start Garmin Wrapped.*", "start.py", "requirements.txt", ".env.example", ".gitignore", "backend/*.py", "frontend/dist/**/*",
           "frontend/src/*", "frontend/public/**/*", "frontend/index.html", "frontend/package.json", "frontend/package-lock.json",
           "frontend/tsconfig.json", "frontend/vite.config.ts", "tests/*.py", "pytest.ini", "tools/*.py", "tools/icon.ico"]


def files(root: Path = ROOT) -> list[Path]:
    return sorted({f for pattern in INCLUDE for f in root.glob(pattern) if f.is_file()})


def pack(target: Path, root: Path = ROOT) -> int:
    chosen = files(root)
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as z:
        for f in chosen:
            entry = zipfile.ZipInfo.from_file(f, Path("Garmin Wrapped") / f.relative_to(root))
            entry.compress_type = zipfile.ZIP_DEFLATED
            if f.suffix == ".command":  # a Mac only starts it when it is marked as a program
                entry.create_system, entry.external_attr = 3, 0o100755 << 16
            z.writestr(entry, f.read_bytes())
        z.writestr("Garmin Wrapped/photos/put your photos here.txt", "JPG, PNG, WebP and iPhone HEIC pictures work.\n")
    return len(chosen)


if __name__ == "__main__":
    if not (ROOT / "frontend" / "dist" / "index.html").exists():
        sys.exit("The web pages are missing (frontend/dist). Build them first, see README.")
    out = ROOT / "garmin-wrapped-for-a-friend.zip"
    print(f"{pack(out)} files packed into {out.name}. Your key, data and photos are not in it.")

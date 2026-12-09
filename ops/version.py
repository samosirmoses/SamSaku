"""Single source of truth for the SamSaku version (`VERSION` at the repo root).

Usage:
    python ops/version.py show            # print VERSION
    python ops/version.py check           # fail if any synced file differs from VERSION
    python ops/version.py set 4.1.0       # write VERSION and sync every target
    python ops/version.py bump minor      # major|minor|patch from VERSION, then sync
    python ops/version.py next minor      # print the bumped version without writing

Synced targets: backend/app/main.py (FastAPI version), web/package.json,
docs/openapi.json (info.version, same format as ops/export_openapi.py) and
android/app/build.gradle.kts (versionName, versionCode = MAJOR*10000 + MINOR*100 + PATCH).
"""
from __future__ import annotations

import json
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

ROOT = Path(__file__).resolve().parent.parent
VERSION_FILE = ROOT / "VERSION"
SEMVER = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")
LEVELS = ("major", "minor", "patch")


def parse(version: str) -> tuple[int, int, int]:
    match = SEMVER.match(version.strip())
    if not match:
        raise ValueError(f"Versi tidak valid (harus MAJOR.MINOR.PATCH): {version!r}")
    major, minor, patch = (int(part) for part in match.groups())
    if minor > 99 or patch > 99:
        raise ValueError(f"MINOR/PATCH maksimal 99 agar versionCode Android unik: {version!r}")
    return major, minor, patch


def bump(version: str, level: str) -> str:
    major, minor, patch = parse(version)
    if level == "major":
        return f"{major + 1}.0.0"
    if level == "minor":
        return f"{major}.{minor + 1}.0"
    if level == "patch":
        return f"{major}.{minor}.{patch + 1}"
    raise ValueError(f"Level kenaikan harus salah satu dari {LEVELS}: {level!r}")


def version_code(version: str) -> int:
    major, minor, patch = parse(version)
    return major * 10000 + minor * 100 + patch


def read_version(root: Path = ROOT) -> str:
    version = (root / "VERSION").read_text(encoding="utf-8").strip()
    parse(version)
    return version


# --- targets --------------------------------------------------------------

def _read(path: Path) -> str:
    # newline="" keeps the file's own line endings (LF in git, CRLF on some checkouts).
    with path.open(encoding="utf-8", newline="") as handle:
        return handle.read()


def _write(path: Path, text: str) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        handle.write(text)


def _sub_once(pattern: str, repl: Callable[[re.Match[str]], str], text: str, label: str) -> str:
    new_text, count = re.subn(pattern, repl, text, count=1, flags=re.MULTILINE)
    if count != 1:
        raise ValueError(f"Pola versi tidak ditemukan di {label}")
    return new_text


@dataclass(frozen=True)
class Target:
    path: str
    read: Callable[[str], list[str]]
    write: Callable[[str, str], str]


MAIN_PY = r'(FastAPI\([^)]*\bversion=")([^"]+)(")'
PACKAGE_JSON = r'^(  "version": ")([^"]+)(")'
GRADLE_NAME = r'^(\s*versionName = ")([^"]+)(")'
GRADLE_CODE = r"^(\s*versionCode = )(\d+)()"


def _regex_target(path: str, *patterns: str) -> Target:
    def read(text: str) -> list[str]:
        found = []
        for pattern in patterns:
            match = re.search(pattern, text, flags=re.MULTILINE)
            found.append(match.group(2) if match else "<tidak ditemukan>")
        return found

    def write(text: str, version: str) -> str:
        for pattern in patterns:
            value = str(version_code(version)) if pattern == GRADLE_CODE else version
            text = _sub_once(pattern, lambda m, v=value: f"{m.group(1)}{v}{m.group(3)}", text, path)
        return text

    return Target(path, read, write)


def _openapi_read(text: str) -> list[str]:
    return [str(json.loads(text).get("info", {}).get("version"))]


def _openapi_write(text: str, version: str) -> str:
    schema = json.loads(text)
    schema["info"]["version"] = version
    return json.dumps(schema, indent=2, sort_keys=True, ensure_ascii=False) + "\n"


TARGETS = [
    _regex_target("backend/app/main.py", MAIN_PY),
    _regex_target("web/package.json", PACKAGE_JSON),
    Target("docs/openapi.json", _openapi_read, _openapi_write),
    _regex_target("android/app/build.gradle.kts", GRADLE_NAME, GRADLE_CODE),
]


def expected_values(target: Target, version: str) -> list[str]:
    if target.path == "android/app/build.gradle.kts":
        return [version, str(version_code(version))]
    return [version]


def mismatches(root: Path = ROOT) -> list[str]:
    version = read_version(root)
    problems = []
    for target in TARGETS:
        found = target.read(_read(root / target.path))
        expected = expected_values(target, version)
        if found != expected:
            problems.append(f"{target.path}: {found} (seharusnya {expected})")
    return problems


def sync(version: str, root: Path = ROOT) -> None:
    parse(version)
    _write(root / "VERSION", version + "\n")
    for target in TARGETS:
        path = root / target.path
        _write(path, target.write(_read(path), version))


def main(argv: list[str]) -> int:
    if not argv or argv[0] not in {"show", "check", "set", "bump", "next"}:
        print(__doc__)
        return 2
    command = argv[0]
    try:
        if command == "show":
            print(read_version())
        elif command == "check":
            problems = mismatches()
            if problems:
                print("Versi tidak sinkron dengan VERSION. Jalankan `python ops/version.py set <versi>`:")
                print("\n".join(f"- {p}" for p in problems))
                return 1
            print(f"OK: semua file memakai versi {read_version()}.")
        elif command == "set":
            sync(argv[1])
            print(argv[1])
        elif command in {"bump", "next"}:
            new_version = bump(read_version(), argv[1])
            if command == "bump":
                sync(new_version)
            print(new_version)
    except (IndexError, ValueError) as error:
        print(f"Gagal: {error}" if not isinstance(error, IndexError) else __doc__)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

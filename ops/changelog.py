"""Compile `docs/CHANGELOG.md` for a release.

Every change adds its own `## [Belum dirilis] — <judul>` section at the top
(AGENTS.md §1.7). At release time those sections become one versioned section:

    ## [4.1.0] — 2026-12-10

    ### <judul entri terbaru>
    - ...

    ### <judul entri berikutnya>
    - ...

Usage:
    python ops/changelog.py pending                 # number of unreleased entries
    python ops/changelog.py release 4.1.0 [--date YYYY-MM-DD]
    python ops/changelog.py notes 4.1.0             # body of that section (GitHub Release)
"""
from __future__ import annotations

import datetime as dt
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CHANGELOG = ROOT / "docs" / "CHANGELOG.md"
UNRELEASED = re.compile(r"^## \[Belum dirilis\](?:\s+—\s+(?P<title>.*))?$")
RELEASED = re.compile(r"^## \[(?P<version>\d+\.\d+\.\d+)\]")
SEPARATOR = "---"


def _read(path: Path) -> tuple[list[str], str]:
    with path.open(encoding="utf-8", newline="") as handle:
        text = handle.read()
    newline = "\r\n" if "\r\n" in text else "\n"
    return text.split(newline), newline


def _write(path: Path, lines: list[str], newline: str) -> None:
    with path.open("w", encoding="utf-8", newline="") as handle:
        handle.write(newline.join(lines))


def _strip_blank(lines: list[str]) -> list[str]:
    start, end = 0, len(lines)
    while start < end and not lines[start].strip():
        start += 1
    while end > start and (not lines[end - 1].strip() or lines[end - 1].strip() == SEPARATOR):
        end -= 1
    return lines[start:end]


def _sections(lines: list[str]) -> tuple[int, list[tuple[str, list[str]]], int]:
    """Return (index of first `## ` heading, unreleased sections, index of first released heading)."""
    first = next((i for i, line in enumerate(lines) if line.startswith("## ")), len(lines))
    released = next((i for i in range(first, len(lines)) if RELEASED.match(lines[i])), len(lines))
    sections: list[tuple[str, list[str]]] = []
    for i in range(first, released):
        match = UNRELEASED.match(lines[i])
        if match:
            sections.append((match.group("title") or "Perubahan lain", []))
        elif lines[i].startswith("## "):
            raise ValueError(f"Judul tak dikenal sebelum rilis terakhir (baris {i + 1}): {lines[i]}")
        elif sections:
            sections[-1][1].append(lines[i])
    return first, sections, released


def pending(path: Path = CHANGELOG) -> int:
    lines, _ = _read(path)
    return len(_sections(lines)[1])


def compile_release(lines: list[str], version: str, date: str) -> list[str]:
    if not re.fullmatch(r"\d+\.\d+\.\d+", version):
        raise ValueError(f"Versi tidak valid: {version!r}")
    first, sections, released = _sections(lines)
    if not sections:
        raise ValueError("Tidak ada entri [Belum dirilis] untuk dirilis.")
    if any(RELEASED.match(line) and RELEASED.match(line).group("version") == version for line in lines):
        raise ValueError(f"Versi {version} sudah ada di CHANGELOG.")
    body = [f"## [{version}] — {date}", ""]
    for title, content in sections:
        # Entry headings move one level down, so any heading inside an entry does too.
        demoted = ["#" + line if line.startswith("### ") else line for line in _strip_blank(content)]
        body += [f"### {title}", "", *demoted, ""]
    body += [SEPARATOR, ""]
    return lines[:first] + body + lines[released:]


def release_notes(lines: list[str], version: str) -> str:
    start = next((i for i, line in enumerate(lines)
                  if RELEASED.match(line) and RELEASED.match(line).group("version") == version), None)
    if start is None:
        raise ValueError(f"Versi {version} tidak ada di CHANGELOG.")
    end = next((i for i in range(start + 1, len(lines)) if lines[i].startswith("## ")), len(lines))
    return "\n".join(_strip_blank(lines[start + 1:end])) + "\n"


def main(argv: list[str]) -> int:
    sys.stdout.reconfigure(encoding="utf-8")
    try:
        if argv[:1] == ["pending"]:
            print(pending())
        elif argv[:1] == ["release"] and len(argv) >= 2:
            date = argv[argv.index("--date") + 1] if "--date" in argv else dt.date.today().isoformat()
            dt.date.fromisoformat(date)
            lines, newline = _read(CHANGELOG)
            _write(CHANGELOG, compile_release(lines, argv[1], date), newline)
            print(f"CHANGELOG: entri [Belum dirilis] digabung menjadi [{argv[1]}] — {date}")
        elif argv[:1] == ["notes"] and len(argv) >= 2:
            lines, _ = _read(CHANGELOG)
            sys.stdout.write(release_notes(lines, argv[1]))
        else:
            print(__doc__)
            return 2
    except ValueError as error:
        print(f"Gagal: {error}")
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))

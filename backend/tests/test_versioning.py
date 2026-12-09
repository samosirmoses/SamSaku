"""Versioning (Tahap 2B): VERSION is the single source, CHANGELOG compiles per release."""
import importlib.util
import shutil
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]


def _load(name: str):
    spec = importlib.util.spec_from_file_location(f"ops_{name}", REPO_ROOT / "ops" / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module  # dataclasses resolve annotations through sys.modules
    spec.loader.exec_module(module)
    return module


version = _load("version")
changelog = _load("changelog")


def test_all_version_targets_match_version_file():
    assert version.mismatches() == [], (
        "Versi tidak sinkron dengan file VERSION. Jangan ubah versi manual; "
        "jalankan `python ops/version.py set <versi>` (rilis memakai workflow Release)."
    )


def test_running_app_reports_version_file():
    from app.main import app

    assert app.version == (REPO_ROOT / "VERSION").read_text(encoding="utf-8").strip()


@pytest.mark.parametrize(
    ("level", "expected"),
    [("major", "5.0.0"), ("minor", "4.1.0"), ("patch", "4.0.7")],
)
def test_bump_levels(level, expected):
    assert version.bump("4.0.6", level) == expected


def test_version_code_and_invalid_versions():
    assert version.version_code("4.1.0") == 40100
    assert version.version_code("4.0.6") == 40006
    for bad in ("4.1", "v4.1.0", "04.1.0", "4.100.0"):
        with pytest.raises(ValueError):
            version.parse(bad)
    with pytest.raises(ValueError):
        version.bump("4.0.6", "huge")


def test_sync_rewrites_every_target(tmp_path):
    for rel in ["VERSION", *(t.path for t in version.TARGETS)]:
        (tmp_path / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(REPO_ROOT / rel, tmp_path / rel)

    version.sync("4.1.0", root=tmp_path)

    assert version.read_version(tmp_path) == "4.1.0"
    assert version.mismatches(tmp_path) == []
    gradle = (tmp_path / "android/app/build.gradle.kts").read_text(encoding="utf-8")
    assert 'versionName = "4.1.0"' in gradle and "versionCode = 40100" in gradle


CHANGELOG_SAMPLE = """# Changelog SamSaku

Pembuka.

---

## [Belum dirilis] — Fitur B

- **B:** baris b.
### Catatan dalam entri

---

## [Belum dirilis] — Fitur A

- **A:** baris a.

---

## [4.0.6] — 2026-12-06 — Rilis lama

- lama.
"""


def test_compile_release_merges_unreleased_sections():
    lines = CHANGELOG_SAMPLE.split("\n")
    result = "\n".join(changelog.compile_release(lines, "4.1.0", "2026-12-10"))

    assert "[Belum dirilis]" not in result
    assert result.index("## [4.1.0] — 2026-12-10") < result.index("### Fitur B") < result.index("### Fitur A")
    assert "#### Catatan dalam entri" in result
    assert result.count("## [4.0.6] — 2026-12-06 — Rilis lama") == 1
    assert result.startswith("# Changelog SamSaku\n\nPembuka.\n\n---\n\n## [4.1.0]")

    notes = changelog.release_notes(result.split("\n"), "4.1.0")
    assert notes.startswith("### Fitur B\n") and "- **A:** baris a." in notes
    assert "4.0.6" not in notes and not notes.rstrip().endswith("---")


def test_compile_release_rejects_empty_or_duplicate():
    released_only = CHANGELOG_SAMPLE.split("\n")[:5] + ["## [4.0.6] — 2026-12-06 — x", ""]
    with pytest.raises(ValueError, match="Belum dirilis"):
        changelog.compile_release(released_only, "4.1.0", "2026-12-10")
    with pytest.raises(ValueError, match="sudah ada"):
        changelog.compile_release(CHANGELOG_SAMPLE.split("\n"), "4.0.6", "2026-12-10")


def test_real_changelog_is_compilable():
    lines, _ = changelog._read(changelog.CHANGELOG)
    if changelog.pending() == 0:
        pytest.skip("Tidak ada entri [Belum dirilis].")
    result = changelog.compile_release(lines, "999.0.0", "2026-01-01")
    assert sum(1 for line in result if line.startswith("## [999.0.0]")) == 1

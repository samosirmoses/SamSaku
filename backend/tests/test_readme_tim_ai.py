"""README must keep the PO guide for working with the AI team (ticket #20)."""
from pathlib import Path

README = Path(__file__).resolve().parents[2] / "README.md"


def _section() -> str:
    text = README.read_text(encoding="utf-8")
    heading = "\n## Bekerja dengan Tim AI\n"
    assert heading in text, "README.md harus punya bagian '## Bekerja dengan Tim AI'"
    after = text.split(heading, 1)[1]
    return after.split("\n## ", 1)[0]


def test_readme_has_ai_team_section():
    _section()


def test_ai_team_section_links_rules_and_ticket_template():
    section = _section()
    assert "](AGENTS.md" in section
    assert "](.github/ISSUE_TEMPLATE/tiket.md)" in section

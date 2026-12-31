"""Reguły układu znacznika tooltipa (DESIGN §5)."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COMPONENTS = ROOT / "static" / "css" / "components.css"


def test_tip_label_row_keeps_marker_next_to_text() -> None:
    css = COMPONENTS.read_text(encoding="utf-8")
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.DOTALL)
    blocks = re.findall(r"([^{}]*\.tip-label-row[^{}]*)\{([^{}]*)\}", css)
    assert blocks
    for selector, body in blocks:
        assert "margin-left: auto" not in body, selector
        assert "justify-content: space-between" not in body, selector
    row_body = next(body for selector, body in blocks if selector.strip() == ".tip-label-row")
    assert "display: inline" in row_body


def test_field_label_stays_above_its_control() -> None:
    css = COMPONENTS.read_text(encoding="utf-8")
    match = re.search(
        r"\.field-label-lg,\s*\.field > \.field-label-lg\s*\{([^}]*)\}",
        css,
    )
    assert match
    assert "display: block" in match.group(1)


def test_b2b_lump_row_uses_field_stack(client) -> None:
    text = client.get("/wizard").text
    assert 'id="wzB2bLumpRow" class="field wz-subpanel"' in text

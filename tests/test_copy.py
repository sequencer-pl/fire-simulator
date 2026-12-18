"""Strażnik języka UI: teksty dla użytkownika bez żargonu z kodu (DESIGN §1 p. 9)."""

import re
from pathlib import Path
from typing import Any

import pytest

from app.web.field_metadata import ACCOUNT_INFO, FIELD_HINTS, ROI_HINTS, STAGE_META

ROOT = Path(__file__).resolve().parent.parent

BANNED = re.compile(
    r"\b(silnik\w*|planner\w*|wrapper\w*|taxable|min safe|reżim\w*|kafel\w*|"
    r"błąd konfiguracji|korekt\w* kredytu|podat\w* wyjścia|PMT|FIFO|ŚDTŻ)\b",
    re.IGNORECASE,
)

# Rzecz, pieniądze ani parametr nie wykonują czynności człowieka (AGENTS §7).
INANIMATE_SUBJECT = (
    r"(?:pensj\w*|wynagrodzeni\w*|płci|płeć|profil\w*|portfel\w*|"
    r"program\w*|konto|konta|kontu|kontem)"
)
INANIMATE_VERB = (
    r"(?:wyznacza|wyznaczają|wypłaca|wypłacają|dokłada|dokładają|"
    r"decyduje|decydują|płaci|płacą)"
)
INANIMATE_AGENT = re.compile(
    rf"\b{INANIMATE_SUBJECT}\b[^.!?,;\n]{{0,60}}\b{INANIMATE_VERB}\b",
    re.IGNORECASE,
)

# Napisy w JS: "…", '…' i `…`; z szablonów `${…}` usuwamy wyrażenia.
_JS_STRING = re.compile(r'"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`')
_TEMPLATE_EXPR = re.compile(r"\$\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}")
_TAG = re.compile(r"<[^>]+>")
_POLISH = re.compile(r"[a-ząćęłńóśźż]{3,} [a-ząćęłńóśźż]{3,}", re.IGNORECASE)


def _strings(node: Any) -> list[str]:
    if isinstance(node, str):
        return [node]
    if isinstance(node, dict):
        return [s for value in node.values() for s in _strings(value)]
    if isinstance(node, list | tuple):
        return [s for value in node for s in _strings(value)]
    return []


def _js_copy(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    text = re.sub(r"^\s*//.*$", "", text, flags=re.MULTILINE)
    found = []
    for match in _JS_STRING.finditer(text):
        literal = _TEMPLATE_EXPR.sub(" ", match.group(0)[1:-1])
        literal = _TAG.sub(" ", literal)
        if _POLISH.search(literal):
            found.append(literal)
    return found


def _template_copy(path: Path) -> list[str]:
    text = path.read_text(encoding="utf-8")
    text = re.sub(r"<!--.*?-->", "", text, flags=re.DOTALL)
    text = re.sub(r"<(script|style)\b.*?</\1>", "", text, flags=re.DOTALL)
    text = re.sub(r"\{[{%#].*?[}%#]\}", " ", text, flags=re.DOTALL)
    visible = _TAG.sub(" ", text)
    attrs = re.findall(r'(?:title|aria-label|placeholder)="([^"]*)"', text)
    return [visible, *attrs]


def _sources() -> list[tuple[str, str]]:
    items: list[tuple[str, str]] = []
    for name, data in (
        ("ACCOUNT_INFO", ACCOUNT_INFO),
        ("FIELD_HINTS", FIELD_HINTS),
        ("ROI_HINTS", ROI_HINTS),
        ("STAGE_META", STAGE_META),
    ):
        items += [(name, s) for s in _strings(data)]
    for path in sorted((ROOT / "static" / "js").glob("*.js")):
        items += [(path.name, s) for s in _js_copy(path)]
    for path in sorted((ROOT / "app" / "templates").glob("*.html")):
        if path.name == "landing.html":
            # Mini-słowniczek landingu objaśnia skrót ŚDTŻ.
            items += [
                (path.name, BANNED.sub("", s) if "ŚDTŻ" in s else s) for s in _template_copy(path)
            ]
            continue
        items += [(path.name, s) for s in _template_copy(path)]
    return items


def test_ui_copy_has_no_code_jargon() -> None:
    hits = [
        f"{source}: …{m.group(0)}… w „{text.strip()[:80]}”"
        for source, text in _sources()
        for m in BANNED.finditer(text)
    ]
    assert not hits, "\n".join(hits)


def test_ui_copy_does_not_make_inanimate_things_act() -> None:
    hits = [
        f"{source}: …{m.group(0)}… w „{text.strip()[:100]}”"
        for source, text in _sources()
        for m in INANIMATE_AGENT.finditer(text)
    ]
    assert not hits, "\n".join(hits)


@pytest.mark.parametrize("key", sorted(ACCOUNT_INFO))
def test_account_tips_take_numbers_from_config(key: str) -> None:
    """Stawki i wieki w opisach kont idą tokenem {cfg:…}, nie liczbą (AGENTS §4)."""
    text = ACCOUNT_INFO[key]["description"]
    assert not re.search(r"\b\d+(,\d+)?\s?%", text), text
    assert not re.search(r"\b(60|65)\. r", text), text

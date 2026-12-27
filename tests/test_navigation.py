"""Nawigacja: desktopowy topbar, mobilny tabbar, menu sekcji i focus mode."""

import re


def _block(text: str, start: str, end: str) -> str:
    begin = text.index(start)
    finish = text.index(end, begin)
    return text[begin:finish]


def test_desktop_topbar_has_five_sections_including_help(client):
    text = client.get("/").text
    topnav = _block(text, '<nav class="topnav"', "</nav>")
    assert len(re.findall(r'class="nav-item"', topnav)) == 5
    for section in ("porownywarka", "asystent", "edytor", "konfiguracja", "pomoc"):
        assert f'data-nav="{section}"' in topnav
    assert 'href="/help"' in topnav
    assert 'href="/wizard?restore=1"' in topnav


def test_mobile_tabbar_has_three_primary_tabs(client):
    text = client.get("/").text
    tabbar = _block(text, '<nav class="tabbar"', "</nav>")
    assert len(re.findall(r"<a ", tabbar)) == 3
    assert re.findall(r'data-nav="([^"]+)"', tabbar) == [
        "porownywarka",
        "asystent",
        "edytor",
    ]
    assert "Konfiguracja" not in tabbar
    assert "Więcej" not in tabbar
    assert 'href="/wizard?restore=1"' in tabbar


def test_mobile_menu_lists_all_sections(client):
    text = client.get("/").text
    assert 'id="siteMenuBtn"' in text
    assert 'aria-controls="siteMenu"' in text
    dialog = _block(text, '<dialog id="siteMenu"', "</dialog>")
    assert re.findall(r'data-site-link="([^"]+)"', dialog) == [
        "compare",
        "wizard",
        "sim",
        "config",
        "help",
        "privacy",
        "home",
    ]
    assert 'href="/wizard?restore=1"' in dialog
    assert 'href="/help"' in dialog
    assert 'href="/help#dane-w-przegladarce"' in dialog
    assert "Dane i prywatność" in dialog


def test_wizard_onboarding_is_also_in_help(client):
    wizard = client.get("/wizard").text
    help_page = client.get("/help").text
    markers = (
        "Nie wiesz, co wpisać?",
        "Nie znasz pojęcia albo nie wiesz, skąd wziąć liczbę?",
        "Chcesz zrobić przerwę?",
    )
    for marker in markers:
        assert marker in wizard
        assert marker in help_page
    assert 'id="jak-korzystac-z-asystenta"' in help_page

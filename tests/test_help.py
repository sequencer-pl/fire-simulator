"""Pomoc — dane i pojęcia, route, sekcje i linki z Asystenta."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

WIZARD_HELP_ANCHORS = (
    "etat",
    "b2b",
    "budzet",
    "oszczednosci",
    "zus",
    "ofe",
    "ppk",
    "ppe",
    "ike",
    "ikze",
    "oipe",
)
HELP_ANCHORS = (*WIZARD_HELP_ANCHORS, "slownik")


def _help_anchor_ids(client) -> set[str]:
    text = client.get("/help").text
    return set(re.findall(r'id="([^"]+)"', text))


def test_help_page_lists_each_data_source(client):
    resp = client.get("/help")
    assert resp.status_code == 200
    text = resp.text
    for anchor in HELP_ANCHORS:
        assert f'id="{anchor}"' in text
    assert "https://www.zus.pl/ezus/logowanie" in text
    assert "https://www.zus.pl/mzus" in text
    assert "https://rachunek.mojeppk.pl/auth/login" in text
    assert "https://www.knf.gov.pl/podmioty/Podmioty_rynku_emerytalnego/PPE" in text


def test_help_copy_is_standalone(client):
    text = client.get("/help").text
    assert "W Asystencie:" not in text
    assert "Co wpisać" not in text
    assert "Pomiń to pole" not in text
    assert "Zostaw w Asystencie" not in text
    assert "Wybierz w Asystencie" not in text
    assert "Czego szukać" in text


def test_help_has_work_budget_and_glossary_sections(client):
    text = client.get("/help").text
    assert "Praca i budżet" in text
    assert "Etat — wynagrodzenie" in text
    assert "B2B — przychód i koszty" in text
    assert "Budżet na życie" in text
    assert "Miesięczne oszczędności" in text
    assert "Słownik pojęć" in text
    assert "ŚDTŻ" in text


def test_help_return_link_keeps_assistant_context(client):
    plain = client.get("/help").text
    assert 'href="/wizard"' in plain
    assert 'href="/wizard?restore=1"' not in plain

    from_wizard = client.get("/help?from=wizard").text
    assert from_wizard.count('href="/wizard?restore=1"') == 2


def test_templates_link_to_existing_help_sections(client):
    ids = _help_anchor_ids(client)
    for path in sorted((ROOT / "app" / "templates").glob("*.html")):
        text = path.read_text(encoding="utf-8")
        for anchor in re.findall(r'href="/help(?:\?from=wizard)?#([\w-]+)"', text):
            assert anchor in ids, f"{path.name}: brak sekcji #{anchor} na /help"


def test_assistant_and_landing_link_to_help(client):
    wizard = client.get("/wizard").text
    for anchor in WIZARD_HELP_ANCHORS:
        assert f'href="/help?from=wizard#{anchor}"' in wizard
    assert 'href="/help?from=wizard"' in wizard
    landing = client.get("/").text
    assert 'href="/help"' in landing


def test_landing_has_no_glossary_and_teaches_question_marks(client):
    landing = client.get("/").text
    assert "Mini-słowniczek" not in landing
    assert "landing-glossary" not in landing
    assert "Znaki <strong>?</strong> przy pytaniach podpowiadają" in landing
    assert "Nie wiesz, skąd wziąć dane do planu?" in landing

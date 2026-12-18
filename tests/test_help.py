"""Pomoc „Skąd wziąć dane do planu” — route, sekcje i linki z Asystenta."""

import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def _help_anchor_ids(client) -> set[str]:
    text = client.get("/help").text
    return set(re.findall(r'id="([^"]+)"', text))


def test_help_page_lists_each_data_source(client):
    resp = client.get("/help")
    assert resp.status_code == 200
    text = resp.text
    for anchor in ("zus", "ofe", "ppk", "ppe", "ike", "ikze", "oipe"):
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


def test_templates_link_to_existing_help_sections(client):
    ids = _help_anchor_ids(client)
    for path in sorted((ROOT / "app" / "templates").glob("*.html")):
        text = path.read_text(encoding="utf-8")
        for anchor in re.findall(r'href="/help#([\w-]+)"', text):
            assert anchor in ids, f"{path.name}: brak sekcji #{anchor} na /help"


def test_assistant_and_landing_link_to_help(client):
    wizard = client.get("/wizard").text
    for anchor in ("zus", "ofe", "ppk", "ppe", "ike", "ikze", "oipe"):
        assert f'href="/help#{anchor}"' in wizard
    landing = client.get("/").text
    assert 'href="/help"' in landing

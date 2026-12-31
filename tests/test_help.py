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
HELP_ANCHORS = (*WIZARD_HELP_ANCHORS, "jak-korzystac-z-asystenta", "slownik", "dane-w-przegladarce")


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
    assert "Jak korzystać z Asystenta" in text
    assert "Praca i budżet" in text
    assert "Etat — wynagrodzenie" in text
    assert "B2B — przychód i koszty" in text
    assert "Budżet na życie" in text
    assert "Miesięczne oszczędności" in text
    assert "Słownik pojęć" in text
    assert "ŚDTŻ" in text
    assert "Dane w przeglądarce" in text
    assert "Wyczyść dane zapisane w tej przeglądarce" in text
    assert 'id="helpClearDataBtn"' in text
    assert 'id="helpClearConfirm"' in text


def test_wizard_has_saved_plan_actions_and_seed_notes(client):
    text = client.get("/wizard").text
    assert 'id="wzSeedNewBtn"' in text
    assert "Nowy plan z poprzednimi danymi początkowymi" in text
    assert 'id="wzStartNewBtn"' not in text
    assert 'id="wzClearDataBtn"' not in text
    assert 'id="wzClearAllConfirm"' not in text
    assert 'id="wzResetBtn"' in text
    assert 'id="wzSeedNote"' in text
    assert 'id="wzCopiedAgeNote"' in text
    assert 'id="wzSeedConfirm"' in text
    assert 'id="wzSeedDownloadBtn"' in text


def test_help_glossary_matches_design_and_avoids_old_phrases(client):
    text = client.get("/help").text
    design = (ROOT / "DESIGN.md").read_text(encoding="utf-8")
    for phrase in (
        "Całkowite zakończenie pracy zarobkowej w wybranym wieku.",
        "Nie wyznacza horyzontu planu.",
        "Od pełnego FIRE żyjesz tylko z portfela i ZUS.",
    ):
        assert phrase in text
        assert phrase.lower() in design.lower()
    for phrase in (
        "Aktualne miesięczne brutto",
        "wpłacasz na inwestycje i gotówkę",
        "Horyzontu planu nie wyznacza",
        "Gdy nie wiesz albo nie masz",
    ):
        assert phrase not in text


def test_help_and_onboarding_share_guidance_bullets(client):
    for path in ("/help", "/wizard"):
        text = client.get(path).text
        assert text.count('class="item-lead"') == 3
        assert "<strong>Przybliżona kwota w zupełności wystarczy.</strong>" in text


def test_help_return_link_keeps_context(client):
    plain = client.get("/help").text
    assert "help-head-actions" not in plain
    assert "Wróć do" not in plain
    assert 'href="/wizard" class="btn btn-primary btn-sm">Przejdź do Asystenta<' in plain

    from_wizard = client.get("/help?from=wizard").text
    assert 'href="/wizard?restore=1" class="btn btn-secondary btn-sm"' in from_wizard
    assert from_wizard.count('href="/wizard?restore=1"') >= 2

    from_sim = client.get("/help?from=sim").text
    assert "Wróć do Symulatora" in from_sim
    assert 'href="/sim" class="btn btn-secondary btn-sm"' in from_sim

    from_compare = client.get("/help?from=compare").text
    assert "Wróć do Porównywarki" in from_compare
    assert 'href="/compare" class="btn btn-secondary btn-sm"' in from_compare

    from_home = client.get("/help?from=home").text
    assert "Wróć na stronę główną" in from_home
    assert 'href="/" class="btn btn-secondary btn-sm"' in from_home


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
    assert 'href="/help?from=home"' in landing


def test_landing_has_no_glossary_and_teaches_question_marks(client):
    landing = client.get("/").text
    assert "Mini-słowniczek" not in landing
    assert "landing-glossary" not in landing
    assert "Znaki <strong>?</strong> przy pytaniach podpowiadają" in landing
    assert "Nie wiesz, skąd wziąć dane do planu?" in landing

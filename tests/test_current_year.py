"""Year from the clock: default preset, plan start and stale-config warning."""

import pytest

from app.simulation.config import (
    current_year,
    default_config,
    default_preset_name,
    default_preset_year,
)
from app.simulation.engine import simulate
from app.simulation.engine.state import init_state
from app.simulation.schemas import SimulationInput
from tests.conftest import acc, accumulation_stage

STALE = "Stawki i limity są z"


@pytest.mark.parametrize(
    ("today", "preset_year"),
    [(2025, 2026), (2026, 2026), (2027, 2027), (2031, 2027)],
)
def test_default_preset_is_newest_not_after_today(monkeypatch, today, preset_year):
    monkeypatch.setenv("FIRE_CURRENT_YEAR", str(today))
    assert default_preset_year() == preset_year
    assert default_preset_name() == f"Domyślny {preset_year}"
    assert default_config().year == preset_year


def test_production_ignores_pinned_year(monkeypatch):
    monkeypatch.setenv("FIRE_CURRENT_YEAR", "1999")
    monkeypatch.setenv("FIRE_ENV", "production")
    assert current_year() > 2000


def _input(**kwargs):
    stages = [accumulation_stage({"broker": acc(annual_contribution=12_000)}, 40, 45)]
    return SimulationInput(stages=stages, max_age=44, **kwargs)


def test_plan_starts_this_year_regardless_of_preset_year(monkeypatch):
    monkeypatch.setenv("FIRE_CURRENT_YEAR", "2028")
    state = init_state(_input(config=default_config(2026)))
    assert state.start_year == 2028
    assert init_state(_input(config=default_config(2026), start_year=2030)).start_year == 2030


def test_stale_config_warns_once(monkeypatch):
    monkeypatch.setenv("FIRE_CURRENT_YEAR", "2028")
    warnings = simulate(_input(config=default_config(2027))).warnings
    assert sum(STALE in w for w in warnings) == 1
    assert "2027 r., a mamy 2028 r." in warnings[0]


def test_current_config_does_not_warn():
    assert not any(STALE in w for w in simulate(_input(config=default_config())).warnings)


def test_sim_page_shows_default_preset_and_legal_review(client, monkeypatch):
    monkeypatch.setenv("FIRE_CURRENT_YEAR", "2027")
    html = client.get("/sim").text
    assert "Przywróć domyślne (Domyślny 2027)" in html
    assert "Przepisy: stan na" in html
    assert client.get("/api/presets").json()["default"] == "Domyślny 2027"

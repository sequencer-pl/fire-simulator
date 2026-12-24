import pytest

from app.core.tax import scale_tax
from app.simulation.config import (
    TaxConfig,
    default_config,
    get_builtin_preset,
)
from app.simulation.scenarios import apply_scenario_modifier

INFL = 0.025

# --- TaxConfig: mnożnik progów -----------------------------------------------


def test_threshold_factor_none_means_thresholds_constant_in_real_terms():
    cfg = TaxConfig(inflation=INFL, threshold_indexation=None)
    assert cfg.threshold_factor(0) == 1.0
    assert cfg.threshold_factor(30) == 1.0


def test_threshold_factor_frozen_thresholds_erode_by_inflation():
    cfg = TaxConfig(inflation=INFL, threshold_indexation=0.0)
    assert cfg.threshold_factor(0) == 1.0
    assert cfg.threshold_factor(10) == pytest.approx(1 / 1.025**10)


def test_threshold_factor_partial_indexation():
    cfg = TaxConfig(inflation=0.035, threshold_indexation=0.01)
    assert cfg.threshold_factor(5) == pytest.approx((1.01 / 1.035) ** 5)


def test_threshold_factor_full_indexation_equals_none():
    cfg = TaxConfig(inflation=INFL, threshold_indexation=INFL)
    assert cfg.threshold_factor(20) == pytest.approx(1.0)


def test_scale_kwargs_deflates_thresholds_but_not_rates():
    cfg = TaxConfig(
        inflation=INFL,
        threshold_indexation=0.0,
        threshold=130_000,
        threshold2=150_000,
        rate_middle=0.24,
    )
    f = 1 / 1.025**10
    kw = cfg.scale_kwargs(10)
    assert kw["tax_free_amount"] == pytest.approx(30_000 * f)
    assert kw["threshold"] == pytest.approx(130_000 * f)
    assert kw["threshold2"] == pytest.approx(150_000 * f)
    assert kw["rate_lower"] == 0.12
    assert kw["rate_middle"] == 0.24
    assert kw["rate_upper"] == 0.32
    assert cfg.solidarity_levy_threshold_at(10) == pytest.approx(1_000_000 * f)
    assert cfg.deductible_costs_at(10) == pytest.approx(cfg.deductible_costs * f)


def test_scale_kwargs_year_zero_unchanged():
    cfg = TaxConfig(inflation=INFL, threshold_indexation=0.0)
    assert cfg.scale_kwargs(0) == TaxConfig(inflation=INFL).scale_kwargs()
    assert cfg.scale_kwargs(0)["threshold2"] is None


def test_frozen_thresholds_raise_tax_on_same_real_income():
    cfg = TaxConfig(inflation=INFL, threshold_indexation=0.0)
    # 50 000 zł zostaje w I progu także po 20 latach (próg realnie ~73 000 zł)
    income = 50_000
    tax_now = scale_tax(income, **cfg.scale_kwargs(0))
    tax_later = scale_tax(income, **cfg.scale_kwargs(20))
    assert tax_later > tax_now
    # realnie mniejsza kwota wolna -> większy podatek o 12% różnicy kwoty wolnej
    kw_now, kw_later = cfg.scale_kwargs(0), cfg.scale_kwargs(20)
    assert kw_later["threshold"] > income
    assert tax_later - tax_now == pytest.approx(
        0.12 * (kw_now["tax_free_amount"] - kw_later["tax_free_amount"])
    )
    # 100 000 zł po 20 latach przekracza już realny próg -> część w 32%
    assert scale_tax(100_000, **kw_later) > scale_tax(100_000, **kw_now) + 0.12 * (
        kw_now["tax_free_amount"] - kw_later["tax_free_amount"]
    )


# --- Presety i wsteczna zgodność --------------------------------------------


def test_default_config_uses_real_threshold_indexation():
    assert default_config().threshold_indexation == pytest.approx(0.015)
    assert default_config(2027).threshold_indexation == pytest.approx(0.015)


def test_bear_scenario_reproduces_expected_market_assumptions():
    cfg = default_config()
    bear = apply_scenario_modifier(cfg, cfg.scenarios.bear)
    assert bear.inflation == pytest.approx(0.04)
    # Indeksacja progów to założenie fiskalne — scenariusz rynkowy jej nie zmienia.
    assert bear.threshold_indexation == pytest.approx(cfg.threshold_indexation)
    bull = apply_scenario_modifier(cfg, cfg.scenarios.bull)
    assert bull.threshold_indexation == pytest.approx(cfg.threshold_indexation)
    assert bear.accounts["broker"].default_roi == pytest.approx(-0.005)
    assert bear.accounts["crypto"].default_roi == pytest.approx(-0.08)
    # Ustawa gwarantuje emerytom co najmniej inflację (art. 89 ustawy o FUS).
    assert bear.zus.pension_indexation == pytest.approx(0.0)
    assert bear.accounts["bonds"].default_roi == pytest.approx(0.005)
    assert bear.accounts["deposit"].default_roi == pytest.approx(-0.005)
    assert bear.accounts["ppk"].default_roi == pytest.approx(0.0)
    assert bear.accounts["oipe"].default_roi == pytest.approx(
        bear.wrapper_vehicles["fund"].default_roi
    )
    assert bull.accounts["oipe"].default_roi == pytest.approx(
        bull.wrapper_vehicles["fund"].default_roi
    )
    assert bear.wrapper_vehicles["broker"].default_roi == pytest.approx(-0.005)
    assert bear.wrapper_vehicles["fund"].default_roi == pytest.approx(-0.005)


def test_real_default_sits_between_bear_and_bull():
    real = default_config()
    bear = apply_scenario_modifier(real, real.scenarios.bear)
    bull = apply_scenario_modifier(real, real.scenarios.bull)
    for account in (
        "broker",
        "ppk",
        "oki_inw",
        "bonds",
        "deposit",
        "crypto",
        "zus",
        "real_estate",
    ):
        low = bear.accounts[account].default_roi
        mid = real.accounts[account].default_roi
        high = bull.accounts[account].default_roi
        assert low < mid < high, account
    for vehicle in ("broker", "fund", "savings"):
        low = bear.wrapper_vehicles[vehicle].default_roi
        mid = real.wrapper_vehicles[vehicle].default_roi
        high = bull.wrapper_vehicles[vehicle].default_roi
        assert low < mid < high, vehicle
    assert bear.inflation > real.inflation > bull.inflation


def test_builtin_presets_are_two_tax_year_bases():
    assert get_builtin_preset("Konserwatywne") is None
    assert get_builtin_preset("Optymistyczne") is None
    base_2026 = get_builtin_preset("Domyślny 2026")
    base_2027 = get_builtin_preset("Domyślny 2027")
    assert base_2026 is not None and base_2027 is not None
    assert base_2026["year"] == 2026
    assert base_2027["year"] == 2027
    # Preset 2027 zachowuje PIT z 2026 r.; aktualizuje tylko limity i składki.
    assert base_2027["threshold"] == 120_000
    assert base_2027["threshold2"] is None
    assert base_2027["rate_middle"] is None
    assert base_2027["solidarity_levy_rate"] == pytest.approx(0.04)
    assert base_2027["author_costs_limit"] == 120_000
    assert base_2027["limits"]["ike_annual"] == pytest.approx(30_099.0)
    assert base_2027["limits"]["ikze_annual"] == pytest.approx(12_039.60)
    assert base_2027["limits"]["ikze_annual_self_employed"] == pytest.approx(18_059.40)
    assert base_2027["limits"]["oipe_annual"] == pytest.approx(30_099.0)
    assert base_2027["limits"]["ppe_additional_annual"] == pytest.approx(45_148.50)
    assert base_2027["zus"]["limit_base_annual"] == pytest.approx(300_990.0)


# --- API ----------------------------------------------------------------------


def test_api_config_exposes_prog_indexation(client):
    body = client.get("/api/config").json()
    assert body["threshold_indexation"] == pytest.approx(0.015)


def test_api_presets_exposes_two_tax_year_bases(client):
    body = client.get("/api/presets").json()
    assert body["default"] == "Domyślny 2026"
    presets = body["presets"]
    assert set(presets) == {"Domyślny 2026", "Domyślny 2027"}
    assert presets["Domyślny 2027"]["limits"]["ike_annual"] == pytest.approx(30_099.0)

import pytest
from conftest import acc, accumulation_stage, no_tax_config, realization_stage

from app.simulation.config import TaxConfig
from app.simulation.engine import simulate
from app.simulation.schemas import SimulationInput
from app.simulation.tablica_sdtz import sdtz_months

CFG_NOINFL = TaxConfig(inflation=0.0, health_rate=0.0, threshold_indexation=None)
ZUS_IDX = 1 + CFG_NOINFL.zus.contribution_indexation

# --- Składka i wzrost kapitału ---


def test_zus_skladka_19_52_from_monthly_base():
    # podstawa 8000 zł/mies. -> składka 19,52% * 96 000 = 18 739,20 zł/rok
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=100000,
                    monthly_base=8000,
                    ofe_member=False,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=40, config=CFG_NOINFL))
    y = result.years[0]
    assert y.balances["zus"] == pytest.approx(100000)
    after_one_year = simulate(SimulationInput(stages=stages, max_age=41, config=CFG_NOINFL)).years[
        1
    ]
    assert after_one_year.balances["zus"] == pytest.approx(100000 * ZUS_IDX + 18739.2)


def test_zus_zero_base_override_adds_no_contribution():
    # B2B ulga na start: jawna podstawa 0 zł nie może fallbackować do brutto.
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=100000,
                    monthly_base=0,
                    ofe_member=False,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=CFG_NOINFL))
    y = result.years[1]
    assert y.balances["zus"] == pytest.approx(100000 * ZUS_IDX)


def test_zus_positive_base_without_override_keeps_legacy_behavior():
    stages = [
        accumulation_stage(
            {"zus": acc(base_override_enabled=False, monthly_base=8000, ofe_member=False)}
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=CFG_NOINFL))
    y = result.years[1]
    assert y.balances["zus"] == pytest.approx(18739.2)


def test_zus_skladka_capped_at_30x_base():
    # podstawa 40 000 zł/mies. -> 480 000 zł/rok > limit 282 600 -> składka z 282 600
    stages = [
        accumulation_stage(
            {"zus": acc(base_override_enabled=True, monthly_base=40000, ofe_member=False)}
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=CFG_NOINFL))
    y = result.years[1]
    assert y.balances["zus"] == pytest.approx(282600 * 0.1952)


def test_zus_ofe_split_two_growth_rates():
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance_ofe=10000,
                    monthly_base=8000,
                    ofe_member=True,
                    roi=0.06,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=CFG_NOINFL))
    y = result.years[1]
    # 19,52% * 96 000 = 18 739,20; OFE 2,92% * 96 000 = 2 803,20; reszta do ZUS
    assert y.balances["zus"] == pytest.approx(18739.2 - 2803.2)
    assert y.balances["zus:ofe"] == pytest.approx(10000 * 1.06 + 2803.2)
    assert "zus:ofe" not in result.accounts


def test_zus_ofe_capital_ignored_when_not_member():
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=100000,
                    starting_balance_ofe=50000,
                    monthly_base=8000,
                    ofe_member=False,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=CFG_NOINFL))
    y = result.years[1]
    assert y.balances["zus"] == pytest.approx(100000 * ZUS_IDX + 18739.2)
    assert "zus:ofe" not in y.balances


def test_zus_ofe_subaccount_grows_at_market_roi_passively():
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance_ofe=10000,
                    monthly_base=8000,
                    ofe_member=True,
                    roi=0.06,
                )
            },
            start=40,
            end=41,
        ),
        realization_stage(
            "Broker",
            {"broker": acc(starting_balance=1000, roi=0.02, buffer=0)},
            41,
            45,
        ),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=44, config=CFG_NOINFL))
    ofe_bal = result.years[4].balances["zus:ofe"]
    # akumulacja 40-41 (wzrost 6%), potem pasywny wzrost 6% przez lata 41-43
    assert ofe_bal == pytest.approx(10000 * 1.06**4 + 2803.2 * 1.06**3)


# --- Konwersja na emeryturę ---


def test_sdtz_projection_uses_retirement_year():
    assert sdtz_months(65) == pytest.approx(222.7)
    assert sdtz_months(65, year=2026, improvement_months_per_year=1.5) == pytest.approx(222.7)
    assert sdtz_months(65, year=2051, improvement_months_per_year=1.5) == pytest.approx(260.2)
    assert sdtz_months(60, year=2056, improvement_months_per_year=1.5) == pytest.approx(313.9)


def test_zus_conversion_uses_projected_sdtz_for_future_retirement():
    cfg = no_tax_config()
    cfg.longevity.growth_months_per_year = 1.5
    stages = [
        accumulation_stage(
            {"zus": acc(starting_balance=500000, ofe_member=False)},
            start=40,
            end=65,
        ),
        realization_stage("ZUS", {"zus": acc(monthly_pension=0)}, 65, 66),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=65, config=cfg))
    y = next(year for year in result.years if year.age == 65)
    capital = 500000 * (1 + cfg.zus.contribution_indexation) ** 25
    expected = capital / sdtz_months(65, year=2051, improvement_months_per_year=1.5)
    assert y.monthly_withdrawal == pytest.approx(expected, abs=0.01)


def test_zus_conversion_sanity_500k_at_65():
    # 500 000 / 222,7 mies. = ~2 245 zł/mies. (brutto, bez podatku)
    cfg = no_tax_config()
    stages = [
        realization_stage("ZUS", {"zus": acc(starting_balance=500000, monthly_pension=0)}, 65, 66)
    ]
    result = simulate(SimulationInput(stages=stages, max_age=65, config=cfg))
    y = result.years[0]
    assert y.monthly_withdrawal == pytest.approx(500000 / sdtz_months(65), abs=0.005)
    assert y.monthly_withdrawal == pytest.approx(2245.17, abs=0.01)
    assert y.zus_monthly == pytest.approx(y.monthly_withdrawal, abs=0.01)
    assert y.stage_name == "ZUS"


def test_zus_health_contribution_reduces_net():
    cfg = no_tax_config()
    cfg.health_rate = 0.09
    stages = [realization_stage("ZUS", {"zus": acc(monthly_pension=4000)}, 65, 66)]
    result = simulate(SimulationInput(stages=stages, max_age=65, config=cfg))
    y = result.years[0]
    assert y.withdrawals["zus"] == pytest.approx(48_000)
    assert y.health["zus"] == pytest.approx(4_320)
    assert y.health_paid == pytest.approx(4_320)
    assert y.monthly_withdrawal == pytest.approx(3_640)
    assert y.zus_monthly == pytest.approx(3_640)
    assert result.total_health == pytest.approx(4_320)
    assert result.total_withdrawn == pytest.approx(43_680)


def test_zus_waloryzacja_swiadczenia_yearly():
    cfg = no_tax_config()
    stages = [
        realization_stage("ZUS", {"zus": acc(starting_balance=500000, monthly_pension=0)}, 65, 69)
    ]
    result = simulate(SimulationInput(stages=stages, max_age=68, config=cfg))
    gross = 500000 / sdtz_months(65)
    idx = 1 + cfg.zus.pension_indexation
    assert result.years[0].monthly_withdrawal == pytest.approx(gross, abs=0.005)
    assert result.years[1].monthly_withdrawal == pytest.approx(gross * idx, abs=0.01)
    assert result.years[2].monthly_withdrawal == pytest.approx(gross * idx**2, abs=0.01)
    assert result.years[3].monthly_withdrawal == pytest.approx(gross * idx**3, abs=0.01)


def test_zus_manual_mode_not_converted():
    stages = [realization_stage("ZUS", {"zus": acc(monthly_pension=4000)}, 65, 100)]
    result = simulate(SimulationInput(stages=stages, max_age=100, config=CFG_NOINFL))
    assert result.years[0].monthly_withdrawal == pytest.approx(3820.0)
    assert result.warnings == []


def test_zus_conversion_ignores_manual_override():
    cfg = no_tax_config()
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=500000,
                    monthly_base=8000,
                    ofe_member=False,
                )
            },
            start=40,
            end=65,
        ),
        realization_stage("ZUS", {"zus": acc(monthly_pension=4000)}, 65, 100),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=100, config=cfg))
    y = next(y for y in result.years if y.age == 65)
    assert y.monthly_withdrawal == pytest.approx(4000)
    # kapitał nie został skonsumowany — zostaje na koncie ZUS
    assert y.balances["zus"] > 500000


# --- Ostrzeżenia ---


def test_zus_warning_zero_capital():
    stages = [realization_stage("ZUS", {"zus": acc(monthly_pension=0)}, 65, 100)]
    result = simulate(SimulationInput(stages=stages, max_age=100, config=CFG_NOINFL))
    assert any("brak zgromadzonego kapitału" in w for w in result.warnings)


def test_zus_warning_below_min_emerytura():
    cfg = no_tax_config()
    stages = [
        realization_stage("ZUS", {"zus": acc(starting_balance=50000, monthly_pension=0)}, 65, 100)
    ]
    result = simulate(SimulationInput(stages=stages, max_age=100, config=cfg))
    pension = 50000 / sdtz_months(65)
    assert pension < cfg.zus.min_pension
    assert any("niższa od emerytury minimalnej" in w for w in result.warnings)


def test_zus_warning_before_retirement_age():
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=500000,
                    monthly_base=8000,
                    ofe_member=False,
                )
            },
            start=40,
            end=55,
        ),
        realization_stage("ZUS", {"zus": acc(monthly_pension=0)}, 55, 100),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=100, config=CFG_NOINFL))
    assert any("przed powszechnym wiekiem emerytalnym" in w for w in result.warnings)


# --- Wiek emerytalny wg płci (kobiety 60, mężczyźni 65) ---


def test_zus_warning_male_below_65():
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=500000,
                    monthly_base=8000,
                    ofe_member=False,
                )
            },
            start=40,
            end=62,
        ),
        realization_stage("ZUS", {"zus": acc(monthly_pension=0)}, 62, 100),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=100, gender="m", config=CFG_NOINFL))
    assert any("przed powszechnym wiekiem emerytalnym (65 r.ż.)" in w for w in result.warnings)


def test_zus_no_warning_female_from_62():
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=500000,
                    monthly_base=8000,
                    ofe_member=False,
                )
            },
            start=40,
            end=62,
        ),
        realization_stage("ZUS", {"zus": acc(monthly_pension=0)}, 62, 100),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=100, gender="f", config=CFG_NOINFL))
    assert not any("przed powszechnym wiekiem emerytalnym" in w for w in result.warnings)


def test_zus_warning_female_below_60():
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=500000,
                    monthly_base=8000,
                    ofe_member=False,
                )
            },
            start=40,
            end=58,
        ),
        realization_stage("ZUS", {"zus": acc(monthly_pension=0)}, 58, 100),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=100, gender="f", config=CFG_NOINFL))
    assert any("przed powszechnym wiekiem emerytalnym (60 r.ż.)" in w for w in result.warnings)


def test_zus_pension_independent_of_gender():
    # Emerytura = kapitał / ŚDTŻ(wiek) — wspólna tablica dla obu płci.
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=400000,
                    monthly_base=8000,
                    ofe_member=False,
                )
            },
            start=40,
            end=65,
        ),
        realization_stage("ZUS", {"zus": acc(monthly_pension=0)}, 65, 70),
    ]
    result_k = simulate(SimulationInput(stages=stages, max_age=70, gender="f", config=CFG_NOINFL))
    result_m = simulate(SimulationInput(stages=stages, max_age=70, gender="m", config=CFG_NOINFL))
    pension_k = next(y for y in result_k.years if y.age == 65).monthly_withdrawal
    pension_m = next(y for y in result_m.years if y.age == 65).monthly_withdrawal
    assert pension_k == pytest.approx(pension_m)
    assert pension_k > 0


# --- Waloryzacja per etap (override globalnej z Konfiguracji) ---


def test_zus_waloryzacja_skladek_override_accumulation():
    cfg = no_tax_config()
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=100000,
                    monthly_base=8000,
                    ofe_member=False,
                    contribution_indexation=0.03,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=cfg))
    assert result.years[1].balances["zus"] == pytest.approx(100000 * 1.03 + 18739.2)


def test_zus_waloryzacja_swiadczenia_override_realization():
    cfg = no_tax_config()
    stages = [
        realization_stage(
            "ZUS",
            {
                "zus": acc(
                    starting_balance=500000,
                    monthly_pension=0,
                    pension_indexation=0.05,
                )
            },
            65,
            68,
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=67, config=cfg))
    gross = 500000 / sdtz_months(65)
    assert result.years[1].monthly_withdrawal == pytest.approx(gross * 1.05, abs=0.01)
    assert result.years[2].monthly_withdrawal == pytest.approx(gross * 1.05**2, abs=0.01)


def test_zus_waloryzacja_falls_back_to_global():
    cfg = no_tax_config()
    cfg.zus.contribution_indexation = 0.02
    stages = [
        accumulation_stage(
            {
                "zus": acc(
                    base_override_enabled=True,
                    starting_balance=100000,
                    monthly_base=8000,
                    ofe_member=False,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=cfg))
    assert result.years[1].balances["zus"] == pytest.approx(100000 * 1.02 + 18739.2)


def test_private_wealth_is_end_of_year_without_zus():
    stages = [
        accumulation_stage(
            {
                "broker": acc(starting_balance=100_000, roi=0.05),
                "zus": acc(starting_balance=400_000),
            },
            start=40,
            end=42,
        )
    ]
    result = simulate(
        SimulationInput(stages=stages, max_age=41, monthly_gross=8_000, config=CFG_NOINFL)
    )
    first = result.years[0]
    assert first.private_wealth == pytest.approx(105_000)
    assert first.ending_balances["zus"] > 400_000

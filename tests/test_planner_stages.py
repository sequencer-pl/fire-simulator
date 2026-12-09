"""Stage building: B2B ZUS base, Barista/Coast phases and their warnings."""

import pytest

import app.simulation.planner as P
from app.simulation.cashflow import lifestyle_monthly_net
from app.simulation.config import default_config
from app.simulation.engine import simulate
from app.simulation.planner import (
    WizardAnswers,
)
from app.simulation.planner.solvers import _plan_single
from tests.planner_support import answers, plan


def test_b2b_zus_uses_flat_base():
    cfg = default_config()
    a = answers(employment="b2b", gross_monthly=25_000)
    data = P.build_stages(a)
    zus_acc = data.stages[0].accounts["zus"]
    assert zus_acc.monthly_base == pytest.approx(cfg.zus.b2b_base_monthly)
    assert zus_acc.base_override_enabled is True


def test_b2b_ulga_lowers_zus_base_only_for_its_months():
    def zus_base(mode: str) -> float:
        a = answers(
            employment="b2b", b2b_tax_form="lump_sum", b2b_zus_mode=mode, b2b_zus_months_left=6
        )
        zus_acc = P.build_stages(a).stages[0].accounts["zus"]
        assert zus_acc.base_override_enabled is True
        return zus_acc.monthly_base

    assert 0.0 < zus_base("startup_relief") < zus_base("full")


def test_b2b_custom_zero_base_stays_zero():
    a = answers(
        employment="b2b",
        b2b_tax_form="lump_sum",
        b2b_zus_mode="custom",
        b2b_custom_zus_base=0.0,
    )
    data = P.build_stages(a)
    zus_acc = data.stages[0].accounts["zus"]
    assert zus_acc.base_override_enabled is True
    assert zus_acc.monthly_base == pytest.approx(0.0)


def test_b2b_timeboxed_ulga_uses_horizon_average():
    a = answers(
        age_now=30,
        retire_early_age=55,
        employment="b2b",
        b2b_tax_form="lump_sum",
        b2b_zus_mode="startup_relief",
        b2b_zus_months_left=6,
    )
    cfg = default_config()
    data = P.build_stages(a)
    zus_acc = data.stages[0].accounts["zus"]
    # 6 miesięcy ulgi na 300-miesięcznym horyzoncie.
    expected = cfg.zus.b2b_base_monthly * (300 - 6) / 300
    assert zus_acc.monthly_base == pytest.approx(expected)


def test_b2b_timeboxed_ulga_short_horizon():
    a = answers(
        age_now=54,
        retire_early_age=55,
        employment="b2b",
        b2b_tax_form="lump_sum",
        b2b_zus_mode="startup_relief",
        b2b_zus_months_left=6,
    )
    cfg = default_config()
    data = P.build_stages(a)
    zus_acc = data.stages[0].accounts["zus"]
    assert zus_acc.monthly_base == pytest.approx(cfg.zus.b2b_base_monthly / 2)


def test_b2b_sickness_does_not_change_zus_base():
    without = P.build_stages(
        answers(employment="b2b", b2b_tax_form="lump_sum", b2b_zus_mode="full")
    )
    with_sick = P.build_stages(
        answers(
            employment="b2b",
            b2b_tax_form="lump_sum",
            b2b_zus_mode="full",
            b2b_sickness=True,
        )
    )
    assert with_sick.stages[0].accounts["zus"].monthly_base == pytest.approx(
        without.stages[0].accounts["zus"].monthly_base
    )


def _lifestyle_series(result, data):
    from app.simulation.summary import realization_window

    start, end = realization_window(data)
    return [
        lifestyle_monthly_net(data, year)
        for year in simulate(data).years
        if start <= year.age < end
    ]


def test_barista_lifestyle_does_not_overshoot_after_part_time_gross_fix():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 500_000},
        savings=3_000,
        use_broker=True,
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=45,
        semi_fire_net_monthly=4_500,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=85,
        allocations={"broker": 100},
        voluntary_health=False,
    )
    r = _plan_single(1, a)
    data, proj = r[0], r[1]
    values = _lifestyle_series(r[3], data)
    assert values
    assert min(values) == pytest.approx(proj.min_monthly, abs=1.0)
    # Lata Baristy nie mogą wypłacać znacząco więcej niż cel. Solver działa
    # per etap i gwarantuje minimum; niewielkie odchylenie w górę wynika
    # z podatków w różnych latach.
    barista_years = [
        lifestyle_monthly_net(data, year) for year in simulate(data).years if 45 <= year.age < 55
    ]
    assert all(value >= proj.min_monthly - 1.0 for value in barista_years)
    assert max(barista_years) - proj.min_monthly < 50.0


def test_coast_does_not_add_new_ppk_contributions():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 100_000},
        savings=3_000,
        use_ppk=True,
        ppk_contributions=True,
        semi_fire_enabled=True,
        semi_fire_mode="coast",
        semi_fire_age=45,
        semi_fire_net_monthly=4_500,
        semi_fire_savings_monthly=500,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=85,
    )
    data = P.build_stages(a)
    coast = next(s for s in data.stages if s.name.startswith("Coast FIRE"))
    assert "ppk" not in coast.accounts or coast.accounts["ppk"].monthly_base == 0
    assert "zus" in coast.accounts and coast.accounts["zus"].monthly_base > 0


def test_coast_is_not_reported_as_missing_stage():
    a = answers(
        semi_fire_enabled=True,
        semi_fire_mode="coast",
        semi_fire_age=45,
        semi_fire_net_monthly=4500,
        semi_fire_savings_monthly=500,
        retire_early_age=55,
    )
    r = plan(1, a)
    assert not any("nie został uwzględniony" in w for w in r.projection.warnings)


def test_b2b_warnings_explain_limited_zus_relief():
    from app.simulation.planner import PlanProjection
    from app.simulation.planner.solvers import _append_b2b_warning

    cases = (("startup_relief", "ulga na start"), ("preferential", "mały/preferencyjny"))
    for mode, phrase in cases:
        answers = WizardAnswers(employment="b2b", b2b_zus_mode=mode)
        projection = PlanProjection(met=True)
        _append_b2b_warning(projection, answers)
        assert any(phrase in warning for warning in projection.warnings)


def test_coast_warning_flags_salary_below_target():
    from app.simulation.planner import PlanProjection
    from app.simulation.planner.solvers import _append_coast_warning

    answers = WizardAnswers(
        semi_fire_enabled=True,
        semi_fire_mode="coast",
        semi_fire_net_monthly=2_000,
        semi_fire_savings_monthly=0,
    )
    projection = PlanProjection(met=True, min_monthly=5_000)
    _append_coast_warning(projection, answers, 5_000)
    assert any("Brakuje ok." in warning for warning in projection.warnings)


@pytest.mark.parametrize("tax_form", ["lump_sum", "flat", "scale"])
def test_b2b_ikze_contribution_gets_tax_relief(tax_form):
    """B2B w każdej formie opodatkowania: wpłata na IKZE daje ulgę."""
    a = answers(
        employment="b2b",
        b2b_tax_form=tax_form,
        gross_monthly=20_000,
        use_ikze=True,
        savings=2_000,
        allocations={"ikze": 100},
    )
    assert simulate(P.build_stages(a)).total_tax_refund > 0

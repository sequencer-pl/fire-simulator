"""Wizard plan paths 1–3, market scenarios and input hygiene."""

import pytest
from pydantic import ValidationError

import app.simulation.planner as P
from app.simulation.config import default_config
from app.simulation.engine import simulate
from app.simulation.planner import (
    WizardAnswers,
)
from app.simulation.planner.solvers import SURPLUS_TOLERANCE, _evaluate, _solve_re, _vary_re
from app.simulation.schemas import SimulationInput
from tests.planner_support import answers, plan


@pytest.mark.parametrize("path", [1, 2, 3])
@pytest.mark.slow
def test_all_paths_return_valid_input(path):
    target = 6000 if path in (2, 3) else None
    r = plan(path, answers(), target)
    data: SimulationInput = r.input
    assert data.stages
    assert data.gender == "m"
    order = [(s.stage_type, s.start_age, s.end_age) for s in data.stages]
    # Stages are chronological; consecutive realizations (bridge + ZUS) may overlap.
    for (t1, _s1, e1), (t2, s2, _e2) in zip(order, order[1:], strict=False):
        assert t2 == "accumulation" or t2 == "withdrawal"
        assert e1 <= s2 or (t1 == "withdrawal" and t2 == "withdrawal")
    assert order[-1][0] == "withdrawal"


def test_path1_has_bridge_when_re_below_retirement():
    r = plan(1, answers(retire_early_age=55))
    stages = r.input.stages
    assert stages[0].stage_type == "accumulation"
    bridge = [s for s in stages if s.origin_stage_id == stages[1].origin_stage_id]
    # The bridge is one logical stage split at the PPK qualifying age.
    assert [(s.start_age, s.end_age) for s in bridge] == [(55, 60), (60, 65)]
    for segment in bridge:
        assert segment.stage_type == "withdrawal"
        assert "zus" not in segment.accounts
        assert {"ppk", "broker"} <= set(segment.accounts)
    rest = stages[1 + len(bridge) :]
    assert [s.stage_type for s in rest] == ["withdrawal", "withdrawal"]
    supplement, zus_stage = rest
    assert supplement.start_age == 65
    assert "zus" not in supplement.accounts
    assert set(zus_stage.accounts) == {"zus"}
    assert zus_stage.start_age == 65


@pytest.mark.slow
def test_no_bridge_when_re_equals_retirement():
    r = plan(1, answers(retire_early_age=65))
    types = [s.stage_type for s in r.input.stages]
    assert types == ["accumulation", "withdrawal", "withdrawal"]
    bridge, zus_stage = r.input.stages[1], r.input.stages[2]
    assert bridge.start_age == bridge.end_age - (96 - 65)
    assert bridge.start_age == zus_stage.start_age == 65


@pytest.mark.slow
def test_accumulation_includes_zus_and_ppk():
    r = plan(1, answers())
    stage_a = r.input.stages[0]
    assert "zus" in stage_a.accounts
    assert "ppk" in stage_a.accounts
    assert stage_a.accounts["ppk"].monthly_base == 8000
    assert stage_a.accounts["ppk"].employee_pct == 0.02


def test_only_used_accounts_appear():
    r = plan(1, answers())
    stage_a = r.input.stages[0]
    assert "deposit" not in stage_a.accounts
    assert "crypto" not in stage_a.accounts
    r2 = plan(1, answers(use_deposit=True, use_crypto=True, capital={"deposit": 5000}))
    stage_a2 = r2.input.stages[0]
    assert "deposit" in stage_a2.accounts
    assert "crypto" in stage_a2.accounts


@pytest.mark.slow
def test_advanced_instruments_ok():
    r = plan(
        1,
        answers(
            use_ikze=True,
            use_ike=True,
            use_oipe=True,
            use_oki_inw=True,
            use_oki_osk=True,
            capital={"ikze": 20000, "ike": 50000},
        ),
    )
    stage_a = r.input.stages[0]
    for k in ("ikze", "ike", "oipe", "oki_inw", "oki_osk"):
        assert k in stage_a.accounts


@pytest.mark.slow
def test_b2b_ikze_limit_field():
    r = plan(1, answers(employment="b2b", use_ikze=True, capital={"ikze": 1000}))
    ikze = r.input.stages[0].accounts["ikze"]
    assert ikze.ikze_limit == "self_employed"


@pytest.mark.slow
def test_realization_mirrors_accumulation():
    r = plan(1, answers())
    acc = set(r.input.stages[0].accounts)
    bridge = set(r.input.stages[1].accounts)
    zus_stage = set(r.input.stages[-1].accounts)
    # The non-ZUS portfolio is realized from the FIRE age; ZUS stays in
    # its own realization stage — together they mirror the accumulation set.
    assert set(zus_stage) == {"zus"}
    assert bridge | zus_stage == acc


def test_capital_seeded_even_without_stage_a():
    a = WizardAnswers(
        gender="m",
        age_now=60,
        employment="not_working",
        gross_monthly=0,
        capital={"broker": 400_000},
        plan_end_age=90,
        savings=0,
    )
    r = plan(1, a)
    assert r.projection.min_monthly > 0
    assert r.input.stages[-1].stage_type == "withdrawal"


def test_bridge_realization_starts_at_fire_age():
    r = plan(1, answers(retire_early_age=55))
    bridge = r.input.stages[1]
    assert bridge.stage_type == "withdrawal"
    assert bridge.start_age == 55


def test_path1_guarantees_constant_target():
    r = plan(1, answers())
    p = r.projection
    assert p.met
    assert p.target_monthly > 0
    assert p.exhaust_age is None
    # The gross-up drives the year-min up to the target: the guaranteed
    # take-home equals the reported target (mean above from portfolio growth).
    assert abs(p.min_monthly - p.target_monthly) < 2
    assert p.mean_monthly >= p.min_monthly


@pytest.mark.slow
def test_path1_replay_keeps_guarantee():
    r = plan(1, answers())
    data: SimulationInput = r.input
    W = r.projection.target_monthly
    assert any(
        s.withdrawal_target_gross_monthly > 0 for s in data.stages if s.stage_type == "withdrawal"
    )
    res = simulate(data)
    months = [
        y.monthly_withdrawal
        for y in res.years
        if any(
            s.start_age <= y.age < s.end_age and "zus" not in s.accounts
            for s in data.stages
            if s.stage_type == "withdrawal"
        )
    ]
    assert min(months) >= W - 2


@pytest.mark.slow
def test_realization_overlap_zus_starts_at_pension_age():
    r = plan(1, answers())
    stages = r.input.stages
    bridge_id = stages[1].origin_stage_id
    bridge_end = max(s.end_age for s in stages if s.origin_stage_id == bridge_id)
    supplement, zus = [s for s in stages[1:] if s.origin_stage_id != bridge_id]
    bridge = stages[1]
    assert bridge_end == 65
    assert supplement.start_age == 65
    assert zus.start_age == 65
    assert bridge.start_age < zus.start_age


def test_guarantee_sane_on_path1():
    r = plan(1, answers())
    p = r.projection
    assert p.min_monthly <= p.mean_monthly
    assert p.min_monthly > 0
    assert p.final_wealth >= 0


def test_exhaust_reported_when_plan_runs_out():
    a = WizardAnswers(
        gender="m",
        age_now=70,
        employment="not_working",
        gross_monthly=0,
        capital={"broker": 10_000},
        plan_end_age=101,
        savings=0,
    )
    r = plan(1, a)
    # tiny capital over 30 years cannot keep a meaningful annuity to the end
    assert r.projection.min_monthly < 500


@pytest.mark.slow
def test_path2_solves_required_savings():
    target = 15_000
    r = plan(2, answers(allocations={"broker": 100}), target)
    assert r.solved.feasible
    assert r.solved.savings_monthly > 0
    assert r.projection.met
    assert r.projection.min_monthly >= target - 1


@pytest.mark.slow
def test_path2_oki_asset_tax_does_not_break_solver():
    # OKI's 0.85% asset tax grows with the balance: at very high savings the
    # net payout can drop below the target, so the "provably sufficient" upper
    # bound is unreachable. The solver must still find the feasible low range.
    a = WizardAnswers(
        gender="m",
        age_now=40,
        employment="employee",
        gross_monthly=12_000,
        plan_end_age=77,
        savings=1000,
        retire_early_age=55,
        retirement_age=65,
        assumptions="base",
        strategy="balanced",
        allocations={"ike": 45.23, "ikze": 18.09, "oki_inw": 36.68},
    )
    r = plan(2, a, 4000)
    assert r.solved.feasible
    assert r.solved.savings_monthly < 5000
    assert r.projection.met
    assert r.projection.min_monthly >= 4000 - 1


def test_path2_pool_estimate_survives_oki_asset_tax():
    a = WizardAnswers(
        gender="m",
        age_now=40,
        employment="employee",
        gross_monthly=12_000,
        plan_end_age=77,
        savings=1000,
        retire_early_age=55,
        retirement_age=65,
        assumptions="base",
        strategy="balanced",
    )
    estimate = P.estimate_pool_monthly(a, 2, 4000)
    assert 0 < estimate < 5000


def test_path2_zero_savings_when_already_met():
    # Big capital already guarantees the target with no extra savings.
    r = plan(
        2,
        answers(
            savings=0,
            allocations={"broker": 100},
            capital={"broker": 2_000_000},
        ),
        6000,
    )
    assert r.solved.feasible
    assert r.solved.savings_monthly == 0
    assert r.projection.met


@pytest.mark.slow
def test_path2_pct_conversion():
    r = plan(2, answers(), 15_000)
    assert r.solved.savings_pct is not None
    assert r.net_monthly is not None


def test_path2_returns_amount_even_when_exceeds_income():
    # No income cap: a "need to save more than the salary" is a signal, not an
    # error — surface it as a % of pay and a warning.
    r = plan(2, answers(), 99_000)
    assert r.solved.feasible
    assert r.solved.savings_monthly > answers().gross_monthly
    assert r.solved.savings_pct is not None
    assert r.projection.met
    assert any("przekraczają" in w for w in r.projection.warnings)


def test_path2_no_income_solves_amount():
    a = WizardAnswers(
        gender="m",
        age_now=35,
        employment="not_working",
        gross_monthly=0,
        capital={"cash": 30_000},
        plan_end_age=90,
        savings=0,
        allocations={"broker": 100},
        use_broker=True,
    )
    r = plan(2, a, 4000)
    assert r.solved.feasible
    assert r.solved.savings_monthly > 0
    assert r.solved.savings_pct is None
    assert r.projection.met


ZUS_OMITTED_WARNING = (
    "Plan nie uwzględnia kapitału ZUS zgromadzonego do tej pory. "
    "Emerytura jest liczona tylko ze składek od dziś, więc wynik może być zaniżony."
)


def test_omitted_zus_capital_warns_when_new_contributions_exist():
    r = plan(1, answers(zus_capital_omitted=True))
    assert ZUS_OMITTED_WARNING in r.projection.warnings


def test_known_zus_capital_or_deliberate_zero_does_not_warn():
    r = plan(1, answers(zus_capital_omitted=False, capital={"broker": 100_000}))
    assert ZUS_OMITTED_WARNING not in r.projection.warnings


def test_omitted_zus_capital_without_new_contributions_does_not_warn():
    a = WizardAnswers(
        gender="m",
        age_now=35,
        employment="not_working",
        gross_monthly=0,
        capital={"broker": 200_000},
        savings=0,
        zus_capital_omitted=True,
    )
    r = plan(1, a)
    assert ZUS_OMITTED_WARNING not in r.projection.warnings


def test_omitted_zus_capital_metadata_does_not_change_numbers():
    known = plan(1, answers(zus_capital_omitted=False))
    omitted = plan(1, answers(zus_capital_omitted=True))
    assert omitted.projection.min_monthly == pytest.approx(known.projection.min_monthly)
    assert omitted.solved.feasible == known.solved.feasible
    assert omitted.solved.savings_monthly == known.solved.savings_monthly


@pytest.mark.slow
def test_omitted_zus_capital_warning_covers_all_scenarios():
    r = plan(1, answers(zus_capital_omitted=True), scenarios=True)
    assert ZUS_OMITTED_WARNING in r.projection.warnings
    for projection in r.scenario_projections.values():
        assert ZUS_OMITTED_WARNING in projection.warnings


def test_unemployed_savings_create_accumulation_stage():
    a = WizardAnswers(
        gender="m",
        age_now=35,
        employment="not_working",
        gross_monthly=0,
        savings=2000,
        plan_end_age=90,
        allocations={"broker": 100},
        use_broker=True,
    )
    data = P.build_stages(a)
    assert data.stages[0].stage_type == "accumulation"


def test_wizard_longevity_growth_overrides_preset_value():
    a = answers(assumptions="base", life_expectancy_growth_months_per_year=2.0)
    data = P.build_stages(a)
    assert data.config.longevity.growth_months_per_year == pytest.approx(2.0)


def test_wizard_longevity_growth_defaults_to_preset_value():
    a = answers(assumptions="base")
    data = P.build_stages(a)
    assert data.config.longevity.growth_months_per_year == pytest.approx(1.5)


def test_wizard_realne_uses_saved_base_config():
    base = default_config()
    base.inflation = 0.07
    base.zus.contribution_indexation = 0.0
    base.limits.ike_annual = 50_000
    a = answers(assumptions="base", base_config=base)
    data = P.build_stages(a)
    assert data.config.inflation == pytest.approx(0.07)
    assert data.config.zus.contribution_indexation == pytest.approx(0.0)
    assert data.config.limits.ike_annual == pytest.approx(50_000)


def test_wizard_market_overlay_keeps_saved_structural_config():
    base = default_config()
    base.tax_free_amount = 12_345
    base.zus.contribution_indexation = 0.02
    a = answers(assumptions="conservative", base_config=base)
    data = P.build_stages(a)
    assert data.config.tax_free_amount == pytest.approx(12_345)
    assert data.config.zus.contribution_indexation == pytest.approx(0.01)
    assert data.config.inflation == pytest.approx(base.inflation + 0.01)


def test_path3_finds_earliest_fire_age():
    a = answers(
        savings=1500,
        allocations={"broker": 100},
        capital={"broker": 1_000_000},
    )
    r = plan(3, a, 6000)
    assert r.solved.feasible
    assert r.solved.retire_early_age is not None
    re = r.solved.retire_early_age
    assert answers().age_now < re <= answers().retire_early_age
    assert r.projection.met


def test_path3_reports_budget_affordable_at_found_fire_age():
    a = answers(
        savings=1500,
        allocations={"broker": 100},
        capital={"broker": 1_000_000},
    )
    r = plan(3, a, 6000, scenarios=False)
    affordable = r.solved.affordable_monthly

    # Wiek FIRE to pełne lata — przy celu zostaje zapas, który plan
    # pokazuje jako wyższy budżet możliwy w tym samym wieku.
    assert affordable is not None and affordable > 6000
    at_fire = _vary_re(a, r.solved.retire_early_age)
    assert _evaluate(at_fire, affordable).met
    assert not _evaluate(at_fire, affordable + 2 * SURPLUS_TOLERANCE).met


def test_path3_monotonic_in_re():
    a = answers()
    prev = -1.0
    for re in range(31, 66, 5):
        m = _evaluate(_vary_re(a, re), None).min_monthly
        assert m >= prev
        prev = m


def test_path3_can_find_fire_after_statutory_age():
    r = plan(3, answers(), 99_000)
    assert r.solved.feasible
    assert r.solved.retire_early_age is not None
    assert r.solved.retire_early_age > answers().retire_early_age


def test_path3_infeasible():
    r = plan(3, answers(), 1_000_000_000)
    assert not r.solved.feasible


def test_path3_no_income_uses_capital():
    a = WizardAnswers(
        gender="m",
        age_now=30,
        employment="not_working",
        gross_monthly=0,
        capital={"broker": 1_000_000},
        savings=0,
    )
    r = plan(3, a, 4000)
    assert r.solved.feasible
    assert r.solved.retire_early_age is not None
    assert r.projection.met


@pytest.mark.slow
def test_scenarios_cover_all_three_and_are_internally_consistent():
    r = plan(1, answers(capital={"broker": 100_000}), None, scenarios=True)
    keys = ["conservative", "base", "optimistic"]
    assert list(r.scenarios) == keys
    assert list(r.scenario_projections) == keys
    assert list(r.scenario_solved) == keys
    assert list(r.scenario_inputs) == keys
    for key in keys:
        summary = r.scenarios[key]
        proj = r.scenario_projections[key]
        solved = r.scenario_solved[key]
        assert summary.assumptions == key
        assert summary.feasible == (solved.feasible and proj.met)
        assert summary.payout_monthly == pytest.approx(round(proj.min_monthly))
        assert summary.final_wealth == pytest.approx(proj.final_wealth)
        assert summary.peak_wealth == pytest.approx(proj.peak_wealth)


@pytest.mark.slow
def test_scenarios_payout_ordering_path1():
    r = plan(1, answers(capital={"broker": 200_000}), None, scenarios=True)
    payouts = [r.scenarios[k].payout_monthly for k in ("conservative", "base", "optimistic")]
    assert payouts[0] < payouts[1] < payouts[2]


@pytest.mark.slow
def test_scenarios_savings_ordering_path2():
    r = plan(2, answers(), 6000, scenarios=True)
    savings = [r.scenarios[k].savings_monthly for k in ("conservative", "base", "optimistic")]
    assert savings[0] > savings[1] > savings[2]
    assert r.scenario_solved["base"].savings_monthly == pytest.approx(r.solved.savings_monthly)
    for k in ("conservative", "base", "optimistic"):
        assert r.scenario_solved[k].feasible
        assert r.scenario_projections[k].met


@pytest.mark.slow
def test_auto_allocation_path3_invests_pool_without_cash_warning():
    a = answers(
        allocations={},
        savings=4_000,
        capital={"broker": 100_000, "zus": 200_000},
    )
    r = plan(3, a, 4_000, scenarios=False, extend_chart=False)
    acc = next(s for s in r.input.stages if s.stage_type == "accumulation")
    non_cash = sum(
        c.annual_contribution for k, c in acc.accounts.items() if k not in ("cash", "ppk")
    )
    assert non_cash == pytest.approx(4_000 * 12, abs=1.0)
    assert "cash" not in acc.accounts or acc.accounts["cash"].annual_contribution < 1.0
    assert not any(w.startswith("Z oszczędności") for w in r.projection.warnings)


@pytest.mark.slow
def test_scenarios_fire_age_ordering_path3():
    a = answers(
        savings=1500,
        allocations={"broker": 100},
        capital={"broker": 1_000_000},
    )
    r = plan(3, a, 6000, scenarios=True)
    ages = [r.scenarios[k].retire_early_age for k in ("conservative", "base", "optimistic")]
    assert all(age is not None for age in ages)
    assert ages[0] > ages[1] > ages[2]


@pytest.mark.slow
def test_scenario_selected_in_answers_reuses_main_result():
    a = answers(assumptions="conservative", capital={"broker": 100_000})
    r = plan(1, a, None, scenarios=True)
    assert r.scenario_projections["conservative"] == r.projection
    assert r.scenario_solved["conservative"] == r.solved


def test_bisection_converges_accuracy():
    target = 12_000
    r = plan(2, answers(allocations={"broker": 100}), target)
    assert r.projection.min_monthly >= target - 1


def test_invalid_answers_rejected():
    with pytest.raises(ValidationError):
        WizardAnswers(age_now=200)
    with pytest.raises(ValidationError):
        WizardAnswers(employment="xyz")


def test_missing_target_raises():
    with pytest.raises(ValueError):
        plan(2, answers())


def test_path3_barista_is_never_silently_dropped():
    a = WizardAnswers(
        gender="m",
        age_now=40,
        employment="employee",
        gross_monthly=8_000,
        capital={"broker": 500_000},
        savings=8_000,
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=48,
        semi_fire_net_monthly=3_000,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=85,
    )
    r = plan(3, a, 3_000)
    assert r.solved.retire_early_age is not None
    assert r.solved.retire_early_age > 48
    assert any(stage.part_time_net_monthly > 0 for stage in r.input.stages)


def test_solve_re_rejects_semi_fire_beyond_horizon():
    a = WizardAnswers(
        gender="m",
        age_now=40,
        employment="employee",
        gross_monthly=12_000,
        capital={"broker": 500_000},
        savings=3_000,
        use_broker=True,
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=85,
        semi_fire_net_monthly=4_500,
        retire_early_age=85,
        plan_end_age=85,
        allocations={"broker": 100},
    )
    assert _solve_re(a, 5_000) == (None, False)

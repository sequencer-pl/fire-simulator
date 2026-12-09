"""Wizard solvers: budget target after obligations, redirects, withdrawal policy."""

import pytest
from pydantic import ValidationError

import app.simulation.planner as P
from app.simulation.cashflow import lifestyle_monthly_net
from app.simulation.config import default_config
from app.simulation.engine import simulate
from app.simulation.planner import WizardAnswers, suggest_allocations
from app.simulation.planner.allocation import _resolve_allocation
from app.simulation.planner.solvers import (
    _append_cash_warning,
    _savings_upper_bound,
    _solve_savings,
    _solve_stage_targets,
)
from app.simulation.planner.stages import _validate_logical_stages
from app.simulation.schemas import AccountConfig, SimulationInput, StageInput, TemporaryObligation
from tests.planner_support import answers, plan


def test_target_is_budget_after_obligations():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=85,
        allocations={"broker": 100},
        voluntary_health=False,
        obligations=[
            TemporaryObligation(
                name="Kredyt",
                monthly=2_000,
                start_age=55,
                end_age=60,
                redirect_to_savings=True,
            )
        ],
    )
    r = plan(2, a, 3_000)
    assert r.projection.target_monthly == pytest.approx(3_000)
    assert r.projection.min_monthly == pytest.approx(3_000, abs=1.0)
    assert r.projection.min_lifestyle_monthly == pytest.approx(3_000, abs=1.0)
    result = simulate(r.input)
    y55 = next(year for year in result.years if year.age == 55)
    y60 = next(year for year in result.years if year.age == 60)
    assert lifestyle_monthly_net(r.input, y55) >= 2_999
    # W latach z zobowiązaniem portfel dokłada 2 000 zł do budżetu.
    assert y55.monthly_withdrawal >= 4_900
    assert y60.monthly_withdrawal <= 3_100
    assert y55.monthly_withdrawal > y60.monthly_withdrawal
    names = [stage.name for stage in r.input.stages if stage.stage_type == "withdrawal"]
    assert any("z zobowiązaniem" in name for name in names)
    assert any("po zobowiązaniu" in name for name in names)


def test_barista_obligation_target_below_part_time_gross_is_feasible():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 2_000_000},
        savings=0,
        use_broker=True,
        retire_early_age=50,
        plan_end_age=85,
        allocations={"broker": 100},
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=45,
        semi_fire_net_monthly=5_000,
        obligations=[
            TemporaryObligation(
                name="Zobowiązanie",
                monthly=6_000,
                start_age=45,
                end_age=50,
                redirect_to_savings=False,
            )
        ],
    )
    for target in (500, 1_000, 2_000):
        r = plan(2, a, target)
        assert r.projection.met
        assert r.projection.min_monthly >= target - 1


def test_budget_target_is_monotonic_with_barista_obligation():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 2_000_000},
        savings=0,
        use_broker=True,
        retire_early_age=50,
        plan_end_age=85,
        allocations={"broker": 100},
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=45,
        semi_fire_net_monthly=5_000,
        obligations=[
            TemporaryObligation(
                name="Zobowiązanie",
                monthly=6_000,
                start_age=45,
                end_age=50,
                redirect_to_savings=False,
            )
        ],
    )
    results = [plan(2, a, target).projection.met for target in (500, 1_000, 2_000)]
    assert results == [True, True, True]


def test_overlapping_obligations_keep_budget_target():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=85,
        allocations={"broker": 100},
        obligations=[
            TemporaryObligation(name="A", monthly=2_000, start_age=55, end_age=62),
            TemporaryObligation(name="B", monthly=1_500, start_age=58, end_age=70),
            TemporaryObligation(name="C", monthly=500, start_age=60, end_age=61),
        ],
    )
    r = plan(2, a, 3_000)
    assert r.projection.met
    assert r.projection.min_monthly == pytest.approx(3_000, abs=1.0)
    result = simulate(r.input)
    budgets = [lifestyle_monthly_net(r.input, year) for year in result.years if 55 <= year.age < 85]
    assert min(budgets) >= 2_999


def test_solver_returned_input_matches_result_when_infeasible():
    a = answers(
        age_now=54,
        gross_monthly=5_000,
        capital={},
        savings=0,
        use_broker=True,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        obligations=[TemporaryObligation(name="Zob", monthly=8_000, start_age=55, end_age=60)],
    )
    data = P.build_stages(a)
    result = _solve_stage_targets(data, 3_000)
    replay = simulate(data, None)
    values = [lifestyle_monthly_net(data, year) for year in replay.years if 55 <= year.age < 85]
    assert min(values) == pytest.approx(
        min(lifestyle_monthly_net(data, year) for year in result.years if 55 <= year.age < 85),
        abs=0.02,
    )
    assert replay.total_withdrawn == pytest.approx(result.total_withdrawn, abs=0.02)
    assert replay.final_wealth == pytest.approx(result.final_wealth, abs=0.02)


def test_coast_warning_flags_deficit_even_without_target():
    from app.simulation.planner import PlanProjection
    from app.simulation.planner.solvers import _append_coast_warning

    a = WizardAnswers(
        age_now=40,
        semi_fire_enabled=True,
        semi_fire_mode="coast",
        semi_fire_age=45,
        semi_fire_net_monthly=1_000,
        semi_fire_savings_monthly=0,
        retire_early_age=55,
        obligations=[TemporaryObligation(name="Zob", monthly=2_000, start_age=45, end_age=50)],
    )
    projection = PlanProjection(met=True, min_monthly=0)
    _append_coast_warning(projection, a, None)
    assert any("Brakuje ok." in warning for warning in projection.warnings)


def test_coast_warning_includes_obligations():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        semi_fire_enabled=True,
        semi_fire_mode="coast",
        semi_fire_age=45,
        semi_fire_net_monthly=4_000,
        semi_fire_savings_monthly=0,
        obligations=[TemporaryObligation(name="Zob", monthly=2_000, start_age=45, end_age=50)],
    )
    result = plan(2, a, 3_000)
    assert any(
        "Brakuje ok." in warning and "45 r.ż." in warning and "1000 zł/mies." in warning
        for warning in result.projection.warnings
    )


def test_logical_phases_keep_barista_and_no_zus_boundaries():
    barista = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=85,
        allocations={"broker": 100},
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=45,
        semi_fire_net_monthly=5_000,
        obligations=[TemporaryObligation(name="Zob", monthly=2_000, start_age=48, end_age=50)],
    )
    result = plan(2, barista, 3_000)
    phases = {phase.key: phase for phase in result.projection.phase_metrics}
    assert (phases["partial_fire"].start_age, phases["partial_fire"].end_age) == (45, 55)
    assert (phases["bridge"].start_age, phases["bridge"].end_age) == (55, 65)
    assert all(
        not stage.name.endswith(("(z zobowiązaniem)", "(po zobowiązaniu)"))
        for stage in result.projection.stage_metrics
    )

    no_zus = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        use_zus=False,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        obligations=[TemporaryObligation(name="Zob", monthly=2_000, start_age=55, end_age=70)],
    )
    result = plan(2, no_zus, 3_000)
    phases = {phase.key: phase for phase in result.projection.phase_metrics}
    assert (phases["bridge"].start_age, phases["bridge"].end_age) == (55, 65)
    assert (phases["retirement_topup"].start_age, phases["retirement_topup"].end_age) == (65, 85)


def test_stages_summary_groups_split_realization():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=85,
        allocations={"broker": 100},
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=45,
        semi_fire_net_monthly=5_000,
        obligations=[TemporaryObligation(name="Zob", monthly=2_000, start_age=48, end_age=50)],
    )
    data = P.build_stages(a)
    groups: dict[str, list[int]] = {}
    for stage in data.stages:
        groups.setdefault(stage.origin_stage_id or stage.name, []).extend(
            [stage.start_age, stage.end_age]
        )
    spans = {(min(ages), max(ages)) for ages in groups.values()}
    assert (45, 55) in spans
    assert (45, 48) not in spans


def test_many_obligations_do_not_hit_schema_stage_limit():
    obligations = [
        TemporaryObligation(
            name=f"Zob {index}",
            monthly=100,
            start_age=45 + index,
            end_age=50 + index,
        )
        for index in range(10)
    ]
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        obligations=obligations,
    )
    data = P.build_stages(a)
    assert len(data.stages) <= 128


def test_logical_stage_limit_is_checked_before_segments():
    stages = [
        StageInput(
            stage_type="accumulation",
            name=f"Etap {index}",
            start_age=40 + index,
            end_age=41 + index,
        )
        for index in range(21)
    ]
    with pytest.raises(ValueError, match="20 etapów"):
        _validate_logical_stages(stages)


def test_simulation_input_rejects_more_than_20_logical_stages():
    stages = [
        StageInput(
            stage_type="accumulation",
            name=f"Etap {index}",
            start_age=40 + index,
            end_age=41 + index,
        )
        for index in range(21)
    ]
    with pytest.raises(ValidationError, match="20 etapów"):
        SimulationInput(stages=stages, max_age=60)
    segments = [
        StageInput(
            stage_type="withdrawal",
            origin_stage_id=f"stage-{index % 20}",
            name=f"Segment {index}",
            start_age=40 + index,
            end_age=41 + index,
        )
        for index in range(30)
    ]
    assert len(SimulationInput(stages=segments, max_age=70).stages) == 30


def test_savings_upper_bound_includes_realization_obligations():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={},
        savings=0,
        use_broker=True,
        use_zus=False,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        roi_overrides={"broker": 0.0},
        obligations=[
            TemporaryObligation(
                name="Duże zobowiązanie",
                monthly=30_000,
                start_age=55,
                end_age=85,
            )
        ],
    )
    bound = _savings_upper_bound(a, 1_000)
    assert bound > 48_000
    amount, feasible = _solve_savings(a, 1_000)
    assert feasible
    assert amount > 48_000


def test_extend_chart_does_not_change_values_before_horizon():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 500_000},
        savings=3_000,
        use_broker=True,
        use_zus=False,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
    )
    base = plan(2, a, 3_000, extend_chart=False)
    extended = plan(2, a, 3_000, extend_chart=True)
    assert base.projection.met
    assert extended.projection.met
    assert base.projection.min_monthly == pytest.approx(extended.projection.min_monthly, abs=0.02)
    assert base.projection.final_wealth == pytest.approx(extended.projection.final_wealth, abs=0.02)
    upto = len(base.projection.chart.ages)
    assert extended.projection.chart.ages[:upto] == base.projection.chart.ages
    for key in ("lifestyle_monthly", "obligations_monthly", "part_time_monthly"):
        base_values = getattr(base.projection.chart, key)
        ext_values = getattr(extended.projection.chart, key)[:upto]
        assert ext_values == pytest.approx(base_values, abs=0.02)
    for account, values in base.projection.chart.withdrawals_net.items():
        assert extended.projection.chart.withdrawals_net[account][:upto] == pytest.approx(
            values, abs=0.02
        )
    for account, values in base.projection.chart.balances.items():
        assert extended.projection.chart.balances[account][:upto] == pytest.approx(values, abs=0.02)


def test_redirect_boost_respects_ike_limit_and_uses_oipe():
    limits = default_config().limits
    a = answers(
        age_now=40,
        gross_monthly=22_000,
        capital={"zus": 100_000},
        use_ppk=False,
        use_ike=True,
        use_oipe=True,
        savings=2_500,
        retire_early_age=61,
        plan_end_age=95,
        allocations={"ike": 94.2, "oipe": 5.8},
        wrapper_vehicles={"ike": "broker", "oipe": "fund"},
        obligations=[
            TemporaryObligation(
                name="Kredyt",
                monthly=1_500,
                start_age=40,
                end_age=45,
                redirect_to_savings=True,
            )
        ],
    )
    data = P.build_stages(a)
    assert data.redirects_applied is True
    boosted = next(
        stage
        for stage in data.stages
        if stage.stage_type == "accumulation" and stage.start_age == 45
    )
    assert boosted.accounts["ike"].annual_contribution <= limits.ike_annual + 0.01
    assert boosted.accounts["ike"].annual_contribution == pytest.approx(limits.ike_annual, abs=0.01)
    assert boosted.accounts["oipe"].annual_contribution == pytest.approx(19_740, abs=0.01)
    assert "cash" not in boosted.accounts


def test_build_stages_marks_materialized_redirects():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 500_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        obligations=[
            TemporaryObligation(
                name="Zob",
                monthly=2_000,
                start_age=42,
                end_age=50,
                redirect_to_savings=True,
            )
        ],
    )
    assert P.build_stages(a).redirects_applied is True
    no_redirect = a.model_copy(
        update={
            "obligations": [
                TemporaryObligation(
                    name="Zob",
                    monthly=2_000,
                    start_age=42,
                    end_age=50,
                    redirect_to_savings=False,
                )
            ]
        },
        deep=True,
    )
    assert P.build_stages(no_redirect).redirects_applied is False


def test_redirect_uses_full_fire_as_coast_accumulation_end():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        semi_fire_enabled=True,
        semi_fire_mode="coast",
        semi_fire_age=45,
        semi_fire_net_monthly=4_000,
        semi_fire_savings_monthly=0,
        obligations=[
            TemporaryObligation(
                name="Zob",
                monthly=2_000,
                start_age=45,
                end_age=50,
                redirect_to_savings=True,
            )
        ],
    )
    data = P.build_stages(a)
    assert data.redirects_applied is True
    assert any(
        stage.stage_type == "accumulation" and "po zobowiązaniu" in stage.name
        for stage in data.stages
    )


def test_redirect_is_ignored_when_coast_ends_at_fire():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        semi_fire_enabled=True,
        semi_fire_mode="coast",
        semi_fire_age=45,
        semi_fire_net_monthly=4_000,
        semi_fire_savings_monthly=0,
        obligations=[
            TemporaryObligation(
                name="Zob",
                monthly=2_000,
                start_age=55,
                end_age=60,
                redirect_to_savings=True,
            )
        ],
    )
    data = P.build_stages(a)
    assert data.redirects_applied is False
    assert not any(
        stage.stage_type == "accumulation" and "po zobowiązaniu" in stage.name
        for stage in data.stages
    )


def test_redirect_is_ignored_when_barista_leaves_no_accumulation():
    base = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 2_000_000},
        savings=0,
        use_broker=True,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=45,
        semi_fire_net_monthly=5_000,
    )
    enabled = base.model_copy(
        update={
            "obligations": [
                TemporaryObligation(
                    name="Zob",
                    monthly=2_000,
                    start_age=48,
                    end_age=50,
                    redirect_to_savings=True,
                )
            ]
        },
        deep=True,
    )
    disabled = base.model_copy(
        update={
            "obligations": [
                TemporaryObligation(
                    name="Zob",
                    monthly=2_000,
                    start_age=48,
                    end_age=50,
                    redirect_to_savings=False,
                )
            ]
        },
        deep=True,
    )
    with_redirect = P.build_stages(enabled)
    without_redirect = P.build_stages(disabled)
    assert with_redirect.redirects_applied is False
    assert without_redirect.redirects_applied is False
    assert [
        (stage.name, stage.start_age, stage.end_age, stage.accounts)
        for stage in with_redirect.stages
        if stage.stage_type == "accumulation"
    ] == [
        (stage.name, stage.start_age, stage.end_age, stage.accounts)
        for stage in without_redirect.stages
        if stage.stage_type == "accumulation"
    ]


def test_redirect_is_ignored_when_obligation_ends_after_fire():
    a = answers(
        age_now=40,
        gross_monthly=12_000,
        capital={"broker": 800_000},
        savings=3_000,
        use_broker=True,
        retire_early_age=55,
        plan_end_age=85,
        allocations={"broker": 100},
        obligations=[
            TemporaryObligation(
                name="Kredyt",
                monthly=2_000,
                start_age=55,
                end_age=60,
                redirect_to_savings=True,
            )
        ],
    )
    data = P.build_stages(a)
    accumulation = [stage for stage in data.stages if stage.stage_type == "accumulation"]
    assert len(accumulation) == 1
    assert accumulation[0].end_age == 55
    assert not any("po zobowiązaniu" in stage.name for stage in accumulation)


def test_tiny_allocation_residual_does_not_create_cash():
    a = answers(
        age_now=40,
        savings=7000,
        use_ike=True,
        use_ikze=True,
        use_oipe=True,
        use_broker=True,
        gross_monthly=20500,
        allocations={"broker": 19.26, "ike": 33.64, "ikze": 13.46, "oipe": 33.64},
    )
    alloc = _resolve_allocation(a, default_config(), 84_000)
    assert alloc.get("cash", 0) == 0
    assert alloc["broker"] == pytest.approx(16_180.8, abs=0.01)
    assert alloc["ikze"] == pytest.approx(11_304, abs=0.01)


def test_tiny_cash_contribution_does_not_trigger_warning():
    def project(annual: float):
        data = SimulationInput(
            stages=[
                StageInput(
                    stage_type="accumulation",
                    start_age=40,
                    end_age=47,
                    accounts={"cash": AccountConfig(annual_contribution=annual)},
                )
            ],
            config=default_config(),
        )
        proj = P.PlanProjection()
        _append_cash_warning(proj, data)
        return proj

    assert project(2.0).warnings == []
    assert any("Z oszczędności 2 zł/mies." in w for w in project(24.0).warnings)


def test_bridge_protects_retirement_accounts_before_min_age():
    # Mając wystarczający kapitał na koncie maklerskim, w wieku 50-59 lat
    # brydż nie rusza IKE, PPK ani IKZE i nie generuje fałszywych ostrzeżeń.
    a = answers(
        age_now=45,
        retire_early_age=50,
        capital={"broker": 1_500_000, "ike": 100_000, "ikze": 100_000, "ppk": 50_000},
        use_ike=True,
        use_ikze=True,
        use_ppk=True,
        allocations={"broker": 100},
    )
    r = plan(3, a, 4000)
    assert r.solved.feasible
    assert not any("IKZE wypłacane" in w for w in r.projection.warnings)
    assert not any("IKE wypłacane" in w for w in r.projection.warnings)


@pytest.mark.slow
def test_auto_policy_picks_early_ikze_for_bridge_case():
    a = answers(
        capital={},
        savings=1000,
        use_ppk=False,
        use_ike=False,
        use_ikze=True,
        gross_monthly=8000,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=100,
    )
    a.allocations = suggest_allocations(a, default_config(), 12_000)
    result = plan(1, a)

    assert result.projection.withdrawal_policy.startswith("early_")
    assert result.projection.early_return_total > 0
    defer = result.input.model_copy(update={"withdrawal_policy": "defer_tier"}, deep=True)
    defer_result = simulate(defer)
    chosen = result.projection.total_withdrawn + result.projection.final_wealth_net
    alternative = defer_result.total_withdrawn + defer_result.final_wealth_net
    assert chosen > alternative


def test_auto_policy_keeps_defer_when_ike_is_large():
    a = answers(
        capital={"ike": 500_000, "ikze": 100_000},
        savings=0,
        allocations={"ike": 100},
        use_ppk=False,
        use_ike=True,
        use_ikze=True,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=100,
    )
    result = plan(1, a)
    assert result.projection.withdrawal_policy == "defer_tier"


def test_realization_splits_at_qualifying_age_keeping_logical_stage():
    a = answers(
        retire_early_age=50,
        use_ike=True,
        allocations={"ike": 100.0},
        wrapper_vehicles={"ike": "broker"},
    )
    data = P.build_stages(a)
    bridge = [
        stage
        for stage in data.stages
        if stage.stage_type == "withdrawal" and "zus" not in stage.accounts and stage.start_age < 65
    ]
    assert [(stage.start_age, stage.end_age) for stage in bridge] == [(50, 60), (60, 65)]
    assert len({stage.origin_stage_id for stage in bridge}) == 1
    assert len({stage.name for stage in bridge}) == 1


@pytest.mark.slow
def test_constant_budget_does_not_jump_when_ike_tax_ends():
    # IKE before 60 pays Belka on gains; after 60 it is tax-free. The budget
    # after 60 must not exceed the guaranteed minimum (no unspent surplus).
    a = answers(
        retire_early_age=50,
        capital={"ike": 300_000},
        use_ike=True,
        use_broker=False,
        allocations={"ike": 100.0},
        wrapper_vehicles={"ike": "broker"},
    )
    r = plan(1, a)
    by_age = {y.age: y.lifestyle_monthly for y in simulate(r.input).years}
    floor = r.projection.min_monthly
    for age in range(60, 65):
        assert by_age[age] == pytest.approx(floor, rel=0.005)

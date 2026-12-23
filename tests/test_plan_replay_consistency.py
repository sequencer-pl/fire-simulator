"""Regression tests for wizard plan replay consistency and target solvers."""

import pytest

from app.simulation.cashflow import lifestyle_monthly_net
from app.simulation.config import base_account_key
from app.simulation.engine import simulate
from app.simulation.planner.allocation import _base_config_for_answers, _roi
from app.simulation.planner.models import WizardAnswers
from app.simulation.planner.scenarios import plan
from app.simulation.planner.solvers import _solve_affordable_above, _solve_stage_targets
from app.simulation.planner.stages import build_stages
from app.simulation.scenarios import scenario_input
from app.simulation.schemas import SimulationInput, TemporaryObligation
from app.simulation.summary import build_summary, realization_window


def _user_answers(obligations: list[TemporaryObligation] | None = None) -> WizardAnswers:
    return WizardAnswers(
        gender="m",
        age_now=41,
        employment="employee",
        gross_monthly=23_000,
        salary_mode="gross",
        capital={
            "broker": 150_000,
            "ike": 100_000,
            "ikze": 100_000,
            "oipe": 0,
            "oki_inw": 100_000,
            "ppk": 12_000,
            "zus": 400_000,
            "zus:ofe": 120_000,
        },
        roi_overrides={"broker": 0.025, "oki_inw": 0.01},
        ofe_member=True,
        voluntary_health=True,
        use_ppk=True,
        ppk_contributions=True,
        use_ikze=True,
        use_ike=True,
        use_oipe=True,
        use_oki_inw=True,
        use_broker=True,
        retirement_age=65,
        plan_end_age=91,
        savings=6_200,
        allocations={
            "ikze": 15.193548387096776,
            "ike": 37.983870967741936,
            "oipe": 37.983870967741936,
            "broker": 8.838709677419356,
        },
        wrapper_vehicles={"ike": "broker", "ikze": "broker", "oipe": "fund"},
        strategy="balanced",
        risk_profile="balanced",
        obligations=list(obligations or []),
    )


def _spendable(balances: dict[str, float]) -> float:
    return sum(v for k, v in balances.items() if k not in ("zus", "zus:ofe", "real_estate"))


def _window_min_lifestyle(data: SimulationInput, result) -> float:
    start, end = realization_window(data)
    return min(lifestyle_monthly_net(data, y) for y in result.years if start <= y.age < end)


@pytest.mark.slow
def test_path3_returned_input_replays_projection_and_summary():
    a = _user_answers()  # clean user obligations, only automatic NFZ from FIRE to 65
    r = plan(3, a, 7_500, scenarios=False, extend_chart=False)

    assert r.solved.feasible and r.projection.met
    assert r.solved.retire_early_age == 52

    replay = simulate(r.input)
    summary = build_summary(r.input, replay)
    assert summary.min_monthly == pytest.approx(r.summary.min_monthly, abs=0.05)
    assert summary.avg_monthly == pytest.approx(r.summary.avg_monthly, abs=0.05)
    assert summary.final_wealth == pytest.approx(r.summary.final_wealth, abs=0.05)
    assert summary.min_monthly >= 7_500 - 0.5


@pytest.mark.slow
def test_path3_all_scenario_inputs_replay_to_their_summaries():
    a = _user_answers(
        [
            TemporaryObligation(
                name="Składka zdrowotna (dobrowolna)", monthly=845, start_age=50, end_age=65
            )
        ]
    )
    r = plan(3, a, 7_500, scenarios=True, extend_chart=False)

    for key in ("conservative", "base", "optimistic"):
        data = r.scenario_inputs[key]
        proj = r.scenario_projections[key]
        summ = r.scenario_summaries[key]
        shifted = scenario_input(data, key)
        replay = simulate(shifted)
        replay_sum = build_summary(shifted, replay)
        assert replay_sum.min_monthly == pytest.approx(summ.min_monthly, abs=0.05), key
        assert replay_sum.avg_monthly == pytest.approx(summ.avg_monthly, abs=0.05), key
        assert replay_sum.final_wealth == pytest.approx(proj.final_wealth, abs=0.05), key
        if proj.met:
            assert replay_sum.min_monthly >= 7_500 - 0.5, key


@pytest.mark.slow
def test_scenario_inputs_leave_plan_in_base_form():
    a = _user_answers()
    r = plan(3, a, 7_500, scenarios=True, extend_chart=False)
    base_cfg = _base_config_for_answers(a)
    for key in ("conservative", "base", "optimistic"):
        data = r.scenario_inputs[key]
        assert data.config.inflation == pytest.approx(base_cfg.inflation), key
        assert data.config.zus.contribution_indexation == pytest.approx(
            base_cfg.zus.contribution_indexation
        ), key
        assert data.config.zus.pension_indexation == pytest.approx(
            base_cfg.zus.pension_indexation
        ), key
        for stage in data.stages:
            for name, cfg in stage.accounts.items():
                # Explicit ROI overrides are not shifted by scenarios in the
                # planner, so only config-derived accounts return to base ROI.
                if name in a.roi_overrides or base_account_key(name) in a.roi_overrides:
                    continue
                if name == "zus" and stage.stage_type == "withdrawal":
                    assert cfg.roi == 0.0, (key, name)
                    continue
                assert cfg.roi == pytest.approx(_roi(a, name, base_cfg)), (key, name)
        replay = simulate(scenario_input(data, key), None)
        solved_sum = r.scenario_summaries[key]
        assert build_summary(data, replay).final_wealth == pytest.approx(
            solved_sum.final_wealth, abs=0.5
        ), key


@pytest.mark.slow
def test_solve_affordable_above_never_mutates_caller_input():
    a = _user_answers()
    data = build_stages(a.model_copy(update={"retire_early_age": 53}))
    _solve_stage_targets(data, 7_500)
    before = data.model_dump_json()

    _solve_affordable_above(data, 7_500, 0.0)

    assert data.model_dump_json() == before


@pytest.mark.slow
def test_solve_stage_targets_near_cliff_keeps_portfolio_alive():
    a = _user_answers(
        [
            TemporaryObligation(
                name="Składka zdrowotna (dobrowolna)", monthly=845, start_age=50, end_age=65
            )
        ]
    )
    data = build_stages(a.model_copy(update={"retire_early_age": 53}))
    result = _solve_stage_targets(data, 8_239.677734375)

    replay = simulate(data, None)
    assert min(
        lifestyle_monthly_net(data, y) for y in result.years if 53 <= y.age < 91
    ) == pytest.approx(_window_min_lifestyle(data, replay), abs=0.05)
    assert result.final_wealth > 0
    assert _window_min_lifestyle(data, result) > 8_000

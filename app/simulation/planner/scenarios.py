"""The ``plan`` entry point: a wizard path in three market scenarios."""

from typing import cast

from app.simulation.config import WRAPPER_ACCOUNTS, base_account_key
from app.simulation.planner.allocation import (
    _answers_net_monthly,
    _base_config_for_answers,
    _config_for_answers,
    _normalize_salary,
    _savings_monthly,
    _with_auto_allocation,
    _wrapper_vehicle,
    allocation_asset_mix,
)
from app.simulation.planner.crash import crash_test
from app.simulation.planner.models import (
    CrashTest,
    PlanProjection,
    PlanSolved,
    ScenarioSummary,
    WizardAnswers,
    WizardPlanResult,
)
from app.simulation.planner.projection import _extend_chart_to_100
from app.simulation.planner.solvers import (
    _append_b2b_warning,
    _append_coast_warning,
    _append_semi_warning,
    _append_zus_capital_warning,
    _plan_single,
    _solve_affordable_above,
    _solve_savings,
)
from app.simulation.scenarios import MarketScenario, base_form_input
from app.simulation.schemas import ResultSummary, SimulationInput
from app.simulation.summary import build_summary


def _plan_crash_test(
    path: int, data: SimulationInput, proj: PlanProjection, target: float | None
) -> CrashTest | None:
    """Crash test only for a plan that meets the target without a crash."""
    if not proj.met or data.events:
        return None
    reference = proj.min_monthly if path == 1 else target
    if reference is None or reference <= 0:
        return None
    return crash_test(data, reference)


SCENARIO_LABELS: dict[str, str] = {
    "conservative": "Kryzys / bessa",
    "base": "Realne / bazowe",
    "optimistic": "Hossa / optymistyczne",
}


def plan(
    path: int,
    a: WizardAnswers,
    target: float | None = None,
    *,
    scenarios: bool = True,
    extend_chart: bool = True,
) -> WizardPlanResult:
    """Plan for one path; ``scenarios=False`` skips the 3 market scenarios.

    The wizard always needs scenarios (cards in step 6), but tests and internal
    calls that look only at the main result may skip them — this saves two
    full solver runs.
    """
    a = _normalize_salary(a)
    a = _with_auto_allocation(a, path, target)
    plan_config = _config_for_answers(a)
    used_wrappers = {
        base_account_key(name)
        for name, weight in a.allocations.items()
        if weight > 0 and base_account_key(name) in WRAPPER_ACCOUNTS
    }
    used_wrappers |= {wrapper for wrapper in WRAPPER_ACCOUNTS if a.capital.get(wrapper, 0.0) > 0}
    effective_vehicles = {
        wrapper: vehicle
        for wrapper in used_wrappers
        if (vehicle := _wrapper_vehicle(a, wrapper, plan_config)) is not None
    }
    main_input, main_proj, main_solved, main_result = _plan_single(path, a, target)
    main_proj = _append_semi_warning(main_proj, a, main_input)
    main_proj = _append_coast_warning(main_proj, a, target)
    main_proj = _append_b2b_warning(main_proj, a)
    main_proj = _append_zus_capital_warning(main_proj, a, main_input)
    main_summary = build_summary(main_input, main_result)
    main_crash = _plan_crash_test(path, main_input, main_proj, target)
    if (
        path == 3
        and target is not None
        and main_solved.feasible
        and main_proj.met
        and not main_input.events
    ):
        main_solved.affordable_monthly = _solve_affordable_above(
            main_input, target, a.bequest_target
        )
    if extend_chart:
        main_proj = _extend_chart_to_100(main_input, main_proj)

    scenarios_out: dict[str, ScenarioSummary] = {}
    scenario_summaries: dict[str, ResultSummary] = {}
    scenario_inputs: dict[str, SimulationInput] = {}
    scenario_projections: dict[str, PlanProjection] = {}
    scenario_solved: dict[str, PlanSolved] = {}

    if scenarios:
        for key in ("conservative", "base", "optimistic"):
            if key == a.assumptions:
                s_in, s_proj, s_solved, s_result = (
                    main_input,
                    main_proj,
                    main_solved,
                    main_result,
                )
                s_crash = main_crash
            else:
                sa = a.model_copy(deep=True)
                sa.assumptions = key
                s_in, s_proj, s_solved, s_result = _plan_single(path, sa, target)
                s_proj = _append_semi_warning(s_proj, sa, s_in)
                s_proj = _append_coast_warning(s_proj, sa, target)
                s_proj = _append_b2b_warning(s_proj, sa)
                s_proj = _append_zus_capital_warning(s_proj, sa, s_in)
                s_crash = _plan_crash_test(path, s_in, s_proj, target)
                if extend_chart:
                    s_proj = _extend_chart_to_100(s_in, s_proj)
            scenario_inputs[key] = s_in
            scenario_projections[key] = s_proj
            scenario_solved[key] = s_solved
            scenario_summaries[key] = build_summary(s_in, s_result)
            scenarios_out[key] = ScenarioSummary(
                assumptions=key,
                label=SCENARIO_LABELS[key],
                feasible=s_solved.feasible and s_proj.met,
                payout_monthly=round(s_proj.min_monthly) if path == 1 else target,
                savings_monthly=s_solved.savings_monthly,
                savings_pct=s_solved.savings_pct,
                retire_early_age=s_solved.retire_early_age,
                crash_test=s_crash,
                final_wealth=s_proj.final_wealth,
                final_wealth_net=s_proj.final_wealth_net,
                peak_wealth=s_proj.peak_wealth,
                total_withdrawn=s_proj.total_withdrawn,
                withdrawal_policy=s_proj.withdrawal_policy,
            )

    # Scenario variants leave the planner in base form: stage ROI and config
    # without the scenario deltas, targets and ages exactly as solved. Replay
    # under ``scenario_input(..., key)`` reproduces the solved numbers.
    base_config = _base_config_for_answers(a)
    for key, s_in in list(scenario_inputs.items()):
        scenario_inputs[key] = base_form_input(s_in, cast(MarketScenario, key), base_config)
    if a.assumptions != "base":
        main_input = scenario_inputs.get(a.assumptions) or base_form_input(
            main_input, a.assumptions, base_config
        )

    return WizardPlanResult(
        path=path,
        input=main_input,
        net_monthly=_answers_net_monthly(a),
        projection=main_proj,
        solved=main_solved,
        summary=main_summary,
        wrapper_vehicles=effective_vehicles,
        asset_mix=allocation_asset_mix(a, plan_config, a.allocations),
        scenarios=scenarios_out,
        scenario_summaries=scenario_summaries,
        scenario_inputs=scenario_inputs,
        scenario_projections=scenario_projections,
        scenario_solved=scenario_solved,
        crash_test=main_crash,
    )


def estimate_pool_monthly(
    a: WizardAnswers, path: int = 1, target_monthly: float | None = None
) -> float:
    """Monthly savings pool: direct for paths 1/3, solved from target for path 2."""
    a = _normalize_salary(a)
    if path == 2 and target_monthly is not None and target_monthly > 0:
        na = _with_auto_allocation(a, path, target_monthly)
        amount, _ = _solve_savings(na, target_monthly)
        return round(amount, 2)
    return _savings_monthly(a)

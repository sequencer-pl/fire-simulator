"""Crash test: what happens to a finished plan when the market falls in the FIRE year.

Stage gross targets stay as solved — we test the plan rather than compute a
new one. One extra simulation per scenario.
"""

from app.simulation.cashflow import lifestyle_monthly_net, portfolio_depletion_age
from app.simulation.engine import simulate
from app.simulation.planner.models import CrashTest
from app.simulation.planner.stages import _tl
from app.simulation.scenarios import crash_at_fire_event
from app.simulation.schemas import SimulationInput
from app.simulation.summary import realization_window


def crash_test(data: SimulationInput, target: float) -> CrashTest | None:
    """Run ``data`` (with solved gross targets) with a crash in the FIRE year."""
    start, end = realization_window(data)
    if start >= end or target <= 0:
        return None
    crashed = data.model_copy(deep=True)
    crashed.events = [*crashed.events, crash_at_fire_event(data)]
    result = simulate(crashed, None)
    budgets = [
        (year.age, lifestyle_monthly_net(crashed, year))
        for year in result.years
        if start <= year.age < end
    ]
    if not budgets:
        return None
    floor = target - max(0.5, _tl(target))
    depletion = portfolio_depletion_age(crashed, result.years, start, end)
    after = (
        min((value for age, value in budgets if age >= depletion), default=None)
        if depletion is not None
        else None
    )
    min_budget = min(value for _, value in budgets)
    crash = data.config.crash
    return CrashTest(
        crash_age=start,
        depth=crash.depth,
        recovery_years=crash.recovery_years,
        target_monthly=round(target, 2),
        horizon_end=end,
        holds=min_budget >= floor,
        min_budget_monthly=round(min_budget, 2),
        depletion_age=depletion,
        budget_after_depletion_monthly=None if after is None else round(after, 2),
    )

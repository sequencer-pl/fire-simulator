"""Crash test: what happens to a finished plan when the market falls in the FIRE year.

Stage gross targets stay as solved — we test the plan rather than compute a
new one. One extra simulation per scenario.
"""

from app.simulation.cashflow import lifestyle_monthly_net
from app.simulation.config import base_account_key
from app.simulation.engine import simulate
from app.simulation.planner.models import CrashTest
from app.simulation.planner.stages import _tl
from app.simulation.scenarios import crash_at_fire_event
from app.simulation.schemas import SimulationInput, SimulationResult
from app.simulation.summary import realization_window

# Accounts that cannot be spent during the plan: ZUS (pension) and real estate.
_NOT_SPENDABLE = ("zus", "zus:ofe", "real_estate")
# Below this amount the portfolio counts as depleted (solver rounding noise).
_DEPLETED_BELOW = 1_000.0


def _spendable_wealth(balances: dict[str, float]) -> float:
    return sum(
        value
        for name, value in balances.items()
        if name not in _NOT_SPENDABLE and base_account_key(name) not in _NOT_SPENDABLE
    )


def _depletion_age(result: SimulationResult, start: int, end: int) -> int | None:
    for year in result.years:
        if start <= year.age < end and _spendable_wealth(year.balances) < _DEPLETED_BELOW:
            return year.age
    return None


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
    depletion = _depletion_age(result, start, end)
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

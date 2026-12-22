"""Shared income and living-budget calculations.

Kept outside ``summary.py`` because the engine (yearly result fields) and the
metrics layer use the same definitions, so the budget is computed one way.
"""

from app.simulation.config import base_account_key
from app.simulation.schemas import SimulationInput, YearResult

# Accounts that cannot be spent as private portfolio: ZUS pension, OFE capital and
# real estate (sold only at liquidation_age).
SPENDABLE_EXCLUDED = ("zus", "zus:ofe", "real_estate")
# Below this balance at the start of a year the spendable portfolio counts as depleted.
DEPLETED_BELOW = 1_000.0


def extra_income_monthly(input_data: SimulationInput, year: YearResult) -> float:
    """Part-time work income in a given year."""
    extra_income = 0.0
    for stage in input_data.stages:
        if (
            stage.stage_type == "withdrawal"
            and "zus" not in stage.accounts
            and stage.start_age <= year.age < stage.end_age
            and stage.part_time_net_monthly > 0
        ):
            extra_income = max(extra_income, stage.part_time_net_monthly)
    return extra_income


def obligations_monthly(input_data: SimulationInput, age: int) -> float:
    """Sum of temporary obligations active at a given age."""
    return sum(
        obligation.monthly
        for obligation in input_data.obligations
        if obligation.start_age <= age < obligation.end_age
    )


def total_net_income_monthly(input_data: SimulationInput, year: YearResult) -> float:
    """Total net income before obligations: portfolio + ZUS + work."""
    return year.monthly_withdrawal + extra_income_monthly(input_data, year)


def lifestyle_monthly_net(input_data: SimulationInput, year: YearResult) -> float:
    """Living budget: total net income minus active obligations."""
    return max(
        0.0,
        total_net_income_monthly(input_data, year) - obligations_monthly(input_data, year.age),
    )


def spendable_wealth(balances: dict[str, float]) -> float:
    """Private spendable balances (without ZUS, OFE subaccount and real estate)."""
    return sum(
        value
        for name, value in balances.items()
        if name not in SPENDABLE_EXCLUDED and base_account_key(name) not in SPENDABLE_EXCLUDED
    )


def portfolio_depletion_window(input_data: SimulationInput) -> tuple[int, int] | None:
    """Age range of non-ZUS portfolio withdrawal stages; None for ZUS-only plans."""
    stages = [
        stage
        for stage in input_data.stages
        if stage.stage_type == "withdrawal"
        and any(base_account_key(key) not in SPENDABLE_EXCLUDED for key in stage.accounts)
    ]
    if not stages:
        return None
    return min(stage.start_age for stage in stages), max(stage.end_age for stage in stages)


def portfolio_depletion_age(
    input_data: SimulationInput,
    years: list[YearResult],
    start: int,
    end: int,
) -> int | None:
    """First age with spendable balances below ``DEPLETED_BELOW`` at year start.

    ``balances`` in ``YearResult`` are start-of-year balances, so a portfolio
    drawn down to zero only at the end of the last year (age ``end - 1``) is not
    flagged — that is planned exhaustion at the horizon, not an early shortfall.
    """
    window = portfolio_depletion_window(input_data)
    if window is None:
        return None
    lo, hi = max(start, window[0]), min(end, window[1])
    for year in sorted(years, key=lambda item: item.age):
        if lo <= year.age < hi and spendable_wealth(year.balances) < DEPLETED_BELOW:
            return year.age
    return None

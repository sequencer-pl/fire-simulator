"""Shared income and living-budget calculations.

Kept outside ``summary.py`` because the engine (yearly result fields) and the
metrics layer use the same definitions, so the budget is computed one way.
"""

from app.simulation.schemas import SimulationInput, YearResult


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
        total_net_income_monthly(input_data, year)
        - obligations_monthly(input_data, year.age),
    )

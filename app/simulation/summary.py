"""Shared presentation metrics for every results screen.

The single source of truth for the numbers shown in the wizard, the simulator
and the comparison view. Screens do not compute their own versions of these
metrics.
"""

from typing import Any

from app.core.base import resolve_base
from app.simulation.cashflow import (
    lifestyle_monthly_net,
    obligations_monthly,
    total_net_income_monthly,
)
from app.simulation.config import account_display_label, base_account_key
from app.simulation.constants import MONTHS_PER_YEAR
from app.simulation.engine.stages import STAGE_LABELS
from app.simulation.schemas import (
    AccountConfig,
    ResultSummary,
    SimulationInput,
    SimulationResult,
    StageInput,
)


def own_account_contribution(name: str, cfg: AccountConfig, monthly_gross: float) -> float:
    """User's own yearly contribution to one account in an accumulation stage.

    Counts own money (cash included) and the employee PPK part; skips ZUS
    contributions and the employer/state parts of PPK and PPE.
    """
    base_name = base_account_key(name)
    if base_name == "zus":
        return 0.0
    if base_name == "ppk":
        base_annual = resolve_base(cfg.model_dump(), monthly_gross) * MONTHS_PER_YEAR
        return float(cfg.employee_pct * base_annual)
    return float(cfg.annual_contribution)


def own_annual_contribution(stage: StageInput, monthly_gross: float) -> float:
    """User's own yearly contributions in an accumulation stage."""
    return sum(
        own_account_contribution(name, cfg, monthly_gross) for name, cfg in stage.accounts.items()
    )


def total_user_contributions(input_data: SimulationInput) -> float:
    """Own contributions over all accumulation stages (see ``own_annual_contribution``)."""
    total = 0.0
    for stage in input_data.stages:
        if stage.stage_type != "accumulation":
            continue
        years = max(0, (stage.end_age or 0) - (stage.start_age or 0))
        total += own_annual_contribution(stage, input_data.monthly_gross) * years
    return round(total, 2)


def _logical_name(name: str) -> str:
    """Stage name without the obligation split suffix added by the planner."""
    for marker in (" (z zobowiązaniem)", " (po zobowiązaniu"):
        if marker in name:
            return name.split(marker, 1)[0]
    return name


def logical_stage_summaries(
    input_data: SimulationInput, result: SimulationResult
) -> list[dict[str, Any]]:
    """One row per logical stage (planner splits merged by ``origin_stage_id``)."""
    years_by_age = {year.age: year for year in result.years}
    groups: dict[str, list[StageInput]] = {}
    for index, stage in enumerate(input_data.stages):
        groups.setdefault(stage.origin_stage_id or f"solo-{index}", []).append(stage)

    rows = []
    for group in groups.values():
        first = group[0]
        accounts: list[str] = []
        for stage in group:
            for account, cfg in stage.accounts.items():
                label = account_display_label(account, cfg.custom_name)
                if account == "zus" and stage.stage_type == "accumulation":
                    label = "ZUS (składki)"
                if label not in accounts:
                    accounts.append(label)
        start_age = min(stage.start_age for stage in group)
        end_age = max(stage.end_age for stage in group)
        row: dict[str, Any] = {
            "label": STAGE_LABELS[first.stage_type],
            "name": _logical_name(first.name),
            "start_age": start_age,
            "end_age": end_age,
            "accounts": accounts,
        }
        if first.stage_type == "withdrawal":
            payouts = [
                years_by_age[age].monthly_withdrawal
                for age in range(start_age, end_age)
                if age in years_by_age and years_by_age[age].monthly_withdrawal > 0
            ]
            if payouts:
                row["avg_monthly_withdrawal"] = round(sum(payouts) / len(payouts), 2)
        else:
            duration = end_age - start_age
            weighted = sum(
                own_annual_contribution(stage, input_data.monthly_gross)
                / MONTHS_PER_YEAR
                * max(0, stage.end_age - stage.start_age)
                for stage in group
            )
            if duration > 0 and weighted > 0:
                row["monthly_contribution"] = round(weighted / duration, 2)
        rows.append(row)
    return rows


def initial_capital(input_data: SimulationInput) -> float:
    """Sum of starting balances (first occurrence of each account, by age)."""
    seen: set[str] = set()
    total = 0.0
    for stage in sorted(input_data.stages, key=lambda s: s.start_age or 0):
        for name, cfg in stage.accounts.items():
            if name not in seen and cfg.starting_balance > 0:
                total += cfg.starting_balance
                seen.add(name)
    return round(total, 2)


def realization_window(input_data: SimulationInput) -> tuple[int, int]:
    """Age range of the plan's withdrawal (end exclusive)."""
    stages = [
        stage
        for stage in input_data.stages
        if stage.stage_type == "withdrawal" and "zus" not in stage.accounts
    ]
    if stages:
        return min(s.start_age for s in stages), max(s.end_age for s in stages)
    stages = [s for s in input_data.stages if s.stage_type == "withdrawal"]
    if stages:
        return stages[0].start_age, stages[0].end_age
    return 0, 0


def build_summary(input_data: SimulationInput, result: SimulationResult) -> ResultSummary:
    """Build a consistent set of metrics from the engine result."""
    years = result.years
    payout_years = [year for year in years if year.annual_withdrawal > 0]
    first_age, last_age = realization_window(input_data)
    if not last_age and payout_years:
        first_age = min(year.age for year in payout_years)
        last_age = max(year.age for year in payout_years) + 1
    window_years = [year for year in years if first_age <= year.age < last_age] or payout_years
    # X = total net income before obligations. The living budget is X minus
    # active obligations; the backend computes both, the front end shows them.
    income_values = [total_net_income_monthly(input_data, year) for year in window_years]
    lifestyle_values = [lifestyle_monthly_net(input_data, year) for year in window_years]
    obligation_values = [obligations_monthly(input_data, year.age) for year in window_years]
    portfolio_values = [year.monthly_withdrawal for year in window_years]
    avg_income = sum(income_values) / len(income_values) if income_values else None
    min_income = min(income_values) if income_values else None
    max_income = max(income_values) if income_values else None
    avg_monthly = sum(lifestyle_values) / len(lifestyle_values) if lifestyle_values else None
    min_monthly = min(lifestyle_values) if lifestyle_values else None
    max_monthly = max(lifestyle_values) if lifestyle_values else None
    avg_obligations = sum(obligation_values) / len(obligation_values) if obligation_values else None
    avg_monthly_portfolio = (
        sum(portfolio_values) / len(portfolio_values) if portfolio_values else None
    )
    min_monthly_portfolio = min(portfolio_values) if portfolio_values else None
    zus_total = sum((year.zus_monthly or 0.0) * 12 for year in years)
    private_total = max(0.0, result.total_withdrawn - zus_total)
    zus_monthly = next(
        (year.zus_monthly for year in reversed(years) if year.zus_monthly > 0),
        None,
    )
    total_net_benefit = result.total_withdrawn + result.final_wealth_net

    tax_denominator = result.total_withdrawn + result.total_tax + result.total_health
    tax_efficiency = (
        min(100.0, result.total_withdrawn / tax_denominator * 100) if tax_denominator > 0 else None
    )

    initial = initial_capital(input_data)
    contributions = total_user_contributions(input_data)
    invested = initial + contributions
    roi_multiple = total_net_benefit / invested if invested > 0 else None
    # Multiple without ZUS: take-home from the portfolio (payouts and final net
    # wealth) per zloty of starting capital and own contributions.
    private_multiple = (
        (private_total + result.final_wealth_net) / invested if invested > 0 else None
    )

    return ResultSummary(
        final_wealth=result.final_wealth,
        final_wealth_net=result.final_wealth_net,
        exit_tax=result.exit_tax,
        peak_wealth=result.peak_wealth,
        total_withdrawn=result.total_withdrawn,
        total_tax=result.total_tax,
        total_health=result.total_health,
        total_tax_refund=result.total_tax_refund,
        total_net_benefit=round(total_net_benefit, 2),
        total_withdrawn_private=round(private_total, 2),
        total_withdrawn_zus=round(zus_total, 2),
        avg_monthly=round(avg_monthly, 2) if avg_monthly is not None else None,
        min_monthly=round(min_monthly, 2) if min_monthly is not None else None,
        max_monthly=round(max_monthly, 2) if max_monthly is not None else None,
        avg_income=round(avg_income, 2) if avg_income is not None else None,
        min_income=round(min_income, 2) if min_income is not None else None,
        max_income=round(max_income, 2) if max_income is not None else None,
        avg_obligations=(round(avg_obligations, 2) if avg_obligations is not None else None),
        avg_monthly_portfolio=(
            round(avg_monthly_portfolio, 2) if avg_monthly_portfolio is not None else None
        ),
        min_monthly_portfolio=(
            round(min_monthly_portfolio, 2) if min_monthly_portfolio is not None else None
        ),
        zus_monthly=round(zus_monthly, 2) if zus_monthly is not None else None,
        payout_years=len(payout_years),
        tax_efficiency=round(tax_efficiency, 2) if tax_efficiency is not None else None,
        roi_multiple=round(roi_multiple, 4) if roi_multiple is not None else None,
        private_multiple=(round(private_multiple, 4) if private_multiple is not None else None),
        initial_capital=initial,
        total_user_contributions=contributions,
        years=len(years),
        start_age=years[0].age if years else None,
        end_age=years[-1].age if years else None,
        has_pension=result.has_pension,
        warnings_count=len(result.warnings),
        accounts=list(result.accounts),
        account_labels=dict(result.account_labels),
    )

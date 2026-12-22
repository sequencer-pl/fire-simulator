"""Stage and phase metrics, projection chart — presentation of the engine result."""

from typing import Any

from app.simulation.cashflow import (
    lifestyle_monthly_net,
    obligations_monthly,
    portfolio_depletion_age,
    portfolio_depletion_window,
    total_net_income_monthly,
)
from app.simulation.config import base_account_key
from app.simulation.constants import MONTHS_PER_YEAR
from app.simulation.engine import simulate
from app.simulation.planner.models import (
    AccountPhase,
    AccumulationPhase,
    CapitalTransfer,
    PhaseMetric,
    PlanProjection,
    ProjectionChart,
    StageLine,
    StageMetric,
)
from app.simulation.planner.stages import _monthly_contribution, _tl
from app.simulation.schemas import AccountConfig, SimulationInput, SimulationResult, StageInput
from app.simulation.summary import own_account_contribution, realization_window


def _logical_stage_name(name: str) -> str:
    """Strip the technical suffix added when a stage is split."""
    for marker in (" (z zobowiązaniem)", " (po zobowiązaniu"):
        if marker in name:
            return name.split(marker, 1)[0]
    return name


def _logical_realization_groups(
    stages: list[StageInput],
) -> list[tuple[StageInput, int, int, str]]:
    """Merge technical segments into logical withdrawal stages.

    Returns ``(first_segment, start, end, name)`` in order of appearance.
    Stages without ``origin_stage_id`` (e.g. from the simulator) stay separate.
    """
    groups: dict[str, list[StageInput]] = {}
    order: list[str] = []
    for stage in stages:
        if stage.stage_type != "withdrawal":
            continue
        key = stage.origin_stage_id or f"solo-{id(stage)}"
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(stage)
    result: list[tuple[StageInput, int, int, str]] = []
    for key in order:
        group = groups[key]
        first = group[0]
        result.append(
            (
                first,
                min(stage.start_age for stage in group),
                max(stage.end_age for stage in group),
                _logical_stage_name(first.name),
            )
        )
    return result


def _stage_group_key(stage: StageInput) -> str:
    return stage.origin_stage_id or f"solo-{id(stage)}"


def _stage_metrics(data: SimulationInput, result: SimulationResult) -> list[StageMetric]:
    """Per-stage monthly amounts aligned with ``data.stages``.

    Accumulation shows average contributions; realization shows the average
    positive net payout. A ZUS-only stage reports its pension, while other
    realization stages report the portfolio component (total net minus ZUS)
    so overlapping supplement + ZUS rows sum to the actual payout.
    """
    metrics: list[StageMetric] = []
    groups = _logical_realization_groups(data.stages)
    groups_by_key = {
        _stage_group_key(first): (first, start, end, name) for first, start, end, name in groups
    }
    seen_realization: set[str] = set()
    for stage in data.stages:
        if stage.stage_type == "accumulation":
            monthly = sum(
                _monthly_contribution(name, cfg, data.monthly_gross, data.config)
                for name, cfg in stage.accounts.items()
            )
            name = stage.name or "Akumulacja"
            start_age, end_age = stage.start_age, stage.end_age
        else:
            key = _stage_group_key(stage)
            if key in seen_realization:
                continue
            seen_realization.add(key)
            first, start_age, end_age, name = groups_by_key.get(
                key, (stage, stage.start_age, stage.end_age, stage.name)
            )
            zus_only = set(first.accounts) == {"zus"}
            values: list[float] = []
            for year in result.years:
                if not (start_age <= year.age < end_age):
                    continue
                value = (
                    year.zus_monthly
                    if zus_only
                    else max(0.0, year.monthly_withdrawal - year.zus_monthly)
                )
                if value > 0:
                    values.append(value)
            monthly = sum(values) / len(values) if values else 0.0
            name = name or "Realizacja"
        metrics.append(
            StageMetric(
                name=name,
                stage_type=stage.stage_type,
                start_age=start_age,
                end_age=end_age,
                monthly=round(monthly, 2),
            )
        )
    return metrics


def _average(values: list[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def _payout_averages(
    result: SimulationResult, start_age: int, end_age: int
) -> tuple[float, float, float]:
    """Average monthly total, portfolio and ZUS payout in an age window."""
    years = [year for year in result.years if start_age <= year.age < end_age]
    if not years:
        return 0.0, 0.0, 0.0
    monthly = _average([year.monthly_withdrawal for year in years])
    zus = _average([year.zus_monthly for year in years])
    portfolio = _average([max(0.0, year.monthly_withdrawal - year.zus_monthly) for year in years])
    return monthly, portfolio, zus


def _lifestyle_averages(
    data: SimulationInput, result: SimulationResult, start_age: int, end_age: int
) -> tuple[float, float, float, float, float, float]:
    """Average net income, budget, portfolio, ZUS, work and obligations."""
    years = [year for year in result.years if start_age <= year.age < end_age]
    if not years:
        return 0.0, 0.0, 0.0, 0.0, 0.0, 0.0
    income = _average([total_net_income_monthly(data, year) for year in years])
    lifestyle = _average([lifestyle_monthly_net(data, year) for year in years])
    obligations = _average([obligations_monthly(data, year.age) for year in years])
    _monthly, portfolio, zus = _payout_averages(result, start_age, end_age)
    part_time = 0.0
    for si in data.stages:
        if (
            si.stage_type == "withdrawal"
            and si.part_time_net_monthly > 0
            and si.start_age < end_age
            and si.end_age > start_age
        ):
            part_time = max(part_time, si.part_time_net_monthly)
    return income, lifestyle, portfolio, zus, part_time, obligations


def _average_obligations(data: SimulationInput, start_age: int, end_age: int) -> float:
    ages = range(max(0, start_age), max(0, end_age))
    return _average([obligations_monthly(data, age) for age in ages])


def _zus_indexation(data: SimulationInput, zus_stage: StageInput | None) -> float:
    if zus_stage is not None:
        override = zus_stage.accounts["zus"].pension_indexation
        if override is not None:
            return override
    return data.config.zus.pension_indexation


def _projected_zus_values(
    result: SimulationResult, start_age: int, end_age: int, rate: float
) -> list[float]:
    """ZUS payouts in a window, extending beyond the simulated plan horizon.

    The engine stops at ``plan_end - 1``; the lifetime ZUS benefit continues
    afterwards. Use the last known benefit and index it with the same annual
    rate as the engine so the "Sama emerytura ZUS" phase has a real estimate.
    """
    if start_age >= end_age:
        return []
    actual = [
        year.zus_monthly
        for year in result.years
        if start_age <= year.age < end_age and year.zus_monthly > 0
    ]
    last = max(
        (year for year in result.years if year.zus_monthly > 0),
        key=lambda year: year.age,
        default=None,
    )
    if last is None:
        return actual
    value = last.zus_monthly
    projected: list[float] = []
    for age in range(last.age + 1, end_age):
        value *= 1.0 + rate
        if age >= start_age:
            projected.append(value)
    return actual + projected


def _phase_metrics(data: SimulationInput, result: SimulationResult) -> list[PhaseMetric]:
    """Build non-overlapping display phases for the wizard timeline."""
    if not data.stages:
        return []

    accumulation_stages = sorted(
        (stage for stage in data.stages if stage.stage_type == "accumulation"),
        key=lambda stage: (stage.start_age, stage.end_age),
    )
    realizations = [
        first.model_copy(update={"start_age": start, "end_age": end, "name": name})
        for first, start, end, name in _logical_realization_groups(data.stages)
    ]
    zus_stage = next(
        (stage for stage in realizations if set(stage.accounts) == {"zus"}),
        None,
    )
    portfolio_stages = [stage for stage in realizations if "zus" not in stage.accounts]
    plan_end = data.max_age + 1
    phases: list[PhaseMetric] = []

    if accumulation_stages:
        for index, stage in enumerate(accumulation_stages):
            contribution = sum(
                _monthly_contribution(name, cfg, data.monthly_gross, data.config)
                for name, cfg in stage.accounts.items()
            )
            name = stage.name or (
                "Akumulacja do emerytury"
                if len(accumulation_stages) == 1
                else f"Akumulacja {index + 1}"
            )
            phases.append(
                PhaseMetric(
                    key="accumulation",
                    name=name,
                    cashflow="contribution",
                    start_age=stage.start_age,
                    end_age=stage.end_age,
                    monthly=round(contribution, 2),
                )
            )
        re = accumulation_stages[-1].end_age
    else:
        re = min(stage.start_age for stage in data.stages)

    if zus_stage is not None:
        retirement = zus_stage.start_age
    elif len(portfolio_stages) >= 2:
        retirement = portfolio_stages[-1].start_age
    elif portfolio_stages:
        retirement = portfolio_stages[0].start_age
    else:
        retirement = re
    retirement = max(re, retirement)

    partial_stage = next(
        (
            stage
            for stage in portfolio_stages
            if stage.part_time_net_monthly > 0 and stage.start_age < retirement
        ),
        None,
    )
    if partial_stage is not None and partial_stage.start_age >= re:
        part_end = min(partial_stage.end_age, retirement)
        income, lifestyle, portfolio, zus, part_time, obligations = _lifestyle_averages(
            data, result, partial_stage.start_age, part_end
        )
        phases.append(
            PhaseMetric(
                key="partial_fire",
                name=partial_stage.name or "Częściowe FIRE",
                cashflow="payout",
                start_age=partial_stage.start_age,
                end_age=part_end,
                monthly=round(income, 2),
                lifestyle_monthly=round(lifestyle, 2),
                obligations_monthly=round(obligations, 2),
                portfolio_monthly=round(portfolio, 2),
                zus_monthly=round(zus, 2),
                part_time_monthly=round(part_time, 2),
            )
        )
        re = max(re, part_end)

    if re < retirement:
        income, lifestyle, portfolio, zus, _part, obligations = _lifestyle_averages(
            data, result, re, retirement
        )
        phases.append(
            PhaseMetric(
                key="bridge",
                name="Brydż do emerytury",
                cashflow="payout",
                start_age=re,
                end_age=retirement,
                monthly=round(income, 2),
                lifestyle_monthly=round(lifestyle, 2),
                obligations_monthly=round(obligations, 2),
                portfolio_monthly=round(portfolio, 2),
                zus_monthly=round(zus, 2),
            )
        )

    has_portfolio_retirement = any(
        stage.start_age < plan_end and stage.end_age > retirement for stage in portfolio_stages
    )
    window = portfolio_depletion_window(data)
    depletion = (
        portfolio_depletion_age(data, result.years, window[0], min(window[1], plan_end))
        if window is not None
        else None
    )
    depletion_after_retirement = depletion is not None and retirement < depletion < plan_end
    topup_end = depletion if depletion_after_retirement and depletion is not None else plan_end

    if retirement < topup_end and has_portfolio_retirement:
        income, lifestyle, portfolio, zus, _part, obligations = _lifestyle_averages(
            data, result, retirement, topup_end
        )
        if portfolio <= 0 and zus_stage is not None and not depletion_after_retirement:
            values = _projected_zus_values(
                result,
                retirement,
                zus_stage.end_age,
                _zus_indexation(data, zus_stage),
            )
            zus_monthly = _average(values)
            phases.append(
                PhaseMetric(
                    key="zus_only",
                    name="Emerytura ZUS",
                    cashflow="payout",
                    start_age=retirement,
                    end_age=zus_stage.end_age,
                    monthly=round(zus_monthly, 2),
                    lifestyle_monthly=round(
                        max(
                            0.0,
                            zus_monthly - _average_obligations(data, retirement, zus_stage.end_age),
                        ),
                        2,
                    ),
                    obligations_monthly=round(
                        _average_obligations(data, retirement, zus_stage.end_age), 2
                    ),
                    zus_monthly=round(zus_monthly, 2),
                )
            )
            return phases
        phases.append(
            PhaseMetric(
                key="retirement_topup",
                name=(
                    "Emerytura + dopłata" if zus > 0 and portfolio > 0 else "Emerytura z portfela"
                ),
                cashflow="payout",
                start_age=retirement,
                end_age=topup_end,
                monthly=round(income, 2),
                lifestyle_monthly=round(lifestyle, 2),
                obligations_monthly=round(obligations, 2),
                portfolio_monthly=round(portfolio, 2),
                zus_monthly=round(zus, 2),
            )
        )
    elif retirement < plan_end and zus_stage is not None and not depletion_after_retirement:
        zus_end = zus_stage.end_age
        values = _projected_zus_values(
            result,
            retirement,
            zus_end,
            _zus_indexation(data, zus_stage),
        )
        monthly = _average(values)
        phases.append(
            PhaseMetric(
                key="zus_only",
                name="Emerytura ZUS",
                cashflow="payout",
                start_age=retirement,
                end_age=zus_end,
                monthly=round(monthly, 2),
                lifestyle_monthly=round(
                    max(0.0, monthly - _average_obligations(data, retirement, zus_end)),
                    2,
                ),
                obligations_monthly=round(_average_obligations(data, retirement, zus_end), 2),
                zus_monthly=round(monthly, 2),
            )
        )
        return phases

    zus_tail_start = topup_end if depletion_after_retirement else plan_end
    if zus_stage is not None and has_portfolio_retirement and zus_tail_start < zus_stage.end_age:
        values = _projected_zus_values(
            result,
            zus_tail_start,
            zus_stage.end_age,
            _zus_indexation(data, zus_stage),
        )
        monthly = _average(values)
        phases.append(
            PhaseMetric(
                key="zus_only",
                name="Sama emerytura ZUS",
                cashflow="payout",
                start_age=zus_tail_start,
                end_age=zus_stage.end_age,
                monthly=round(monthly, 2),
                lifestyle_monthly=round(
                    max(
                        0.0,
                        monthly - _average_obligations(data, zus_tail_start, zus_stage.end_age),
                    ),
                    2,
                ),
                obligations_monthly=round(
                    _average_obligations(data, zus_tail_start, zus_stage.end_age), 2
                ),
                zus_monthly=round(monthly, 2),
            )
        )

    return phases


def _accumulation_phases(
    data: SimulationInput, result: SimulationResult
) -> list[AccumulationPhase]:
    """Accumulation periods per account — also for accounts that later disappear."""
    phases: list[AccumulationPhase] = []
    years_by_age = {year.age: year for year in result.years}
    first_accum_start = min(
        (stage.start_age for stage in data.stages if stage.stage_type == "accumulation"),
        default=None,
    )
    for stage in sorted(data.stages, key=lambda item: (item.start_age, item.end_age)):
        if stage.stage_type != "accumulation":
            continue
        stage_years = max(0, stage.end_age - stage.start_age)
        if stage_years <= 0:
            continue
        for name, cfg in stage.accounts.items():
            base = base_account_key(name)
            if base in ("zus", "zus:ofe"):
                continue
            funded = cfg.starting_balance > 0 or cfg.annual_contribution > 0
            if base in ("ppk", "ppe"):
                funded = funded or (
                    cfg.monthly_base > 0 or cfg.employee_pct > 0 or cfg.employer_pct > 0
                )
            if not funded:
                continue
            monthly = _monthly_contribution(name, cfg, data.monthly_gross, data.config)
            annual = monthly * MONTHS_PER_YEAR
            total = annual * stage_years
            if (
                base == "ppk"
                and cfg.state_topups
                and cfg.starting_balance <= 0
                and stage.start_age == first_accum_start
            ):
                total += data.config.ppk.state_welcoming
            start_year = years_by_age.get(stage.start_age - 1)
            starting = (
                start_year.ending_balances.get(name, 0.0)
                if start_year is not None
                else cfg.starting_balance
            )
            end_year = years_by_age.get(stage.end_age - 1)
            ending = end_year.ending_balances.get(name, starting) if end_year else starting
            phases.append(
                AccumulationPhase(
                    account=name,
                    start_age=stage.start_age,
                    end_age=stage.end_age,
                    stage_name=stage.name or "",
                    monthly_contribution=round(monthly, 2),
                    annual_contribution=round(annual, 2),
                    total_contributions=round(total, 2),
                    starting_balance=round(starting, 2),
                    ending_balance=round(ending, 2),
                    growth=round(ending - starting - total, 2),
                )
            )
    return phases


def _account_phases(data: SimulationInput, result: SimulationResult) -> list[AccountPhase]:
    """Group an account's payout years into contiguous phases.

    The one-off IKZE tax (early return) is shown separately: that year's
    payout already comes from net capital, so it is not deducted again from
    the monthly amount.
    """
    accum_start: dict[str, int] = {}
    for si in data.stages:
        if si.stage_type != "accumulation":
            continue
        for acc, cfg in si.accounts.items():
            # Accounts added on the fly after an early return (broker/deposit)
            # have no balance or contributions in accumulation — no bar there.
            funded = cfg.starting_balance > 0 or cfg.annual_contribution > 0
            if acc == "zus":
                funded = funded or cfg.monthly_base > 0
            if acc in ("ppk", "ppe"):
                funded = funded or (
                    cfg.monthly_base > 0 or cfg.employee_pct > 0 or cfg.employer_pct > 0
                )
            if funded:
                accum_start.setdefault(acc, si.start_age)

    accounts: set[str] = set()
    for year in result.years:
        accounts.update(year.withdrawals.keys())
        accounts.update(year.early_return_tax_by_account.keys())

    phases: list[AccountPhase] = []
    for account in sorted(accounts):
        if account == "zus:ofe":
            continue
        rules = data.config.get_account_rules(account)
        boundary_ages: set[int] = set()
        if rules and rules.min_withdrawal_age > 0:
            boundary_ages.add(rules.min_withdrawal_age)
        current: dict[str, Any] | None = None

        def flush(acc: str) -> None:
            nonlocal current
            if current is None:
                return
            years = current["last_age"] - current["start_age"] + 1
            months = years * MONTHS_PER_YEAR
            monthlies = current["monthlies"] or [0.0]
            phases.append(
                AccountPhase(
                    account=acc,
                    accumulation_start_age=accum_start.get(acc),
                    start_age=current["start_age"],
                    last_age=current["last_age"],
                    years=years,
                    months=months,
                    starting_balance=round(current["starting_balance"], 2),
                    ending_balance=round(current["ending_balance"], 2),
                    total_gross=round(current["gross"], 2),
                    total_tax=round(current["tax"], 2),
                    total_health=round(current["health"], 2),
                    lump_tax=round(current["lump"], 2),
                    total_net=round(current["net"], 2),
                    avg_monthly_net=round(current["net"] / months, 2),
                    min_monthly_net=round(min(monthlies), 2),
                    max_monthly_net=round(max(monthlies), 2),
                )
            )
            current = None

        for year in result.years:
            gross = year.withdrawals.get(account, 0.0)
            tax = year.taxes.get(account, 0.0)
            health = year.health.get(account, 0.0)
            lump = year.early_return_tax_by_account.get(account, 0.0)
            active = gross > 0.005 or lump > 0.005
            if not active:
                flush(account)
                continue
            # Early IKZE return: a one-off tax with the net reinvested in another
            # account — do not show a "0 zł" row.
            if gross <= 0.005 and lump > 0.005:
                flush(account)
                continue
            net = gross if lump > 0 else max(0.0, gross - tax - health)
            monthly = net / MONTHS_PER_YEAR
            if current is not None:
                prev_monthly = current["last_monthly"]
                crossed_boundary = year.age in boundary_ages and year.age > current["start_age"]
                changed = abs(monthly - prev_monthly) > max(100.0, prev_monthly * 0.2)
                if crossed_boundary or changed:
                    flush(account)
            if current is None:
                current = {
                    "start_age": year.age,
                    "last_age": year.age,
                    "starting_balance": year.balances.get(account, 0.0),
                    "ending_balance": year.ending_balances.get(account, 0.0),
                    "gross": 0.0,
                    "tax": 0.0,
                    "health": 0.0,
                    "lump": 0.0,
                    "net": 0.0,
                    "monthlies": [],
                    "last_monthly": 0.0,
                }
            current["last_age"] = year.age
            current["last_monthly"] = monthly
            current["ending_balance"] = year.ending_balances.get(account, 0.0)
            current["gross"] += gross
            current["tax"] += tax
            current["health"] += health
            current["lump"] += lump
            current["net"] += net
            current["monthlies"].append(net / MONTHS_PER_YEAR)
        flush(account)

    first_start: dict[str, int] = {}
    for phase in phases:
        first_start[phase.account] = min(
            first_start.get(phase.account, phase.start_age), phase.start_age
        )
    phases.sort(key=lambda p: (first_start[p.account], p.start_age))
    return phases


def _projection_chart(result: SimulationResult) -> ProjectionChart:
    """Build compact yearly series for the two result charts.

    Withdrawals are net of PIT and the health contribution. An early IKZE
    return is excluded: the tax is deducted from capital and the net amount is
    reinvested, so it is not money spent in that year. Private balances skip
    ZUS and OFE because they are pension capital, not the FIRE portfolio.
    """
    ages = [year.age for year in result.years]
    count = len(ages)
    withdrawals: dict[str, dict[int, float]] = {}
    balances: dict[str, dict[int, float]] = {}

    for index, year in enumerate(result.years):
        for account, gross in year.withdrawals.items():
            if account == "zus:ofe" or gross <= 0.005:
                continue
            tax = max(0.0, year.taxes.get(account, 0.0))
            health = max(0.0, year.health.get(account, 0.0))
            net = max(0.0, gross - tax - health)
            if net > 0.005:
                withdrawals.setdefault(account, {})[index] = round(net, 2)

        for account, balance in year.ending_balances.items():
            if account in ("zus", "zus:ofe") or balance <= 0.005:
                continue
            balances.setdefault(account, {})[index] = round(balance, 2)

    return ProjectionChart(
        ages=ages,
        withdrawals_net={
            account: [values.get(index, 0.0) for index in range(count)]
            for account, values in withdrawals.items()
        },
        balances={
            account: [values.get(index, 0.0) for index in range(count)]
            for account, values in balances.items()
        },
        lifestyle_monthly=[round(year.lifestyle_monthly, 2) for year in result.years],
        obligations_monthly=[round(year.obligations_monthly, 2) for year in result.years],
        part_time_monthly=[round(year.part_time_monthly, 2) for year in result.years],
    )


def _extend_chart_to_100(
    data: SimulationInput,
    projection: PlanProjection,
    *,
    max_age: int = 100,
) -> PlanProjection:
    """Extend charts to age 100 even when the plan horizon is shorter.

    Gantt already shows ZUS to 100 because the ZUS stage extends past the
    horizon. Charts use simulation years, so without this they ended at the
    horizon. Only the continuation (ZUS + passive portfolio growth) is
    computed and only ``chart`` is replaced — plan metrics keep the horizon.
    """
    if data.max_age >= max_age:
        return projection
    chart_data = data.model_copy(deep=True)
    chart_data.max_age = max_age

    zus_stage = next(
        (si for si in chart_data.stages if si.stage_type == "withdrawal" and "zus" in si.accounts),
        None,
    )
    if zus_stage is not None:
        zus_stage.end_age = max(zus_stage.end_age, max_age + 1)
    if not any(si.start_age <= max_age < si.end_age for si in chart_data.stages):
        start = min(data.max_age + 1, max_age)
        chart_data.stages.append(
            StageInput(
                stage_type="withdrawal",
                name="",
                start_age=start,
                end_age=max_age + 1,
                accounts={},
            )
        )

    # The chart must not re-solve the plan: stage targets are already baked by
    # the solver. Replaying with ``None`` keeps them and computes only the
    # continuation past the horizon.
    try:
        chart_result = simulate(chart_data, None)
    except ValueError:
        return projection
    projection.chart = _projection_chart(chart_result)
    return projection


def _logical_stages(data: SimulationInput) -> list[StageInput]:
    """Stages with planner-split withdrawal segments merged back by origin id."""
    merged: dict[str, StageInput] = {}
    stages: list[StageInput] = []
    for stage in data.stages:
        key = stage.origin_stage_id
        if stage.stage_type != "withdrawal" or not key:
            stages.append(stage)
            continue
        existing = merged.get(key)
        if existing is None:
            merged[key] = stage.model_copy(update={"accounts": dict(stage.accounts)})
            stages.append(merged[key])
            continue
        existing.start_age = min(existing.start_age, stage.start_age)
        existing.end_age = max(existing.end_age, stage.end_age)
        existing.accounts.update(stage.accounts)
    return stages


def _average_positive(values: list[float]) -> float:
    positive = [value for value in values if value > 0]
    return sum(positive) / len(positive) if positive else 0.0


def _stage_lines(
    data: SimulationInput, result: SimulationResult, phases: list[PhaseMetric]
) -> list[StageLine]:
    """Stage summary rows: one per span between logical stage boundaries."""
    if not result.years:
        return []
    stages = _logical_stages(data)
    years_by_age = {year.age: year for year in result.years}
    last_age = result.years[-1].age
    bounds = sorted({age for stage in stages for age in (stage.start_age, stage.end_age)})
    lines: list[StageLine] = []
    for start, end in zip(bounds, bounds[1:], strict=False):
        active = [s for s in stages if s.start_age <= start and s.end_age >= end]
        if not active:
            continue
        accounts: dict[str, AccountConfig] = {}
        for stage in active:
            accounts.update(stage.accounts)
        if active[0].stage_type == "accumulation":
            end_year = years_by_age.get(min(end - 1, last_age))
            balances = end_year.balances if end_year is not None else {}
            monthly = {
                key: own_account_contribution(key, cfg, data.monthly_gross) / MONTHS_PER_YEAR
                for key, cfg in accounts.items()
            }
            shown = [
                key
                for key in accounts
                if key != "zus" and (monthly[key] > 0 or balances.get(key, 0.0) > 0)
            ]
            lines.append(
                StageLine(
                    kind="accumulation",
                    start_age=start,
                    end_age=end,
                    accounts=shown,
                    monthly=round(sum(monthly.values()), 2),
                )
            )
            continue
        years = [years_by_age[age] for age in range(start, end) if age in years_by_age]
        avg_zus = _average_positive([year.zus_monthly for year in years])
        payout = _average_positive([year.monthly_withdrawal for year in years]) or avg_zus
        if payout <= 0:
            phase = next(
                (
                    p
                    for p in phases
                    if p.cashflow == "payout" and p.start_age < end and p.end_age > start
                ),
                None,
            )
            payout = (phase.monthly or phase.zus_monthly) if phase else 0.0
        keys = list(accounts)
        zus_only = bool(keys) and all(base_account_key(key) == "zus" for key in keys)
        if not zus_only and avg_zus <= 0:
            # ZUS does not pay yet in this span: do not list it next to the portfolio.
            keys = [key for key in keys if base_account_key(key) != "zus"]
        lines.append(
            StageLine(
                kind="zus" if zus_only else "withdrawal",
                start_age=start,
                end_age=end,
                accounts=keys,
                monthly=round(payout, 2),
            )
        )
    return lines


def _project(
    data: SimulationInput,
    result: SimulationResult,
    target: float | None,
    bequest: float = 0.0,
) -> PlanProjection:
    start, end = realization_window(data)
    lifestyle_months = [
        (year.age, lifestyle_monthly_net(data, year))
        for year in result.years
        if start <= year.age < end
    ]
    values = [m for _, m in lifestyle_months]
    min_m = min(values) if values else 0.0
    mean_m = sum(values) / len(values) if values else 0.0
    lifestyle_values = [m for _, m in lifestyle_months]
    obligations_values = [
        obligations_monthly(data, year.age) for year in result.years if start <= year.age < end
    ]
    # The target is the living budget after obligations. It is met when the
    # budget does not fall below it in any withdrawal year.
    tolerance = max(0.5, _tl(target)) if target and target > 0 else 0.5
    floor = (target - tolerance) if target and target > 0 else 0.5
    exhaust = None
    for age, m in lifestyle_months:
        if m < floor:
            exhaust = age
            break
    bequest_met = bequest <= 0 or result.final_wealth_net >= bequest - _tl(bequest)
    early_return_age = next(
        (year.age for year in result.years if year.early_return_tax_by_account),
        None,
    )
    capital_transfers: list[CapitalTransfer] = []
    if early_return_age is not None and result.early_return_total > 0:
        for to_account, amount in result.early_return_allocations.items():
            if amount > 0.5:
                capital_transfers.append(
                    CapitalTransfer(
                        age=early_return_age,
                        from_account="ikze",
                        to_account=to_account,
                        amount=round(amount, 2),
                        kind="early_ikze_return",
                    )
                )
    phases = _phase_metrics(data, result)
    window = portfolio_depletion_window(data)
    depletion_age = (
        portfolio_depletion_age(data, result.years, window[0], min(window[1], end))
        if window is not None
        else None
    )
    after_values = (
        [m for age, m in lifestyle_months if age >= depletion_age]
        if depletion_age is not None
        else []
    )
    return PlanProjection(
        met=(target is None or exhaust is None) and bequest_met,
        target_monthly=target,
        min_monthly=round(min_m, 2),
        mean_monthly=round(mean_m, 2),
        min_lifestyle_monthly=round(min(lifestyle_values), 2) if lifestyle_values else 0.0,
        mean_lifestyle_monthly=(
            round(sum(lifestyle_values) / len(lifestyle_values), 2) if lifestyle_values else 0.0
        ),
        avg_obligations_monthly=(
            round(sum(obligations_values) / len(obligations_values), 2)
            if obligations_values
            else 0.0
        ),
        final_wealth=round(result.final_wealth, 2),
        final_wealth_net=round(result.final_wealth_net, 2),
        total_withdrawn=round(result.total_withdrawn, 2),
        withdrawal_policy=data.withdrawal_policy,
        ikze_refund_account=next(iter(result.ikze_refund_allocations), None),
        ikze_refund_total=round(result.total_tax_refund, 2),
        ikze_refund_allocations=result.ikze_refund_allocations,
        early_return_total=round(result.early_return_total, 2),
        early_return_tax_total=round(result.early_return_tax_total, 2),
        early_return_age=early_return_age,
        early_return_allocations=result.early_return_allocations,
        peak_wealth=round(result.peak_wealth, 2),
        exhaust_age=exhaust,
        depletion_age=depletion_age,
        budget_after_depletion_monthly=(round(min(after_values), 2) if after_values else None),
        bequest_target=round(bequest, 2),
        bequest_met=bequest_met,
        warnings=result.warnings,
        stage_metrics=_stage_metrics(data, result),
        phase_metrics=phases,
        stage_lines=_stage_lines(data, result, phases),
        account_phases=_account_phases(data, result),
        accumulation_phases=_accumulation_phases(data, result),
        capital_transfers=capital_transfers,
        chart=_projection_chart(result),
    )


def _extend_chart_for_simulator(
    data: SimulationInput, projection: PlanProjection, *, max_age: int = 100
) -> PlanProjection:
    """Append ZUS-only years past the horizon when the ZUS stage extends beyond it.

    The simulator computes metrics up to ``max_age``, but Gantt shows ZUS to
    100. Without this the payout chart ended earlier than in the wizard.
    """
    if data.max_age >= max_age:
        return projection
    zus_ends = [
        stage.end_age
        for stage in data.stages
        if stage.stage_type == "withdrawal" and "zus" in stage.accounts
    ]
    if not zus_ends or max(zus_ends) <= data.max_age + 1:
        return projection
    # Do not extend the chart when a portfolio stage still runs past the
    # horizon — limits and targets could then differ from the original.
    portfolio_after = any(
        stage.stage_type == "withdrawal"
        and stage.end_age > data.max_age + 1
        and any(base_account_key(account) != "zus" for account in stage.accounts)
        for stage in data.stages
    )
    if portfolio_after:
        return projection
    return _extend_chart_to_100(data, projection, max_age=max_age)


def build_projection(
    data: SimulationInput,
    result: SimulationResult,
    target: float | None = None,
    bequest: float = 0.0,
) -> PlanProjection:
    """Presentation projection for any result.

    Used by the simulator to show the same timeline, Gantt and charts as the
    wizard without going through the wizard solver.
    """
    projection = _project(data, result, target, bequest)
    if target is None or target <= 0:
        projection = _extend_chart_for_simulator(data, projection)
    return projection


def _stage_budget_values(
    data: SimulationInput,
    result: SimulationResult,
    stage: StageInput,
) -> list[float]:
    return [
        lifestyle_monthly_net(data, year)
        for year in result.years
        if stage.start_age <= year.age < stage.end_age
    ]


def _stage_obligations_average(data: SimulationInput, stage: StageInput) -> float:
    values = [obligations_monthly(data, age) for age in range(stage.start_age, stage.end_age)]
    return sum(values) / len(values) if values else 0.0

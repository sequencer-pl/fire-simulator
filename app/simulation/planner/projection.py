"""Metryki etapów i faz, wykres projekcji — prezentacja wyniku silnika."""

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
    StageMetric,
)
from app.simulation.planner.stages import _monthly_contribution, _tl
from app.simulation.schemas import SimulationInput, SimulationResult, StageInput
from app.simulation.summary import (
    lifestyle_monthly_net,
    obligations_monthly,
    realization_window,
    total_net_income_monthly,
)


def _logical_stage_name(name: str) -> str:
    """Usuń techniczny sufiks dodany przy podziale etapu."""
    for marker in (" (z zobowiązaniem)", " (po zobowiązaniu"):
        if marker in name:
            return name.split(marker, 1)[0]
    return name


def _logical_realization_groups(
    stages: list[StageInput],
) -> list[tuple[StageInput, int, int, str]]:
    """Połącz techniczne segmenty w logiczne etapy realizacji.

    Zwraca ``(pierwszy_segment, start, end, nazwa)`` w kolejności występowania.
    Etapy bez ``origin_stage_id`` (np. stare importy) pozostają osobno.
    """
    groups: dict[str, list[StageInput]] = {}
    order: list[str] = []
    for stage in stages:
        if stage.stage_type != "realizacja":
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


def _stage_metrics(
    data: SimulationInput, result: SimulationResult
) -> list[StageMetric]:
    """Per-stage monthly amounts aligned with ``data.stages``.

    Accumulation shows average contributions; realization shows the average
    positive net payout. A ZUS-only stage reports its pension, while other
    realization stages report the portfolio component (total net minus ZUS)
    so overlapping supplement + ZUS rows sum to the actual payout.
    """
    metrics: list[StageMetric] = []
    groups = _logical_realization_groups(data.stages)
    groups_by_key = {
        _stage_group_key(first): (first, start, end, name)
        for first, start, end, name in groups
    }
    seen_realization: set[str] = set()
    for stage in data.stages:
        if stage.stage_type == "akumulacja":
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
                stage_type=stage.stage_type,  # type: ignore[arg-type]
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
    portfolio = _average(
        [max(0.0, year.monthly_withdrawal - year.zus_monthly) for year in years]
    )
    return monthly, portfolio, zus


def _lifestyle_averages(
    data: SimulationInput, result: SimulationResult, start_age: int, end_age: int
) -> tuple[float, float, float, float, float, float]:
    """Średni dochód netto, budżet, portfel, ZUS, praca i zobowiązania."""
    years = [year for year in result.years if start_age <= year.age < end_age]
    if not years:
        return 0.0, 0.0, 0.0, 0.0, 0.0, 0.0
    income = _average([total_net_income_monthly(data, year) for year in years])
    lifestyle = _average([lifestyle_monthly_net(data, year) for year in years])
    obligations = _average([
        obligations_monthly(data, year.age) for year in years
    ])
    _monthly, portfolio, zus = _payout_averages(result, start_age, end_age)
    part_time = 0.0
    for si in data.stages:
        if (
            si.stage_type == "realizacja"
            and si.part_time_net_monthly > 0
            and si.start_age < end_age
            and si.end_age > start_age
        ):
            part_time = max(part_time, si.part_time_net_monthly)
    return income, lifestyle, portfolio, zus, part_time, obligations


def _average_obligations(
    data: SimulationInput, start_age: int, end_age: int
) -> float:
    ages = range(max(0, start_age), max(0, end_age))
    return _average([obligations_monthly(data, age) for age in ages])


def _zus_indexation(data: SimulationInput, zus_stage: StageInput | None) -> float:
    if zus_stage is not None:
        override = zus_stage.accounts["zus"].waloryzacja_swiadczenia
        if override is not None:
            return override
    return data.config.zus.waloryzacja_swiadczenia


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


def _mortgage_in_window(data: SimulationInput, start_age: int, end_age: int) -> float:
    """Średnia rata w oknie wiekowym — tylko za lata faktycznej spłaty."""
    if data.mortgage_monthly <= 0 or data.mortgage_end_age is None:
        return 0.0
    years = end_age - start_age
    if years <= 0:
        return 0.0
    overlap = max(0, min(end_age, data.mortgage_end_age) - start_age)
    return float(data.mortgage_monthly) * overlap / years


def _phase_metrics(
    data: SimulationInput, result: SimulationResult
) -> list[PhaseMetric]:
    """Build non-overlapping display phases for the wizard timeline."""
    if not data.stages:
        return []

    accumulation_stages = sorted(
        (stage for stage in data.stages if stage.stage_type == "akumulacja"),
        key=lambda stage: (stage.start_age, stage.end_age),
    )
    realizations = [
        first.model_copy(
            update={"start_age": start, "end_age": end, "name": name}
        )
        for first, start, end, name in _logical_realization_groups(data.stages)
    ]
    zus_stage = next(
        (stage for stage in realizations if set(stage.accounts) == {"zus"}),
        None,
    )
    portfolio_stages = [
        stage for stage in realizations if "zus" not in stage.accounts
    ]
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
        stage.start_age < plan_end and stage.end_age > retirement
        for stage in portfolio_stages
    )
    if retirement < plan_end and has_portfolio_retirement:
        income, lifestyle, portfolio, zus, _part, obligations = _lifestyle_averages(
            data, result, retirement, plan_end
        )
        if portfolio <= 0 and zus_stage is not None:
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
                            zus_monthly
                            - _average_obligations(
                                data, retirement, zus_stage.end_age
                            ),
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
                    "Emerytura + dopłata"
                    if zus > 0 and portfolio > 0
                    else "Emerytura z portfela"
                ),
                cashflow="payout",
                start_age=retirement,
                end_age=plan_end,
                monthly=round(income, 2),
                lifestyle_monthly=round(lifestyle, 2),
                obligations_monthly=round(obligations, 2),
                portfolio_monthly=round(portfolio, 2),
                zus_monthly=round(zus, 2),
            )
        )
    elif retirement < plan_end and zus_stage is not None:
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
                obligations_monthly=round(
                    _average_obligations(data, retirement, zus_end), 2
                ),
                zus_monthly=round(monthly, 2),
            )
        )
        return phases

    if (
        zus_stage is not None
        and has_portfolio_retirement
        and plan_end < zus_stage.end_age
    ):
        values = _projected_zus_values(
            result,
            plan_end,
            zus_stage.end_age,
            _zus_indexation(data, zus_stage),
        )
        monthly = _average(values)
        phases.append(
            PhaseMetric(
                key="zus_only",
                name="Sama emerytura ZUS",
                cashflow="payout",
                start_age=plan_end,
                end_age=zus_stage.end_age,
                monthly=round(monthly, 2),
                lifestyle_monthly=round(
                    max(
                        0.0,
                        monthly
                        - _average_obligations(
                            data, plan_end, zus_stage.end_age
                        ),
                    ),
                    2,
                ),
                obligations_monthly=round(
                    _average_obligations(data, plan_end, zus_stage.end_age), 2
                ),
                zus_monthly=round(monthly, 2),
            )
        )

    return phases


def _accumulation_phases(
    data: SimulationInput, result: SimulationResult
) -> list[AccumulationPhase]:
    """Etapy akumulacji per konto — także dla kont, które później znikają."""
    phases: list[AccumulationPhase] = []
    years_by_age = {year.age: year for year in result.years}
    first_accum_start = min(
        (stage.start_age for stage in data.stages if stage.stage_type == "akumulacja"),
        default=None,
    )
    for stage in sorted(data.stages, key=lambda item: (item.start_age, item.end_age)):
        if stage.stage_type != "akumulacja":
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
                    cfg.monthly_base > 0
                    or cfg.employee_pct > 0
                    or cfg.employer_pct > 0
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


def _account_phases(
    data: SimulationInput, result: SimulationResult
) -> list[AccountPhase]:
    """Grupuje lata z wypłatami danego konta w zwarte fazy.

    Podatek jednorazowy IKZE (zwrot przed 65) jest pokazywany osobno: wypłata
    w tym roku pochodzi już z kapitału netto, więc nie odejmujemy go drugi raz
    od miesięcznej kwoty.
    """
    accum_start: dict[str, int] = {}
    accum_stage: dict[str, StageInput] = {}
    for si in data.stages:
        if si.stage_type != "akumulacja":
            continue
        for acc, cfg in si.accounts.items():
            # Konta dodane w locie po wcześniejszym zwrocie (broker/lokata)
            # mają zerowe saldo i wpłaty w akumulacji — nie rysuj tam paska.
            funded = cfg.starting_balance > 0 or cfg.annual_contribution > 0
            if acc == "zus":
                funded = funded or cfg.monthly_base > 0
            if acc in ("ppk", "ppe"):
                funded = funded or (
                    cfg.monthly_base > 0
                    or cfg.employee_pct > 0
                    or cfg.employer_pct > 0
                )
            if funded:
                accum_start.setdefault(acc, si.start_age)
                accum_stage.setdefault(acc, si)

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
        current: dict | None = None

        def flush(acc: str) -> None:
            nonlocal current
            if current is None:
                return
            years = current["last_age"] - current["start_age"] + 1
            months = years * MONTHS_PER_YEAR
            monthlies = current["monthlies"] or [0.0]
            stage = accum_stage.get(acc)
            accum_end_age: int | None = None
            accum_start_balance = 0.0
            accum_annual = 0.0
            accum_total = 0.0
            accum_end_balance = 0.0
            accum_growth = 0.0
            if stage is not None and acc in stage.accounts:
                cfg = stage.accounts[acc]
                accum_end_age = stage.end_age
                accum_start_balance = cfg.starting_balance
                accum_annual = (
                    _monthly_contribution(acc, cfg, data.monthly_gross, data.config)
                    * MONTHS_PER_YEAR
                )
                accum_years = max(0, stage.end_age - stage.start_age)
                accum_total = accum_annual * accum_years
                if acc == "ppk" and cfg.state_topups and cfg.starting_balance <= 0:
                    accum_total += data.config.ppk.state_welcoming
                accum_end_balance = next(
                    (
                        year.ending_balances.get(acc, 0.0)
                        for year in result.years
                        if year.age == accum_end_age - 1
                    ),
                    0.0,
                )
                if accum_end_age <= stage.start_age:
                    accum_end_balance = accum_start_balance
                accum_growth = accum_end_balance - accum_start_balance - accum_total
            phases.append(
                AccountPhase(
                    account=acc,
                    accumulation_start_age=accum_start.get(acc),
                    accumulation_end_age=accum_end_age,
                    accumulation_start_balance=round(accum_start_balance, 2),
                    accumulation_annual_contribution=round(accum_annual, 2),
                    accumulation_total_contributions=round(accum_total, 2),
                    accumulation_end_balance=round(accum_end_balance, 2),
                    accumulation_growth=round(accum_growth, 2),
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
            # Wcześniejszy zwrot IKZE: to jednorazowy podatek, a netto jest
            # reinwestowane w innym koncie — nie pokazujemy wiersza „0 zł”.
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
    """Dorysuj wykresy do 100 r.ż., nawet gdy horyzont planu jest krótszy.

    Gantt już pokazuje ZUS do 100, bo etap ZUS wystaje poza horyzont. Wykresy
    korzystają z lat symulacji, więc bez tej dogrywki kończyły się na horyzoncie.
    Liczymy tylko ciąg dalszy (ZUS + pasywny wzrost portfela) i podmieniamy
    wyłącznie ``chart`` — metryki planu nadal dotyczą horyzontu.
    """
    if data.max_age >= max_age:
        return projection
    chart_data = data.model_copy(deep=True)
    chart_data.max_age = max_age

    zus_stage = next(
        (
            si
            for si in chart_data.stages
            if si.stage_type == "realizacja" and "zus" in si.accounts
        ),
        None,
    )
    if zus_stage is not None:
        zus_stage.end_age = max(zus_stage.end_age, max_age + 1)
    if not any(si.start_age <= max_age < si.end_age for si in chart_data.stages):
        start = min(data.max_age + 1, max_age)
        chart_data.stages.append(
            StageInput(
                stage_type="realizacja",
                name="",
                start_age=start,
                end_age=max_age + 1,
                accounts={},
            )
        )

    # Wykres nie może ponownie rozwiązywać planu: targety etapów są już
    # wypieczone przez solver. Replay z ``None`` zachowuje je i pozwala
    # wyliczyć wyłącznie kontynuację po horyzoncie.
    try:
        chart_result = simulate(chart_data, None)
    except ValueError:
        return projection
    projection.chart = _projection_chart(chart_result)
    return projection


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
        obligations_monthly(data, year.age)
        for year in result.years
        if start <= year.age < end
    ]
    # Cel jest budżetem na życie po zobowiązaniach. Metryka jest spełniona,
    # gdy w żadnym roku realizacji budżet nie spada poniżej celu.
    tolerance = max(0.5, _tl(target)) if target and target > 0 else 0.5
    floor = (target - tolerance) if target and target > 0 else 0.5
    exhaust = None
    for age, m in lifestyle_months:
        if m < floor:
            exhaust = age
            break
    bequest_met = bequest <= 0 or result.final_wealth_net >= bequest - _tl(bequest)
    early_return_age = next(
        (
            year.age
            for year in result.years
            if year.early_return_tax_by_account
        ),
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
    return PlanProjection(
        met=(target is None or exhaust is None) and bequest_met,
        target_monthly=target,
        min_monthly=round(min_m, 2),
        mean_monthly=round(mean_m, 2),
        min_lifestyle_monthly=round(min(lifestyle_values), 2) if lifestyle_values else 0.0,
        mean_lifestyle_monthly=(
            round(sum(lifestyle_values) / len(lifestyle_values), 2)
            if lifestyle_values else 0.0
        ),
        avg_obligations_monthly=(
            round(sum(obligations_values) / len(obligations_values), 2)
            if obligations_values else 0.0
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
        bequest_target=round(bequest, 2),
        bequest_met=bequest_met,
        warnings=result.warnings,
        stage_metrics=_stage_metrics(data, result),
        phase_metrics=_phase_metrics(data, result),
        account_phases=_account_phases(data, result),
        accumulation_phases=_accumulation_phases(data, result),
        capital_transfers=capital_transfers,
        chart=_projection_chart(result),
    )


def _extend_chart_for_simulator(
    data: SimulationInput, projection: PlanProjection, *, max_age: int = 100
) -> PlanProjection:
    """Dograj sam ZUS po horyzoncie, jeśli etap ZUS wystaje poza symulację.

    Symulator liczy metryki do ``max_age``, ale Gantt pokazuje ZUS do 100.
    Bez tej dogrywki wykres wypłat kończył się wcześniej niż w Asystencie.
    """
    if data.max_age >= max_age:
        return projection
    zus_ends = [
        stage.end_age
        for stage in data.stages
        if stage.stage_type == "realizacja" and "zus" in stage.accounts
    ]
    if not zus_ends or max(zus_ends) <= data.max_age + 1:
        return projection
    # Nie przedłużaj wykresu, jeśli po horyzoncie działa jeszcze etap
    # z portfelem — wtedy limity/cele mogłyby się różnić od oryginału.
    portfolio_after = any(
        stage.stage_type == "realizacja"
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
    """Publiczny wrapper: projekcja prezentacyjna dla dowolnego wyniku.

    Używany przez Symulator, żeby pokazać ten sam timeline, Gantt i wykresy
    co Asystent, bez przechodzenia przez solver kreatora.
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
    values = [
        obligations_monthly(data, age)
        for age in range(stage.start_age, stage.end_age)
    ]
    return sum(values) / len(values) if values else 0.0

"""Year-by-year simulation loop and result assembly."""

from typing import Any

from app.core.fmt import fmt_money
from app.simulation.cashflow import (
    extra_income_monthly,
    lifestyle_monthly_net,
    obligations_monthly,
)
from app.simulation.config import (
    ACCOUNT_LABELS,
    account_display_label,
)
from app.simulation.constants import MONTHS_PER_YEAR
from app.simulation.engine.accounts import passive_growth
from app.simulation.engine.events import apply_cash_events, apply_market_events, event_exposures
from app.simulation.engine.pension import (
    apply_ikze_savings,
    process_ikze_returns,
    process_ppk_forfeits,
    reinvest_early_return,
)
from app.simulation.engine.plan_warnings import collect_warnings
from app.simulation.engine.stages import process_stages
from app.simulation.engine.state import (
    SimulationState,
    account_rois_for_age,
    init_state,
    validate_roi,
    validate_stage_order,
    years_since_start,
)
from app.simulation.engine.tax import (
    apply_asset_tax,
    apply_tax,
    compute_exit_tax,
    private_wealth,
    zus_net_annual,
)
from app.simulation.schemas import (
    CashEvent,
    MarketEvent,
    SimulationInput,
    SimulationResult,
    StageInput,
    YearResult,
)
from app.simulation.zus import (
    _estimate_zus_pension,
)


def _assemble_years(
    computed: dict[int, dict[str, Any]],
    data: SimulationInput,
) -> tuple[list[YearResult], float, float, float]:
    sorted_ages = sorted(computed.keys())
    years: list[YearResult] = []
    total_withdrawn_net = 0.0
    total_tax = 0.0
    total_health = 0.0

    for age in sorted_ages:
        c = computed[age]
        sb = c["starting_balances"]
        stage_withdrawal = sum(c["withdrawal"].values())
        stage_tax = sum(c["tax"].values())
        stage_health = sum(c.get("health", {}).values())
        # IKZE early return tax is already deducted from capital
        # ("payout + deposit" model) — it doesn't further reduce the annual withdrawal.
        # A negative tax (IKZE contribution relief) must not inflate the withdrawal:
        # it is a tax saving, not money paid out.
        annual_net_deduction = max(0.0, stage_tax - c.get("early_return_tax", 0.0))
        stage_withdrawal_net = max(0.0, stage_withdrawal - annual_net_deduction - stage_health)
        total_withdrawn_net += stage_withdrawal_net
        event_tax = c.get("event_tax", 0.0)
        total_tax += stage_tax + event_tax
        total_health += stage_health
        zus_monthly = (
            max(
                0.0,
                c["withdrawal"].get("zus", 0.0)
                - c["tax"].get("zus", 0.0)
                - c.get("health", {}).get("zus", 0.0),
            )
            / MONTHS_PER_YEAR
        )

        year = YearResult(
            age=age,
            stage_name=c["stage_name"],
            balances={k: round(v, 2) for k, v in sb.items()},
            private_wealth=round(private_wealth(c["ending_balances"]), 2),
            annual_withdrawal=round(stage_withdrawal_net, 2),
            monthly_withdrawal=round(stage_withdrawal_net / MONTHS_PER_YEAR, 2),
            zus_monthly=round(zus_monthly, 2),
            tax_paid=round(stage_tax, 2),
            health_paid=round(stage_health, 2),
            withdrawals={k: round(v, 2) for k, v in c["withdrawal"].items()},
            taxes={k: round(v, 2) for k, v in c["tax"].items()},
            health={k: round(v, 2) for k, v in c.get("health", {}).items()},
            ending_balances={k: round(v, 2) for k, v in c["ending_balances"].items()},
            early_return_tax_by_account={
                k: round(v, 2) for k, v in c.get("early_return_tax_by_account", {}).items()
            },
            event_flow=round(c.get("event_flow", 0.0), 2),
            event_tax=round(event_tax, 2),
        )
        year.part_time_monthly = round(extra_income_monthly(data, year), 2)
        year.obligations_monthly = round(obligations_monthly(data, age), 2)
        year.lifestyle_monthly = round(lifestyle_monthly_net(data, year), 2)
        years.append(year)

    return years, total_withdrawn_net, total_tax, total_health


def run_year(
    state: SimulationState,
    age: int,
    monthly_gross: float,
    all_stages: list[StageInput],
    target: float | None = None,
) -> None:
    apply_market_events(state, age)
    event_flow, event_tax = apply_cash_events(state, age, all_stages)
    active_stages = [si for si in all_stages if si.start_age <= age < si.end_age]
    year_start_balances = dict(state.balances)
    if not active_stages:
        # A gap between stages is still a real year: balances keep growing
        # passively (and OKI asset tax still applies), even though no stage
        # is active.
        merged_tax: dict[str, float] = {}
        passive_growth(
            state=state,
            processed_accounts=set(),
            account_rois=account_rois_for_age(all_stages, age, state.config),
        )
        apply_asset_tax(
            state=state,
            year_start_balances=year_start_balances,
            merged_tax=merged_tax,
            calendar_year=state.start_year + (age - state.start_age),
        )
        state.computed[age] = {
            "starting_balances": year_start_balances,
            "ending_balances": dict(state.balances),
            "withdrawal": {},
            "tax": merged_tax,
            "health": {},
            "early_return_tax": 0.0,
            "early_return_tax_by_account": {},
            "stage_name": "Bez etapu",
            "event_flow": event_flow,
            "event_tax": event_tax,
        }
        return

    processed_accounts: set[str] = set()

    zus_pension = _estimate_zus_pension(state=state, active_stages=active_stages, age=age)
    # The withdrawal target is net, so the portfolio only tops up the ZUS
    # pension after PIT and the health contribution.
    zus_net_pension = zus_net_annual(zus_pension, state.config, years_since_start(state, age))

    process_ppk_forfeits(
        state=state,
        active_stages=active_stages,
        age=age,
        year_start_balances=year_start_balances,
        target=target,
        zus_net_pension=zus_net_pension,
    )

    early_return_tax, yearly_scale_handled, early_return_net = process_ikze_returns(
        state=state,
        active_stages=active_stages,
        age=age,
        zus_pension=zus_pension,
        target=target,
    )

    if early_return_net:
        early_stage = next(
            (
                si
                for si in active_stages
                if si.stage_type == "withdrawal"
                and any(acc in si.accounts for acc in early_return_net)
            ),
            None,
        )
        if early_stage is not None:
            state.early_return_tax_total += sum(
                early_return_tax.get(acc, 0.0) for acc in early_return_net
            )
            reinvest_early_return(
                state=state,
                stage=early_stage,
                all_stages=all_stages,
                amount=sum(early_return_net.values()),
                age=age,
                year_start_balances=year_start_balances,
            )
            # After the return IKZE is closed; the start snapshot already shows
            # the taxed state (net in the target account), without a duplicate.
            for acc in early_return_net:
                year_start_balances[acc] = 0.0

    # In the year of joint IKZE + ZUS taxation the ZUS share is already
    # computed — use it to avoid counting the tax-free amount twice.
    zus_share = early_return_tax.get("zus", 0.0)
    if zus_share > 0 and zus_pension > 0:
        zus_net_pension = max(
            0.0,
            zus_pension - zus_share - zus_pension * state.config.health_rate,
        )

    merged_withdrawal, stage_label_parts, periodic_tax = process_stages(
        state=state,
        active_stages=active_stages,
        age=age,
        processed_accounts=processed_accounts,
        monthly_gross=monthly_gross,
        target=target,
        zus_net_pension=zus_net_pension,
        all_stages=all_stages,
        year_start_balances=year_start_balances,
    )

    merged_tax = apply_tax(
        state=state,
        withdrawals=merged_withdrawal,
        year_start_balances=year_start_balances,
        age=age,
        yearly_scale_handled=yearly_scale_handled,
    )
    for acc, t in periodic_tax.items():
        merged_tax[acc] = merged_tax.get(acc, 0.0) + t
    for acc, t in early_return_tax.items():
        merged_tax[acc] = merged_tax.get(acc, 0.0) + t

    passive_growth(
        state=state,
        processed_accounts=processed_accounts,
        account_rois=account_rois_for_age(all_stages, age, state.config),
    )

    # The IKZE relief refund reaches the chosen account after the year ends —
    # in reality it arrives after the PIT settlement, so it does not work
    # during the contribution year.
    apply_ikze_savings(state, active_stages, monthly_gross, merged_tax, age)

    apply_asset_tax(
        state=state,
        year_start_balances=year_start_balances,
        merged_tax=merged_tax,
        calendar_year=state.start_year + (age - state.start_age),
    )

    zus_withdrawal = merged_withdrawal.get("zus", 0.0)
    health: dict[str, float] = (
        {"zus": zus_withdrawal * state.config.health_rate} if zus_withdrawal > 0 else {}
    )

    state.computed[age] = {
        "starting_balances": year_start_balances,
        "ending_balances": dict(state.balances),
        "withdrawal": merged_withdrawal,
        "tax": merged_tax,
        "health": health,
        "early_return_tax": sum(v for k, v in early_return_tax.items() if k != "zus"),
        "early_return_tax_by_account": dict(early_return_tax),
        "stage_name": "+".join(stage_label_parts),
        "event_flow": event_flow,
        "event_tax": event_tax,
    }


def _finalize_result(
    data: SimulationInput, state: SimulationState, target: float | None = None
) -> SimulationResult:
    years, total_withdrawn_net, total_tax, total_health = _assemble_years(state.computed, data)
    sorted_ages = sorted(state.computed.keys())
    final_balances = state.computed[sorted_ages[-1]]["ending_balances"] if sorted_ages else {}
    final_wealth = round(sum(final_balances.values()), 2)
    # Final balances are available at the start of the next year (age + 1),
    # so the exit tax follows the regime for that age.
    exit_age = sorted_ages[-1] + 1 if sorted_ages else 0
    exit_tax = round(compute_exit_tax(state, exit_age), 2) if sorted_ages else 0.0
    # Peak is the maximum of start and end balances of every year — otherwise
    # the last year (contributions + growth) fell out and the peak could be
    # lower than the final wealth.
    # Like the wealth column it counts private accounts only: ZUS and OFE
    # capital cannot be withdrawn, so it is not spendable wealth.
    peak_wealth = max(
        (
            private_wealth(balances)
            for c in state.computed.values()
            for balances in (c["starting_balances"], c["ending_balances"])
        ),
        default=0.0,
    )
    display_accounts = sorted(a for a in state.all_accounts if a != "zus")
    account_labels = {
        a: account_display_label(a, state.custom_names.get(a, "")) for a in display_accounts
    }
    has_pension = any("zus" in si.accounts for si in data.stages)
    warnings = collect_warnings(state, data, target, years=years)
    for name, pension in state.zus_pensions.items():
        if pension <= 0:
            warnings.append(
                f"{ACCOUNT_LABELS.get(name, name)}: brak zgromadzonego "
                f"kapitału — wyliczona emerytura wynosi 0 zł/mies. "
                f"Uzupełnij kapitał i podstawę w etapie akumulacji "
                f"albo wpisz emeryturę ręcznie."
            )
        elif state.config.zus.min_pension > 0 and pension < state.config.zus.min_pension:
            warnings.append(
                f"{ACCOUNT_LABELS.get(name, name)}: wyliczona emerytura "
                f"{fmt_money(pension)}/mies. jest niższa od emerytury "
                f"minimalnej ({fmt_money(state.config.zus.min_pension)}). "
                f"ZUS podnosi świadczenie do minimum przy spełnieniu "
                f"warunków stażowych."
            )
    return SimulationResult(
        years=years,
        accounts=display_accounts,
        account_labels=account_labels,
        final_wealth=final_wealth,
        peak_wealth=round(peak_wealth, 2),
        total_withdrawn=round(total_withdrawn_net, 2),
        total_tax=round(total_tax, 2),
        total_health=round(total_health, 2),
        early_return_total=round(state.early_return_total, 2),
        early_return_tax_total=round(state.early_return_tax_total, 2),
        early_return_allocations={
            acc: round(amount, 2) for acc, amount in state.early_return_allocations.items()
        },
        exit_tax=exit_tax,
        final_wealth_net=round(final_wealth - exit_tax, 2),
        total_tax_refund=round(state.ikze_refund_total, 2),
        ikze_refund_allocations={
            acc: round(amount, 2) for acc, amount in state.ikze_refund_allocations.items()
        },
        has_pension=has_pension,
        warnings=warnings,
    )


def simulate(data: SimulationInput, target: float | None = None) -> SimulationResult:
    """
    Simulation engine — pipeline over ages.

    For each year:
    1. Find active stages (start_age <= age < end_age)
    2. For each active stage: calculate_year with account deduplication
    3. Merge withdrawal (gross)
    4. Apply taxes per account rules (basis tracking, scale/flat) — net
    5. Passive growth once for accounts not handled by any stage
    6. Store computed[age]

    end_age is exclusive.

    ``target`` is an optional override of the constant monthly withdrawal
    target for realization stages without a ZUS account (wizard solver).
    When None the stage-level ``withdrawal_target_gross_monthly`` is used.
    """
    if not data.stages:
        return SimulationResult(
            years=[],
            accounts=[],
            final_wealth=0,
            peak_wealth=0,
            total_withdrawn=0,
            total_tax=0,
        )

    validate_stage_order(data.stages)
    validate_roi(data)

    state = init_state(data)
    state.market_events = [e for e in data.events if isinstance(e, MarketEvent)]
    state.cash_events = [e for e in data.events if isinstance(e, CashEvent)]
    if state.market_events:
        state.event_exposure = event_exposures(data, state.config)

    min_age = min(si.start_age for si in data.stages)
    # Stages may extend past the plan horizon (e.g. ZUS to age 100 in the
    # wizard). ``max_age`` caps the simulation: the planner sets it to
    # plan_end - 1, manual simulations may omit it. No years are added after
    # the last stage.
    last_stage_age = max(si.end_age - 1 for si in data.stages)
    max_age = min(data.max_age, last_stage_age)
    if max_age < min_age:
        max_age = last_stage_age

    for age in range(min_age, max_age + 1):
        run_year(
            state,
            age,
            data.monthly_gross,
            data.stages,
            target,
        )

    return _finalize_result(data, state, target)

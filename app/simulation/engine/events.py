"""Market events (crashes) and one-off cash events."""

from app.simulation.config import (
    TaxConfig,
    base_account_key,
)
from app.simulation.engine.pension import ensure_reinvestment_account
from app.simulation.engine.state import SimulationState, pick_liquid_target
from app.simulation.engine.tax import apply_tax, withdrawal_tax_cost
from app.simulation.schemas import (
    AccountConfig,
    MarketEvent,
    SimulationInput,
    StageInput,
)

# Account exposure to a market event by risk class (AccountRules.risk_class).
# Wrappers (IKE/IKZE/OIPE/PPK/PPE) follow the market unless ``vehicle`` picks a
# safe variant; high-risk assets use the multiplier from TaxConfig.crash.
_EVENT_EXPOSURE_BY_RISK = {"safe": 0.0, "illiquid": 0.0, "market": 1.0, "wrapper": 1.0}


# Accounts that may fund a one-off expense. Excludes ZUS, real estate and
# accounts whose partial payout has its own rules (IKZE, PPK, PPE).
_CASH_EVENT_EXCLUDED = {"zus", "zus:ofe", "real_estate", "ikze", "ppk", "ppe"}


_CASH_EVENT_INFLOW_ORDER = ("broker", "bonds", "deposit", "oki_inw", "cash")


def event_exposures(data: SimulationInput, config: TaxConfig) -> dict[str, float]:
    exposures: dict[str, float] = {}
    for stage in sorted(data.stages, key=lambda s: s.start_age):
        for name, cfg in stage.accounts.items():
            if name in exposures:
                continue
            if name == "zus":
                exposures[name] = 0.0
                continue
            rules = config.get_account_rules(name)
            risk = rules.risk_class if rules else "market"
            if cfg.vehicle is not None and cfg.vehicle in config.wrapper_vehicles:
                risk = config.wrapper_vehicles[cfg.vehicle].risk_class
            exposures[name] = (
                config.crash.high_risk_multiplier
                if risk == "high"
                else _EVENT_EXPOSURE_BY_RISK.get(risk, 1.0)
            )
    if "zus" in exposures:
        exposures["zus:ofe"] = 1.0
    return exposures


def _market_event_factor(event: MarketEvent, exposure: float, age: int) -> float:
    """Balance multiplier for a year: the change in the event year, then its reversal.

    Event year: × (1 + c·e). Each of the next K years: × (1 + c·e)^(−1/K) on
    top of the regular ROI, so without withdrawals the balance returns to the
    no-event path after K+1 years. K = 0: the change is permanent.
    """
    offset = age - event.age
    if offset < 0 or offset > event.recovery_years or exposure <= 0:
        return 1.0
    shocked = max(0.01, 1.0 + event.change * exposure)
    if offset == 0:
        return shocked
    return float(shocked ** (-1.0 / event.recovery_years))


def apply_market_events(state: SimulationState, age: int) -> None:
    """Revalue balances at the start of the year. The cost basis does not
    change, so gains and asset taxes react to the price change on their own."""
    for event in state.market_events:
        for name, balance in state.balances.items():
            if balance <= 0:
                continue
            factor = _market_event_factor(event, state.event_exposure.get(name, 0.0), age)
            if factor != 1.0:
                state.balances[name] = balance * factor


def _cash_event_outflow(state: SimulationState, amount: float, age: int) -> tuple[float, float]:
    """Cover a net expense from the portfolio; returns (net paid, tax).

    Accounts with the lowest withdrawal tax go first; on a tie regular
    accounts go before IKE/OIPE/OKI. Gross is estimated with the account's
    marginal tax; ``apply_tax`` computes the actual tax (and cost basis).
    """
    sources = []
    for name, balance in state.balances.items():
        if balance <= 0 or base_account_key(name) in _CASH_EVENT_EXCLUDED:
            continue
        if name in state.early_returned:
            continue
        rules = state.config.get_account_rules(name)
        if rules is None:
            continue
        early = rules.min_withdrawal_age > 0 and age < rules.min_withdrawal_age
        if (rules.early_tax_model if early else rules.tax_model) == "scale":
            continue
        cost = withdrawal_tax_cost(name, balance, state.basis.get(name, 0.0), state.config, age)
        sheltered = rules.risk_class == "wrapper" or rules.asset_group is not None
        sources.append((cost, sheltered, name))
    sources.sort()
    gross: dict[str, float] = {}
    remaining = amount
    for cost, _, name in sources:
        if remaining <= 1e-9:
            break
        rate = min(0.9, cost)
        take = min(state.balances[name], remaining / (1.0 - rate))
        gross[name] = take
        remaining -= take * (1.0 - rate)
    if not gross:
        return 0.0, 0.0
    tax = apply_tax(
        state=state,
        withdrawals=gross,
        year_start_balances=dict(state.balances),
        age=age,
    )
    for name, take in gross.items():
        state.balances[name] -= take
    total_tax = sum(tax.values())
    return sum(gross.values()) - total_tax, total_tax


def _cash_event_inflow(
    state: SimulationState,
    amount: float,
    age: int,
    active_stages: list[StageInput],
    all_stages: list[StageInput],
) -> None:
    """An inflow goes to the stage's first liquid account (or to cash)."""
    stage_accounts: dict[str, AccountConfig] = {}
    for si in active_stages:
        stage_accounts.update(si.accounts)
    target = pick_liquid_target(stage_accounts, _CASH_EVENT_INFLOW_ORDER)
    if target is None:
        target = "cash"
        if active_stages:
            ensure_reinvestment_account(active_stages[0], target, state, all_stages, age)
    state.balances[target] = state.balances.get(target, 0.0) + amount
    state.all_accounts.add(target)
    rules = state.config.get_account_rules(target)
    if base_account_key(target) != "cash" and not (rules and rules.tax_periodic):
        state.basis[target] = state.basis.get(target, 0.0) + amount
        state.basis_vintages.setdefault(target, []).append((age, amount))


def apply_cash_events(
    state: SimulationState, age: int, all_stages: list[StageInput]
) -> tuple[float, float]:
    """One-off cash flows of the year; returns (signed net flow, tax)."""
    flow = 0.0
    tax = 0.0
    active = [si for si in all_stages if si.start_age <= age < si.end_age]
    for event in state.cash_events:
        if event.age != age or abs(event.amount) < 1e-9:
            continue
        if event.amount > 0:
            _cash_event_inflow(state, event.amount, age, active, all_stages)
            flow += event.amount
        else:
            paid, paid_tax = _cash_event_outflow(state, -event.amount, age)
            flow -= paid
            tax += paid_tax
    return flow, tax

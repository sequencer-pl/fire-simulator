"""Market events (crashes) and one-off cash events."""

from app.simulation.config import (
    TaxConfig,
    base_account_key,
)
from app.simulation.engine.pension import ensure_reinvestment_account
from app.simulation.engine.state import SimulationState, pick_liquid_target
from app.simulation.engine.tax import apply_tax, withdrawal_tax_cost
from app.simulation.schemas import (
    MarketEvent,
    SimulationInput,
    StageInput,
)

# Udział konta w zdarzeniu rynkowym wg klasy ryzyka (AccountRules.risk_class).
# Wrappery (IKE/IKZE/OIPE/PPK/PPE) idą za rynkiem, chyba że ``vehicle`` wskazuje
# wariant bezpieczny; aktywa wysokiego ryzyka mają mnożnik z TaxConfig.crash.
_EVENT_EXPOSURE_BY_RISK = {"safe": 0.0, "illiquid": 0.0, "market": 1.0, "wrapper": 1.0}


# Konta, z których wolno pokryć jednorazowy wydatek. Bez ZUS, nieruchomości
# i kont, których częściowa wypłata ma własne reguły (IKZE, PPK, PPE).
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
    """Mnożnik salda w danym roku: zmiana w roku zdarzenia, potem jej odwrócenie.

    Rok zdarzenia: × (1 + c·e). Każdy z K kolejnych lat: × (1 + c·e)^(−1/K),
    na dodatek do zwykłego ROI, więc bez wypłat saldo po K+1 latach wraca na
    ścieżkę bez zdarzenia. K = 0: zmiana trwała.
    """
    offset = age - event.age
    if offset < 0 or offset > event.recovery_years or exposure <= 0:
        return 1.0
    shocked = max(0.01, 1.0 + event.change * exposure)
    if offset == 0:
        return shocked
    return shocked ** (-1.0 / event.recovery_years)


def apply_market_events(state: SimulationState, age: int) -> None:
    """Przeszacowanie sald na początku roku. Koszt nabycia się nie zmienia,
    więc podatki od zysku i od aktywów same reagują na zmianę cen."""
    for event in state.market_events:
        for name, balance in state.balances.items():
            if balance <= 0:
                continue
            factor = _market_event_factor(event, state.event_exposure.get(name, 0.0), age)
            if factor != 1.0:
                state.balances[name] = balance * factor


def _cash_event_outflow(state: SimulationState, amount: float, age: int) -> tuple[float, float]:
    """Pokrywa wydatek netto z portfela; zwraca (wypłacone netto, podatek).

    Najpierw konta z najniższym podatkiem od wypłaty, przy remisie konta
    zwykłe przed IKE/OIPE/OKI. Brutto szacujemy krańcowym podatkiem konta,
    a faktyczny podatek (i koszt nabycia) liczy ``apply_tax``.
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
    """Wpływ trafia na pierwsze płynne konto etapu (albo na gotówkę)."""
    stage_accounts: dict = {}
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
    """Jednorazowe przepływy roku; zwraca (przepływ netto ze znakiem, podatek)."""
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

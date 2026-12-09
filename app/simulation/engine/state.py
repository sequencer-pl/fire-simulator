"""Simulation state, input validation and per-year account settings."""

from dataclasses import dataclass, field
from typing import Any

from app.simulation.config import (
    TaxConfig,
    account_display_label,
    base_account_key,
    current_year,
)
from app.simulation.schemas import (
    AccountConfig,
    CashEvent,
    MarketEvent,
    SimulationInput,
    StageInput,
)


@dataclass
class SimulationState:
    config: TaxConfig
    balances: dict[str, float] = field(default_factory=dict)
    basis: dict[str, float] = field(default_factory=dict)
    basis_employee: dict[str, float] = field(default_factory=dict)
    # Employer part of the PPK basis (on a refund 30% of it goes to ZUS).
    basis_employer: dict[str, float] = field(default_factory=dict)
    account_rois: dict[str, float] = field(default_factory=dict)
    asset_exemptions: dict[str, float] = field(default_factory=dict)
    all_accounts: set[str] = field(default_factory=set)
    computed: dict[int, dict[str, Any]] = field(default_factory=dict)
    early_returned: set[str] = field(default_factory=set)
    forfeited: set[str] = field(default_factory=set)
    zus_pensions: dict[str, float] = field(default_factory=dict)
    welcomed_ppk: set[str] = field(default_factory=set)
    start_age: int = 0
    start_year: int = 2026
    basis_vintages: dict[str, list[tuple[int, float]]] = field(default_factory=dict)
    lokata_interest_nom: dict[str, float] = field(default_factory=dict)
    ikze_refund_total: float = 0.0
    ikze_refund_unallocated: float = 0.0
    ikze_refund_allocations: dict[str, float] = field(default_factory=dict)
    early_return_total: float = 0.0
    early_return_tax_total: float = 0.0
    early_return_allocations: dict[str, float] = field(default_factory=dict)
    withdrawal_policy: str = "defer_tier"
    custom_names: dict[str, str] = field(default_factory=dict)
    liquidated_real_estate: set[str] = field(default_factory=set)
    market_events: list[MarketEvent] = field(default_factory=list)
    cash_events: list[CashEvent] = field(default_factory=list)
    event_exposure: dict[str, float] = field(default_factory=dict)


def years_since_start(state: SimulationState, age: int) -> int:
    """Years elapsed since simulation start."""
    return max(0, age - state.start_age)


def validate_stage_order(stages: list[StageInput]) -> None:
    """The realization stage cannot start before the end of the last accumulation stage."""
    akum_end = max(
        (s.end_age for s in stages if s.stage_type == "accumulation"),
        default=None,
    )
    real_start = min(
        (s.start_age for s in stages if s.stage_type == "withdrawal"),
        default=None,
    )
    if akum_end is not None and real_start is not None and real_start < akum_end:
        raise ValueError(
            f"Etap realizacji (od {real_start} r.ż.) nie może zaczynać się "
            f"przed końcem etapu akumulacji ({akum_end} r.ż.)."
        )


def validate_roi(data: SimulationInput) -> None:
    """ROI must be greater than -100% (lower values break growth and PMT calculations)."""
    eff_infl = data.inflation if data.inflation is not None else data.config.inflation
    for si in data.stages:
        for name, cfg in si.accounts.items():
            roi = -eff_infl if base_account_key(name) == "cash" else cfg.roi
            if roi <= -1:
                label = account_display_label(name, cfg.custom_name)
                raise ValueError(
                    f"ROI konta {label} nie może być mniejsze "
                    f"lub równe -100% (otrzymano {roi * 100:.0f}%)."
                )


def init_state(data: SimulationInput) -> SimulationState:
    eff_inflation = data.inflation if data.inflation is not None else data.config.inflation
    config = data.config.model_copy(update={"inflation": eff_inflation})
    balances: dict[str, float] = {}
    basis: dict[str, float] = {}
    basis_employee: dict[str, float] = {}
    account_rois: dict[str, float] = {}
    asset_exemptions: dict[str, float] = {}
    all_accounts: set[str] = set()
    custom_names: dict[str, str] = {}

    # Initialize balances and ROI independent of stage order
    # (earliest chronological stage defines starting balance)
    for stage_input in sorted(data.stages, key=lambda s: s.start_age):
        all_accounts.update(stage_input.accounts.keys())
        for name, cfg in stage_input.accounts.items():
            if cfg.custom_name and cfg.custom_name.strip() and name not in custom_names:
                custom_names[name] = cfg.custom_name.strip()
            base_name = base_account_key(name)
            if base_name == "cash":
                account_rois[name] = -config.inflation
            elif base_name != "zus" or stage_input.stage_type == "accumulation":
                account_rois[name] = cfg.roi
            if cfg.asset_exemption is not None:
                asset_exemptions[name] = cfg.asset_exemption
            if cfg.starting_balance > 0:
                balances.setdefault(name, cfg.starting_balance)
                initial_basis = cfg.starting_balance
                if cfg.cost_basis_enabled and cfg.cost_basis is not None:
                    initial_basis = cfg.cost_basis
                basis.setdefault(name, initial_basis)
                if base_name == "ppk":
                    basis_employee.setdefault(name, cfg.starting_balance)
            if base_name == "zus" and cfg.starting_balance_ofe > 0 and cfg.ofe_member:
                balances.setdefault("zus:ofe", cfg.starting_balance_ofe)

    computed: dict[int, dict[str, Any]] = {}
    early_returned: set[str] = set()
    forfeited: set[str] = set()
    zus_pensions: dict[str, float] = {}
    welcomed_ppk: set[str] = set()
    start_age = min((s.start_age for s in data.stages), default=0)
    start_year = data.start_year if data.start_year is not None else current_year()
    basis_vintages: dict[str, list[tuple[int, float]]] = {}
    for stage_input in sorted(data.stages, key=lambda s: s.start_age):
        for name, cfg in stage_input.accounts.items():
            if cfg.starting_balance > 0 and name not in basis_vintages:
                initial_basis = cfg.starting_balance
                if cfg.cost_basis_enabled and cfg.cost_basis is not None:
                    initial_basis = cfg.cost_basis
                basis_vintages.setdefault(name, []).append((stage_input.start_age, initial_basis))
            if (
                name == "zus"
                and cfg.starting_balance_ofe > 0
                and cfg.ofe_member
                and "zus:ofe" not in basis_vintages
            ):
                basis_vintages.setdefault("zus:ofe", []).append(
                    (stage_input.start_age, cfg.starting_balance_ofe)
                )

    return SimulationState(
        config=config,
        balances=balances,
        basis=basis,
        basis_employee=basis_employee,
        account_rois=account_rois,
        asset_exemptions=asset_exemptions,
        all_accounts=all_accounts,
        computed=computed,
        early_returned=early_returned,
        forfeited=forfeited,
        zus_pensions=zus_pensions,
        welcomed_ppk=welcomed_ppk,
        start_age=start_age,
        start_year=start_year,
        basis_vintages=basis_vintages,
        withdrawal_policy=(
            "defer_tier" if data.withdrawal_policy == "auto" else data.withdrawal_policy
        ),
        custom_names=custom_names,
    )


def pick_liquid_target(
    stage_accounts: dict[str, AccountConfig],
    preferred_bases: tuple[str, ...] = ("broker", "bonds", "deposit", "oki_inw", "cash"),
) -> str | None:
    """First liquid account present in the stage, by base-key preference."""
    for base in preferred_bases:
        for acc in stage_accounts:
            if base_account_key(acc) == base:
                return acc
    return None


def account_rois_for_age(
    all_stages: list[StageInput], age: int, config: TaxConfig
) -> dict[str, float]:
    """ROI per account using the latest stage that has already started.

    Accounts with no started stage fall back to the first future stage, so a
    starting balance is not grown with a default when the user explicitly
    declared the account later. Future ROI never overrides an earlier one.
    """
    rois: dict[str, float] = {}
    future: dict[str, float] = {}
    for si in sorted(all_stages, key=lambda s: s.start_age):
        for name, cfg in si.accounts.items():
            roi = -config.inflation if base_account_key(name) == "cash" else cfg.roi
            if si.start_age <= age:
                rois[name] = roi
            else:
                future.setdefault(name, roi)
    for name, roi in future.items():
        rois.setdefault(name, roi)
    return rois

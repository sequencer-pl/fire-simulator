"""Pension wrappers: PPK/PPE contributions and refunds, IKZE relief and early return."""

from typing import Any

from app.core.base import resolve_base
from app.core.tax import scale_tax, solidarity_levy
from app.simulation.config import (
    EARLY_PENALTY_ACCOUNTS,
    base_account_key,
)
from app.simulation.constants import DEFAULT_ROI, MONTHS_PER_YEAR, PPK_ZUS_FRACTION
from app.simulation.engine.state import SimulationState, years_since_start
from app.simulation.engine.tax import ikze_tax_saving, monthly_gross_income
from app.simulation.schemas import (
    AccountConfig,
    StageInput,
)


def process_ikze_returns(
    state: SimulationState,
    active_stages: list[StageInput],
    age: int,
    zus_pension: float = 0.0,
    target: float | None = None,
) -> tuple[dict[str, float], set[str], dict[str, float]]:
    balances = state.balances
    config = state.config
    early_returned = state.early_returned
    force_early = state.withdrawal_policy.startswith("early_")
    # One-time IKZE early return before qualifying age (e.g. 65):
    # Combined scale tax on IKZE balance + ZUS pension for the year,
    # prorated proportionally. After tax the whole net leaves IKZE;
    # run_year reinvests it into a target account (it does not stay in IKZE).
    ikze_accounts: list[tuple[str, float]] = []
    for si in active_stages:
        if si.stage_type != "withdrawal":
            continue
        stage_target = target if target is not None else si.withdrawal_target_gross_monthly
        is_const_target = "zus" not in si.accounts and stage_target is not None and stage_target > 0
        if not is_const_target and age != si.start_age:
            continue
        if is_const_target and not force_early:
            assert stage_target is not None
            desired = max(0.0, stage_target * MONTHS_PER_YEAR - zus_pension)
            prior_bal = 0.0
            for a in si.accounts:
                if a == "zus" or base_account_key(a) == "real_estate":
                    continue
                r = config.get_account_rules(a)
                if (
                    not r
                    or r.min_withdrawal_age <= 0
                    or age >= r.min_withdrawal_age
                    or a in early_returned
                    or r.early_tax_model != "scale"
                ):
                    prior_bal += max(0.0, balances.get(a, 0.0))
            if prior_bal >= desired - 1e-6:
                continue
        for acc in si.accounts:
            rules = config.get_account_rules(acc)
            if (
                acc in early_returned
                or not rules
                or rules.min_withdrawal_age <= 0
                or age >= rules.min_withdrawal_age
                or rules.early_tax_model != "scale"
            ):
                continue
            ikze_accounts.append((acc, balances.get(acc, 0.0)))

    if not ikze_accounts:
        return {}, set(), {}

    total_ikze = sum(bal for _, bal in ikze_accounts)
    combined = total_ikze + zus_pension
    years = years_since_start(state, age)
    combined_tax = scale_tax(combined, **config.scale_kwargs(years))
    combined_tax += solidarity_levy(
        combined,
        threshold=config.solidarity_levy_threshold_at(years),
        rate=config.solidarity_levy_rate,
    )

    early_return_tax: dict[str, float] = {}
    early_return_net: dict[str, float] = {}
    handled_scale: set[str] = set()

    for acc, bal in ikze_accounts:
        share = combined_tax * (bal / combined) if combined > 0 else 0.0
        early_return_tax[acc] = share
        early_return_net[acc] = max(0.0, bal - share)
        balances[acc] = 0.0
        early_returned.add(acc)

    if zus_pension > 0:
        zus_share = combined_tax * (zus_pension / combined) if combined > 0 else 0.0
        early_return_tax["zus"] = zus_share
        handled_scale.add("zus")

    return early_return_tax, handled_scale, early_return_net


def process_ppk_forfeits(
    state: SimulationState,
    active_stages: list[StageInput],
    age: int,
    year_start_balances: dict[str, float],
    target: float | None = None,
    zus_net_pension: float = 0.0,
) -> None:
    balances = state.balances
    basis = state.basis
    basis_employee = state.basis_employee
    config = state.config
    forfeited = state.forfeited
    # PPK refund before 60: state top-ups are forfeited, 30% of the employer
    # money goes to ZUS, the rest stays on the account (Belka on gains).
    for si in active_stages:
        if si.stage_type != "withdrawal":
            continue
        stage_target = target if target is not None else si.withdrawal_target_gross_monthly
        is_const_target = "zus" not in si.accounts and stage_target is not None and stage_target > 0
        if not is_const_target and age != si.start_age:
            continue
        if is_const_target:
            assert stage_target is not None
            desired = max(0.0, stage_target * MONTHS_PER_YEAR - zus_net_pension)
            early_ret = state.early_returned
            unlocked_bal = 0.0
            for a in si.accounts:
                if a == "zus" or base_account_key(a) == "real_estate":
                    continue
                r = config.get_account_rules(a)
                # Before PPK the engine taps available accounts and IKE/OIPE
                # (cheaper before the age threshold), so they defer the refund too.
                cheaper_early = (
                    r is not None
                    and r.early_tax_model != "scale"
                    and base_account_key(a) not in EARLY_PENALTY_ACCOUNTS
                )
                if (
                    not r
                    or r.min_withdrawal_age <= 0
                    or age >= r.min_withdrawal_age
                    or a in early_ret
                    or cheaper_early
                ):
                    unlocked_bal += max(0.0, balances.get(a, 0.0))
            if unlocked_bal >= desired - 1e-6:
                continue
        for acc in si.accounts:
            rules = config.get_account_rules(acc)
            if (
                acc != "ppk"
                or acc in forfeited
                or not rules
                or rules.min_withdrawal_age <= 0
                or age >= rules.min_withdrawal_age
            ):
                continue
            total_basis = basis.get(acc, 0.0)
            emp_basis = basis_employee.get(acc, 0.0)
            employer_basis = state.basis_employer.get(acc, 0.0)
            if total_basis > 0 and emp_basis < total_basis:
                bal = balances.get(acc, 0.0)
                employer_share = min(1.0, employer_basis / total_basis)
                to_zus = bal * employer_share * PPK_ZUS_FRACTION
                fraction = min(
                    1.0, (emp_basis + employer_basis * (1.0 - PPK_ZUS_FRACTION)) / total_basis
                )
                balances[acc] = max(0.0, bal * fraction)
                basis[acc] = total_basis * fraction
                # Without ZUS in the plan the transferred part just leaves the portfolio.
                if to_zus > 0 and "zus" in state.all_accounts:
                    balances["zus"] = balances.get("zus", 0.0) + to_zus
                    year_start_balances["zus"] = year_start_balances.get("zus", 0.0) + to_zus
                if acc in state.basis_vintages:
                    state.basis_vintages[acc] = [
                        (v_age, v_amt * fraction) for v_age, v_amt in state.basis_vintages[acc]
                    ]
                year_start_balances[acc] = balances[acc]
                forfeited.add(acc)


# Reinvestment order for IKZE money (tax relief and early return). It is a
# large one-off amount: the automation must not put it into crypto just because
# that is the only open account. Safe/liquid targets first, then broker, cash last.
IKZE_REINVEST_ORDER = (
    "ike",
    "oipe",
    "bonds",
    "deposit",
    "oki_osk",
    "broker",
    "cash",
)


def _ikze_refund_targets(
    cfg: AccountConfig, si: StageInput, order: tuple[str, ...] | None = None
) -> list[str]:
    """Accounts that may receive the IKZE relief refund, in order."""
    setting = cfg.ikze_refund_target
    if setting in ("", "none"):
        return []
    if setting == "auto":
        out: list[str] = []
        for base in order or IKZE_REINVEST_ORDER:
            for acc in si.accounts:
                if base_account_key(acc) == base and acc not in out:
                    out.append(acc)
        return out
    if setting in si.accounts:
        return [setting]
    return []


def _ikze_refund_room(target: str, si: StageInput, state: SimulationState) -> float:
    """Room left in the annual contribution limit (IKE/OIPE); others are unlimited."""
    if target not in si.accounts:
        return 0.0
    cfg = si.accounts[target]
    limits = state.config.limits
    if target == "ike":
        limit = limits.ike_annual
    elif target == "oipe":
        limit = limits.oipe_annual
    else:
        return float("inf")
    return max(0.0, limit - cfg.annual_contribution)


def ensure_reinvestment_account(
    stage: StageInput,
    target: str,
    state: SimulationState,
    all_stages: list[StageInput],
    age: int,
) -> None:
    """Add the target account to this stage and to later portfolio stages."""
    if target in stage.accounts:
        return
    rules = state.config.get_account_rules(target)
    roi = state.account_rois.get(target, rules.default_roi if rules else 0.0)
    if base_account_key(target) == "cash":
        roi = 0.0
    cfg = AccountConfig(starting_balance=0.0, roi=roi, buffer=0.0)
    for past in all_stages:
        if past.stage_type == "accumulation" and target not in past.accounts:
            past.accounts[target] = cfg.model_copy(deep=True)
    for future in all_stages:
        if (
            future.stage_type == "withdrawal"
            and future.start_age >= age
            and "zus" not in future.accounts
            and target not in future.accounts
        ):
            future.accounts[target] = cfg.model_copy(deep=True)


def reinvest_early_return(
    state: SimulationState,
    stage: StageInput,
    all_stages: list[StageInput],
    amount: float,
    age: int,
    year_start_balances: dict[str, float],
) -> None:
    """Reinvest the net of an early IKZE return into a target account.

    Same order as the IKZE relief refund (IKE/OIPE up to the limit, then bonds,
    deposit, OKI savings, broker, cash). The amount is already after tax; it
    raises the basis, so future Belka applies to gains only.
    """
    if amount <= 1e-9:
        return
    ikze_cfg = stage.accounts.get("ikze")
    setting = ikze_cfg.ikze_refund_target if ikze_cfg else "auto"
    if setting == "auto":
        targets = (
            _ikze_refund_targets(ikze_cfg, stage, order=IKZE_REINVEST_ORDER) if ikze_cfg else []
        )
        for fallback in ("bonds", "deposit", "broker", "cash"):
            if fallback not in targets:
                targets.append(fallback)
    elif setting in ("", "none"):
        targets = ["deposit", "bonds", "broker", "cash"]
    else:
        targets = [setting, "cash"]
    remaining = amount
    for target in targets:
        if remaining <= 1e-9:
            break
        ensure_reinvestment_account(stage, target, state, all_stages, age)
        room = _ikze_refund_room(target, stage, state)
        invested = min(remaining, room)
        if invested <= 1e-9:
            continue
        state.balances[target] = state.balances.get(target, 0.0) + invested
        state.all_accounts.add(target)
        year_start_balances[target] = year_start_balances.get(target, 0.0) + invested
        rules = state.config.get_account_rules(target)
        if base_account_key(target) != "cash" and not (rules and rules.tax_periodic):
            state.basis[target] = state.basis.get(target, 0.0) + invested
            state.basis_vintages.setdefault(target, []).append((age, invested))
        state.early_return_allocations[target] = (
            state.early_return_allocations.get(target, 0.0) + invested
        )
        remaining -= invested
    state.early_return_total += amount - max(0.0, remaining)


def apply_ikze_savings(
    state: SimulationState,
    active_stages: list[StageInput],
    monthly_gross: float,
    merged_tax: dict[str, float],
    age: int,
) -> None:
    for si in active_stages:
        if si.stage_type != "accumulation":
            continue
        for name, cfg in si.accounts.items():
            if name != "ikze":
                continue
            contribution = cfg.annual_contribution
            if contribution <= 0:
                continue
            base = cfg.monthly_base if cfg.monthly_base > 0 else monthly_gross
            if base <= 0:
                continue
            years = years_since_start(state, age)
            if cfg.ikze_income_annual is not None:
                annual_income = cfg.ikze_income_annual
            elif cfg.ikze_tax_regime in ("flat_19", "lump_sum"):
                annual_income = base * MONTHS_PER_YEAR
            else:
                annual_income = monthly_gross_income(base, state.config, years)
            limit = (
                state.config.limits.ikze_annual_self_employed
                if cfg.ikze_limit == "self_employed"
                else state.config.limits.ikze_annual
            )
            saving = ikze_tax_saving(
                contribution,
                annual_income,
                state.config,
                tax_regime=cfg.ikze_tax_regime,
                lump_sum_rate=cfg.ikze_lump_sum_rate,
                years=years,
                limit=limit,
            )
            if saving <= 0:
                continue
            merged_tax[name] = merged_tax.get(name, 0.0) - saving
            state.ikze_refund_total += saving

            remaining = saving
            for target in _ikze_refund_targets(cfg, si):
                room = _ikze_refund_room(target, si, state)
                amount = min(remaining, room)
                if amount <= 1e-9:
                    continue
                state.balances[target] = state.balances.get(target, 0.0) + amount
                state.ikze_refund_allocations[target] = (
                    state.ikze_refund_allocations.get(target, 0.0) + amount
                )
                rules = state.config.get_account_rules(target)
                if base_account_key(target) != "cash" and not (rules and rules.tax_periodic):
                    state.basis[target] = state.basis.get(target, 0.0) + amount
                    v_age = age
                    state.basis_vintages.setdefault(target, []).append((v_age, amount))
                remaining -= amount
                if remaining <= 1e-9:
                    break
            if remaining > 1e-9:
                state.ikze_refund_unallocated += remaining


def accumulate_ppk(
    state: SimulationState,
    cfg: dict[str, Any],
    monthly_gross: float,
    age: int,
) -> None:
    """Annual % contribution from base + state top-ups (PPK accumulation).

    Employee (employee_pct) and employer (employer_pct) contributions are
    calculated on the annual base. Annual state top-up (240 PLN) is granted
    every year, welcoming payment (250 PLN) only in the first year of
    accumulation. Everything is included in the cost basis (basis) — for
    Belka tax on withdrawals before age 60.

    Refund before 60 (PPK act): own contributions come back in full, 30% of
    the employer contributions go to the ZUS account and 70% to the member;
    state top-ups return to Fundusz Pracy. That is why the basis is tracked
    separately for the employee (``basis_employee``) and the employer
    (``state.basis_employer``).
    """
    balances = state.balances
    basis = state.basis
    basis_employee = state.basis_employee
    config = state.config
    welcomed = state.welcomed_ppk
    ppk_cfg = config.ppk
    base_annual = resolve_base(cfg, monthly_gross) * MONTHS_PER_YEAR
    emp_pct = cfg.get("employee_pct", ppk_cfg.employee_pct)
    employer_pct = cfg.get("employer_pct", ppk_cfg.employer_pct)
    emp_contrib = base_annual * emp_pct
    employer_contrib = base_annual * employer_pct
    state_topup = 0.0
    if cfg.get("state_topups", True):
        threshold = (
            ppk_cfg.min_wage * ppk_cfg.state_topup_min_wage_multiple * ppk_cfg.state_topup_min_rate
        )
        if emp_contrib + employer_contrib >= threshold:
            state_topup += ppk_cfg.state_annual
        # The welcome payment is granted on first enrolment; if the account
        # already has a balance (e.g. from a previous job) we do not repeat it.
        if (
            "ppk" not in welcomed
            and cfg.get("starting_balance", 0.0) <= 0
            and (emp_contrib > 0 or employer_contrib > 0)
        ):
            state_topup += ppk_cfg.state_welcoming
            welcomed.add("ppk")
    total = emp_contrib + employer_contrib + state_topup
    balances["ppk"] = balances.get("ppk", 0.0) * (1 + cfg.get("roi", DEFAULT_ROI)) + total
    basis["ppk"] = basis.get("ppk", 0.0) + total
    basis_employee["ppk"] = basis_employee.get("ppk", 0.0) + emp_contrib
    state.basis_employer["ppk"] = state.basis_employer.get("ppk", 0.0) + employer_contrib
    if total > 0:
        v_age = age
        state.basis_vintages.setdefault("ppk", []).append((v_age, total))


def accumulate_ppe(
    state: SimulationState,
    cfg: dict[str, Any],
    monthly_gross: float,
    age: int,
) -> None:
    """Annual base contribution (employer, % of base) + additional contribution (fixed amount).

    The 7% base limit is enforced via a warning in collect_warnings —
    the engine calculates from the given value.

    The whole contribution goes to the PPE account. The 30% transfer of basic
    contributions to ZUS applies only to a refund on programme liquidation,
    which the model does not simulate.
    """
    balances = state.balances
    basis = state.basis
    base_annual = resolve_base(cfg, monthly_gross) * MONTHS_PER_YEAR
    employer = base_annual * cfg.get("employer_pct", 0.0)
    additional = cfg.get("annual_contribution", 0.0)
    total_ppe = employer + additional
    balances["ppe"] = balances.get("ppe", 0.0) * (1 + cfg.get("roi", DEFAULT_ROI)) + total_ppe
    basis["ppe"] = basis.get("ppe", 0.0) + total_ppe
    if total_ppe > 0:
        v_age = age
        state.basis_vintages.setdefault("ppe", []).append((v_age, total_ppe))

"""One simulation year of the active stages: contributions, payouts, real estate."""

from typing import Any

from app.core.pmt import pmt
from app.core.roi import effective_roi
from app.core.tax import rental_lump_tax
from app.simulation.config import (
    EARLY_PENALTY_ACCOUNTS,
    base_account_key,
)
from app.simulation.constants import DEFAULT_ROI, MONTHS_PER_YEAR
from app.simulation.engine.accounts import accumulate_periodic, deposit_net_roi
from app.simulation.engine.pension import (
    accumulate_ppe,
    accumulate_ppk,
    ensure_reinvestment_account,
)
from app.simulation.engine.state import SimulationState, pick_liquid_target
from app.simulation.schemas import (
    StageInput,
)
from app.simulation.zus import (
    _accumulate_zus,
    _convert_zus,
)

# Fallback labels for stages without a user-given name (shown in the year table).
STAGE_LABELS = {"accumulation": "Akumulacja", "withdrawal": "Realizacja"}


def _accumulation_year(
    balances: dict[str, float], accounts: dict[str, dict[str, Any]]
) -> tuple[dict[str, float], dict[str, float]]:
    """One year of growth plus contributions; returns (balances, withdrawals)."""
    new_balances: dict[str, float] = {}
    withdrawals: dict[str, float] = {}
    for account, cfg in accounts.items():
        roi = effective_roi(account, cfg.get("roi", 0.02))
        new_balances[account] = balances.get(account, 0.0) * (1 + roi) + cfg.get(
            "annual_contribution", 0.0
        )
        withdrawals[account] = 0.0
    return new_balances, withdrawals


def _withdrawal_year(
    age: int,
    end_age: int,
    balances: dict[str, float],
    accounts: dict[str, dict[str, Any]],
    desired_withdrawal: float | None = None,
) -> tuple[dict[str, float], dict[str, float]]:
    """One year of payouts; returns (balances, withdrawals).

    Two modes:
    - ``desired_withdrawal is None``: PMT annuitization — every account pays
      itself out down to its buffer over the remaining window (editor stages);
    - constant target: the non-ZUS portfolio pays a fixed annual amount, in
      tiers (liquid first, early-penalty accounts later), proportionally to
      balances within a tier; the rest keeps growing at ROI (wizard model).
    """
    new_balances: dict[str, float] = {}
    withdrawals: dict[str, float] = {}
    pension_accounts = {
        account: cfg for account, cfg in accounts.items() if cfg.get("monthly_pension", 0.0) > 0
    }
    investable = {
        account: cfg for account, cfg in accounts.items() if account not in pension_accounts
    }
    for account, cfg in pension_accounts.items():
        new_balances[account] = balances.get(account, 0.0)
        withdrawals[account] = cfg["monthly_pension"] * MONTHS_PER_YEAR
    if not investable:
        return new_balances, withdrawals

    if desired_withdrawal is None:
        for account, cfg in investable.items():
            balance = balances.get(account, 0.0)
            roi = cfg.get("roi", 0.02)
            years_left = max(1, end_age - age)
            amount = max(0.0, pmt(roi, years_left, -balance, cfg.get("buffer", 0.0), when=1))
            new_balances[account] = (balance - amount) * (1 + roi)
            withdrawals[account] = amount
        return new_balances, withdrawals

    tier_0 = [
        acc
        for acc, cfg in investable.items()
        if cfg.get("min_withdrawal_age", 0) <= 0
        or age >= cfg.get("min_withdrawal_age", 0)
        or cfg.get("early_returned", False)
    ]
    early = [acc for acc in investable if acc not in tier_0]
    tier_1 = [
        acc
        for acc in early
        if investable[acc].get("early_tax_model", "none") != "scale"
        and base_account_key(acc) not in EARLY_PENALTY_ACCOUNTS
    ]
    tier_2 = [
        acc
        for acc in early
        if acc not in tier_1 and investable[acc].get("early_tax_model", "none") != "scale"
    ]
    tier_3 = [acc for acc in early if acc not in tier_1 and acc not in tier_2]

    remaining_needed = max(0.0, desired_withdrawal)
    for tier in (tier_0, tier_1, tier_2, tier_3):
        tier_balance = sum(max(0.0, balances.get(acc, 0.0)) for acc in tier)
        draw = min(tier_balance, remaining_needed) if remaining_needed > 1e-9 else 0.0
        for account in tier:
            balance = max(0.0, balances.get(account, 0.0))
            roi = investable[account].get("roi", 0.02)
            withdrawn = min(balance, draw * (balance / tier_balance)) if draw > 0 else 0.0
            new_balances[account] = (balance - withdrawn) * (1 + roi)
            withdrawals[account] = withdrawn
        remaining_needed = max(0.0, remaining_needed - draw)
    return new_balances, withdrawals


def process_stages(
    state: SimulationState,
    active_stages: list[StageInput],
    age: int,
    processed_accounts: set[str],
    all_stages: list[StageInput],
    year_start_balances: dict[str, float],
    monthly_gross: float = 0.0,
    target: float | None = None,
    zus_net_pension: float = 0.0,
) -> tuple[dict[str, float], list[str], dict[str, float]]:
    balances = state.balances
    basis = state.basis
    config = state.config
    account_rois = state.account_rois
    zus_pensions = state.zus_pensions
    merged_withdrawal: dict[str, float] = {}
    periodic_tax: dict[str, float] = {}
    stage_label_parts: list[str] = []
    seen_labels: set[str] = set()
    zus_handled = False

    for stage_input in active_stages:
        accounts_config = {name: cfg.model_dump() for name, cfg in stage_input.accounts.items()}
        for n, c in accounts_config.items():
            if base_account_key(n) == "cash":
                c["roi"] = -config.inflation
            acc_rules = config.get_account_rules(n)
            if acc_rules:
                c["min_withdrawal_age"] = acc_rules.min_withdrawal_age
                c["early_tax_model"] = acc_rules.early_tax_model
                c["early_returned"] = n in (state.early_returned)

        # Constant-target withdrawal for non-ZUS realization stages (wizard FIRE
        # model): the portfolio pays out a fixed monthly amount, reduced by the
        # ZUS pension and any part-time work income (Barista FIRE), and increased
        # by active mortgage payments if any.
        stage_target = target if target is not None else stage_input.withdrawal_target_gross_monthly
        desired_withdrawal: float | None = None
        if (
            stage_input.stage_type == "withdrawal"
            and "zus" not in accounts_config
            and stage_target is not None
            and stage_target > 0
        ):
            eff_monthly_target = max(0.0, stage_target - stage_input.part_time_gross_monthly)
            desired_withdrawal = max(0.0, eff_monthly_target * MONTHS_PER_YEAR - zus_net_pension)

        # Barista FIRE / sabbatical: part-time work during withdrawal still pays
        # smaller ZUS contributions before the retirement age.
        if (
            stage_input.stage_type == "withdrawal"
            and stage_input.part_time_zus_base > 0
            and not zus_handled
            and "zus" not in zus_pensions
            and "zus" not in processed_accounts
        ):
            _accumulate_zus(
                {
                    "monthly_base": stage_input.part_time_zus_base,
                    "ofe_member": "zus:ofe" in balances,
                    "roi": account_rois.get("zus", DEFAULT_ROI),
                },
                balances,
                config,
                stage_input.part_time_zus_base,
            )
            processed_accounts.add("zus")
            if "zus:ofe" in balances:
                processed_accounts.add("zus:ofe")

        # ZUS — contributions and capital indexation (accumulation) plus capital
        # conversion to pension (realization) are handled by the engine because
        # they differ from regular accounts (indexation instead of ROI, ŚDTŻ instead of PMT).
        if "zus" in accounts_config and not zus_handled:
            if stage_input.stage_type == "accumulation":
                _accumulate_zus(accounts_config["zus"], balances, config, monthly_gross)
                processed_accounts.add("zus")
                if accounts_config["zus"].get("ofe_member"):
                    processed_accounts.add("zus:ofe")
            else:
                _convert_zus(
                    zus_pensions=zus_pensions,
                    age=age,
                    start_age=stage_input.start_age,
                    accounts_config=accounts_config,
                    balances=balances,
                    config=config,
                    retirement_year=(state.start_year + (age - state.start_age)),
                )
            zus_handled = True

        # PPK / PPE — percentage contributions from base (accumulation).
        # Withdrawals go through generic WithdrawalStage (like IKE).
        if stage_input.stage_type == "accumulation":
            if "ppk" in accounts_config:
                accumulate_ppk(state, accounts_config["ppk"], monthly_gross, age)
                processed_accounts.add("ppk")
            if "ppe" in accounts_config:
                accumulate_ppe(state, accounts_config["ppe"], monthly_gross, age)
                processed_accounts.add("ppe")

        # Investment real estate (real_estate, real_estate:2, ...): indivisible
        # property grows at ROI, earns rent (rental lump-sum tax) and can be
        # sold at a chosen age (liquidation_age) without PIT.
        pending_rent_reinvestments: list[tuple[str, float]] = []
        for name in list(accounts_config.keys()):
            if base_account_key(name) != "real_estate":
                continue
            if name in processed_accounts:
                accounts_config.pop(name)
                continue
            re_cfg = accounts_config.pop(name)
            processed_accounts.add(name)
            liq_age = re_cfg.get("liquidation_age")
            if liq_age is not None and int(liq_age) > 0 and age >= int(liq_age):
                bal = balances.get(name, 0.0)
                already_liq = name in state.liquidated_real_estate
                if bal > 0 and not already_liq:
                    state.liquidated_real_estate.add(name)
                    balances[name] = 0.0
                    if year_start_balances is not None:
                        year_start_balances[name] = 0.0
                    target_acc = pick_liquid_target(stage_input.accounts)
                    if target_acc is None:
                        target_acc = "broker"
                        ensure_reinvestment_account(stage_input, target_acc, state, all_stages, age)
                        if target_acc in stage_input.accounts:
                            accounts_config[target_acc] = stage_input.accounts[
                                target_acc
                            ].model_dump()
                    balances[target_acc] = balances.get(target_acc, 0.0) + bal
                    if year_start_balances is not None:
                        year_start_balances[target_acc] = (
                            year_start_balances.get(target_acc, 0.0) + bal
                        )
                    t_rules = config.get_account_rules(target_acc)
                    if base_account_key(target_acc) != "cash" and not (
                        t_rules and t_rules.tax_periodic
                    ):
                        basis[target_acc] = basis.get(target_acc, 0.0) + bal
                        state.basis_vintages.setdefault(target_acc, []).append((age, bal))
                    state.all_accounts.add(target_acc)
                continue

            re_roi = re_cfg.get("roi", 0.015)
            re_contrib = (
                re_cfg.get("annual_contribution", 0.0)
                if stage_input.stage_type == "accumulation"
                else 0.0
            )
            cur_bal = balances.get(name, 0.0)
            balances[name] = cur_bal * (1.0 + re_roi) + re_contrib
            if re_contrib > 0:
                basis[name] = basis.get(name, 0.0) + re_contrib
            rent_m = re_cfg.get("rental_income_monthly", 0.0) or 0.0
            if rent_m > 0 and balances[name] > 0:
                gross_rent = rent_m * MONTHS_PER_YEAR
                rent_tax = rental_lump_tax(
                    gross_rent,
                    config.rental_lump_threshold,
                    config.rental_lump_rate_lower,
                    config.rental_lump_rate_upper,
                )
                net_rent = max(0.0, gross_rent - rent_tax)
                periodic_tax[name] = periodic_tax.get(name, 0.0) + rent_tax
                if stage_input.stage_type == "accumulation":
                    target_acc = pick_liquid_target(stage_input.accounts) or "cash"
                    pending_rent_reinvestments.append((target_acc, net_rent))
                else:
                    merged_withdrawal[name] = merged_withdrawal.get(name, 0.0) + gross_rent
                    if desired_withdrawal is not None:
                        desired_withdrawal = max(0.0, desired_withdrawal - net_rent)

        # Periodic-tax accounts (lokata, lokata:2, ...) — Belka deducted on each term.
        # During accumulation growth is net-of-tax, computed here (like ZUS).
        # During realization the ROI is replaced by the net rate so the money
        # keeps growing after tax; apply_tax skips such accounts entirely.
        for name in list(accounts_config.keys()):
            rules = config.get_account_rules(name)
            if not rules or not rules.tax_periodic:
                continue
            if stage_input.stage_type == "accumulation":
                periodic_tax[name] = accumulate_periodic(state, name, accounts_config[name], age)
                processed_accounts.add(name)
                accounts_config.pop(name)
            else:
                accounts_config[name]["roi"] = deposit_net_roi(
                    name, rules, accounts_config[name], config.inflation
                )

        accounts_to_process = {
            name: cfg for name, cfg in accounts_config.items() if name not in processed_accounts
        }

        if accounts_to_process:
            if stage_input.stage_type == "accumulation":
                new_balances, withdrawals = _accumulation_year(balances, accounts_to_process)
            else:
                new_balances, withdrawals = _withdrawal_year(
                    age, stage_input.end_age, balances, accounts_to_process, desired_withdrawal
                )

            for k, v in withdrawals.items():
                merged_withdrawal[k] = merged_withdrawal.get(k, 0) + v

            balances.update(new_balances)
            processed_accounts.update(accounts_to_process.keys())

            if stage_input.stage_type == "accumulation":
                for name, cfg in accounts_to_process.items():
                    contrib = cfg.get("annual_contribution", 0.0)
                    if contrib:
                        basis[name] = basis.get(name, 0.0) + contrib
                        state.basis_vintages.setdefault(name, []).append((age, contrib))

        for target_acc, net_rent in pending_rent_reinvestments:
            balances[target_acc] = balances.get(target_acc, 0.0) + net_rent
            t_rules = config.get_account_rules(target_acc)
            if base_account_key(target_acc) != "cash" and not (t_rules and t_rules.tax_periodic):
                basis[target_acc] = basis.get(target_acc, 0.0) + net_rent
                state.basis_vintages.setdefault(target_acc, []).append((age, net_rent))
            state.all_accounts.add(target_acc)

        label = stage_input.name or STAGE_LABELS[stage_input.stage_type]
        if label not in seen_labels:
            stage_label_parts.append(label)
            seen_labels.add(label)

    return merged_withdrawal, stage_label_parts, periodic_tax

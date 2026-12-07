"""Taxes: withdrawals (PIT scale, Belka, IKZE), OKI asset tax, exit tax."""

from copy import deepcopy

from app.core.inflation import cumulative_factor
from app.core.tax import scale_tax, solidarity_levy
from app.simulation.config import AccountRules, TaxConfig, base_account_key
from app.simulation.constants import MONTHS_PER_YEAR
from app.simulation.engine.state import SimulationState, years_since_start
from app.simulation.salary import etat_annual_social


def ikze_tax_saving(
    ikze_contribution: float,
    annual_income: float,
    config: TaxConfig,
    tax_regime: str = "scale",
    lump_sum_rate: float = 0.12,
    years: int = 0,
    limit: float | None = None,
) -> float:
    """Tax saving from an IKZE contribution (deducted from income or revenue).

    Supports the PIT scale, the B2B flat tax and the B2B lump-sum tax.
    ``limit`` (annual IKZE cap) bounds the deductible amount.
    """
    if ikze_contribution <= 0 or annual_income <= 0:
        return 0.0
    deductible = min(ikze_contribution, annual_income)
    if limit is not None:
        deductible = min(deductible, max(0.0, limit))
    if deductible <= 0:
        return 0.0
    if tax_regime == "flat_19":
        return max(0.0, deductible * 0.19)
    if tax_regime == "lump_sum":
        return max(0.0, deductible * max(0.0, lump_sum_rate))
    kwargs = config.scale_kwargs(years)
    tax_without = scale_tax(annual_income, **kwargs)
    tax_with = scale_tax(max(0.0, annual_income - deductible), **kwargs)
    return max(0.0, tax_without - tax_with)


def monthly_gross_income(monthly_gross: float, config: TaxConfig, years: int = 0) -> float:
    """Annual taxable income (after employee ZUS and KUP) from monthly gross."""
    annual = monthly_gross * MONTHS_PER_YEAR
    pension_rent, sickness = etat_annual_social(monthly_gross, config)
    deductible_costs = config.deductible_costs_at(years)
    return max(0.0, annual - pension_rent - sickness - deductible_costs)


def zus_net_annual(zus_gross: float, config: TaxConfig, years: int = 0) -> float:
    """Net ZUS pension: PIT scale plus the health contribution on gross."""
    if zus_gross <= 0:
        return 0.0
    pit = scale_tax(zus_gross, **config.scale_kwargs(years))
    health = zus_gross * config.health_rate
    return max(0.0, zus_gross - pit - health)


def withdrawal_tax_cost(
    account: str,
    balance: float,
    basis: float,
    config: TaxConfig,
    age: int,
) -> float:
    """Estimated effective tax on the next zloty withdrawn.

    Used ONLY to order withdrawals (not to compute tax). A lower value marks
    accounts worth withdrawing from first.
    """
    rules = config.get_account_rules(account)
    if rules is None or balance <= 0:
        return 0.0
    if rules.tax_periodic:
        return 0.0
    early = rules.min_withdrawal_age > 0 and age < rules.min_withdrawal_age
    if early:
        model = rules.early_tax_model
        rate = rules.early_tax_rate
        basis_mode = rules.early_tax_basis
    else:
        model = rules.tax_model
        rate = rules.tax_rate
        basis_mode = rules.tax_basis
    if model in ("none", "assets"):
        return 0.0
    if model == "flat":
        if basis_mode == "full":
            return max(0.0, rate)
        gain_ratio = max(0.0, 1.0 - basis / balance) if balance > 0 else 0.0
        return max(0.0, rate) * gain_ratio
    if model == "scale":
        tax = scale_tax(balance, **config.scale_kwargs(0))
        return tax / balance if balance > 0 else 0.0
    return 0.0


def private_wealth(balances: dict[str, float]) -> float:
    """Sum of private account balances — without ZUS capital and the OFE subaccount."""
    return sum(
        value
        for name, value in balances.items()
        if base_account_key(name) not in ("zus", "zus:ofe")
    )


def compute_exit_tax(state: SimulationState, age: int) -> float:
    """Tax on liquidating all balances at the end of the plan.

    Computed on a copy of the state with the same `apply_tax`, so it follows
    each account's regime at that age (e.g. IKZE lump sum after the threshold,
    PIT scale before it; IKE tax-free after its age; Belka on broker gains
    with basis and inflation vintages).
    """
    if not state.balances:
        return 0.0
    # Year history and config are read-only in apply_tax — share them
    # (deepcopy memo), because copying them dominated solver time.
    shared = {id(state.computed): state.computed, id(state.config): state.config}
    snapshot = deepcopy(state, shared)
    withdrawals = {acc: bal for acc, bal in snapshot.balances.items() if bal > 0}
    if not withdrawals:
        return 0.0
    tax = apply_tax(
        state=snapshot,
        withdrawals=withdrawals,
        year_start_balances=dict(snapshot.balances),
        age=age,
    )
    return sum(tax.values())


def _asset_class_of(rules: AccountRules | None) -> str:
    """Classifies an account within an OKI group: savings or investment."""
    if rules and rules.asset_class:
        return rules.asset_class
    return "investment"


def apply_asset_tax(
    state: SimulationState,
    year_start_balances: dict[str, float],
    merged_tax: dict[str, float],
    calendar_year: int,
) -> None:
    """Annual asset value tax (OKI) above the exemption threshold.

    The base is the average annual asset value. The rate comes from
    ``TaxConfig.oki_rate_at(calendar_year)``: 0 before 2027, 0.85% in 2027 and
    from 2028 the greater of the floor and 19% of the NBP reference rate.
    The tax is paid regardless of investment performance — deducted from
    the balance and included in the annual tax (total_tax). OKI withdrawals
    are not subject to Belka tax.

    Accounts marked with the same asset_group (e.g. OKI investment +
    savings) share a common limit: 100,000 PLN total, of which max
    25,000 PLN for the savings portion (deposits/bonds). Each standalone
    OKI account retains its own independent threshold.
    """
    balances = state.balances
    asset_exemptions = state.asset_exemptions
    config = state.config
    groups: dict[str, list[str]] = {}
    for account in balances:
        rules = config.get_account_rules(account)
        if not rules or rules.tax_model != "assets":
            continue
        groups.setdefault(rules.asset_group or account, []).append(account)

    for members in groups.values():
        savings = [a for a in members if _asset_class_of(config.get_account_rules(a)) == "savings"]
        invested = [a for a in members if _asset_class_of(config.get_account_rules(a)) != "savings"]
        rate = config.oki_rate_at(calendar_year if calendar_year is not None else config.year)

        def _avg(account: str) -> float:
            return (year_start_balances.get(account, 0.0) + balances[account]) / 2.0

        def _exemption(account: str) -> float:
            rules = config.get_account_rules(account)
            default_ex = rules.asset_exemption if rules else 0.0
            return asset_exemptions.get(account, default_ex)

        savings_avg = sum(_avg(a) for a in savings)
        invested_avg = sum(_avg(a) for a in invested)

        if not invested:
            # Standalone savings-type account (threshold 25 000 PLN).
            tax = (
                max(
                    0.0,
                    savings_avg - max((_exemption(a) for a in savings), default=0.0),
                )
                * rate
            )
            for a in savings:
                _deduct_asset_tax(balances, merged_tax, a, tax, _avg(a), savings_avg)
            continue

        savings_limit = max((_exemption(a) for a in savings), default=0.0)
        total_limit = max((_exemption(a) for a in invested), default=savings_limit)

        s_tax = max(0.0, savings_avg - savings_limit) * rate
        used = min(savings_avg, savings_limit)
        i_tax = max(0.0, invested_avg - (total_limit - used)) * rate
        for a in savings:
            _deduct_asset_tax(balances, merged_tax, a, s_tax, _avg(a), savings_avg)
        for a in invested:
            _deduct_asset_tax(balances, merged_tax, a, i_tax, _avg(a), invested_avg)


def _deduct_asset_tax(
    balances: dict[str, float],
    merged_tax: dict[str, float],
    account: str,
    total_tax: float,
    avg: float,
    group_avg: float,
) -> None:
    """Deducts the account's share of the asset value tax."""
    if total_tax <= 0 or group_avg <= 0:
        return
    share = avg / group_avg
    tax = total_tax * share
    balances[account] = max(0.0, balances[account] - tax)
    merged_tax[account] = merged_tax.get(account, 0.0) + tax


def apply_tax(
    state: SimulationState,
    withdrawals: dict[str, float],
    year_start_balances: dict[str, float],
    age: int,
    yearly_scale_handled: set[str] | None = None,
) -> dict[str, float]:
    """Calculate the annual tax for each account and update the cost basis."""
    basis = state.basis
    config = state.config
    early_returned = state.early_returned
    if yearly_scale_handled is None:
        yearly_scale_handled = set()
    tax: dict[str, float] = {}
    scale_income = 0.0
    scale_accounts: list[tuple[str, float]] = []

    for account, amount in withdrawals.items():
        if base_account_key(account) == "real_estate":
            # Rental lump-sum tax is already in periodic_tax, and selling real
            # estate after 5 years is PIT-exempt.
            continue
        rules = config.get_account_rules(account)
        if not rules:
            continue
        if rules.tax_periodic:
            # Gains already taxed on each term during accumulation (lokata).
            continue
        if account in early_returned or account in yearly_scale_handled:
            # One-time IKZE early return — tax already collected at return,
            # subsequent withdrawals (installments from net capital) not re-taxed.
            # ZUS pension — scale tax already merged with IKZE in process_ikze_returns.
            continue

        early = rules.min_withdrawal_age > 0 and age < rules.min_withdrawal_age
        model = rules.early_tax_model if early else rules.tax_model
        rate = rules.early_tax_rate if early else rules.tax_rate
        basis_key = rules.early_tax_basis if early else rules.tax_basis

        if model == "none":
            continue
        if model == "assets":
            # Asset value tax (OKI) calculated separately in apply_asset_tax —
            # withdrawals not subject to capital gains tax.
            continue
        if model == "scale":
            scale_accounts.append((account, amount))
            scale_income += amount
            continue

        # model == "flat"
        if basis_key == "full":
            tax[account] = tax.get(account, 0.0) + amount * rate
        else:  # "gains" — tax on gains only (Belka)
            start_balance = year_start_balances.get(account, 0.0)
            account_basis = basis.get(account, 0.0)
            inflation = getattr(config, "inflation", 0.0) or 0.0
            if inflation and account in state.basis_vintages:
                factor_now = cumulative_factor(inflation, age - state.start_age)
                factor_next = cumulative_factor(inflation, age - state.start_age + 1)
                start_nom = start_balance * factor_now
                # basis nominal as sum of vintaged nominal historic
                vintages = state.basis_vintages.get(account, [])
                basis_nom = 0.0
                for v_age, v_amt in vintages:
                    v_factor = cumulative_factor(inflation, v_age - state.start_age)
                    basis_nom += v_amt * v_factor
                if start_nom > 0:
                    gain_share_nom = max(0.0, (start_nom - basis_nom) / start_nom)
                else:
                    gain_share_nom = 0.0
                amount_nom = amount * factor_next
                tax_nom = amount_nom * gain_share_nom * rate
                tax[account] = tax.get(account, 0.0) + tax_nom / factor_next
                # FIFO reduce vintages and basis
                principal_nom = amount_nom * (1 - gain_share_nom)
                # reduce vintages FIFO
                remaining = principal_nom
                new_vintages: list[tuple[int, float]] = []
                for v_age, v_amt in vintages:
                    v_nom = v_amt * cumulative_factor(inflation, v_age - state.start_age)
                    if remaining <= 0:
                        new_vintages.append((v_age, v_amt))
                    elif v_nom <= remaining + 1e-9:
                        remaining -= v_nom
                    else:
                        # partial
                        remaining_nom = v_nom - remaining
                        remaining = 0
                        v_factor = cumulative_factor(inflation, v_age - state.start_age)
                        new_amt_real = remaining_nom / v_factor
                        new_vintages.append((v_age, new_amt_real))
                state.basis_vintages[account] = new_vintages
                # update real basis as sum of remaining vintages real
                basis[account] = sum(amt for _, amt in new_vintages)
            else:
                if start_balance > 0:
                    gain_share = max(0.0, (start_balance - account_basis) / start_balance)
                else:
                    gain_share = 0.0
                tax[account] = tax.get(account, 0.0) + amount * gain_share * rate
                principal = amount * (1 - gain_share)
                basis[account] = max(0.0, account_basis - principal)

    if scale_income > 0:
        years = years_since_start(state, age)
        total_scale = scale_tax(scale_income, **config.scale_kwargs(years))
        total_scale += solidarity_levy(
            scale_income,
            threshold=config.solidarity_levy_threshold_at(years),
            rate=config.solidarity_levy_rate,
        )
        for account, amount in scale_accounts:
            tax[account] = tax.get(account, 0.0) + total_scale * (amount / scale_income)

    return tax

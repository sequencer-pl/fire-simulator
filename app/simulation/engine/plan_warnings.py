"""Plan warnings: premature withdrawals, contribution limits, ZUS minimum."""

from app.core.fmt import fmt_money, fmt_pct
from app.simulation.cashflow import (
    lifestyle_monthly_net,
    portfolio_depletion_age,
    portfolio_depletion_window,
)
from app.simulation.config import (
    ACCOUNT_LABELS,
    AccountRules,
    TaxConfig,
    account_display_label,
    base_account_key,
    current_year,
)
from app.simulation.constants import PPK_ZUS_FRACTION
from app.simulation.engine.pension import IKZE_REINVEST_ORDER
from app.simulation.engine.state import SimulationState
from app.simulation.schemas import AccountConfig, SimulationInput, StageInput, YearResult
from app.simulation.zus import _pension_age


def _first_withdrawal_age(state: SimulationState, name: str) -> int | None:
    """First year the account actually pays out (withdrawal or IKZE return)."""
    ages: list[int] = []
    for age, computed in state.computed.items():
        if computed.get("withdrawal", {}).get(name, 0.0) > 1e-6:
            ages.append(age)
        elif name in computed.get("early_return_tax_by_account", {}):
            ages.append(age)
    return min(ages) if ages else None


def _scale_label(config: TaxConfig) -> str:
    rates = [config.rate_lower]
    if config.threshold2 is not None and config.rate_middle is not None:
        rates.append(config.rate_middle)
    rates.append(config.rate_upper)
    return "/".join(str(int(rate * 100)) for rate in rates) + "%"


def _zus_before_retirement(
    stage: StageInput, cfg: AccountConfig, retirement_age: int
) -> str | None:
    if cfg.monthly_pension > 0 or stage.start_age >= retirement_age:
        return None
    return (
        f"{ACCOUNT_LABELS['zus']} wyliczana z kapitału od {stage.start_age} r.ż. — "
        f"przed powszechnym wiekiem emerytalnym ({retirement_age} r.ż.). "
        f"Realnie świadczenie nie przysługuje wcześniej; "
        f"wynik ma charakter poglądowy."
    )


def _tapped_before(state: SimulationState, name: str, min_age: int) -> bool:
    return name in state.early_returned or any(
        age < min_age and computed.get("withdrawal", {}).get(name, 0.0) > 1e-6
        for age, computed in state.computed.items()
    )


def _early_withdrawal_text(
    state: SimulationState,
    config: TaxConfig,
    name: str,
    label: str,
    rules: AccountRules,
    first_age: int,
) -> str | None:
    """Warning text for the first payout before the account's qualifying age."""
    min_age = rules.min_withdrawal_age
    after = f"po {min_age} r.ż."
    if name == "ppk":
        return (
            f"{label}: pierwsza wypłata w wieku {first_age} lat — przed "
            f"{min_age} r.ż. dopłaty państwa przepadają, "
            f"a {fmt_pct(PPK_ZUS_FRACTION)} środków z wpłat pracodawcy trafia do ZUS; podatek "
            f"Belki {fmt_pct(rules.early_tax_rate)} od zysku, {after} {fmt_pct(rules.tax_rate)}."
        )
    if rules.early_tax_model == "scale":
        early_return = name == "ikze" and name in state.early_returned
        intro = "wcześniejszy zwrot całego salda" if early_return else "pierwsza wypłata"
        return (
            f"{label}: {intro} w wieku {first_age} lat — przed "
            f"{min_age} r.ż. cała kwota jest opodatkowana jednorazowo "
            f"(według skali podatkowej {_scale_label(config)}). Reszta po podatku "
            f"trafia na konto wybrane w polu „Cel zwrotu podatku”. "
            f"{after} ryczałt {fmt_pct(rules.tax_rate)} od każdej wypłaty."
        )
    if rules.early_tax_model in ("flat", "none") and rules.early_tax_rate != rules.tax_rate:
        return (
            f"{label}: pierwsza wypłata w wieku {first_age} lat — przed "
            f"{min_age} r.ż. podatek {fmt_pct(rules.early_tax_rate)} od zysku; "
            f"{after} {fmt_pct(rules.tax_rate)}."
        )
    return None


def _withdrawal_stage_warnings(
    state: SimulationState,
    data: SimulationInput,
    stage: StageInput,
    target: float | None,
    warned_early: set[str],
) -> list[str]:
    config = data.config
    warnings: list[str] = []
    stage_target = target if target is not None else stage.withdrawal_target_gross_monthly
    const_target = "zus" not in stage.accounts and stage_target is not None and stage_target > 0
    for name, cfg in stage.accounts.items():
        if name == "zus":
            text = _zus_before_retirement(stage, cfg, _pension_age(config, data.gender))
            if text:
                warnings.append(text)
        rules = config.get_account_rules(name)
        if (
            not rules
            or rules.min_withdrawal_age <= 0
            or stage.start_age >= rules.min_withdrawal_age
        ):
            continue
        if const_target and not _tapped_before(state, name, rules.min_withdrawal_age):
            continue
        first_age = _first_withdrawal_age(state, name)
        if first_age is None or first_age >= rules.min_withdrawal_age or name in warned_early:
            continue
        label = account_display_label(name, cfg.custom_name)
        text = _early_withdrawal_text(state, config, name, label, rules, first_age)
        if text:
            warnings.append(text)
            warned_early.add(name)
    return warnings


def _contribution_limit(config: TaxConfig, name: str, cfg: AccountConfig) -> float | None:
    limits = config.limits
    limit = {
        "ike": limits.ike_annual,
        "ikze": (
            limits.ikze_annual_self_employed
            if cfg.ikze_limit == "self_employed"
            else limits.ikze_annual
        ),
        "oipe": limits.oipe_annual,
        "ppe": limits.ppe_additional_annual,
    }.get(name)
    return limit if limit is not None and cfg.annual_contribution > limit else None


def _ikze_refund_warning(config: TaxConfig, stage: StageInput, cfg: AccountConfig) -> str | None:
    target = cfg.ikze_refund_target
    if target == "auto":
        if any(base_account_key(acc) in IKZE_REINVEST_ORDER for acc in stage.accounts):
            return None
        return (
            "IKZE: zwrot podatku nie jest reinwestowany — w etapie nie ma "
            "konta docelowego (IKE, OIPE, obligacje, lokata, OKI "
            "oszczędnościowe, broker, gotówka)."
        )
    if target not in ("ike", "oipe"):
        return None
    target_cfg = stage.accounts.get(target)
    limit = config.limits.ike_annual if target == "ike" else config.limits.oipe_annual
    if not target_cfg or target_cfg.annual_contribution < limit - 1e-6:
        return None
    return (
        f"IKZE: limit wpłat na {ACCOUNT_LABELS.get(target, target)} jest już "
        f"wykorzystany — zwrot nie zostanie zainwestowany."
    )


def _payroll_rate_warning(config: TaxConfig, name: str, cfg: AccountConfig) -> str | None:
    if name == "ppk":
        total_pct = cfg.employee_pct + cfg.employer_pct
        if total_pct > config.ppk.max_total_pct:
            return (
                f"Suma wpłat do PPK ({fmt_pct(total_pct)} podstawy) "
                f"przekracza ustawowy limit {fmt_pct(config.ppk.max_total_pct)}."
            )
    elif name == "ppe" and cfg.employer_pct > config.ppe.max_employer_pct:
        return (
            f"Składka podstawowa PPE ({fmt_pct(cfg.employer_pct)} podstawy) "
            f"przekracza ustawowy limit {fmt_pct(config.ppe.max_employer_pct)}."
        )
    return None


def _accumulation_stage_warnings(config: TaxConfig, stage: StageInput) -> list[str]:
    warnings: list[str] = []
    for name, cfg in stage.accounts.items():
        limit = _contribution_limit(config, name, cfg)
        if limit is not None:
            warnings.append(
                f"Dopłaty na {ACCOUNT_LABELS.get(name, name)} "
                f"({fmt_money(cfg.annual_contribution)}/rok) przekraczają "
                f"roczny limit wpłat ({fmt_money(limit)})."
            )
        if name == "ikze" and cfg.annual_contribution > 0:
            text = _ikze_refund_warning(config, stage, cfg)
            if text:
                warnings.append(text)
        text = _payroll_rate_warning(config, name, cfg)
        if text:
            warnings.append(text)
    return warnings


def _stale_config_warning(config: TaxConfig) -> str | None:
    """Rates and limits from an earlier tax year than today."""
    now = current_year()
    if config.year >= now:
        return None
    return (
        f"Stawki i limity są z {config.year} r., a mamy {now} r. — mogą być "
        "nieaktualne. Sprawdź preset w Konfiguracji."
    )


def _cash_inflation_warning(data: SimulationInput) -> str | None:
    """Cash with inflation <= 0% does not erode — an unlikely assumption."""
    inflation = data.inflation if data.inflation is not None else data.config.inflation
    has_cash = any(
        base_account_key(name) == "cash" for stage in data.stages for name in stage.accounts
    )
    if not has_cash or inflation > 1e-9:
        return None
    return (
        f"Gotówka — inflacja {fmt_pct(inflation)} — zakładasz brak inflacji lub "
        f"wieloletnią deflację. Realnie gotówka traci na wartości o inflację; "
        f"wynik mało prawdopodobny."
    )


def _portfolio_depletion_warning(data: SimulationInput, years: list[YearResult]) -> str | None:
    """Warn when spendable private balances run out before the payout window ends."""
    window = portfolio_depletion_window(data)
    if window is None:
        return None
    start, end = window
    depletion = portfolio_depletion_age(data, years, start, end)
    if depletion is None:
        return None
    after_values = [
        lifestyle_monthly_net(data, year) for year in years if depletion <= year.age < end
    ]
    text = f"Prywatne oszczędności (bez ZUS) kończą się na koniec roku w wieku {depletion - 1} lat."
    if after_values:
        text += f" Od {depletion} r.ż. zostaje Ci ok. {fmt_money(min(after_values))}/mies."
    return text + " Sprawdź wypłaty w tabeli rok po roku — średnia za cały okres ukrywa ten spadek."


def _overlapping_obligation_warnings(data: SimulationInput) -> list[str]:
    """Warn when two same-named obligations overlap and charge double in those years."""
    obligations = [o for o in data.obligations if o.monthly > 0]
    warnings: list[str] = []
    seen: set[tuple[str, int, int]] = set()
    for index, first in enumerate(obligations):
        for second in obligations[index + 1 :]:
            name = first.name.strip()
            if not name or name.casefold() != second.name.strip().casefold():
                continue
            lo = max(first.start_age, second.start_age)
            hi = min(first.end_age, second.end_age)
            if lo >= hi:
                continue
            key = (name.casefold(), lo, hi)
            if key in seen:
                continue
            seen.add(key)
            total = sum(
                o.monthly
                for o in obligations
                if o.name.strip().casefold() == name.casefold() and o.start_age <= lo < o.end_age
            )
            warnings.append(
                f"Zobowiązania „{name}” nakładają się na siebie w latach {lo}–{hi - 1} "
                f"i łącznie odejmują {fmt_money(total)}/mies. Jeśli to ta sama pozycja, "
                f"usuń jeden z wpisów."
            )
    return warnings


def collect_warnings(
    state: SimulationState,
    data: SimulationInput,
    target: float | None = None,
    *,
    years: list[YearResult] | None = None,
) -> list[str]:
    """Warnings about suboptimal configuration (premature withdrawals, contribution limits)."""
    warnings: list[str] = []
    stale = _stale_config_warning(data.config)
    if stale:
        warnings.append(stale)
    warned_early: set[str] = set()
    for stage in data.stages:
        if stage.stage_type == "withdrawal":
            warnings += _withdrawal_stage_warnings(state, data, stage, target, warned_early)
        else:
            warnings += _accumulation_stage_warnings(data.config, stage)
    cash = _cash_inflation_warning(data)
    if cash:
        warnings.append(cash)
    if years is not None:
        depletion = _portfolio_depletion_warning(data, years)
        if depletion:
            warnings.append(depletion)
    warnings.extend(_overlapping_obligation_warnings(data))
    return warnings

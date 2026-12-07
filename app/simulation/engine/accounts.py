"""Account growth: periodic-tax deposits and passive growth outside stages."""

from app.core.inflation import cumulative_factor, fisher_nominal
from app.core.roi import effective_roi, periodic_net_roi
from app.simulation.config import (
    AccountRules,
)
from app.simulation.constants import DEFAULT_ROI, MONTHS_PER_YEAR
from app.simulation.engine.state import SimulationState


def accumulate_periodic(
    state: SimulationState,
    name: str,
    cfg: dict,
    age: int,
) -> float:
    """Accumulate an account whose gains are taxed every term (lokata).

    ROI is REAL brutto (przed Belką) w dzisiejszych zł. Silnik przelicza je
    Fisherem na nominalne brutto, pobiera Belkę co okres i wraca do realnych
    złotych. Dzięki temu ROI znaczy to samo co na pozostałych kontach.

    Dla terminów dłuższych niż 12 mies. odsetki kapitalizują się rocznie na
    brutto, a Belka pobierana jest dopiero na koniec okresu (co term_months
    mies.). Odroczenie Belki daje realną przewagę (efekt kapitalizacji na
    brutto), dlatego dłuższe lokaty dają wyższy saldo przy tym samym ROI.
    """
    balances = state.balances
    config = state.config
    start_age = state.start_age
    rules = config.get_account_rules(name)
    tax_rate = rules.tax_rate if rules else 0.0
    balance = balances.get(name, 0.0)
    roi_real = effective_roi(name, cfg.get("roi", DEFAULT_ROI))
    contribution = cfg.get("annual_contribution", 0.0)
    inflation = getattr(config, "inflation", 0.0) or 0.0
    term_months = max(1, int(cfg.get("deposit_term_months", 12)))

    if roi_real <= 0:
        balances[name] = balance * (1 + roi_real) + contribution
        return 0.0

    if term_months > 12:
        return _accumulate_periodic_multi_year(
            state, name, cfg, roi_real, tax_rate, term_months, age
        )

    intervals = MONTHS_PER_YEAR / term_months
    nominal_gross_annual = fisher_nominal(roi_real, inflation)
    if nominal_gross_annual <= -1:
        balances[name] = balance * (1 + roi_real) + contribution
        return 0.0
    gross_per_interval = (1 + nominal_gross_annual) ** (1 / intervals) - 1
    if gross_per_interval > 1:
        balances[name] = balance * (1 + roi_real) + contribution
        return 0.0

    factor_start = cumulative_factor(inflation, age - start_age)
    factor_end = cumulative_factor(inflation, age - start_age + 1)
    b_nom = balance * factor_start
    tax_nom = 0.0
    for _ in range(int(intervals)):
        interest_nom = b_nom * gross_per_interval
        if interest_nom > 0:
            tax_nom += interest_nom * tax_rate
            b_nom += interest_nom * (1 - tax_rate)
        else:
            b_nom += interest_nom
    b_nom += contribution * factor_end
    balances[name] = b_nom / factor_end
    return tax_nom / factor_end if factor_end else tax_nom


def deposit_net_roi(name: str, rules: AccountRules, cfg: dict, inflation: float = 0.0) -> float:
    return periodic_net_roi(
        name,
        rules.tax_rate,
        cfg.get("roi", DEFAULT_ROI),
        cfg.get("deposit_term_months", 12),
        inflation,
    )


def _accumulate_periodic_multi_year(
    state: SimulationState,
    name: str,
    cfg: dict,
    roi_real: float,
    tax_rate: float,
    term_months: int,
    age: int,
) -> float:
    """Multi-year lokata (term > 12 mies.): Belka only at term end.

    Lokata wieloletnia to jeden stały depozyt. Odsetki kapitalizują się
    corocznie na STAWCE BRUTTO (bez odejmowania Belki), a Belka pobierana
    jest dopiero na koniec okresu (co term_months mies.). Dzięki temu
    dłuższy termin = rzadsza Belka = realnie wyższe saldo przy tym samym
    realnym ROI (efekt odroczenia podatku / kapitalizacji na brutto).

    ROI jest realny brutto (przed Belką); silnik przelicza go Fisherem na
    nominalne brutto, kapitalizuje odsetki i pobiera Belkę na koniec okresu.
    """
    balances = state.balances
    config = state.config
    start_age = state.start_age
    term_years = max(2, term_months // 12)
    contribution = cfg.get("annual_contribution", 0.0)
    inflation = getattr(config, "inflation", 0.0) or 0.0

    gross_annual = fisher_nominal(roi_real, inflation)
    if gross_annual <= -1 or gross_annual > 1:
        balances[name] = balances.get(name, 0.0) * (1 + roi_real) + contribution
        return 0.0

    factor_start = cumulative_factor(inflation, age - start_age)
    factor_end = cumulative_factor(inflation, age - start_age + 1)
    is_maturity = (age - start_age) % term_years == term_years - 1

    b_nom = balances.get(name, 0.0) * factor_start
    interest_nom = state.lokata_interest_nom.get(name, 0.0)

    interest_this_year = b_nom * gross_annual
    interest_nom += interest_this_year
    b_nom = b_nom * (1 + gross_annual)

    tax_nom = 0.0
    if is_maturity and interest_nom > 0:
        tax_nom = interest_nom * tax_rate
        b_nom -= tax_nom
        interest_nom = 0.0

    state.lokata_interest_nom[name] = interest_nom

    contrib_nom = contribution * factor_end
    b_nom += contrib_nom
    balances[name] = b_nom / factor_end
    return tax_nom / factor_end if factor_end else tax_nom


def passive_growth(
    state: SimulationState,
    processed_accounts: set[str],
    account_rois: dict[str, float],
) -> None:
    balances = state.balances
    config = state.config
    for acc_name in list(balances.keys()):
        if acc_name in processed_accounts:
            continue
        if acc_name == "zus":
            balances[acc_name] = balances[acc_name] * (1 + config.zus.contribution_indexation)
        elif acc_name == "zus:ofe":
            balances[acc_name] = balances[acc_name] * (1 + account_rois.get("zus", DEFAULT_ROI))
        else:
            rules = config.get_account_rules(acc_name)
            if rules and rules.tax_periodic:
                roi = account_rois.get(acc_name, DEFAULT_ROI)
                net = deposit_net_roi(acc_name, rules, {"roi": roi}, config.inflation)
                balances[acc_name] = balances[acc_name] * (1 + net)
            else:
                roi = account_rois.get(acc_name, DEFAULT_ROI)
                balances[acc_name] = balances[acc_name] * (1 + effective_roi(acc_name, roi))

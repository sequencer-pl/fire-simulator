"""Plan warnings: premature withdrawals, contribution limits, ZUS minimum."""

from app.simulation.config import (
    ACCOUNT_LABELS,
    account_display_label,
    base_account_key,
)
from app.simulation.engine.pension import IKZE_REINVEST_ORDER
from app.simulation.engine.state import SimulationState
from app.simulation.schemas import (
    SimulationInput,
)
from app.simulation.zus import (
    _pension_age,
)


def _first_withdrawal_age(state: SimulationState, name: str) -> int | None:
    """Pierwszy rok, w którym konto faktycznie płaci (wypłata lub zwrot IKZE)."""
    ages: list[int] = []
    for age, computed in state.computed.items():
        if computed.get("withdrawal", {}).get(name, 0.0) > 1e-6:
            ages.append(age)
        elif name in computed.get("early_return_tax_by_account", {}):
            ages.append(age)
    return min(ages) if ages else None


def collect_warnings(
    state: SimulationState,
    data: SimulationInput,
    target: float | None = None,
) -> list[str]:
    """Warnings about suboptimal configuration (premature withdrawals, contribution limits)."""
    warnings: list[str] = []
    warned_early: set[str] = set()
    config = data.config
    retirement_age = _pension_age(config, data.gender)

    for si in data.stages:
        if si.stage_type == "withdrawal":
            stage_target = target if target is not None else si.withdrawal_target_gross_monthly
            is_const_target = (
                "zus" not in si.accounts and stage_target is not None and stage_target > 0
            )
            for name, cfg in si.accounts.items():
                if name == "zus" and cfg.monthly_pension <= 0:
                    if si.start_age < retirement_age:
                        label = ACCOUNT_LABELS["zus"]
                        warnings.append(
                            f"{label} wyliczana z kapitału od {si.start_age} r.ż. — "
                            f"przed powszechnym wiekiem emerytalnym ({retirement_age} r.ż.). "
                            f"Realnie świadczenie nie przysługuje wcześniej; "
                            f"wynik ma charakter poglądowy."
                        )
                rules = config.get_account_rules(name)
                if not rules or rules.min_withdrawal_age <= 0:
                    continue
                if si.start_age >= rules.min_withdrawal_age:
                    continue
                if is_const_target:
                    tapped_early = any(
                        age < rules.min_withdrawal_age
                        and state.computed.get(age, {}).get("withdrawal", {}).get(name, 0.0) > 1e-6
                        for age in state.computed
                    )
                    if not tapped_early and name not in state.early_returned:
                        continue
                label = account_display_label(name, cfg.custom_name)
                first_age = _first_withdrawal_age(state, name)
                emit_early = (
                    first_age is not None
                    and first_age < rules.min_withdrawal_age
                    and name not in warned_early
                )
                ppk_specific = name == "ppk"
                if ppk_specific and emit_early:
                    ppk_early = rules.early_tax_rate * 100
                    ppk_after = rules.tax_rate * 100
                    warnings.append(
                        f"{label}: pierwsza wypłata w wieku {first_age} lat — przed "
                        f"{rules.min_withdrawal_age} r.ż. dopłaty państwa przepadają, "
                        f"a 30% środków z wpłat pracodawcy trafia do ZUS; podatek Belki "
                        f"{ppk_early:.0f}% od zysku, po {rules.min_withdrawal_age} r.ż. "
                        f"{ppk_after:.0f}%."
                    )
                    warned_early.add(name)
                early = rules.early_tax_model
                if emit_early and not ppk_specific and early == "scale":
                    lower = int(config.rate_lower * 100)
                    upper = int(config.rate_upper * 100)
                    if config.threshold2 is not None and config.rate_middle is not None:
                        middle = int(config.rate_middle * 100)
                        skala = f"{lower}/{middle}/{upper}%"
                    else:
                        skala = f"{lower}/{upper}%"
                    flat = rules.tax_rate * 100
                    after = f"po {rules.min_withdrawal_age} r.ż."
                    early_return = name == "ikze" and name in state.early_returned
                    intro = (
                        "wcześniejszy zwrot całego salda" if early_return else "pierwsza wypłata"
                    )
                    tax_moment = (
                        "przy wcześniejszym zwrocie" if early_return else "przy pierwszej wypłacie"
                    )
                    warnings.append(
                        f"{label}: {intro} w wieku {first_age} lat — przed "
                        f"{rules.min_withdrawal_age} r.ż. jednorazowe opodatkowanie całości "
                        f"{tax_moment} (podatek wg skali {skala}); netto jest "
                        f"reinwestowane w konto docelowe. {after} ryczałt {flat:.0f}% "
                        f"od każdej wypłaty."
                    )
                    warned_early.add(name)
                elif (
                    emit_early
                    and not ppk_specific
                    and early in ("flat", "none")
                    and rules.early_tax_rate != rules.tax_rate
                ):
                    early_pct = rules.early_tax_rate * 100
                    normal_pct = rules.tax_rate * 100
                    after = f"po {rules.min_withdrawal_age} r.ż."
                    warnings.append(
                        f"{label}: pierwsza wypłata w wieku {first_age} lat — przed "
                        f"{rules.min_withdrawal_age} r.ż. podatek {early_pct:.0f}% od zysku; "
                        f"{after} {normal_pct:.0f}%."
                    )
                    warned_early.add(name)

        if si.stage_type == "accumulation":
            for name, cfg in si.accounts.items():
                contribution = cfg.annual_contribution
                limits = config.limits
                limit = None
                if name == "ike" and contribution > limits.ike_annual:
                    limit = limits.ike_annual
                elif name == "ikze":
                    ikze_limit = (
                        limits.ikze_annual_self_employed
                        if cfg.ikze_limit == "self_employed"
                        else limits.ikze_annual
                    )
                    if contribution > ikze_limit:
                        limit = ikze_limit
                elif name == "oipe" and contribution > limits.oipe_annual:
                    limit = limits.oipe_annual
                elif name == "ppe" and contribution > limits.ppe_additional_annual:
                    limit = limits.ppe_additional_annual
                if limit is not None:
                    label = ACCOUNT_LABELS.get(name, name)
                    warnings.append(
                        f"Dopłaty na {label} ({contribution:,.0f} zł/rok) przekraczają "
                        f"roczny limit wpłat ({limit:,.0f} zł)."
                    )

                if name == "ikze" and contribution > 0:
                    refund_target = cfg.ikze_refund_target
                    if refund_target == "auto" and not any(
                        base_account_key(acc) in IKZE_REINVEST_ORDER for acc in si.accounts
                    ):
                        warnings.append(
                            "IKZE: zwrot podatku nie jest reinwestowany — w etapie nie ma "
                            "konta docelowego (IKE, OIPE, obligacje, lokata, OKI "
                            "oszczędnościowe, broker, gotówka)."
                        )
                    elif refund_target in ("ike", "oipe"):
                        target_cfg = si.accounts.get(refund_target)
                        limit = (
                            config.limits.ike_annual
                            if refund_target == "ike"
                            else config.limits.oipe_annual
                        )
                        if target_cfg and target_cfg.annual_contribution >= limit - 1e-6:
                            label = ACCOUNT_LABELS.get(refund_target, refund_target)
                            warnings.append(
                                f"IKZE: limit wpłat na {label} jest już wykorzystany — "
                                f"zwrot nie zostanie zainwestowany."
                            )

                if name == "ppk":
                    total_pct = cfg.employee_pct + cfg.employer_pct
                    if total_pct > config.ppk.max_total_pct:
                        warnings.append(
                            f"Suma wpłat do PPK ({total_pct * 100:.1f}% podstawy) "
                            f"przekracza ustawowy limit 8%."
                        )
                elif name == "ppe":
                    if cfg.employer_pct > config.ppe.max_employer_pct:
                        warnings.append(
                            f"Składka podstawowa PPE ({cfg.employer_pct * 100:.1f}% podstawy) "
                            f"przekracza ustawowy limit 7%."
                        )

    # Cash — inflation <= 0% means no erosion (unlikely).
    eff_infl = data.inflation if data.inflation is not None else config.inflation
    cash_warnings: set[str] = set()
    for si in data.stages:
        for name in si.accounts:
            if base_account_key(name) == "cash" and eff_infl <= 1e-9:
                cash_warnings.add(
                    f"Gotówka — inflacja {eff_infl * 100:.1f}% — zakładasz brak inflacji lub "
                    f"wieloletnią deflację. Realnie gotówka traci na wartości "
                    f"(domyślnie -2,5%/rok); wynik mało prawdopodobny."
                )
    if cash_warnings:
        warnings.extend(sorted(cash_warnings))

    return warnings

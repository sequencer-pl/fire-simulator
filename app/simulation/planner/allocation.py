"""Answers → scenario config, account ROI and the contribution pool allocation suggestion."""

from app.core.tax import scale_tax
from app.simulation.config import (
    WRAPPER_ACCOUNTS,
    RiskProfile,
    TaxConfig,
    base_account_key,
    default_config,
)
from app.simulation.constants import MONTHS_PER_YEAR
from app.simulation.planner.models import (
    ALLOCATABLE_ACCOUNTS,
    IKZE_BREAKEVEN_RATE,
    MIX_MIN_ANNUAL,
    SMALL_SAFE_SHARE,
    STRATEGY_OVERFLOW_ORDER,
    STRATEGY_SHELTER_ORDER,
    TAX_SHELTER_ACCOUNTS,
    TAX_SHELTER_FLAG,
    WizardAnswers,
)
from app.simulation.salary import (
    b2b_gross_from_net,
    b2b_net_from_gross,
    b2b_social_timeboxed,
    etat_taxable_income,
    gross_from_net,
    net_from_gross,
)
from app.simulation.scenarios import apply_scenario_modifier, scenario_modifier


def _retirement_age(a: WizardAnswers, config: TaxConfig) -> int:
    """Resolve ZUS start age: explicit answer clamped to the statutory age."""
    statutory = config.zus.retirement_age_f if a.gender == "f" else config.zus.retirement_age_m
    if a.retirement_age is not None:
        return max(a.retirement_age, statutory)
    return statutory


def _savings_monthly(a: WizardAnswers) -> float:
    return a.savings


def _answers_net_monthly(a: WizardAnswers) -> float | None:
    """Net pay for an etat or B2B."""
    if a.gross_monthly <= 0:
        return None
    if a.employment == "employee":
        ppk_pct = a.ppk_employee_pct if (a.use_ppk and a.ppk_contributions) else 0.0
        return net_from_gross(a.gross_monthly, _config_for_answers(a), ppk_pct=ppk_pct)
    if a.employment == "b2b":
        return b2b_net_from_gross(
            a.gross_monthly,
            _config_for_answers(a),
            tax_form=a.b2b_tax_form,
            lump_rate=a.b2b_lump_rate,
            zus_mode=a.b2b_zus_mode,
            custom_zus_base=a.b2b_custom_zus_base,
            costs_monthly=a.b2b_costs_monthly,
            sickness=a.b2b_sickness,
            zus_months_left=a.b2b_zus_months_left,
        )
    return None


def _normalize_salary(a: WizardAnswers) -> WizardAnswers:
    """Convert a net declaration to gross once, before planning/solving."""
    if a.salary_mode != "net":
        return a
    if a.employment == "employee":
        ppk_pct = a.ppk_employee_pct if (a.use_ppk and a.ppk_contributions) else 0.0
        gross = gross_from_net(a.gross_monthly, _config_for_answers(a), ppk_pct=ppk_pct)
        return a.model_copy(update={"gross_monthly": gross, "salary_mode": "gross"})
    if a.employment == "b2b":
        gross = b2b_gross_from_net(
            a.gross_monthly,
            _config_for_answers(a),
            tax_form=a.b2b_tax_form,
            lump_rate=a.b2b_lump_rate,
            zus_mode=a.b2b_zus_mode,
            custom_zus_base=a.b2b_custom_zus_base,
            costs_monthly=a.b2b_costs_monthly,
            sickness=a.b2b_sickness,
            zus_months_left=a.b2b_zus_months_left,
        )
        return a.model_copy(update={"gross_monthly": gross, "salary_mode": "gross"})
    return a.model_copy(update={"salary_mode": "gross"})


def _base_config_for_answers(a: WizardAnswers) -> TaxConfig:
    """Config for one assistant run without the market-scenario deltas."""
    config = a.base_config.model_copy(deep=True) if a.base_config is not None else default_config()
    if a.life_expectancy_growth_months_per_year is not None:
        config.longevity.growth_months_per_year = a.life_expectancy_growth_months_per_year
    return config


def _config_for_answers(a: WizardAnswers) -> TaxConfig:
    config = _base_config_for_answers(a)
    modifier = scenario_modifier(config, a.assumptions)
    if modifier is not None:
        config = apply_scenario_modifier(config, modifier)
    return config


def resolve_config(a: WizardAnswers) -> TaxConfig:
    """Effective config for one assistant run (saved base + scenario deltas)."""
    return _config_for_answers(a)


def _allowed_wrapper_vehicles(config: TaxConfig, wrapper: str) -> list[str]:
    allowed = config.wrapper_vehicle_options.get(wrapper, [])
    return [v for v in allowed if v in config.wrapper_vehicles]


def _vehicle_risk_class(config: TaxConfig, vehicle: str | None) -> str:
    rules = config.wrapper_vehicles.get(vehicle or "")
    return rules.risk_class if rules is not None else "market"


def _vehicle_roi(config: TaxConfig, vehicle: str | None, fallback: float = 0.04) -> float:
    rules = config.wrapper_vehicles.get(vehicle or "")
    return rules.default_roi if rules is not None else fallback


def _wrapper_vehicle(a: WizardAnswers, name: str, config: TaxConfig) -> str | None:
    """Investment vehicle for a wrapper: explicit choice or a sensible default."""
    base = base_account_key(name)
    if base not in WRAPPER_ACCOUNTS:
        return None
    allowed = _allowed_wrapper_vehicles(config, base)
    explicit = a.wrapper_vehicles.get(base)
    if explicit in allowed:
        return explicit
    preferences = {
        "cautious": ("savings", "fund", "broker"),
        "balanced": ("broker", "fund", "savings"),
        "dynamic": ("broker", "fund", "savings"),
    }
    for vehicle in preferences.get(a.risk_profile, ("broker", "fund", "savings")):
        if vehicle in allowed:
            return vehicle
    return allowed[0] if allowed else None


def _roi(a: WizardAnswers, name: str, config: TaxConfig | None = None) -> float:
    base = base_account_key(name)
    if name in a.roi_overrides:
        return a.roi_overrides[name]
    if base in a.roi_overrides:
        return a.roi_overrides[base]
    if config is not None:
        if base in WRAPPER_ACCOUNTS:
            vehicle = _wrapper_vehicle(a, base, config)
            if vehicle is not None:
                return _vehicle_roi(config, vehicle)
        rules = config.get_account_rules(name)
        if rules is not None:
            return rules.default_roi
    return 0.04


def allocation_asset_mix(
    a: WizardAnswers,
    config: TaxConfig,
    allocations: dict[str, float] | None = None,
) -> dict[str, float]:
    """Asset class shares of new contributions (safe/market/high), in percent."""
    mix = {"safe": 0.0, "market": 0.0, "high": 0.0}
    for name, weight in (allocations or a.allocations).items():
        value = max(0.0, float(weight or 0.0))
        if value <= 0:
            continue
        base = base_account_key(name)
        if base in WRAPPER_ACCOUNTS:
            vehicle = _wrapper_vehicle(a, base, config)
            risk = _vehicle_risk_class(config, vehicle)
        elif base == "crypto":
            risk = "high"
        elif base in ("broker", "oki_inw"):
            risk = "market"
        else:
            risk = "safe"
        mix[risk] = mix.get(risk, 0.0) + value
    return {key: round(value, 2) for key, value in mix.items()}


def _with_basis(name: str) -> bool:
    return base_account_key(name) in ("broker", "bonds", "crypto", "ike", "oipe")


def _shelter_cap(a: WizardAnswers, config: TaxConfig, name: str) -> float:
    base = base_account_key(name)
    limits = config.limits
    if base == "ikze":
        return limits.ikze_annual_self_employed if a.employment == "b2b" else limits.ikze_annual
    if base == "ike":
        return limits.ike_annual
    if base == "oipe":
        return limits.oipe_annual
    return 0.0


TINY_CASH_ANNUAL = 120.0


def _resolve_allocation(
    a: WizardAnswers, config: TaxConfig, annual_pool: float
) -> dict[str, float]:
    """Split the discretionary pool by user weights; shelters cap at annual
    limits; whatever is not assigned stays in "cash" (the visible sink).

    Rounding leftovers below 10 zł/month do not create a cash account — they
    go to the largest unlimited account, so the user does not see a stray
    "2 zł/year in cash".
    """
    alloc: dict[str, float] = {}
    used_by_base: dict[str, float] = {}
    oki_room_total = 0.0
    oki_room_savings = 0.0
    if a.allocations_auto:
        oki_room_total, oki_room_savings = _oki_exemption_room(a, config)
    for inst, weight in a.allocations.items():
        target = annual_pool * weight / 100.0
        base = base_account_key(inst)
        cap = _shelter_cap(a, config, inst)
        capped = cap > 0
        if a.allocations_auto and base in ("oki_inw", "oki_osk"):
            cap = oki_room_total if base == "oki_inw" else min(oki_room_total, oki_room_savings)
            capped = True
        if capped and base in TAX_SHELTER_ACCOUNTS:
            cap = max(0.0, cap - used_by_base.get(base, 0.0))
        contrib = min(target, cap) if capped else target
        if contrib > 1e-6:
            alloc[inst] = round(contrib, 2)
            used_by_base[base] = used_by_base.get(base, 0.0) + contrib
            if a.allocations_auto and base in ("oki_inw", "oki_osk"):
                oki_room_total = max(0.0, oki_room_total - contrib)
                if base == "oki_osk":
                    oki_room_savings = max(0.0, oki_room_savings - contrib)
    used = sum(alloc.values())
    overflow = max(0.0, annual_pool - used)
    if overflow > TINY_CASH_ANNUAL and a.allocations_auto:
        # Auto weights may come from a smaller reference pool; cap overflow is
        # still money the suggestion wanted to invest, so send it to uncapped
        # accounts instead of leaving it in cash.
        uncapped = [
            name
            for name in alloc
            if _shelter_cap(a, config, name) <= 0
            and base_account_key(name) not in ("oki_inw", "oki_osk")
        ]
        if uncapped:
            pool_used = sum(alloc[name] for name in uncapped)
            if pool_used > 1e-9:
                for name in uncapped:
                    alloc[name] = round(alloc[name] + overflow * alloc[name] / pool_used, 2)
                used = sum(alloc.values())
                overflow = max(0.0, annual_pool - used)
        if overflow > 1e-6:
            strat = "balanced" if a.strategy == "manual" else a.strategy
            fallback = next(
                (
                    name
                    for name in STRATEGY_OVERFLOW_ORDER[strat]
                    if name not in ("oki_inw", "oki_osk") and _shelter_cap(a, config, name) <= 0
                ),
                None,
            )
            if fallback is not None:
                alloc[fallback] = round(alloc.get(fallback, 0.0) + overflow, 2)
                used = sum(alloc.values())
                overflow = max(0.0, annual_pool - used)
    if overflow > TINY_CASH_ANNUAL:
        alloc["cash"] = round(overflow, 2)
    elif overflow > 1e-6 and alloc:
        uncapped = [name for name in alloc if _shelter_cap(a, config, name) <= 0]
        if uncapped:
            biggest = max(uncapped, key=lambda name: alloc[name])
            alloc[biggest] = round(alloc[biggest] + overflow, 2)
    return alloc


def _ikze_taxable_income(a: WizardAnswers, config: TaxConfig, gross: float) -> float:
    """Annual income for the IKZE relief (PIT scale) for employees and B2B."""
    gross = max(0.0, gross)
    if gross <= 0:
        return 0.0
    if a.employment == "employee":
        return etat_taxable_income(gross, config)
    if a.employment == "b2b" and a.b2b_tax_form == "scale":
        _base, social_m = b2b_social_timeboxed(
            a.b2b_zus_mode,
            a.b2b_zus_months_left,
            MONTHS_PER_YEAR,
            config,
            a.b2b_custom_zus_base,
            sickness=a.b2b_sickness,
        )
        annual_income = max(0.0, gross - a.b2b_costs_monthly) * MONTHS_PER_YEAR
        return max(0.0, annual_income - social_m * MONTHS_PER_YEAR)
    return 0.0


def _ikze_deduction_rate(a: WizardAnswers, config: TaxConfig) -> float:
    """Average PIT relief rate on an IKZE contribution (0–1), for IKZE vs IKE."""
    gross = max(0.0, a.gross_monthly)
    if gross <= 0:
        return 0.0
    if a.employment == "b2b" and a.b2b_tax_form == "flat":
        return 0.19
    if a.employment == "b2b" and a.b2b_tax_form == "lump_sum":
        return max(0.0, a.b2b_lump_rate)
    income = _ikze_taxable_income(a, config, gross)
    limit = (
        config.limits.ikze_annual_self_employed
        if a.employment == "b2b"
        else config.limits.ikze_annual
    )
    if income <= 0 or limit <= 0:
        return 0.0
    before = scale_tax(income, **config.scale_kwargs())
    after = scale_tax(max(0.0, income - limit), **config.scale_kwargs())
    return max(0.0, before - after) / limit


def _prefer_ikze(a: WizardAnswers, config: TaxConfig) -> bool:
    """IKZE before IKE when the relief beats the exit lump-sum tax (reinvested in IKE/OIPE)."""
    return _ikze_deduction_rate(a, config) > IKZE_BREAKEVEN_RATE


def _shelter_order(a: WizardAnswers, active: set[str], config: TaxConfig) -> list[str]:
    """Priority order for filling the annual pool into tax-sheltered accounts.

    Shelters are opened even when the user does not hold them yet — that is the
    point of the suggestion. The strategy decides which shelters are considered
    (OIPE only in the aggressive one unless already held); the IKZE/IKE order
    depends on whether the IKZE deduction beats the 10% exit lump sum. The
    amount above the limits goes to the overflow accounts."""
    strat_key = "balanced" if a.strategy == "manual" else a.strategy
    order = list(STRATEGY_SHELTER_ORDER[strat_key])
    if not _prefer_ikze(a, config) and "ike" in order and "ikze" in order:
        order.remove("ike")
        order.insert(order.index("ikze"), "ike")
    order += [n for n in TAX_SHELTER_ACCOUNTS if n in active and n not in order]
    return order


def suggest_priority(a: WizardAnswers, config: TaxConfig) -> list[str]:
    """Ordered list of accounts the strategy funds — without amounts or shares.

    Used by the wizard to show the priority path on strategy cards, so the card
    does not repeat the proposed split. The list includes shelters even when the
    user does not hold them yet (the suggestion opens them) and the strategy's
    overflow accounts in STRATEGY_OVERFLOW_ORDER."""
    a = _normalize_salary(a)
    strat_key = "balanced" if a.strategy == "manual" else a.strategy
    active = {n for n in ALLOCATABLE_ACCOUNTS if _account_present(a, n, {})}
    order = _shelter_order(a, active, config)
    for name in STRATEGY_OVERFLOW_ORDER[strat_key]:
        if name not in order:
            order.append(name)
    return order


def _target_asset_mix(a: WizardAnswers, config: TaxConfig) -> tuple[float, float, float]:
    """Profile target: (safe, market, high) as percent of the whole pool."""
    profile = config.risk_profiles.get(a.risk_profile) or config.risk_profiles["balanced"]
    high = max(0.0, min(profile.max_crypto * 100.0, 100.0 - profile.min_safe * 100.0))
    market = max(
        0.0,
        min(
            profile.max_market * 100.0,
            100.0 - profile.min_safe * 100.0 - high,
        ),
    )
    safe = max(0.0, 100.0 - high - market)
    return safe, market, high


def _oki_exemption_room(a: WizardAnswers, config: TaxConfig) -> tuple[float, float]:
    """Room left in the OKI exemption: (total limit, savings limit).

    Uses the existing OKI balances from the answers. An approximation: the
    limit applies to the average yearly balance, but for a suggestion the
    current balance is enough and conservative.
    """
    total_limit = max(
        (
            rules.asset_exemption
            for name in ("oki_inw", "oki_osk")
            if (rules := config.get_account_rules(name)) is not None
        ),
        default=0.0,
    )
    savings_rules = config.get_account_rules("oki_osk")
    savings_limit = savings_rules.asset_exemption if savings_rules else 0.0
    existing_total = sum(
        value
        for name, value in a.capital.items()
        if base_account_key(name) in ("oki_inw", "oki_osk")
    )
    existing_savings = sum(
        value for name, value in a.capital.items() if base_account_key(name) == "oki_osk"
    )
    return (
        max(0.0, total_limit - existing_total),
        max(0.0, savings_limit - existing_savings),
    )


def _add_taxable_market(
    amounts: dict[str, float],
    share: float,
    annual_pool: float,
    profile: RiskProfile,
    oki_rooms: dict[str, float] | None = None,
) -> None:
    if share <= 1e-6:
        return
    if annual_pool * share / 100.0 < MIX_MIN_ANNUAL:
        amounts["broker"] = amounts.get("broker", 0.0) + share
        return
    single_cap = max(0.0, profile.max_single_taxable * 100.0)
    oki_room = (oki_rooms or {}).get("total", 0.0)
    oki_cap = min(
        single_cap,
        oki_room / annual_pool * 100.0 if annual_pool > 0 else 0.0,
    )
    # Use OKI's asset-tax exemption first, then the rest in the broker
    # account. The single-account cap limits each taxable account separately;
    # only an explicit custom cap below 100% can push the remainder to cash.
    oki = min(share, oki_cap)
    rest = share - oki
    broker = min(rest, single_cap)
    rest -= broker
    if oki > 1e-6:
        amounts["oki_inw"] = amounts.get("oki_inw", 0.0) + oki
        if oki_rooms is not None:
            oki_rooms["total"] = max(0.0, oki_rooms.get("total", 0.0) - oki / 100.0 * annual_pool)
    if broker > 1e-6:
        amounts["broker"] = amounts.get("broker", 0.0) + broker
    if rest > 1e-6:
        # The profile caps a single taxable account. Whatever does not fit in
        # OKI or broker goes to cash (a visible, safe sink), not above the cap.
        amounts["cash"] = amounts.get("cash", 0.0) + rest


def _add_taxable_safe(
    amounts: dict[str, float],
    share: float,
    annual_pool: float,
    oki_rooms: dict[str, float] | None = None,
) -> None:
    if share <= 1e-6:
        return
    if annual_pool * share / 100.0 < MIX_MIN_ANNUAL:
        amounts["bonds"] = amounts.get("bonds", 0.0) + share
        return
    rooms = oki_rooms or {}
    oki_room = min(rooms.get("total", 0.0), rooms.get("savings", 0.0))
    oki_share = min(
        share * 20.0 / 100.0,
        oki_room / annual_pool * 100.0 if annual_pool > 0 else 0.0,
    )
    safe_rest = share - oki_share
    for name, pct in (("bonds", 50.0), ("deposit", 30.0)):
        part = safe_rest * pct / 80.0
        if part > 1e-6:
            amounts[name] = amounts.get(name, 0.0) + part
    if oki_share > 1e-6:
        amounts["oki_osk"] = amounts.get("oki_osk", 0.0) + oki_share
        if oki_rooms is not None:
            amount = oki_share / 100.0 * annual_pool
            oki_rooms["total"] = max(0.0, oki_rooms.get("total", 0.0) - amount)
            oki_rooms["savings"] = max(0.0, oki_rooms.get("savings", 0.0) - amount)


def _take_market_wrapper(
    amounts: dict[str, float],
    vehicles: dict[str, str],
    caps: dict[str, float],
    config: TaxConfig,
    name: str,
    market_left: float,
) -> float:
    """Put up to ``market_left`` (% of pool) into a free wrapper's market vehicle."""
    if market_left <= 1e-6 or name in vehicles or caps.get(name, 0.0) <= 1e-6:
        return 0.0
    allowed = _allowed_wrapper_vehicles(config, name)
    market_vehicle = "broker" if "broker" in allowed else ("fund" if "fund" in allowed else None)
    if market_vehicle is None:
        return 0.0
    take = min(caps[name], market_left)
    if take <= 1e-6:
        return 0.0
    amounts[name] = amounts.get(name, 0.0) + take
    vehicles[name] = market_vehicle
    return take


def suggest_allocation_plan(
    a: WizardAnswers, config: TaxConfig, annual_pool: float
) -> tuple[dict[str, float], dict[str, str]]:
    """Split the pool by risk profile and wrapper limits.

    Safe assets fill IKZE first (relief), then IKE if IKZE cannot hold the
    whole safe part. When the IKZE relief beats the exit lump sum, the market
    part fills a free IKZE before IKE and OIPE. The rest of IKE goes to the
    market. So the role of IKE depends on the IKZE limit and pool size, not on
    the profile label. A small pool (< MIX_MIN_ANNUAL) goes to one wrapper to
    avoid many transfers.
    """
    if annual_pool <= 0:
        return {}, {}
    a = _normalize_salary(a)
    profile = config.risk_profiles.get(a.risk_profile) or config.risk_profiles["balanced"]
    safe_target, market_target, high_target = _target_asset_mix(a, config)
    oki_total_room, oki_savings_room = _oki_exemption_room(a, config)
    oki_rooms = {"total": oki_total_room, "savings": oki_savings_room}

    if annual_pool < MIX_MIN_ANNUAL:
        active = {n for n in ALLOCATABLE_ACCOUNTS if _account_present(a, n, {})}
        order = _shelter_order(a, active, config)
        if not order:
            return {}, {}
        preference = (
            ("savings", "fund", "broker")
            if safe_target >= market_target
            else ("broker", "fund", "savings")
        )
        small_amounts: dict[str, float] = {}
        small_vehicles: dict[str, str] = {}
        remaining = annual_pool
        for name in order:
            if remaining <= 1e-6:
                break
            allowed = _allowed_wrapper_vehicles(config, name)
            vehicle = next((v for v in preference if v in allowed), None)
            cap = _shelter_cap(a, config, name)
            if vehicle is None or cap <= 0:
                continue
            take = min(cap, remaining)
            if take <= 1e-6:
                continue
            small_amounts[name] = round(take / annual_pool * 100.0, 2)
            small_vehicles[name] = vehicle
            remaining -= take
        if remaining > 1e-6:
            small_amounts["cash"] = round(remaining / annual_pool * 100.0, 2)
        drift = 100.0 - sum(small_amounts.values())
        if abs(drift) > 1e-6 and small_amounts:
            biggest = max(small_amounts, key=small_amounts.__getitem__)
            small_amounts[biggest] = round(small_amounts[biggest] + drift, 2)
        return small_amounts, small_vehicles

    amounts: dict[str, float] = {}
    vehicles: dict[str, str] = {}
    caps = {name: _shelter_cap(a, config, name) / annual_pool * 100.0 for name in WRAPPER_ACCOUNTS}

    # Specialists: IKZE (relief) and OIPE (if it ever allows safe) for safe assets.
    safe_left = safe_target
    for name in ("ikze", "oipe"):
        if safe_left <= 1e-6:
            break
        if name not in caps or caps[name] <= 1e-6:
            continue
        if "savings" not in _allowed_wrapper_vehicles(config, name):
            continue
        take = min(caps[name], safe_left)
        if take > 1e-6:
            amounts[name] = amounts.get(name, 0.0) + take
            vehicles[name] = "savings"
            safe_left -= take

    # Market specialists: OIPE (fund) before taxable; IKZE is usually safe.
    market_left = market_target

    # When the IKZE relief beats the exit lump sum, IKZE not taken by safe
    # assets gets the market part before IKE and OIPE (as in the small pool).
    if _prefer_ikze(a, config):
        market_left -= _take_market_wrapper(amounts, vehicles, caps, config, "ikze", market_left)

    # IKE is the buffer. First decide whether it gets safe or market — only
    # then fill OIPE, so OIPE is not preferred over IKE just because it was
    # filled earlier.
    if "ike" in caps and caps["ike"] > 1e-6 and "ike" not in vehicles:
        allowed = _allowed_wrapper_vehicles(config, "ike")
        safe_vehicle = "savings" if "savings" in allowed else None
        market_vehicle = (
            "broker" if "broker" in allowed else ("fund" if "fund" in allowed else None)
        )
        choose_market = False
        if safe_vehicle is None:
            choose_market = True
        elif market_vehicle is not None:
            if safe_left <= 1e-6:
                choose_market = True
            elif safe_left < SMALL_SAFE_SHARE and market_left > safe_left:
                choose_market = True
        if choose_market and market_vehicle is not None:
            take = min(caps["ike"], market_left)
            if take > 1e-6:
                amounts["ike"] = amounts.get("ike", 0.0) + take
                vehicles["ike"] = market_vehicle
                market_left -= take
        elif safe_vehicle is not None:
            take = min(caps["ike"], safe_left)
            if take > 1e-6:
                amounts["ike"] = amounts.get("ike", 0.0) + take
                vehicles["ike"] = safe_vehicle
                safe_left -= take

    # OIPE (fund by default) only after IKE. IKZE is usually taken by safe
    # assets; if not, it may take the rest of the market part.
    for name in ("oipe", "ikze"):
        if market_left <= 1e-6:
            break
        market_left -= _take_market_wrapper(amounts, vehicles, caps, config, name, market_left)

    if high_target > 1e-6:
        amounts["crypto"] = amounts.get("crypto", 0.0) + high_target
    if market_left > 1e-6:
        _add_taxable_market(amounts, market_left, annual_pool, profile, oki_rooms)
    if safe_left > 1e-6:
        _add_taxable_safe(amounts, safe_left, annual_pool, oki_rooms)

    total = sum(amounts.values())
    if total <= 0:
        return {}, {}
    out = {name: round(value, 2) for name, value in amounts.items() if value > 1e-6}
    drift = 100.0 - sum(out.values())
    if abs(drift) > 1e-6 and out:
        biggest = max(out, key=out.__getitem__)
        out[biggest] = round(out[biggest] + drift, 2)
    return out, vehicles


def _with_auto_allocation(
    a: WizardAnswers, path: int, target: float | None = None
) -> WizardAnswers:
    """Fill empty ``allocations`` (auto mode) with the suggested split.

    Explicit non-empty ``allocations`` are a manual choice and pass through.
    Weights are computed once per plan against a reference pool (for path 2
    the same reference pool as in ``estimate_pool_monthly``) and stay fixed
    during the savings bisection, so ``_resolve_allocation`` just scales them
    and caps shelters. ``"cash"`` shares from suggestions are left out of
    weights — unassigned remainder flows to cash via ``_resolve_allocation``.
    """
    if a.allocations:
        return a
    an = _normalize_salary(a)
    config = _config_for_answers(an)
    pool = (
        max(12_000.0, target * 12.0)
        if path == 2 and target is not None and target > 0
        else _savings_monthly(an) * 12.0
    )
    weights, vehicles = suggest_allocation_plan(an, config, pool)
    weights = {k: v for k, v in weights.items() if k != "cash"}
    if not weights:
        return an
    merged_vehicles = {
        **vehicles,
        **{k: v for k, v in an.wrapper_vehicles.items() if k in WRAPPER_ACCOUNTS},
    }
    return an.model_copy(
        update={
            "allocations": weights,
            "wrapper_vehicles": merged_vehicles,
            "allocations_auto": True,
        }
    )


def suggest_allocations(
    a: WizardAnswers, config: TaxConfig, annual_pool: float
) -> dict[str, float]:
    """Allocation shares only, without investment vehicles."""
    allocations, _vehicles = suggest_allocation_plan(a, config, annual_pool)
    return allocations


def _investment_used(a: WizardAnswers, name: str) -> bool:
    base = base_account_key(name)
    flag = {
        "broker": "use_broker",
        "deposit": "use_deposit",
        "bonds": "use_bonds",
        "crypto": "use_crypto",
        "oki_inw": "use_oki_inw",
        "oki_osk": "use_oki_osk",
        "real_estate": "use_real_estate",
    }.get(name if name == base else "")
    if flag is not None:
        return bool(getattr(a, flag, False))
    if name in TAX_SHELTER_FLAG:
        return bool(getattr(a, TAX_SHELTER_FLAG[name]))
    return False


def _account_present(a: WizardAnswers, name: str, alloc: dict[str, float]) -> bool:
    """Account should appear in the accum stage: any capital, funded share or use flag."""
    if a.capital.get(name, 0.0) > 0:
        return True
    if alloc.get(name, 0.0) > 0:
        return True
    return _investment_used(a, name)

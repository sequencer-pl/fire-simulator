"""Build simulation stages from wizard answers (``build_stages``)."""

from typing import Any

from app.simulation.config import WRAPPER_ACCOUNTS, TaxConfig, base_account_key
from app.simulation.constants import MONTHS_PER_YEAR
from app.simulation.planner.allocation import (
    TINY_CASH_ANNUAL,
    _account_present,
    _config_for_answers,
    _ikze_taxable_income,
    _normalize_salary,
    _resolve_allocation,
    _retirement_age,
    _roi,
    _savings_monthly,
    _shelter_cap,
    _with_basis,
    _wrapper_vehicle,
)
from app.simulation.planner.models import SAVINGS_ACCOUNTS, WizardAnswers
from app.simulation.salary import b2b_gross_from_net, b2b_social_timeboxed, gross_from_net
from app.simulation.scenarios import crash_at_fire_event
from app.simulation.schemas import (
    MAX_LOGICAL_STAGES,
    AccountConfig,
    SimulationInput,
    StageInput,
    TemporaryObligation,
)
from app.simulation.summary import realization_window

VOLUNTARY_HEALTH_NAME = "Składka zdrowotna (dobrowolna)"


def _base_account(a: WizardAnswers, name: str, starting: float, roi: float) -> dict[str, Any]:
    cfg: dict[str, Any] = {
        "starting_balance": starting,
        "roi": roi,
    }
    if name in a.custom_names and a.custom_names[name].strip():
        cfg["custom_name"] = a.custom_names[name].strip()
    if _with_basis(name):
        cfg["cost_basis_enabled"] = True
        cfg["cost_basis"] = starting
    return cfg


def _b2b_zus_base(a: WizardAnswers, config: TaxConfig) -> float:
    base, _social = b2b_social_timeboxed(
        a.b2b_zus_mode,
        a.b2b_zus_months_left,
        a.b2b_zus_horizon_months,
        config,
        a.b2b_custom_zus_base,
        sickness=a.b2b_sickness,
    )
    return base


def _ikze_regime_for_answers(a: WizardAnswers) -> tuple[str, float]:
    if a.employment == "b2b":
        if a.b2b_tax_form == "flat":
            return "flat_19", 0.19
        if a.b2b_tax_form == "lump_sum":
            return "lump_sum", a.b2b_lump_rate
    return "scale", 0.12


def _build_accum_stage_accounts(
    a: WizardAnswers,
    config: TaxConfig,
    inv_names: list[str],
    alloc: dict[str, float],
    cash_present: bool,
    employed: bool,
    gross: float,
    zus_base_override: float | None = None,
    include_starting: bool = True,
    payroll_contributions: bool = True,
) -> dict[str, AccountConfig]:
    accum_accounts: dict[str, AccountConfig] = {}
    regime, lump_rate = _ikze_regime_for_answers(a)
    for name in inv_names:
        starting = a.capital.get(name, 0.0) if include_starting else 0.0
        contrib = alloc.get(name, 0.0)
        cfg = _base_account(a, name, starting, _roi(a, name, config))
        cfg["annual_contribution"] = contrib
        if name == "ikze":
            cfg["ikze_limit"] = "self_employed" if a.employment == "b2b" else "employee"
            cfg["monthly_base"] = gross
            cfg["ikze_tax_regime"] = regime
            cfg["ikze_lump_sum_rate"] = lump_rate
            if regime == "scale":
                cfg["ikze_income_annual"] = _ikze_taxable_income(a, config, gross)
        accum_accounts[name] = AccountConfig(**cfg)
    if a.use_real_estate or a.capital.get("real_estate", 0.0) > 0:
        re_start = a.capital.get("real_estate", 0.0) if include_starting else 0.0
        re_cfg = _base_account(a, "real_estate", re_start, _roi(a, "real_estate", config))
        re_cfg["rental_income_monthly"] = a.real_estate_rental_monthly
        re_cfg["liquidation_age"] = a.real_estate_liquidation_age
        accum_accounts["real_estate"] = AccountConfig(**re_cfg)
    if cash_present or alloc.get("cash", 0.0) >= TINY_CASH_ANNUAL:
        accum_accounts["cash"] = AccountConfig(
            starting_balance=a.capital.get("cash", 0.0) if include_starting else 0.0,
            annual_contribution=alloc.get("cash", 0.0),
            roi=0.0,
        )
    ppk_active = employed and payroll_contributions and a.use_ppk and a.ppk_contributions
    ppk_present = a.use_ppk or a.capital.get("ppk", 0.0) > 0
    if ppk_present and (ppk_active or (include_starting and a.capital.get("ppk", 0.0) > 0)):
        accum_accounts["ppk"] = AccountConfig(
            starting_balance=a.capital.get("ppk", 0.0) if include_starting else 0.0,
            monthly_base=gross if ppk_active else 0.0,
            employee_pct=a.ppk_employee_pct if ppk_active else 0.0,
            employer_pct=a.ppk_employer_pct if ppk_active else 0.0,
            state_topups=a.ppk_state_topups if ppk_active else False,
            roi=_roi(a, "ppk", config),
        )
    ppe_active = employed and payroll_contributions and a.use_ppe and a.ppe_contributions
    ppe_present = a.use_ppe or a.capital.get("ppe", 0.0) > 0
    if ppe_present and (ppe_active or (include_starting and a.capital.get("ppe", 0.0) > 0)):
        accum_accounts["ppe"] = AccountConfig(
            starting_balance=a.capital.get("ppe", 0.0) if include_starting else 0.0,
            monthly_base=gross if ppe_active else 0.0,
            employer_pct=a.ppe_employer_pct if ppe_active else 0.0,
            annual_contribution=0.0,
            roi=_roi(a, "ppe", config),
        )
    has_zus_capital = a.capital.get("zus", 0.0) > 0 or a.capital.get("zus:ofe", 0.0) > 0
    if a.use_zus and (employed or has_zus_capital):
        if zus_base_override is not None:
            zus_base = zus_base_override
            zus_base_explicit = True
        elif a.employment == "b2b" and employed:
            zus_base = _b2b_zus_base(a, config)
            # B2B always has an explicit base — 0 zł too, under the startup relief.
            zus_base_explicit = True
        else:
            zus_base = gross if employed else 0.0
            zus_base_explicit = False
        accum_accounts["zus"] = AccountConfig(
            starting_balance=a.capital.get("zus", 0.0) if include_starting else 0.0,
            starting_balance_ofe=a.capital.get("zus:ofe", 0.0) if include_starting else 0.0,
            ofe_member=a.ofe_member,
            base_override_enabled=zus_base_explicit,
            monthly_base=zus_base,
            roi=_roi(a, "zus", config),
        )
    return accum_accounts


def _boost_stage_contributions(
    stage: StageInput,
    extra_monthly: float,
    config: TaxConfig,
    gross: float,
    a: WizardAnswers,
) -> StageInput:
    """Add the freed amount to the stage's contributions, proportionally.

    IKE/IKZE/OIPE contributions cannot exceed the annual limit. The excess
    goes proportionally to the other accounts with room left, and only then
    to cash.
    """
    boosted = stage.model_copy(deep=True)
    if extra_monthly <= 0:
        return boosted
    weights: dict[str, float] = {}
    for name, cfg in boosted.accounts.items():
        base = base_account_key(name)
        if base in ("ppk", "ppe", "zus"):
            continue
        monthly = _monthly_contribution(name, cfg, gross, config)
        if monthly > 0:
            weights[name] = monthly

    def add_to_cash(amount: float) -> None:
        cash = boosted.accounts.get("cash")
        if cash is None:
            boosted.accounts["cash"] = AccountConfig(
                annual_contribution=round(amount, 2),
                roi=0.0,
            )
        else:
            cash.annual_contribution = round(cash.annual_contribution + amount, 2)

    remaining = round(extra_monthly * 12.0, 2)
    active = dict(weights)
    caps = {name: _shelter_cap(a, config, name) for name in active}
    while remaining > 0.01 and active:
        total = sum(active.values())
        if total <= 0:
            break
        budget = remaining
        distributed = 0.0
        for name, weight in list(active.items()):
            cfg = boosted.accounts[name]
            cap = caps[name]
            free = cap - cfg.annual_contribution if cap > 0 else float("inf")
            if free <= 0.01:
                active.pop(name)
                continue
            add = min(free, budget * weight / total)
            if add <= 0.01:
                continue
            cfg.annual_contribution = round(cfg.annual_contribution + add, 2)
            distributed += add
            remaining = round(remaining - add, 2)
            if cap > 0 and cap - cfg.annual_contribution <= 0.01:
                active.pop(name)
        if distributed <= 0.01:
            break
    if remaining > 0.01:
        add_to_cash(remaining)
    return boosted


def _split_realization(
    stages: list[StageInput],
    obligations: list[TemporaryObligation],
    config: TaxConfig,
) -> list[StageInput]:
    """Split withdrawal stages at obligation boundaries and qualifying ages.

    Each segment then has a constant set of active obligations and a constant
    tax regime of its accounts (e.g. IKE/OIPE after 60, IKZE after 65), so the
    solver can set a separate gross target per segment and the net budget
    stays constant across a regime change.
    """
    active = [
        obligation
        for obligation in obligations
        if obligation.monthly > 0 and obligation.end_age > obligation.start_age
    ]
    result: list[StageInput] = []
    for stage in stages:
        if stage.stage_type != "withdrawal" or "zus" in stage.accounts:
            result.append(stage)
            continue
        obligation_ages = {
            int(boundary)
            for obligation in active
            for boundary in (obligation.start_age, obligation.end_age)
        }
        qualifying_ages = {
            rules.min_withdrawal_age
            for name in stage.accounts
            if (rules := config.get_account_rules(name)) is not None
            and rules.min_withdrawal_age > 0
        }
        boundaries = {stage.start_age, stage.end_age} | {
            age
            for age in obligation_ages | qualifying_ages
            if stage.start_age < age < stage.end_age
        }
        points = sorted(boundaries)
        if len(points) == 2:
            result.append(stage)
            continue
        # Only an obligation that starts or ends inside the stage tells its
        # segments apart; one covering the whole stage does not rename them.
        partial = [
            obligation
            for obligation in active
            if stage.start_age < obligation.start_age < stage.end_age
            or stage.start_age < obligation.end_age < stage.end_age
        ]
        for start, end in zip(points, points[1:], strict=False):
            segment = stage.model_copy(deep=True)
            segment.start_age = start
            segment.end_age = end
            current = [
                obligation
                for obligation in partial
                if obligation.start_age < end and obligation.end_age > start
            ]
            if current:
                segment.name = f"{stage.name} (z zobowiązaniem)"
            elif any(obligation.end_age <= start for obligation in partial):
                segment.name = f"{stage.name} (po zobowiązaniu)"
            result.append(segment)
    return result


def _validate_logical_stages(stages: list[StageInput]) -> None:
    """Validate the user stage limit and give stages a logical identity.

    The limit applies to stages before the solver expands them; technical
    segments appear later and must not fail pydantic validation.
    """
    if len(stages) > MAX_LOGICAL_STAGES:
        raise ValueError(
            f"Plan może mieć maksymalnie {MAX_LOGICAL_STAGES} etapów. "
            "Usuń część etapów lub połącz je w jeden."
        )
    for index, stage in enumerate(stages):
        if not stage.origin_stage_id:
            stage.origin_stage_id = f"stage-{index}"


def _has_accumulation_after(stages: list[StageInput], end_age: int) -> bool:
    """Is there still an accumulation stage after the obligation ends?

    Only there can the freed amount be redirected into contributions. In
    Barista accumulation ends when part-time work starts; in Coast it lasts
    until full FIRE — the actual stage schedule decides.
    """
    return any(stage.stage_type == "accumulation" and stage.end_age > end_age for stage in stages)


def _apply_obligation_savings(
    stages: list[StageInput],
    obligations: list[TemporaryObligation],
    a: WizardAnswers,
    config: TaxConfig,
    gross: float,
    retirement_age: int,
) -> list[StageInput]:
    """Split accumulation when obligations end and raise contributions.

    Obligations act on the living budget; an extra accumulation stage appears
    only when the user redirects the freed amount and the obligation ends
    before the withdrawal stage.
    """
    result = list(stages)
    relevant = sorted(
        (
            obligation
            for obligation in obligations
            if obligation.redirect_to_savings
            and obligation.monthly > 0
            and a.age_now < obligation.end_age < retirement_age
            and _has_accumulation_after(stages, obligation.end_age)
        ),
        key=lambda obligation: obligation.end_age,
    )
    for obligation in relevant:
        end_age = obligation.end_age
        for index, stage in enumerate(result):
            if stage.stage_type != "accumulation":
                continue
            if stage.start_age == end_age:
                result[index] = _boost_stage_contributions(
                    stage, obligation.monthly, config, gross, a
                )
                break
            if stage.start_age < end_age < stage.end_age:
                first = stage.model_copy(deep=True)
                first.end_age = end_age
                first.name = f"{stage.name} (z zobowiązaniem)"
                second = _boost_stage_contributions(stage, obligation.monthly, config, gross, a)
                second.start_age = end_age
                second.name = f"{stage.name} (po zobowiązaniu: {obligation.name})"
                result[index : index + 1] = [first, second]
                break
            if stage.end_age == end_age:
                for following in range(index + 1, len(result)):
                    if result[following].stage_type == "accumulation":
                        result[following] = _boost_stage_contributions(
                            result[following], obligation.monthly, config, gross, a
                        )
                        break
                break
    return result


def build_stages(a: WizardAnswers) -> SimulationInput:
    a = _normalize_salary(a)
    obligations = list(a.obligations)
    config = _config_for_answers(a)
    gross = max(0.0, a.gross_monthly)
    employed = a.employment in ("employee", "b2b") and gross > 0
    statutory_retirement = _retirement_age(a, config)
    re = a.retire_early_age if a.retire_early_age is not None else statutory_retirement
    re = max(re, a.age_now)
    zus_start = a.zus_start_age if a.zus_start_age is not None else statutory_retirement
    zus_start = max(zus_start, statutory_retirement, re)
    plan_end = max(a.plan_end_age, zus_start + 1)
    annual_pool = _savings_monthly(a) * 12.0
    alloc = _resolve_allocation(a, config, annual_pool)
    cash_present = a.capital.get("cash", 0.0) > 0 or alloc.get("cash", 0.0) >= TINY_CASH_ANNUAL

    stages: list[StageInput] = []

    base_inv = list(SAVINGS_ACCOUNTS + ("ike", "ikze", "oipe", "oki_inw", "oki_osk"))
    extra_instances = [
        k
        for k in list(a.capital.keys()) + list(a.allocations.keys())
        if ":" in k and k != "zus:ofe" and base_account_key(k) in base_inv
    ]
    all_candidates = list(dict.fromkeys(base_inv + extra_instances))
    inv_names = [n for n in all_candidates if _account_present(a, n, alloc)]

    semi_active = (
        a.semi_fire_enabled and a.semi_fire_age is not None and a.age_now < a.semi_fire_age < re
    )
    barista_active = semi_active and a.semi_fire_mode == "barista"
    coast_active = semi_active and a.semi_fire_mode == "coast"
    accum_end = int(a.semi_fire_age) if barista_active and a.semi_fire_age is not None else re
    a = a.model_copy(
        update={"b2b_zus_horizon_months": max(1, (accum_end - a.age_now) * MONTHS_PER_YEAR)}
    )

    has_zus_capital = a.use_zus and (
        a.capital.get("zus", 0.0) > 0 or a.capital.get("zus:ofe", 0.0) > 0
    )
    has_payroll_capital = a.capital.get("ppk", 0.0) > 0 or a.capital.get("ppe", 0.0) > 0
    # --- Stage A: accumulation from today until FIRE (or Barista FIRE start) ---
    if a.age_now < accum_end and (
        employed
        or annual_pool > 0
        or coast_active
        or bool(inv_names)
        or cash_present
        or has_zus_capital
        or has_payroll_capital
    ):
        if coast_active and a.semi_fire_age is not None:
            semi_age = int(a.semi_fire_age)
            # Phase 1: full-time work until semi_age.
            phase1_pool_monthly = _savings_monthly(a)
            phase1_alloc = _resolve_allocation(a, config, phase1_pool_monthly * 12.0)
            acc1 = _build_accum_stage_accounts(
                a,
                config,
                inv_names,
                phase1_alloc,
                cash_present,
                employed,
                gross,
                include_starting=True,
            )
            if acc1:
                stages.append(
                    StageInput(
                        stage_type="accumulation",
                        name="Akumulacja do emerytury",
                        start_age=a.age_now,
                        end_age=semi_age,
                        accounts=acc1,
                    )
                )

            # Phase 2: Coast FIRE / part-time work from semi_age to re.
            coast_pool = max(0.0, a.semi_fire_savings_monthly) * 12.0
            coast_alloc = _resolve_allocation(a, config, coast_pool) if coast_pool > 0 else {}
            coast_gross = (
                gross_from_net(a.semi_fire_net_monthly, config)
                if a.employment == "employee" and a.semi_fire_net_monthly > 0
                else a.semi_fire_net_monthly
            )
            coast_zus = _b2b_zus_base(a, config) if a.employment == "b2b" else coast_gross
            acc2 = _build_accum_stage_accounts(
                a,
                config,
                inv_names,
                coast_alloc,
                cash_present,
                employed and coast_gross > 0,
                coast_gross,
                zus_base_override=coast_zus,
                include_starting=False,
                payroll_contributions=False,
            )
            if acc2:
                stages.append(
                    StageInput(
                        stage_type="accumulation",
                        name="Coast FIRE (część etatu)",
                        start_age=semi_age,
                        end_age=re,
                        accounts=acc2,
                    )
                )
        else:
            accum_accounts = _build_accum_stage_accounts(
                a, config, inv_names, alloc, cash_present, employed, gross, include_starting=True
            )
            if accum_accounts:
                stages.append(
                    StageInput(
                        stage_type="accumulation",
                        name="Akumulacja do emerytury",
                        start_age=a.age_now,
                        end_age=accum_end,
                        accounts=accum_accounts,
                    )
                )

    # --- Stage B: FIRE bridge & supplement realization ---
    bridge_accounts: dict[str, AccountConfig] = {}
    for name in inv_names:
        b_cfg = _base_account(a, name, a.capital.get(name, 0.0), _roi(a, name, config))
        b_cfg.pop("cost_basis_enabled", None)
        b_cfg.pop("cost_basis", None)
        b_cfg["buffer"] = 0.0
        bridge_accounts[name] = AccountConfig(**b_cfg)
    if a.use_real_estate or a.capital.get("real_estate", 0.0) > 0:
        re_b = _base_account(
            a, "real_estate", a.capital.get("real_estate", 0.0), _roi(a, "real_estate", config)
        )
        re_b["rental_income_monthly"] = a.real_estate_rental_monthly
        re_b["liquidation_age"] = a.real_estate_liquidation_age
        re_b["buffer"] = 0.0
        bridge_accounts["real_estate"] = AccountConfig(**re_b)
    if cash_present:
        bridge_accounts["cash"] = AccountConfig(
            starting_balance=a.capital.get("cash", 0.0),
            roi=0.0,
            buffer=0.0,
        )
    if a.use_ppk:
        bridge_accounts["ppk"] = AccountConfig(
            starting_balance=a.capital.get("ppk", 0.0),
            roi=_roi(a, "ppk", config),
            buffer=0.0,
        )
    if a.use_ppe:
        bridge_accounts["ppe"] = AccountConfig(
            starting_balance=a.capital.get("ppe", 0.0),
            roi=_roi(a, "ppe", config),
            buffer=0.0,
        )
    if bridge_accounts:
        if barista_active and a.semi_fire_age is not None:
            semi_age = int(a.semi_fire_age)
            pt_zus = (
                gross_from_net(a.semi_fire_net_monthly, config)
                if a.employment == "employee" and a.semi_fire_net_monthly > 0
                else (
                    _b2b_zus_base(a, config)
                    if a.employment == "b2b" and a.semi_fire_net_monthly > 0
                    else 0.0
                )
            )
            if a.employment == "b2b" and a.semi_fire_net_monthly > 0:
                pt_gross = b2b_gross_from_net(
                    a.semi_fire_net_monthly,
                    config,
                    tax_form=a.b2b_tax_form,
                    lump_rate=a.b2b_lump_rate,
                    zus_mode=a.b2b_zus_mode,
                    custom_zus_base=a.b2b_custom_zus_base,
                )
            elif a.employment == "employee" and a.semi_fire_net_monthly > 0:
                pt_gross = gross_from_net(a.semi_fire_net_monthly, config)
            else:
                pt_gross = a.semi_fire_net_monthly
            stages.append(
                StageInput(
                    stage_type="withdrawal",
                    name="Częściowe FIRE (praca + portfel)",
                    start_age=semi_age,
                    end_age=re,
                    part_time_net_monthly=a.semi_fire_net_monthly,
                    part_time_gross_monthly=pt_gross,
                    part_time_zus_base=pt_zus if a.use_zus else 0.0,
                    accounts={k: v.model_copy(deep=True) for k, v in bridge_accounts.items()},
                )
            )
        if re < zus_start:
            stages.append(
                StageInput(
                    stage_type="withdrawal",
                    name="Brydż do emerytury",
                    start_age=re,
                    end_age=zus_start,
                    accounts={k: v.model_copy(deep=True) for k, v in bridge_accounts.items()},
                )
            )
        if zus_start < plan_end:
            stages.append(
                StageInput(
                    stage_type="withdrawal",
                    name=(
                        "Dopłata do emerytury"
                        if (re < zus_start or barista_active)
                        else "Brydż do emerytury"
                    ),
                    start_age=zus_start,
                    end_age=plan_end,
                    accounts={k: v.model_copy(deep=True) for k, v in bridge_accounts.items()},
                )
            )

    # --- Stage C: ZUS-only realization from pension age ---
    # Pension capital is converted to a lifetime annuity (ŚDTŻ) at retirement;
    # it continues until the end of the simulation (lifetime).
    zus_end = max(plan_end, 100)
    if a.use_zus:
        stages.append(
            StageInput(
                stage_type="withdrawal",
                name="Emerytura ZUS",
                start_age=zus_start,
                end_age=zus_end,
                accounts={
                    "zus": AccountConfig(
                        starting_balance=a.capital.get("zus", 0.0),
                        starting_balance_ofe=a.capital.get("zus:ofe", 0.0),
                        ofe_member=a.ofe_member,
                        roi=0.0,
                        buffer=0.0,
                        pension_indexation=None,
                    )
                },
            )
        )

    _validate_logical_stages(stages)
    health = _voluntary_health_obligation(a, config, re, zus_start if a.use_zus else plan_end)
    if health is not None:
        obligations.append(health)
    redirects_applied = any(
        obligation.redirect_to_savings
        and obligation.monthly > 0
        and a.age_now < obligation.end_age < re
        and _has_accumulation_after(stages, obligation.end_age)
        for obligation in obligations
    )
    stages = _apply_obligation_savings(stages, obligations, a, config, gross, retirement_age=re)
    stages = _split_realization(stages, obligations, config)
    _set_wrapper_vehicles(stages, a, config)
    data = SimulationInput(
        stages=stages,
        obligations=obligations,
        redirects_applied=redirects_applied,
        max_age=plan_end - 1,
        gender=a.gender,
        monthly_gross=gross,
        config=config,
    )
    if a.crash_at_fire:
        data.events = [crash_at_fire_event(data)] if realization_window(data)[1] else []
    return data


def _voluntary_health_obligation(
    a: WizardAnswers, config: TaxConfig, fire_age: int, insured_from: int
) -> TemporaryObligation | None:
    """Voluntary NFZ contribution while nothing else insures the person.

    From full FIRE (Coast/Barista work still insures) until the ZUS pension
    (a pensioner is insured compulsorily) or the end of the plan without ZUS.
    """
    if not a.voluntary_health or config.voluntary_health_monthly <= 0:
        return None
    if fire_age >= insured_from:
        return None
    return TemporaryObligation(
        name=VOLUNTARY_HEALTH_NAME,
        monthly=config.voluntary_health_monthly,
        start_age=fire_age,
        end_age=insured_from,
    )


def _set_wrapper_vehicles(stages: list[StageInput], a: WizardAnswers, config: TaxConfig) -> None:
    """Rodzaj inwestycji IKE/IKZE/OIPE trafia do planu (klasa ryzyka w zdarzeniach)."""
    for stage in stages:
        for name, cfg in stage.accounts.items():
            if base_account_key(name) in WRAPPER_ACCOUNTS:
                vehicle = _wrapper_vehicle(a, base_account_key(name), config)
                cfg.vehicle = vehicle if vehicle in ("broker", "fund", "savings") else None  # type: ignore[assignment]


def _tl(target: float) -> float:
    """Solver/gross-up accuracy band — a draw within this of the target counts
    as "met" (the constant-target gross-up converges to min ≈ target ± tol)."""
    return max(0.3, target * 1e-5)


def _monthly_contribution(
    name: str, cfg: AccountConfig, monthly_gross: float, config: TaxConfig
) -> float:
    """Average monthly inflow for one accumulation account.

    Mirrors the engine: regular accounts contribute their annual amount,
    PPK adds employee + employer percentages plus the annual state top-up,
    PPE adds the employer part (70 % after the ZUS transfer) and any extra
    contribution. ZUS contributions are excluded — they fund the pension,
    not the investable portfolio.
    """
    if name == "zus":
        return 0.0
    if name == "ppk":
        total = cfg.monthly_base * (cfg.employee_pct + cfg.employer_pct)
        if cfg.state_topups:
            threshold = (
                config.ppk.min_wage
                * config.ppk.state_topup_min_wage_multiple
                * config.ppk.state_topup_min_rate
            )
            annual_basic = total * MONTHS_PER_YEAR
            if annual_basic >= threshold:
                total += config.ppk.state_annual / MONTHS_PER_YEAR
        return total
    if name == "ppe":
        total = cfg.monthly_base * cfg.employer_pct
        total += cfg.annual_contribution / MONTHS_PER_YEAR
        return total
    return cfg.annual_contribution / MONTHS_PER_YEAR

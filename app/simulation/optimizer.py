"""Wizard plan optimizer.

A layer over the deterministic simulator: takes the allocation suggested by
the planner and checks a few ZUS start age variants. It does not search the
allocation space — the deterministic limit-filling rule beat such search in
measurements, and every extra candidate is a full simulation.

The result is a suggestion, not a proof of optimality.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

from app.core.fmt import fmt_pct
from app.simulation.config import WRAPPER_ACCOUNTS, RiskProfile, TaxConfig, base_account_key
from app.simulation.planner import (
    PlanProjection,
    WizardAnswers,
    WizardPlanResult,
    build_stages,
    plan,
    resolve_config,
    suggest_allocation_plan,
)
from app.simulation.planner.allocation import _normalize_salary
from app.simulation.planner.solvers import _evaluate_with_result, _solve_payout
from app.simulation.schemas import SimulationResult, YearResult
from app.simulation.zus import _pension_age

Objective = Literal["payout", "total"]

# ZUS ages checked relative to the base one (statutory or user-chosen). The
# grid is coarse on purpose: with uncertain ROI a finer scan does not change
# the decision.
ZUS_AGE_OFFSETS = (0, 3, 5, 7, 10)

BUCKETS = ("safe", "market", "high")


class OptimizerCandidate(BaseModel):
    """One evaluated policy variant."""

    zus_start_age: int
    allocations: dict[str, float] = Field(default_factory=dict)
    vehicles: dict[str, str] = Field(default_factory=dict)
    asset_mix: dict[str, float] = Field(default_factory=dict)
    withdrawal_policy: str = "defer_tier"
    payout_monthly: float = 0.0
    min_monthly: float = 0.0
    mean_monthly: float = 0.0
    total_withdrawn: float = 0.0
    final_wealth_net: float = 0.0
    met: bool = False
    feasible: bool = True
    break_even_age: float | None = None
    is_baseline: bool = False


class WizardOptimizeRequest(BaseModel):
    answers: WizardAnswers
    objective: Objective = "payout"
    bequest_target: float | None = Field(default=None, ge=0.0, le=1e9)


class PlanOptimizerResult(BaseModel):
    objective: Objective = "payout"
    bequest_target: float = 0.0
    risk_profile: str = "balanced"
    asset_mix: dict[str, float] = Field(default_factory=dict)
    binding_limits: list[str] = Field(default_factory=list)
    baseline: OptimizerCandidate
    recommended: OptimizerCandidate | None = None
    best_total: OptimizerCandidate | None = None
    candidates: list[OptimizerCandidate] = Field(default_factory=list)
    evaluated: int = 0
    warnings: list[str] = Field(default_factory=list)


def _first_zus_monthly(years: list[YearResult]) -> float:
    for year in years:
        if year.zus_monthly > 0:
            return float(year.zus_monthly)
    return 0.0


def _profile(a: WizardAnswers, config: TaxConfig) -> RiskProfile:
    return config.risk_profiles.get(a.risk_profile) or config.risk_profiles["balanced"]


def _risk_class(config: TaxConfig, account: str, vehicles: dict[str, str]) -> str:
    base = base_account_key(account)
    if base in WRAPPER_ACCOUNTS:
        vehicle = vehicles.get(base)
        wrapper = config.wrapper_vehicles.get(vehicle or "")
        return wrapper.risk_class if wrapper is not None else "market"
    rules = config.get_account_rules(account)
    return rules.risk_class if rules else "market"


def _bucket_totals(
    weights: dict[str, float], config: TaxConfig, vehicles: dict[str, str]
) -> dict[str, float]:
    totals = {bucket: 0.0 for bucket in BUCKETS}
    for account, weight in weights.items():
        if weight <= 0:
            continue
        risk_class = _risk_class(config, account, vehicles)
        if risk_class in totals:
            totals[risk_class] += weight
    return totals


def _asset_mix(
    weights: dict[str, float], config: TaxConfig, vehicles: dict[str, str]
) -> dict[str, float]:
    return {
        key: round(value, 2) for key, value in _bucket_totals(weights, config, vehicles).items()
    }


def _wrapper_capacity(a: WizardAnswers, config: TaxConfig, pool_annual: float) -> float:
    if pool_annual <= 0:
        return 0.0
    limits = config.limits
    capacity = limits.ike_annual + limits.oipe_annual
    capacity += limits.ikze_annual_self_employed if a.employment == "b2b" else limits.ikze_annual
    return capacity / pool_annual * 100.0


def _wrapper_limit_shares(
    a: WizardAnswers, config: TaxConfig, pool_annual: float
) -> dict[str, float]:
    limits = config.limits
    if pool_annual <= 0:
        return {name: 0.0 for name in WRAPPER_ACCOUNTS}
    return {
        "ike": limits.ike_annual / pool_annual * 100.0,
        "ikze": (limits.ikze_annual_self_employed if a.employment == "b2b" else limits.ikze_annual)
        / pool_annual
        * 100.0,
        "oipe": limits.oipe_annual / pool_annual * 100.0,
    }


def _binding_limits(
    weights: dict[str, float],
    a: WizardAnswers,
    config: TaxConfig,
    pool_annual: float,
    vehicles: dict[str, str],
) -> list[str]:
    profile = _profile(a, config)
    totals = _bucket_totals(weights, config, vehicles)
    labels: list[str] = []
    if profile.max_crypto > 0 and totals["high"] >= profile.max_crypto * 100 - 0.5:
        labels.append(f"krypto ≤ {fmt_pct(profile.max_crypto)}")
    if profile.max_market < 1.0 and totals["market"] >= profile.max_market * 100 - 0.5:
        labels.append(f"rynkowe ≤ {fmt_pct(profile.max_market)}")
    if profile.min_safe > 0 and totals["safe"] <= profile.min_safe * 100 + 0.5:
        labels.append(f"bezpieczne ≥ {fmt_pct(profile.min_safe)}")

    wrapper_cap = _wrapper_capacity(a, config, pool_annual)
    wrapper_weight = sum(
        value for account, value in weights.items() if base_account_key(account) in WRAPPER_ACCOUNTS
    )
    if wrapper_cap > 0 and wrapper_weight >= wrapper_cap - 0.5:
        labels.append("limity IKE/IKZE/OIPE")
    else:
        wrapper_shares = _wrapper_limit_shares(a, config, pool_annual)
        for wrapper in WRAPPER_ACCOUNTS:
            cap = wrapper_shares.get(wrapper, 0.0)
            if cap > 0 and weights.get(wrapper, 0.0) >= cap - 0.5:
                labels.append(f"limit {wrapper.upper()}")
    return labels


def _same_candidate(a: OptimizerCandidate, b: OptimizerCandidate) -> bool:
    if a.zus_start_age != b.zus_start_age:
        return False
    if abs(a.payout_monthly - b.payout_monthly) > 1.0:
        return False
    if (a.vehicles or {}) != (b.vehicles or {}):
        return False
    keys = set(a.allocations) | set(b.allocations)
    return all(
        abs(float(a.allocations.get(key, 0.0)) - float(b.allocations.get(key, 0.0))) < 0.5
        for key in keys
    )


def _candidate_score(
    candidate: OptimizerCandidate, objective: Objective
) -> tuple[bool, float, float, float]:
    if objective == "total":
        return (
            candidate.feasible and candidate.met,
            candidate.total_withdrawn,
            candidate.payout_monthly,
            candidate.final_wealth_net,
        )
    return (
        candidate.feasible and candidate.met,
        candidate.payout_monthly,
        candidate.total_withdrawn,
        candidate.final_wealth_net,
    )


def _candidate_from_projection(
    *,
    age: int,
    alloc: dict[str, float],
    vehicles: dict[str, str] | None = None,
    config: TaxConfig,
    payout: float,
    feasible: bool,
    proj: PlanProjection,
    result: SimulationResult,
    baseline_zus_age: int,
    baseline_zus_net: float,
    is_baseline: bool = False,
) -> OptimizerCandidate:
    zus_net = _first_zus_monthly(result.years)
    break_even: float | None = None
    if age > baseline_zus_age and zus_net > baseline_zus_net > 0:
        foregone = baseline_zus_net * (age - baseline_zus_age) * 12.0
        extra_annual = (zus_net - baseline_zus_net) * 12.0
        if extra_annual > 0:
            break_even = round(age + foregone / extra_annual, 1)
    vehicle_map = dict(vehicles or {})
    return OptimizerCandidate(
        zus_start_age=age,
        allocations={k: round(v, 2) for k, v in alloc.items()},
        vehicles=vehicle_map,
        asset_mix=_asset_mix(alloc, config, vehicle_map),
        withdrawal_policy=proj.withdrawal_policy,
        payout_monthly=round(payout, 2),
        min_monthly=round(proj.min_monthly, 2),
        mean_monthly=round(proj.mean_monthly, 2),
        total_withdrawn=round(proj.total_withdrawn, 2),
        final_wealth_net=round(proj.final_wealth_net, 2),
        met=proj.met,
        feasible=feasible,
        break_even_age=break_even,
        is_baseline=is_baseline,
    )


def _evaluate_weights(
    a: WizardAnswers,
    weights: dict[str, float],
    *,
    vehicles: dict[str, str],
    age: int,
    bequest: float,
    baseline_zus_age: int,
    baseline_zus_net: float,
) -> tuple[OptimizerCandidate | None, SimulationResult | None]:
    candidate_answers = a.model_copy(
        update={
            "zus_start_age": age,
            "allocations": weights,
            "wrapper_vehicles": vehicles,
        },
        deep=True,
    )
    data = build_stages(candidate_answers)
    # 12 iterations are enough: the result differs from the full 24/25 by
    # <0.05%, and comparing ZUS ages does not need grosz precision.
    payout, feasible = _solve_payout(data, bequest, bisection_iter=12, grossup_iter=12)
    if payout <= 0 or not feasible:
        return None, None
    proj, result = _evaluate_with_result(data, payout, bequest, grossup_iter=12)
    return (
        _candidate_from_projection(
            age=age,
            alloc=weights,
            vehicles=vehicles,
            config=resolve_config(a),
            payout=payout,
            feasible=feasible,
            proj=proj,
            result=result,
            baseline_zus_age=baseline_zus_age,
            baseline_zus_net=baseline_zus_net,
        ),
        result,
    )


def _zus_ages(base_start: int, max_start: int, search_budget: int) -> list[int]:
    ages: list[int] = []
    for offset in ZUS_AGE_OFFSETS[: max(1, search_budget)]:
        age = min(base_start + offset, max_start)
        if age not in ages:
            ages.append(age)
    return ages


def optimize_plan(
    a: WizardAnswers,
    *,
    objective: Objective = "payout",
    bequest: float | None = None,
    max_candidates: int = 8,
    search_budget: int = 26,
) -> PlanOptimizerResult:
    """Compare the base ZUS age with a few later variants.

    The allocation comes from ``suggest_allocation_plan`` (the same rule the
    user sees in the wizard) and is not searched. Every age variant is checked
    with the full simulator.
    """
    a = _normalize_salary(a)
    config = resolve_config(a)
    bequest_value = a.bequest_target if bequest is None else max(0.0, bequest)
    a = a.model_copy(update={"bequest_target": bequest_value}, deep=True)

    statutory = _pension_age(config, a.gender)
    warnings: list[str] = []
    if not a.use_zus:
        base_data = build_stages(a)
        base_payout, base_feasible = _solve_payout(base_data, bequest_value)
        base_proj, base_res = _evaluate_with_result(
            base_data, max(base_payout, 0.01), bequest_value
        )
        return PlanOptimizerResult(
            objective=objective,
            bequest_target=round(bequest_value, 2),
            risk_profile=a.risk_profile,
            asset_mix=_asset_mix(a.allocations, config, a.wrapper_vehicles),
            baseline=_candidate_from_projection(
                age=statutory,
                alloc=dict(a.allocations),
                vehicles=a.wrapper_vehicles,
                config=config,
                payout=base_payout,
                feasible=base_feasible,
                proj=base_proj,
                result=base_res,
                baseline_zus_age=statutory,
                baseline_zus_net=0.0,
                is_baseline=True,
            ),
            warnings=["ZUS jest wyłączony — nie ma czego optymalizować."],
        )

    start_age = a.age_now
    re = a.retire_early_age if a.retire_early_age is not None else statutory
    re = max(re, start_age)
    base_start = max(statutory, re)
    horizon = max(a.plan_end_age, base_start + 1)
    max_start = min(horizon - 1, base_start + 10)
    if max_start < base_start:
        max_start = base_start

    pool_annual = max(0.0, a.savings * 12.0)
    if pool_annual <= 0:
        warnings.append("Brak miesięcznej puli wpłat — optymalizator nie ma czego dzielić.")

    weights, vehicles = suggest_allocation_plan(a, config, pool_annual)
    if not weights:
        weights, vehicles = dict(a.allocations), dict(a.wrapper_vehicles)
    if not weights:
        warnings.append("Brak dostępnych kont do podziału wpłat.")

    baseline_candidate, baseline_result = _evaluate_weights(
        a,
        weights,
        vehicles=vehicles,
        age=base_start,
        bequest=bequest_value,
        baseline_zus_age=base_start,
        baseline_zus_net=0.0,
    )
    if baseline_candidate is None:
        proj, result = _evaluate_with_result(build_stages(a), 0.01, bequest_value)
        warnings.append(
            "Nie znaleziono wariantu spełniającego jednocześnie wypłatę i spadek. "
            "Obniż spadek, wydłuż horyzont lub zwiększ oszczędności."
        )
        return PlanOptimizerResult(
            objective=objective,
            bequest_target=round(bequest_value, 2),
            risk_profile=a.risk_profile,
            asset_mix=_asset_mix(weights, config, vehicles),
            baseline=_candidate_from_projection(
                age=base_start,
                alloc=weights,
                vehicles=vehicles,
                config=config,
                payout=0.0,
                feasible=False,
                proj=proj,
                result=result,
                baseline_zus_age=base_start,
                baseline_zus_net=0.0,
                is_baseline=True,
            ),
            recommended=None,
            best_total=None,
            candidates=[],
            evaluated=0,
            warnings=warnings,
        )
    baseline_candidate.is_baseline = True
    base_zus_net = _first_zus_monthly(baseline_result.years) if baseline_result is not None else 0.0

    candidates = [baseline_candidate]
    evaluated = 1
    for age in _zus_ages(base_start, max_start, search_budget):
        if age == base_start:
            continue
        candidate, _ = _evaluate_weights(
            a,
            weights,
            vehicles=vehicles,
            age=age,
            bequest=bequest_value,
            baseline_zus_age=base_start,
            baseline_zus_net=base_zus_net,
        )
        evaluated += 1
        if candidate is not None:
            candidates.append(candidate)

    candidates.sort(key=lambda candidate: _candidate_score(candidate, objective), reverse=True)
    recommended = candidates[0]
    if not recommended.met:
        warnings.append(
            "Rekomendacja nie spełnia pełnego celu (wypłata/spadek) — "
            "sprawdź założenia lub obniż wymagania."
        )

    total_sorted = sorted(
        (candidate for candidate in candidates if candidate.met),
        key=lambda candidate: (candidate.total_withdrawn, candidate.payout_monthly),
        reverse=True,
    )
    best_total = total_sorted[0] if total_sorted else None
    if best_total is not None and _same_candidate(best_total, recommended):
        best_total = None

    selected = candidates[:max_candidates]
    if not any(_same_candidate(candidate, baseline_candidate) for candidate in selected):
        selected.append(baseline_candidate)

    return PlanOptimizerResult(
        objective=objective,
        bequest_target=round(bequest_value, 2),
        risk_profile=a.risk_profile,
        asset_mix=_asset_mix(recommended.allocations, config, recommended.vehicles),
        binding_limits=_binding_limits(
            recommended.allocations, a, config, pool_annual, recommended.vehicles
        ),
        baseline=baseline_candidate,
        recommended=recommended,
        best_total=best_total,
        candidates=selected,
        evaluated=evaluated,
        warnings=warnings,
    )


def plan_optimized(
    path: int,
    a: WizardAnswers,
    target: float | None = None,
    *,
    scenarios: bool = True,
    search_budget: int = 26,
) -> WizardPlanResult:
    """Plan path 1 with the optimizer's recommended ZUS age and mix.

    The user's answers are the baseline; the returned plan uses the recommended
    variant when it is better. The full optimizer comparison is attached as
    ``optimization`` so the result screen can show "Twoje ustawienia" vs
    "Rekomendacja" without silently hiding the alternative.
    """
    if path != 1:
        return plan(path, a, target, scenarios=scenarios)

    optimization = optimize_plan(
        a,
        objective=a.optimization_objective,
        search_budget=search_budget,
    )
    recommended = optimization.recommended
    chosen = a
    if recommended is not None:
        chosen = a.model_copy(
            update={
                "zus_start_age": recommended.zus_start_age,
                "allocations": recommended.allocations,
                "wrapper_vehicles": recommended.vehicles,
            },
            deep=True,
        )
    result = plan(path, chosen, target, scenarios=scenarios)
    recommended = optimization.recommended
    if recommended is not None:
        # The main plan may pick a better withdrawal policy than the optimizer
        # candidate used during the search; keep the comparison card aligned
        # with the plan the user actually sees.
        recommended.payout_monthly = round(result.projection.min_monthly, 2)
        recommended.min_monthly = round(result.projection.min_monthly, 2)
        recommended.mean_monthly = round(result.projection.mean_monthly, 2)
        recommended.total_withdrawn = round(result.projection.total_withdrawn, 2)
        recommended.final_wealth_net = round(result.projection.final_wealth_net, 2)
        recommended.withdrawal_policy = result.projection.withdrawal_policy
    return result.model_copy(update={"optimization": optimization.model_dump(mode="json")})

"""Wizard solvers: budget target, max payout, savings, FIRE age."""

from app.core.base import resolve_base
from app.core.fmt import fmt_money, fmt_number, fmt_pct
from app.simulation.cashflow import DEPLETED_BELOW, spendable_wealth
from app.simulation.engine import simulate
from app.simulation.planner.allocation import (
    _answers_net_monthly,
    _config_for_answers,
    _retirement_age,
)
from app.simulation.planner.models import (
    MIN_TARGET_MONTHLY,
    PlanProjection,
    PlanSolved,
    WizardAnswers,
)
from app.simulation.planner.projection import (
    _project,
    _stage_budget_values,
    _stage_obligations_average,
)
from app.simulation.planner.stages import _tl, build_stages
from app.simulation.schemas import SimulationInput, SimulationResult, StageInput
from app.simulation.summary import realization_window


def _segment_depleted(result: SimulationResult, start_age: int, end_age: int) -> bool:
    """True when spendable balances drop below the floor before ``end_age``.

    A minimum lifestyle below target can come either from too small payouts in a
    surviving plan or from portfolio bankruptcy in earlier years. Only the latter
    calls for lowering the withdrawal target.
    """
    for year in result.years:
        if start_age <= year.age < end_age and spendable_wealth(year.balances) < DEPLETED_BELOW:
            return True
    return False


def _stall_stage_target(state: dict[str, float | int | bool | None], stage: StageInput) -> bool:
    """Stall one segment and restore its best non-depleted gross; True if changed."""
    state["stalled"] = True
    bg = state["best_gross"]
    if isinstance(bg, float) and abs(stage.withdrawal_target_gross_monthly - bg) > 0.01:
        stage.withdrawal_target_gross_monthly = bg
        return True
    return False


def _solve_stage_targets(
    data: SimulationInput,
    target: float,
    max_iter: int = 30,
) -> SimulationResult:
    """Set gross targets of withdrawal stages so the budget after obligations
    is at least ``target``.

    Withdrawal stages are split at obligation boundaries beforehand, so active
    obligations are constant within a segment. Updates ``data.stages`` in place
    (callers that need to preserve ``data`` pass a copy) and always returns a
    result computed on the exact stages stored in ``data``.

    Minimum lifestyle is non-monotonic in gross: past the point where spendable
    balances run out before the segment ends, ``min`` collapses to the ZUS/work
    floor. Depleted segments therefore bisect back between the last non-depleted
    gross and the depleted one, and any stalled segment restores its best
    non-depleted target seen instead of keeping a bankrupt one.
    """
    working = data.model_copy(deep=True)
    stages = [
        stage
        for stage in working.stages
        if stage.stage_type == "withdrawal" and "zus" not in stage.accounts
    ]
    if not stages:
        data.stages = working.stages
        return simulate(data, None)

    tolerance = max(0.5, _tl(target))
    upper_margin = max(1.0, target * 0.002)
    cap = 1e9
    states: list[dict[str, float | int | bool | None]] = []

    for stage in stages:
        active = _stage_obligations_average(working, stage)
        part_time = stage.part_time_gross_monthly
        stage.withdrawal_target_gross_monthly = max(
            1.0,
            target + active,
            part_time + active + min(target, 1_000.0),
        )
        states.append(
            {
                "last_gross": None,
                "last_actual": None,
                "low": None,
                "low_actual": None,
                "high": None,
                "high_actual": None,
                "zero_attempts": 0,
                "no_response": 0,
                "stalled": False,
                "ok_gross": None,
                "bad_gross": None,
                "empty_strikes": 0,
                "best_gross": None,
                "best_score": None,
            }
        )

    result = simulate(working, None)
    restored_after_result = False

    for _ in range(max(1, max_iter)):
        changed = False
        for index, stage in enumerate(stages):
            state = states[index]
            if state["stalled"]:
                continue
            values = _stage_budget_values(working, result, stage)
            if not values:
                continue
            actual = min(values)
            gross = stage.withdrawal_target_gross_monthly
            depleted = _segment_depleted(result, stage.start_age, stage.end_age)

            # Scalar score: non-depleted always beats depleted, then closest to target.
            best_score = (0.0 if depleted else 1e12) - abs(actual - target)
            if state["best_score"] is None or best_score > float(state["best_score"]):
                state["best_score"] = best_score
                state["best_gross"] = gross

            if depleted:
                strikes = int(state["empty_strikes"] or 0) + 1
                state["empty_strikes"] = strikes
                if state["bad_gross"] is None or gross < float(state["bad_gross"]):
                    state["bad_gross"] = gross
                ok = state["ok_gross"]
                if strikes >= 3 or not isinstance(ok, float) or ok >= gross - 0.02:
                    if _stall_stage_target(state, stage):
                        restored_after_result = True
                    continue
                proposed = (ok + gross) / 2.0
                if abs(proposed - gross) <= 0.05:
                    if _stall_stage_target(state, stage):
                        restored_after_result = True
                    continue
                stage.withdrawal_target_gross_monthly = max(1.0, proposed)
                changed = True
                continue

            state["empty_strikes"] = 0
            if state["ok_gross"] is None or gross > float(state["ok_gross"]):
                state["ok_gross"] = gross

            if target - tolerance <= actual <= target + upper_margin:
                state["high"] = gross
                state["high_actual"] = actual
                state["last_gross"] = gross
                state["last_actual"] = actual
                continue

            bad = state["bad_gross"]
            if actual < target - tolerance:
                state["low"] = gross
                state["low_actual"] = actual
                last_gross = state["last_gross"]
                last_actual = state["last_actual"]
                if (
                    isinstance(last_gross, float)
                    and isinstance(last_actual, float)
                    and gross > last_gross + 0.01
                    and actual <= last_actual + 0.01
                ):
                    no_response = int(state["no_response"] or 0) + 1
                    state["no_response"] = no_response
                    if no_response >= 3:
                        if _stall_stage_target(state, stage):
                            restored_after_result = True
                        continue
                else:
                    state["no_response"] = 0
                high = state["high"]
                high_actual = state["high_actual"]
                if (
                    isinstance(high, float)
                    and isinstance(high_actual, float)
                    and high > gross + 0.01
                    and high_actual - actual > 0.05
                ):
                    proposed = gross + (target - actual) * ((high - gross) / (high_actual - actual))
                    span = high - gross
                    proposed = max(gross + span * 0.05, min(high - span * 0.05, proposed))
                elif actual <= 0.01:
                    zero_attempts = int(state["zero_attempts"] or 0) + 1
                    state["zero_attempts"] = zero_attempts
                    if zero_attempts > 10:
                        if _stall_stage_target(state, stage):
                            restored_after_result = True
                        continue
                    proposed = gross * 2.0
                else:
                    if (
                        isinstance(last_gross, float)
                        and isinstance(last_actual, float)
                        and abs(actual - last_actual) > 0.05
                    ):
                        slope = (gross - last_gross) / (actual - last_actual)
                        proposed = (
                            gross + (target - actual) * slope
                            if slope > 0
                            else gross * target / actual
                        )
                    else:
                        proposed = gross * target / actual
                    proposed = max(gross * 1.02, min(gross * 3.0, proposed))
                if isinstance(bad, float) and proposed >= bad and gross < bad:
                    proposed = (gross + bad) / 2.0
            else:
                last_gross = state["last_gross"]
                last_actual = state["last_actual"]
                if (
                    isinstance(last_gross, float)
                    and isinstance(last_actual, float)
                    and gross < last_gross - 0.01
                    and actual <= last_actual + 0.01
                ):
                    if _stall_stage_target(state, stage):
                        restored_after_result = True
                    continue
                state["high"] = gross
                state["high_actual"] = actual
                low = state["low"]
                low_actual = state["low_actual"]
                if (
                    isinstance(low, float)
                    and isinstance(low_actual, float)
                    and gross > low + 0.01
                    and actual - low_actual > 0.05
                ):
                    proposed = low + (target - low_actual) * ((gross - low) / (actual - low_actual))
                    span = gross - low
                    proposed = max(low + span * 0.05, min(gross - span * 0.05, proposed))
                elif gross <= 1.01:
                    if _stall_stage_target(state, stage):
                        restored_after_result = True
                    continue
                else:
                    proposed = gross * target / actual
                    proposed = max(gross * 0.5, min(gross * 0.98, proposed))

            proposed = max(1.0, min(cap, proposed))
            if abs(proposed - gross) <= 0.01:
                if _stall_stage_target(state, stage):
                    restored_after_result = True
                continue
            state["last_gross"] = gross
            state["last_actual"] = actual
            stage.withdrawal_target_gross_monthly = proposed
            changed = True

        if not changed or all(bool(state["stalled"]) for state in states):
            break
        result = simulate(working, None)
        restored_after_result = False

    data.stages = working.stages
    return simulate(data, None) if restored_after_result else result


def _evaluate_with_result(
    data: SimulationInput,
    target: float | None,
    bequest: float = 0.0,
    grossup_iter: int = 25,
) -> tuple[PlanProjection, SimulationResult]:
    if target is None or target <= 0:
        res = simulate(data, target)
    else:
        res = _solve_stage_targets(data, target, grossup_iter)
    return _project(data, res, target, bequest), res


def _evaluate(
    data: SimulationInput,
    target: float | None,
    bequest: float = 0.0,
    grossup_iter: int = 25,
) -> PlanProjection:
    return _evaluate_with_result(data, target, bequest, grossup_iter)[0]


# The payout is shown in whole zloty; a finer bisection only costs extra
# full simulations.
PAYOUT_TOLERANCE = 0.5


def _solve_payout_unconstrained(
    data: SimulationInput, bisection_iter: int = 24, grossup_iter: int = 25
) -> tuple[float, bool]:
    """Highest constant monthly payout without a bequest constraint."""
    start, end = realization_window(data)
    if start >= end:
        return 0.0, True

    lo = 0.0
    hi = max(100.0, data.monthly_gross)
    while _evaluate(data, hi, grossup_iter=grossup_iter).met and hi < 1e9:
        hi *= 2.0
    for _ in range(max(1, bisection_iter)):
        if hi - lo <= PAYOUT_TOLERANCE:
            break
        mid = (lo + hi) / 2.0
        if _evaluate(data, mid, grossup_iter=grossup_iter).met:
            lo = mid
        else:
            hi = mid
    return lo, True


def _solve_payout(
    data: SimulationInput,
    bequest: float = 0.0,
    bisection_iter: int = 24,
    grossup_iter: int = 25,
) -> tuple[float, bool]:
    """Highest constant monthly payout that also leaves ``bequest`` net.

    Without a bequest this is the legacy max-min solver. With a positive
    bequest we first find the unconstrained ceiling, then bisect below it —
    a higher payout always lowers the ending estate, so ``met`` is monotone.
    """
    if bequest <= 0:
        return _solve_payout_unconstrained(data, bisection_iter, grossup_iter)

    hi, _ = _solve_payout_unconstrained(data, bisection_iter, grossup_iter)
    # Target 0.01 (a hair above zero) keeps the engine in constant-target
    # mode; a literal 0 falls back to PMT and would drain the portfolio.
    if hi <= 0 or not _evaluate(data, 0.01, bequest, grossup_iter).met:
        return 0.0, False

    lo = 0.0
    for _ in range(max(1, bisection_iter)):
        if hi - lo <= PAYOUT_TOLERANCE:
            break
        mid = (lo + hi) / 2.0
        if _evaluate(data, mid, bequest, grossup_iter).met:
            lo = mid
        else:
            hi = mid
    return (lo, True) if lo > 0 else (0.0, False)


# The path-3 budget surplus is information, not a plan target: 10 zł precision
# is enough and saves full recomputations.
SURPLUS_TOLERANCE = 10.0


def _solve_affordable_above(
    data: SimulationInput, target: float, bequest: float = 0.0
) -> float | None:
    """Highest constant budget at an already solved FIRE age (path 3).

    FIRE age is whole years, so at the bare target some capital is left at
    the end of the plan. Search upward from the target the plan already
    meets. ``None`` when the surplus is below the tolerance. Works on a copy
    of ``data`` — never mutates the solved plan's stages or their targets.
    """
    work = data.model_copy(deep=True)
    lo = target
    hi = target * 1.25
    while _evaluate(work, hi, bequest).met:
        lo = hi
        hi *= 1.25
        if hi > target * 10:
            break
    while hi - lo > SURPLUS_TOLERANCE:
        mid = (lo + hi) / 2.0
        if _evaluate(work, mid, bequest).met:
            lo = mid
        else:
            hi = mid
    return round(lo, -1) if lo - target >= SURPLUS_TOLERANCE else None


def _append_cash_warning(proj: PlanProjection, data: SimulationInput) -> PlanProjection:
    for etap in data.stages:
        if etap.stage_type == "accumulation" and "cash" in etap.accounts:
            monthly = etap.accounts["cash"].annual_contribution / 12.0
            if monthly >= 1.0:
                proj.warnings.append(
                    f"Z oszczędności {fmt_money(monthly)}/mies. pozostaje w gotówce "
                    f"— inflacja ({fmt_pct(data.config.inflation)}/rok) realnie je zjada. "
                    "Rozważ konto maklerskie, lokatę albo obligacje w kroku "
                    "„Jak zaplanować wpłaty?”."
                )
            break
    return proj


def _append_semi_warning(
    proj: PlanProjection, a: WizardAnswers, data: SimulationInput
) -> PlanProjection:
    """Warn when the chosen Coast/Barista phase does not fit before FIRE."""
    if not a.semi_fire_enabled:
        return proj
    if a.semi_fire_mode == "coast":
        has_part_time = any(
            si.stage_type == "accumulation" and si.name.startswith("Coast FIRE")
            for si in data.stages
        )
    else:
        has_part_time = any(
            si.stage_type == "withdrawal" and si.part_time_net_monthly > 0 for si in data.stages
        )
    if not has_part_time:
        proj.warnings.append(
            "Coast/Barista FIRE nie został uwzględniony: wiek części etatu musi być "
            "wcześniejszy niż wiek pełnego FIRE. Podnieś wiek FIRE albo obniż wiek "
            "przejścia na część etatu."
        )
    return proj


def _append_b2b_warning(proj: PlanProjection, a: WizardAnswers) -> PlanProjection:
    if a.employment != "b2b":
        return proj
    months = a.b2b_zus_months_left
    if a.b2b_zus_mode == "startup_relief":
        proj.warnings.append(
            f"B2B: ulga na start działa przez pierwsze {months} mies. horyzontu, "
            "potem model przechodzi na duży ZUS."
        )
    elif a.b2b_zus_mode == "preferential":
        proj.warnings.append(
            f"B2B: mały/preferencyjny ZUS działa przez pierwsze {months} mies. "
            "horyzontu, potem model przechodzi na duży ZUS."
        )
    return proj


def _append_zus_capital_warning(
    proj: PlanProjection,
    a: WizardAnswers,
    data: SimulationInput,
) -> PlanProjection:
    """Warn when past ZUS capital was omitted and new contributions exist."""
    if not a.zus_capital_omitted:
        return proj
    has_new_contributions = any(
        stage.part_time_zus_base > 0
        or (
            stage.stage_type == "accumulation"
            and "zus" in stage.accounts
            and resolve_base(stage.accounts["zus"].model_dump(), data.monthly_gross) > 0
        )
        for stage in data.stages
    )
    if not has_new_contributions:
        return proj
    warning = (
        "Plan nie uwzględnia kapitału ZUS zgromadzonego do tej pory. "
        "Emerytura jest liczona tylko ze składek od dziś, więc wynik może być zaniżony."
    )
    if warning not in proj.warnings:
        proj.warnings.append(warning)
    return proj


def _append_coast_warning(
    proj: PlanProjection,
    a: WizardAnswers,
    target: float | None,
) -> PlanProjection:
    """Coast does not draw from the portfolio — pay must cover living costs."""
    if not a.semi_fire_enabled or a.semi_fire_mode != "coast":
        return proj
    reference = target if target and target > 0 else proj.min_monthly
    coast_start = int(a.semi_fire_age if a.semi_fire_age is not None else a.age_now)
    coast_end = int(
        a.retire_early_age
        if a.retire_early_age is not None
        else _retirement_age(a, _config_for_answers(a))
    )
    obligations = a.obligations
    first_deficit: tuple[int, float, float, float] | None = None
    for age in range(coast_start, coast_end):
        active = sum(
            obligation.monthly
            for obligation in obligations
            if obligation.start_age <= age < obligation.end_age
        )
        required = reference + active + a.semi_fire_savings_monthly
        if a.semi_fire_net_monthly < required - 1:
            first_deficit = (
                age,
                active,
                required,
                required - a.semi_fire_net_monthly,
            )
            break
    if first_deficit is not None:
        age, active, required, shortfall = first_deficit
        proj.warnings.append(
            "Coast FIRE zakłada, że pensja z części etatu pokrywa życie, "
            "zobowiązania i ewentualne oszczędności. "
            f"W wieku {age} r.ż. wymagany przepływ to ok. {fmt_money(required)}/mies. "
            f"(budżet {fmt_number(reference)} + zobowiązania {fmt_number(active)} "
            f"+ oszczędności {fmt_number(a.semi_fire_savings_monthly)}), a pensja "
            f"z części etatu to {fmt_money(a.semi_fire_net_monthly)}/mies. "
            f"Brakuje ok. {fmt_money(shortfall)}/mies. Plan może być zbyt optymistyczny."
        )
    return proj


def _vary_savings(a: WizardAnswers, amount: float) -> SimulationInput:
    na = a.model_copy(deep=True)
    na.savings = amount
    return build_stages(na)


def _vary_re(a: WizardAnswers, re: int) -> SimulationInput:
    na = a.model_copy(deep=True)
    na.retire_early_age = re
    return build_stages(na)


def _max_concurrent_obligations(a: WizardAnswers, start_age: float, end_age: float) -> float:
    """Highest sum of obligations active at the same time in the withdrawal window."""
    if end_age <= start_age:
        return 0.0
    obligations = a.obligations
    return max(
        (
            sum(
                obligation.monthly
                for obligation in obligations
                if obligation.start_age <= age < obligation.end_age
            )
            for age in range(int(start_age), int(end_age))
        ),
        default=0.0,
    )


def _savings_upper_bound(a: WizardAnswers, target: float) -> float:
    """Numeric cap for the savings bisection — derived from plan geometry,
    not income. Contributions alone (without returns) funding the whole
    realization horizon are enough with non-negative ROI and withdrawal-only
    taxes, so a hit on this cap is never a salary artifact. Balance-proportional
    taxes (OKI) can still make the cap unreachable — ``_solve_savings`` walks
    down from it in that case. The 2x factor absorbs taxes and drag on withdrawal."""
    config = _config_for_answers(a)
    retirement = _retirement_age(a, config)
    re = float(a.retire_early_age if a.retire_early_age is not None else retirement)
    horizon = max(1.0, float(a.plan_end_age) - re)
    window = max(0.1, re - float(a.age_now))
    # The portfolio must fund the budget AND obligations active during withdrawal
    # (including the voluntary health contribution until the ZUS pension).
    effective_target = target + _max_concurrent_obligations(a, re, float(a.plan_end_age))
    if a.voluntary_health:
        effective_target += config.voluntary_health_monthly
    return max(1.0, 2.0 * effective_target * 12.0 * horizon / window)


def _solve_savings(a: WizardAnswers, target: float) -> tuple[float, bool]:
    """Minimum monthly savings whose projected payout meets target (bisection).

    There is no income cap: the answer is a pure number and stays informative
    even when it exceeds the salary (the UI surfaces it as a warning + % of pay).
    """
    tol = _tl(target)

    def meets(amount: float) -> bool:
        projected = _evaluate(_vary_savings(a, amount), target, a.bequest_target)
        return projected.met

    if meets(0.0):
        return 0.0, True

    hi = _savings_upper_bound(a, target)
    if not meets(hi):
        # First check whether the cap is simply too low (e.g. large
        # obligations). Only then go down — very high savings may do worse
        # because of the OKI asset tax.
        original_hi = hi
        expanded = hi
        found_above = False
        for _ in range(4):
            expanded *= 2.0
            if meets(expanded):
                hi = expanded
                found_above = True
                break
        if not found_above:
            lo = original_hi
            for _ in range(24):
                lo /= 2.0
                if lo < tol:
                    return original_hi, False
                if meets(lo):
                    hi = lo
                    break
            else:
                return original_hi, False

    lo = 0.0
    for _ in range(24):
        mid = (lo + hi) / 2.0
        if meets(mid):
            hi = mid
        else:
            lo = mid
    return hi, True


def _solve_re(a: WizardAnswers, target: float) -> tuple[int | None, bool]:
    """Earliest FIRE age whose projected payout meets target (binary search)."""
    low = a.age_now + 1
    if a.semi_fire_enabled and a.semi_fire_age is not None:
        # Partial FIRE ends before full FIRE — do not search an age at which
        # the Barista/Coast stage would be silently dropped.
        low = max(low, int(a.semi_fire_age) + 1)
    high = int(a.plan_end_age) - 1
    if high < low:
        # Barista/Coast falls outside the declared horizon — do not look for a
        # solution that would require a longer plan.
        return None, False
    if not _evaluate(_vary_re(a, high), target, a.bequest_target).met:
        return None, False
    while low < high:
        mid = (low + high) // 2
        if _evaluate(_vary_re(a, mid), target, a.bequest_target).met:
            high = mid
        else:
            low = mid + 1
    return low, True


def _bake_realization_targets(data: SimulationInput, target_net: float | None) -> None:
    """Persist solved gross targets and ending buffers into realization stages.

    Targets are per segment because realization is split at obligation
    boundaries. Replaying ``data`` with ``simulate(data, None)`` then matches
    the wizard projection; buffers remain for PMT/legacy replay.
    """
    if target_net is None or target_net <= 0:
        return
    result = _solve_stage_targets(data, target_net)
    for si in data.stages:
        if si.stage_type == "withdrawal" and "zus" not in si.accounts:
            end_state = next(
                (year for year in result.years if year.age == si.end_age - 1),
                None,
            )
            if end_state is None:
                continue
            for acc_name in si.accounts:
                if acc_name in end_state.ending_balances:
                    si.accounts[acc_name].buffer = round(
                        max(0.0, end_state.ending_balances[acc_name]), 2
                    )


WIZARD_POLICIES = (
    "defer_tier",
    "early_tier",
)


def _policy_score(proj: PlanProjection) -> tuple[bool, float, float]:
    """Meeting the target first, then net value (payouts + net wealth)."""
    return (
        bool(proj.met),
        proj.total_withdrawn + proj.final_wealth_net,
        proj.mean_monthly,
    )


def _best_policy(
    data: SimulationInput, target: float | None, bequest: float = 0.0
) -> tuple[SimulationInput, PlanProjection, SimulationResult]:
    """Compares withdrawal orders: deferred IKZE vs early IKZE return."""
    best: (
        tuple[tuple[bool, float, float], SimulationInput, PlanProjection, SimulationResult] | None
    ) = None
    for policy in WIZARD_POLICIES:
        candidate = data.model_copy(update={"withdrawal_policy": policy}, deep=True)
        proj, result = _evaluate_with_result(candidate, target, bequest)
        proj = _append_cash_warning(proj, candidate)
        score = _policy_score(proj)
        if best is None or score > best[0]:
            best = (score, candidate, proj, result)
    assert best is not None
    return best[1], best[2], best[3]


def _plan_single(
    path: int, a: WizardAnswers, target: float | None = None
) -> tuple[SimulationInput, PlanProjection, PlanSolved, SimulationResult]:
    if path == 1:
        data = build_stages(a)
        payout, feasible = _solve_payout(data, a.bequest_target)
        # 0.01 keeps the engine in constant-target mode for an infeasible
        # bequest; a literal 0 would fall back to PMT and drain the portfolio.
        display_payout = payout if payout > 0 else 0.01
        _bake_realization_targets(data, display_payout)
        data, proj, result = _best_policy(data, display_payout, a.bequest_target)
        if data.withdrawal_policy != "defer_tier":
            payout, feasible = _solve_payout(data, a.bequest_target)
            display_payout = payout if payout > 0 else 0.01
            _bake_realization_targets(data, display_payout)
            proj, result = _evaluate_with_result(data, display_payout, a.bequest_target)
            proj = _append_cash_warning(proj, data)
        note = ""
        if not feasible:
            note = (
                "Nie da się jednocześnie utrzymać budżetu i zostawić "
                f"{fmt_money(a.bequest_target)} na koniec horyzontu. "
                "Obniż spadek, wydłuż horyzont lub zwiększ oszczędności."
            )
        return data, proj, PlanSolved(feasible=feasible, note=note), result

    if target is None or target <= 0:
        raise ValueError("target_monthly jest wymagany dla tej ścieżki.")
    if target < MIN_TARGET_MONTHLY:
        raise ValueError(
            f"Cel budżetu musi wynosić co najmniej {fmt_money(MIN_TARGET_MONTHLY)}/mies."
        )

    if path == 2:
        amount, feasible = _solve_savings(a, target)
        data = _vary_savings(a, amount)
        _bake_realization_targets(data, target)
        data, proj, result = _best_policy(data, target, a.bequest_target)
        net = _answers_net_monthly(a)
        pct = None
        if net is not None and net > 0:
            pct = round(amount / net * 100.0, 1)
            if feasible and amount > 0 and amount > net:
                proj.warnings.append(
                    f"Wymagane oszczędności ({fmt_money(amount)}/mies.) przekraczają "
                    f"Twoją pensję netto ({fmt_money(net)}/mies.) — to "
                    f"{fmt_number(pct)}% pensji netto. Symulacja zakłada wzrost dochodów, "
                    "cięcie kosztów lub dłuższy horyzont."
                )
        note = ""
        if not feasible:
            note = (
                "Cel budżetu nieosiągalny nawet przy bardzo wysokiej skali "
                "oszczędności — rozważ późniejsze FIRE, niższy budżet lub "
                "bardziej agresywną strategię."
            )
        return (
            data,
            proj,
            PlanSolved(
                savings_monthly=round(amount),
                savings_pct=pct,
                feasible=feasible,
                note=note,
            ),
            result,
        )

    re, feasible = _solve_re(a, target)
    if re is None:
        data = build_stages(a)
        _bake_realization_targets(data, target)
        note = (
            "Nie znaleziono wieku FIRE spełniającego cel budżetu — także przy "
            "pracy do pełnego wieku emerytalnego. Rozważ niższy budżet, "
            "większe oszczędności lub agresywniejszą strategię."
        )
        proj, result = _evaluate_with_result(data, target)
        return (
            data,
            _append_cash_warning(proj, data),
            PlanSolved(feasible=False, note=note),
            result,
        )
    data = _vary_re(a, re)
    _bake_realization_targets(data, target)
    data, proj, result = _best_policy(data, target, a.bequest_target)
    return (
        data,
        proj,
        PlanSolved(
            retire_early_age=re,
            feasible=feasible,
            note=(
                "Najwcześniejszy wiek FIRE z gwarancją budżetu "
                f"{fmt_money(target)}/mies. to {re} lat."
                if re <= _retirement_age(a, _config_for_answers(a))
                else (
                    f"Wiek FIRE {re} lat — po ustawowym wieku emerytalnym; "
                    "ZUS startuje z końcem pracy."
                )
            ),
        ),
        result,
    )

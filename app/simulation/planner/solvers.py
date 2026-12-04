"""Solvery Asystenta: cel budżetu, maks. wypłata, oszczędności, wiek FIRE."""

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
from app.simulation.schemas import SimulationInput, SimulationResult
from app.simulation.summary import realization_window


def _solve_stage_targets(
    data: SimulationInput,
    target: float,
    max_iter: int = 30,
) -> SimulationResult:
    """Ustaw cele brutto etapów realizacji tak, by budżet po zobowiązaniach
    był co najmniej równy ``target``.

    Etapy realizacji są wcześniej dzielone na granicach zobowiązań, więc
    wewnątrz segmentu aktywne zobowiązania są stałe. Solver prowadzi osobny
    bracket dla każdego segmentu: nie zakłada, że budżet reaguje liniowo na
    brutto, i nie przerywa przy budżecie zero. To ostatnie jest ważne przy
    Baricie, gdzie portfel zaczyna wypłacać dopiero po przekroczeniu pensji
    z części etatu.
    """
    working = data.model_copy(deep=True)
    stages = [
        stage
        for stage in working.stages
        if stage.stage_type == "realizacja" and "zus" not in stage.accounts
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
        part_time = stage.part_time_gross_monthly or stage.part_time_net_monthly
        # Start powyżej progu pensji z części etatu. Bez tego portfel może
        # wypłacać zero i wyglądać na niewykonalny mimo dużego kapitału.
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
            }
        )

    result = simulate(working, None)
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
            if target - tolerance <= actual <= target + upper_margin:
                state["high"] = gross
                state["high_actual"] = actual
                state["last_gross"] = gross
                state["last_actual"] = actual
                continue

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
                    no_response = state["no_response"]
                    no_response = (
                        no_response + 1 if isinstance(no_response, int) else 1
                    )
                    state["no_response"] = no_response
                    if no_response >= 3:
                        state["stalled"] = True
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
                    proposed = gross + (target - actual) * (
                        (high - gross) / (high_actual - actual)
                    )
                    span = high - gross
                    proposed = max(
                        gross + span * 0.05,
                        min(high - span * 0.05, proposed),
                    )
                elif actual <= 0.01:
                    zero_attempts = state["zero_attempts"]
                    zero_attempts = (
                        zero_attempts + 1 if isinstance(zero_attempts, int) else 1
                    )
                    state["zero_attempts"] = zero_attempts
                    if zero_attempts > 10:
                        state["stalled"] = True
                        continue
                    proposed = gross * 2.0
                else:
                    last_gross = state["last_gross"]
                    last_actual = state["last_actual"]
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
            else:
                last_gross = state["last_gross"]
                last_actual = state["last_actual"]
                if (
                    isinstance(last_gross, float)
                    and isinstance(last_actual, float)
                    and gross < last_gross - 0.01
                    and actual <= last_actual + 0.01
                ):
                    # Niższe brutto nie obniża już budżetu (np. ZUS/praca
                    # pokrywają go niezależnie od portfela). Dalsze kręcenie
                    # w dół nic nie da.
                    state["stalled"] = True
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
                    proposed = low + (target - low_actual) * (
                        (gross - low) / (actual - low_actual)
                    )
                    span = gross - low
                    proposed = max(
                        low + span * 0.05,
                        min(gross - span * 0.05, proposed),
                    )
                elif gross <= 1.01:
                    state["stalled"] = True
                    continue
                else:
                    proposed = gross * target / actual
                    proposed = max(gross * 0.5, min(gross * 0.98, proposed))

            proposed = max(1.0, min(cap, proposed))
            if abs(proposed - gross) <= 0.01:
                state["stalled"] = True
                continue
            state["last_gross"] = gross
            state["last_actual"] = actual
            stage.withdrawal_target_gross_monthly = proposed
            changed = True

        if not changed or all(bool(state["stalled"]) for state in states):
            break
        result = simulate(working, None)

    data.stages = working.stages
    # Każdy zwrócony wynik musi odpowiadać dokładnie targetom w ``data``.
    return simulate(data, None)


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


# Wypłatę pokazujemy w pełnych złotych; dokładniejsza bisekcja to tylko
# dodatkowe pełne symulacje.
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


# Zapas budżetu na ścieżce 3 to informacja, nie cel planu: dokładność
# do 10 zł wystarcza i oszczędza pełne przeliczenia.
SURPLUS_TOLERANCE = 10.0


def _solve_affordable_above(
    data: SimulationInput, target: float, bequest: float = 0.0
) -> float | None:
    """Najwyższy stały budżet przy już wyliczonym wieku FIRE (ścieżka 3).

    Wiek FIRE to pełne lata, więc przy samym celu część kapitału zostaje na
    koniec planu. Szukamy w górę od celu, który plan już spełnia. ``None``,
    gdy zapas jest mniejszy niż tolerancja.
    """
    lo = target
    hi = target * 1.25
    while _evaluate(data, hi, bequest).met:
        lo = hi
        hi *= 1.25
        if hi > target * 10:
            break
    while hi - lo > SURPLUS_TOLERANCE:
        mid = (lo + hi) / 2.0
        if _evaluate(data, mid, bequest).met:
            lo = mid
        else:
            hi = mid
    return round(lo, -1) if lo - target >= SURPLUS_TOLERANCE else None


def _append_cash_warning(proj: PlanProjection, data: SimulationInput) -> PlanProjection:
    for etap in data.stages:
        if etap.stage_type == "akumulacja" and "gotowka" in etap.accounts:
            monthly = etap.accounts["gotowka"].annual_contribution / 12.0
            if monthly >= 1.0:
                infl = data.config.inflation * 100.0
                proj.warnings.append(
                    f"Z oszczędności {round(monthly):,} zł/mies. pozostaje w gotówce "
                    f"— inflacja ({infl:.1f}%/rok) realnie je zjada. Rozważ konto "
                    f"maklerskie, lokatę albo obligacje w kroku „Jak zaplanować wpłaty?”."
                )
            break
    return proj


def _append_semi_warning(
    proj: PlanProjection, a: WizardAnswers, data: SimulationInput
) -> PlanProjection:
    """Ostrzega, gdy wybrane Coast/Barista nie zmieściło się przed FIRE."""
    if not a.semi_fire_enabled:
        return proj
    if a.semi_fire_mode == "coast":
        has_part_time = any(
            si.stage_type == "akumulacja" and si.name.startswith("Coast FIRE")
            for si in data.stages
        )
    else:
        has_part_time = any(
            si.stage_type == "realizacja" and si.part_time_net_monthly > 0
            for si in data.stages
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
    if a.b2b_zus_mode == "ulga":
        if a.b2b_zus_months_left is None:
            proj.warnings.append(
                "B2B: ulga na start trwa 6 miesięcy, a model liczy 0 zł społecznych "
                "przez cały plan. Ustaw liczbę pozostałych miesięcy albo duży ZUS."
            )
        else:
            months = max(0, min(36, a.b2b_zus_months_left))
            proj.warnings.append(
                f"B2B: ulga na start działa przez pierwsze {months} mies. horyzontu, "
                "potem model przechodzi na duży ZUS."
            )
    elif a.b2b_zus_mode == "maly":
        if a.b2b_zus_months_left is None:
            proj.warnings.append(
                "B2B: mały/preferencyjny ZUS trwa 24 miesiące, a model liczy go przez "
                "cały plan. Ustaw liczbę pozostałych miesięcy albo duży ZUS."
            )
        else:
            months = max(0, min(36, a.b2b_zus_months_left))
            proj.warnings.append(
                f"B2B: mały/preferencyjny ZUS działa przez pierwsze {months} mies. "
                "horyzontu, potem model przechodzi na duży ZUS."
            )
    return proj


def _append_coast_warning(
    proj: PlanProjection,
    a: WizardAnswers,
    target: float | None,
) -> PlanProjection:
    """Coast nie wypłaca z portfela — pensja musi pokryć życie."""
    if not a.semi_fire_enabled or a.semi_fire_mode != "coast":
        return proj
    reference = target if target and target > 0 else proj.min_monthly
    coast_start = int(a.semi_fire_age if a.semi_fire_age is not None else a.age_now)
    coast_end = int(
        a.retire_early_age
        if a.retire_early_age is not None
        else _retirement_age(a, _config_for_answers(a))
    )
    obligations = a.effective_obligations()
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
            f"W wieku {age} r.ż. wymagany przepływ to ok. {required:,.0f} zł/mies. "
            f"(budżet {reference:,.0f} + zobowiązania {active:,.0f} "
            f"+ oszczędności {a.semi_fire_savings_monthly:,.0f}), a pensja "
            f"z części etatu to {a.semi_fire_net_monthly:,.0f} zł/mies. "
            f"Brakuje ok. {shortfall:,.0f} zł/mies. Plan może być zbyt optymistyczny."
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


def _max_concurrent_obligations(
    a: WizardAnswers, start_age: float, end_age: float
) -> float:
    """Najwyższa suma zobowiązań aktywnych równolegle w oknie realizacji."""
    if end_age <= start_age:
        return 0.0
    obligations = a.effective_obligations()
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
    # Portfel musi finansować budżet ORAZ zobowiązania aktywne w realizacji.
    effective_target = target + _max_concurrent_obligations(
        a, re, float(a.plan_end_age)
    )
    return max(1.0, 2.0 * effective_target * 12.0 * horizon / window)


def _solve_savings(a: WizardAnswers, target: float) -> tuple[float, bool]:
    """Minimum monthly savings whose projected payout meets target (bisection).

    There is no income cap: the answer is a pure number and stays informative
    even when it exceeds the salary (the UI surfaces it as a warning + % of pay).
    """
    tol = _tl(target)

    def meets(amount: float) -> bool:
        projected = _evaluate(
            _vary_savings(a, amount), target, a.bequest_target
        )
        return projected.met

    if meets(0.0):
        return 0.0, True

    hi = _savings_upper_bound(a, target)
    if not meets(hi):
        # Najpierw sprawdź, czy pułap nie jest po prostu za niski (np. duże
        # zobowiązania). Dopiero potem schodź w dół — bardzo wysokie
        # oszczędności mogą być gorsze przez podatek od aktywów OKI.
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
        # Częściowe FIRE kończy się przed pełnym FIRE — nie szukamy re, przy
        # którym etap Barista/Coast zostałby po cichu pominięty.
        low = max(low, int(a.semi_fire_age) + 1)
    high = int(a.plan_end_age) - 1
    if high < low:
        # Barista/Coast wypada poza zadeklarowanym horyzontem — nie szukamy
        # rozwiązania, które wymagałoby wydłużenia planu.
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
        if si.stage_type == "realizacja" and "zus" not in si.accounts:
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
    """Najpierw spełnienie celu, potem wartość netto (wypłaty + majątek netto)."""
    return (
        bool(proj.met),
        proj.total_withdrawn + proj.final_wealth_net,
        proj.mean_monthly,
    )


def _best_policy(
    data: SimulationInput, target: float | None, bequest: float = 0.0
) -> tuple[SimulationInput, PlanProjection]:
    """Porównuje kolejność wypłat: odroczenie IKZE vs wcześniejszy zwrot.

    Warianty ``_roi``/``_tax`` zostały wycofane z porównania — różnica wynosiła
    poniżej 1,5% i mnożyła pełne symulacje przez scenariusze. Silnik nadal je
    przyjmuje dla zgodności wstecznej zapisanych planów.
    """
    best: tuple[tuple[bool, float, float], SimulationInput, PlanProjection] | None = None
    for policy in WIZARD_POLICIES:
        candidate = data.model_copy(
            update={"withdrawal_policy": policy}, deep=True
        )
        proj = _append_cash_warning(
            _evaluate(candidate, target, bequest), candidate
        )
        score = _policy_score(proj)
        if best is None or score > best[0]:
            best = (score, candidate, proj)
    assert best is not None
    return best[1], best[2]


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
        data, proj = _best_policy(data, display_payout, a.bequest_target)
        if data.withdrawal_policy != "defer_tier":
            payout, feasible = _solve_payout(data, a.bequest_target)
            display_payout = payout if payout > 0 else 0.01
            _bake_realization_targets(data, display_payout)
            proj = _append_cash_warning(
                _evaluate(data, display_payout, a.bequest_target), data
            )
        note = ""
        if not feasible:
            note = (
                "Nie da się jednocześnie utrzymać budżetu i zostawić "
                f"{a.bequest_target:,.0f} zł na koniec horyzontu. "
                "Obniż spadek, wydłuż horyzont lub zwiększ oszczędności."
            )
        _, result = _evaluate_with_result(data, display_payout, a.bequest_target)
        return data, proj, PlanSolved(feasible=feasible, note=note), result

    if target is None or target <= 0:
        raise ValueError("target_monthly jest wymagany dla tej ścieżki.")
    if target < MIN_TARGET_MONTHLY:
        raise ValueError(
            f"Cel budżetu musi wynosić co najmniej {MIN_TARGET_MONTHLY:.0f} zł/mies."
        )

    if path == 2:
        amount, feasible = _solve_savings(a, target)
        data = _vary_savings(a, amount)
        _bake_realization_targets(data, target)
        data, proj = _best_policy(data, target, a.bequest_target)
        net = _answers_net_monthly(a)
        pct = None
        if net is not None and net > 0:
            pct = round(amount / net * 100.0, 1)
            if feasible and amount > 0 and amount > net:
                proj.warnings.append(
                    f"Wymagane oszczędności ({amount:,.0f} zł/mies.) przekraczają "
                    f"Twoją pensję netto ({net:,.0f} zł/mies.) — to "
                    f"{pct:,.0f}% pensji netto. Symulacja zakłada wzrost dochodów, "
                    "cięcie kosztów lub dłuższy horyzont."
                )
        note = ""
        if not feasible:
            note = (
                "Cel budżetu nieosiągalny nawet przy bardzo wysokiej skali "
                "oszczędności — rozważ późniejsze FIRE, niższy budżet lub "
                "bardziej agresywną strategię."
            )
        _, result = _evaluate_with_result(data, target, a.bequest_target)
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
        _, result = _evaluate_with_result(data, target)
        return (
            data,
            _append_cash_warning(_evaluate(data, target), data),
            PlanSolved(feasible=False, note=note),
            result,
        )
    data = _vary_re(a, re)
    _bake_realization_targets(data, target)
    data, proj = _best_policy(data, target, a.bequest_target)
    _, result = _evaluate_with_result(data, target, a.bequest_target)
    return (
        data,
        proj,
        PlanSolved(
            retire_early_age=re,
            feasible=feasible,
            note=(
                f"Najwcześniejszy wiek FIRE z gwarancją budżetu {target:,.0f} zł/mies. to {re} lat."
                if re <= _retirement_age(a, _config_for_answers(a))
                else (
                    f"Wiek FIRE {re} lat — po ustawowym wieku emerytalnym; "
                    "ZUS startuje z końcem pracy."
                )
            ),
        ),
        result,
    )

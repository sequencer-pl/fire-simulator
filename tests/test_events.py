import pytest
from conftest import acc, accumulation_stage, realization_stage

from app.simulation.config import TaxConfig
from app.simulation.engine import simulate
from app.simulation.schemas import CashEvent, MarketEvent, SimulationInput

CFG = TaxConfig(inflation=0.0, prog_indexation=None)


def _run(stages, events=(), max_age=46, config=CFG):
    data = SimulationInput(stages=stages, max_age=max_age, config=config, events=list(events))
    return simulate(data)


def _crash(age, change=-0.3, recovery_years=5):
    return MarketEvent(age=age, change=change, recovery_years=recovery_years)


# --- Zdarzenia rynkowe -----------------------------------------------------


def test_crash_without_withdrawals_returns_to_baseline_path():
    stages = [accumulation_stage({"broker": acc(starting_balance=100_000, roi=0.03)}, 40, 60)]
    base = _run(stages)
    crashed = _run(stages, [_crash(41)])
    # Krach w 41, odrabianie 42..46 → po roku 46 saldo jak bez krachu.
    assert crashed.years[-1].balances["broker"] == pytest.approx(
        base.years[-1].balances["broker"], rel=1e-9
    )
    assert crashed.years[1].balances["broker"] < base.years[1].balances["broker"] * 0.75


def test_permanent_change_stays_lower():
    stages = [accumulation_stage({"broker": acc(starting_balance=100_000, roi=0.0)}, 40, 60)]
    crashed = _run(stages, [_crash(41, recovery_years=0)])
    assert crashed.years[-1].balances["broker"] == pytest.approx(70_000, rel=1e-9)


def test_safe_accounts_are_not_affected():
    stages = [accumulation_stage({"obligacje": acc(starting_balance=100_000, roi=0.01)}, 40, 60)]
    assert _run(stages, [_crash(41)]).years[1].balances["obligacje"] == pytest.approx(
        _run(stages).years[1].balances["obligacje"]
    )


def test_savings_vehicle_in_wrapper_is_not_affected():
    stages = [
        accumulation_stage(
            {"ike": acc(starting_balance=100_000, roi=0.01, vehicle="savings")}, 40, 60
        )
    ]
    assert _run(stages, [_crash(41)]).years[1].balances["ike"] == pytest.approx(
        _run(stages).years[1].balances["ike"]
    )


def test_crypto_falls_harder():
    stages = [accumulation_stage({"krypto": acc(starting_balance=100_000, roi=0.0)}, 40, 60)]
    crashed = _run(stages, [_crash(40)], max_age=40)
    # Spadek 30% × mnożnik 2 → −60%.
    assert crashed.years[0].balances["krypto"] == pytest.approx(40_000, rel=1e-6)


def test_two_events_compound():
    stages = [accumulation_stage({"broker": acc(starting_balance=100_000, roi=0.0)}, 40, 60)]
    result = _run(stages, [_crash(41, recovery_years=0), _crash(43, change=0.5, recovery_years=0)])
    assert result.years[3].balances["broker"] == pytest.approx(105_000, rel=1e-9)


def test_crash_at_start_of_withdrawals_costs_money():
    stages = [
        accumulation_stage({"broker": acc(starting_balance=500_000, roi=0.04)}, 40, 45),
        realization_stage("FIRE", {"broker": acc(roi=0.04, buffer=0)}, 45, 75),
    ]
    base = _run(stages, max_age=74)
    crashed = _run(stages, [_crash(45)], max_age=74)
    # Tryb PMT dostosowuje wypłatę co roku, więc krach obniża ją, a nie przerywa.
    assert crashed.total_withdrawn < base.total_withdrawn


# --- Jednorazowe przepływy -------------------------------------------------


def test_expense_comes_from_cash_first_without_tax():
    stages = [
        accumulation_stage(
            {
                "gotowka": acc(starting_balance=50_000),
                "broker": acc(
                    starting_balance=100_000, cost_basis_enabled=True, cost_basis=50_000, roi=0.0
                ),
            },
            40,
            60,
        )
    ]
    result = _run(stages, [CashEvent(age=41, amount=-30_000)], config=TaxConfig(inflation=0.0))
    year = result.years[1]
    assert year.event_flow == pytest.approx(-30_000)
    assert year.event_tax == pytest.approx(0.0)
    assert year.balances["gotowka"] == pytest.approx(20_000)
    assert year.balances["broker"] == pytest.approx(100_000)


def test_expense_from_broker_pays_belka_on_gain():
    stages = [
        accumulation_stage(
            {
                "broker": acc(
                    starting_balance=100_000, cost_basis_enabled=True, cost_basis=50_000, roi=0.0
                )
            },
            40,
            60,
        )
    ]
    result = _run(stages, [CashEvent(age=41, amount=-30_000)])
    year = result.years[1]
    # Połowa salda to zysk: krańcowy podatek 19% × 50% = 9,5%.
    assert year.event_flow == pytest.approx(-30_000, rel=1e-3)
    assert year.event_tax == pytest.approx(30_000 / 0.905 * 0.095, rel=1e-3)
    assert year.balances["broker"] == pytest.approx(100_000 - 30_000 / 0.905, rel=1e-3)
    assert result.total_tax >= year.event_tax


def test_expense_skips_zus_and_real_estate():
    stages = [
        accumulation_stage(
            {
                "nieruchomosc": acc(starting_balance=500_000, roi=0.0),
                "broker": acc(starting_balance=10_000, roi=0.0),
            },
            40,
            60,
        )
    ]
    result = _run(stages, [CashEvent(age=41, amount=-30_000)])
    year = result.years[1]
    assert year.balances["nieruchomosc"] == pytest.approx(500_000)
    assert year.balances["broker"] == pytest.approx(0.0, abs=1e-6)
    # Portfel pokrył tylko tyle, ile miał.
    assert year.event_flow == pytest.approx(-10_000)


def test_inflow_goes_to_broker_with_cost_basis():
    stages = [accumulation_stage({"broker": acc(starting_balance=0, roi=0.0)}, 40, 60)]
    result = _run(stages, [CashEvent(age=41, amount=200_000)])
    assert result.years[1].event_flow == pytest.approx(200_000)
    assert result.years[1].balances["broker"] == pytest.approx(200_000)
    # Wpływ to koszt nabycia, więc jego wypłata nie płaci Belki.
    assert result.exit_tax == pytest.approx(0.0, abs=1e-6)


def test_events_do_not_change_lifestyle_budget_directly():
    stages = [
        accumulation_stage({"broker": acc(starting_balance=500_000, roi=0.04)}, 40, 45),
        realization_stage("FIRE", {"broker": acc(roi=0.04, buffer=0)}, 45, 75),
    ]
    result = _run(stages, [CashEvent(age=50, amount=-50_000)], max_age=74)
    year = next(y for y in result.years if y.age == 50)
    assert year.event_flow == pytest.approx(-50_000, rel=1e-3)
    assert year.annual_withdrawal > 0


# --- Test krachu w Asystencie ----------------------------------------------

from app.simulation.planner import WizardAnswers, crash_test, plan  # noqa: E402

EARLY_FIRE = dict(
    gender="m",
    plan_end_age=91,
    age_now=35,
    gross_monthly=20_000,
    savings=6_000,
    retire_early_age=45,
    use_broker=True,
    use_ike=True,
    capital={"broker": 400_000},
    allocations={"ike": 25, "broker": 75},
)


@pytest.mark.slow
def test_plan_on_the_edge_depletes_after_crash():
    result = plan(1, WizardAnswers(**EARLY_FIRE), scenarios=False, extend_chart=False)
    test = result.crash_test
    assert test is not None
    assert test.crash_age == 45
    assert not test.holds
    assert test.depletion_age is not None and 45 < test.depletion_age < 91
    # Po wyczerpaniu zostaje sama emerytura — wyraźnie mniej niż plan.
    assert test.budget_after_depletion_monthly < test.target_monthly * 0.7


@pytest.mark.slow
def test_safe_only_portfolio_holds():
    answers = WizardAnswers(
        **{
            **EARLY_FIRE,
            "use_broker": False,
            "use_ike": False,
            "use_obligacje": True,
            "capital": {"obligacje": 400_000},
            "allocations": {"obligacje": 100},
        }
    )
    result = plan(1, answers, scenarios=False, extend_chart=False)
    assert result.crash_test is not None
    assert result.crash_test.holds


@pytest.mark.slow
def test_crash_test_per_scenario():
    result = plan(1, WizardAnswers(**EARLY_FIRE), extend_chart=False)
    assert set(result.scenarios) == {"konserwatywne", "realne", "optymistyczne"}
    assert all(s.crash_test is not None for s in result.scenarios.values())
    assert result.scenarios["realne"].crash_test == result.crash_test


def test_crash_test_without_realization_is_none():
    stages = [accumulation_stage({"broker": acc(starting_balance=1_000)}, 40, 60)]
    assert crash_test(SimulationInput(stages=stages, max_age=59, config=CFG), 1_000) is None


@pytest.mark.slow
def test_crash_at_fire_answers_the_question_again():
    base = plan(1, WizardAnswers(**EARLY_FIRE), scenarios=False, extend_chart=False)
    crashed = plan(
        1, WizardAnswers(**EARLY_FIRE, crash_at_fire=True), scenarios=False, extend_chart=False
    )
    assert crashed.input.events and crashed.input.events[0].age == 45
    assert crashed.crash_test is None
    # Wypłata odporna na krach jest niższa, ale tego samego rzędu (ablacja: −2…−8%).
    assert 0.85 * base.projection.min_monthly < crashed.projection.min_monthly
    assert crashed.projection.min_monthly < base.projection.min_monthly


@pytest.mark.slow
def test_crash_at_fire_delays_fire_age_on_path_3():
    answers = {**EARLY_FIRE, "retire_early_age": None}
    base = plan(3, WizardAnswers(**answers), 6_000, scenarios=False, extend_chart=False)
    crashed = plan(
        3, WizardAnswers(**answers, crash_at_fire=True), 6_000, scenarios=False, extend_chart=False
    )
    assert crashed.solved.retire_early_age >= base.solved.retire_early_age
    assert crashed.input.events[0].age == crashed.solved.retire_early_age

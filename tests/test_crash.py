import pytest
from conftest import acc, accumulation_stage, realization_stage

from app.simulation.config import TaxConfig
from app.simulation.engine import simulate
from app.simulation.schemas import SimulationInput

CFG = TaxConfig(inflation=0.0, prog_indexation=None)


def _run(stages, crash_age=None, max_age=46):
    data = SimulationInput(stages=stages, max_age=max_age, config=CFG, crash_age=crash_age)
    return simulate(data)


def test_crash_without_withdrawals_returns_to_baseline_path():
    stages = [accumulation_stage({"broker": acc(starting_balance=100_000, roi=0.03)}, 40, 60)]
    base = _run(stages)
    crashed = _run(stages, crash_age=41)
    # Krach w 41, odrabianie 42..46 → po roku 46 saldo jak bez krachu.
    assert crashed.years[-1].balances["broker"] == pytest.approx(
        base.years[-1].balances["broker"], rel=1e-9
    )
    assert crashed.years[1].balances["broker"] < base.years[1].balances["broker"] * 0.75


def test_safe_accounts_are_not_affected():
    stages = [accumulation_stage({"obligacje": acc(starting_balance=100_000, roi=0.01)}, 40, 60)]
    assert _run(stages, crash_age=41).years[1].balances["obligacje"] == pytest.approx(
        _run(stages).years[1].balances["obligacje"]
    )


def test_explicit_exposure_overrides_risk_class():
    stages = [
        accumulation_stage(
            {"ike": acc(starting_balance=100_000, roi=0.01, crash_exposure=0.0)}, 40, 60
        )
    ]
    assert _run(stages, crash_age=41).years[1].balances["ike"] == pytest.approx(
        _run(stages).years[1].balances["ike"]
    )


def test_crypto_falls_harder():
    stages = [accumulation_stage({"krypto": acc(starting_balance=100_000, roi=0.0)}, 40, 60)]
    crashed = _run(stages, crash_age=40, max_age=40)
    # depth 30% × mnożnik 2 → −60%.
    assert crashed.years[0].balances["krypto"] == pytest.approx(40_000, rel=1e-6)


def test_crash_at_start_of_withdrawals_costs_money():
    stages = [
        accumulation_stage({"broker": acc(starting_balance=500_000, roi=0.04)}, 40, 45),
        realization_stage("FIRE", {"broker": acc(roi=0.04, buffer=0)}, 45, 75),
    ]
    base = _run(stages, max_age=74)
    crashed = _run(stages, crash_age=45, max_age=74)
    # Tryb PMT dostosowuje wypłatę co roku, więc krach obniża ją, a nie przerywa.
    assert crashed.total_withdrawn < base.total_withdrawn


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

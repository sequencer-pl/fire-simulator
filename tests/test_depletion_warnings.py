"""Tests for portfolio depletion visibility and duplicate obligation warnings."""

from app.simulation.config import default_config
from app.simulation.engine import simulate
from app.simulation.planner.projection import build_projection
from app.simulation.schemas import (
    AccountConfig,
    SimulationInput,
    StageInput,
    TemporaryObligation,
)


def _spendable(balances: dict[str, float]) -> float:
    return sum(
        value for name, value in balances.items() if name not in ("zus", "zus:ofe", "real_estate")
    )


def _depletion_input(target: float) -> SimulationInput:
    cfg = default_config()
    return SimulationInput(
        stages=[
            StageInput(
                stage_type="accumulation",
                name="Akumulacja",
                start_age=40,
                end_age=53,
                accounts={"zus": AccountConfig(starting_balance=400_000, monthly_base=23_000)},
            ),
            StageInput(
                stage_type="withdrawal",
                name="Brydż",
                start_age=53,
                end_age=91,
                accounts={"broker": AccountConfig(roi=0.01)},
                withdrawal_target_gross_monthly=target,
            ),
            StageInput(
                stage_type="withdrawal",
                name="Emerytura ZUS",
                start_age=65,
                end_age=100,
                accounts={"zus": AccountConfig(starting_balance=400_000)},
            ),
        ],
        monthly_gross=23_000,
        max_age=90,
        config=cfg,
    )


def test_depletion_warning_and_projection_fields_report_portfolio_exhaustion():
    data = _depletion_input(12_000)
    data.stages[1].accounts["broker"].starting_balance = 1_600_000
    data.stages[1].withdrawal_target_gross_monthly = 12_000
    result = simulate(data)
    proj = build_projection(data, result)

    expected_depletion = next(
        y.age for y in result.years if 53 <= y.age < 91 and _spendable(y.balances) < 1_000
    )
    assert proj.depletion_age == expected_depletion
    assert proj.budget_after_depletion_monthly is not None
    assert proj.budget_after_depletion_monthly < 7_500
    assert any("Prywatne oszczędności" in w for w in result.warnings)
    # Phases do not average post-depletion ZUS-only years into retirement_topup.
    topup = next((p for p in proj.phase_metrics if p.key == "retirement_topup"), None)
    zus_phase = next(
        (
            p
            for p in proj.phase_metrics
            if p.key == "zus_only" and p.start_age == expected_depletion
        ),
        None,
    )
    assert topup is not None and topup.end_age == expected_depletion
    assert zus_phase is not None and zus_phase.end_age == 100


def test_no_depletion_warning_when_portfolio_lasts_to_horizon_or_zus_only():
    cfg = default_config()
    # PMT down to 0 buffer at end_age: start-of-year balances stay positive through last year.
    pmt_data = SimulationInput(
        stages=[
            StageInput(
                stage_type="withdrawal",
                name="Wypłaty",
                start_age=60,
                end_age=70,
                accounts={"broker": AccountConfig(starting_balance=500_000, roi=0.0, buffer=0.0)},
            )
        ],
        max_age=69,
        config=cfg,
    )
    pmt_result = simulate(pmt_data)
    assert build_projection(pmt_data, pmt_result).depletion_age is None
    assert not any("Prywatne oszczędności" in w for w in pmt_result.warnings)

    zus_only = SimulationInput(
        stages=[
            StageInput(
                stage_type="withdrawal",
                name="ZUS",
                start_age=65,
                end_age=100,
                accounts={"zus": AccountConfig(monthly_pension=4_000)},
            )
        ],
        max_age=90,
        config=cfg,
    )
    zus_result = simulate(zus_only)
    assert build_projection(zus_only, zus_result).depletion_age is None
    assert not any("Prywatne oszczędności" in w for w in zus_result.warnings)


def test_overlapping_same_name_obligations_trigger_warning_only_when_overlapping():
    data = _depletion_input(1_000)
    data.obligations = [
        TemporaryObligation(
            name="Składka zdrowotna (dobrowolna)", monthly=845, start_age=50, end_age=65
        ),
        TemporaryObligation(
            name="Składka zdrowotna (dobrowolna)", monthly=100, start_age=53, end_age=60
        ),
    ]
    result = simulate(data)
    assert any("nakładają się" in w for w in result.warnings)

    data.obligations[1].start_age = 65
    data.obligations[1].end_age = 70
    clean_result = simulate(data)
    assert not any("nakładają się" in w for w in clean_result.warnings)

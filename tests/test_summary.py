"""Wspólne metryki wyników — jedna definicja dla Asystenta i Symulatora."""

import pytest

from app.simulation.cashflow import lifestyle_monthly_net
from app.simulation.engine import simulate
from app.simulation.planner import WizardAnswers, plan
from app.simulation.schemas import TemporaryObligation
from app.simulation.summary import build_summary

BASE = dict(
    gender="m",
    age_now=35,
    employment="employee",
    gross_monthly=12_000,
    capital={"broker": 150_000},
    use_ppk=True,
    savings=3_000,
    strategy="balanced",
    retire_early_age=55,
)


def test_wizard_summary_matches_simulator_for_same_input():
    result = plan(1, WizardAnswers(**BASE), scenarios=False, extend_chart=False)
    assert result.summary is not None

    replay = simulate(result.input)
    summary = build_summary(result.input, replay)

    assert result.summary.total_net_benefit == pytest.approx(
        summary.total_net_benefit, abs=2.0
    )
    assert result.summary.total_withdrawn == pytest.approx(
        summary.total_withdrawn, abs=2.0
    )
    assert result.summary.final_wealth_net == pytest.approx(
        summary.final_wealth_net, abs=2.0
    )
    assert result.summary.peak_wealth == pytest.approx(summary.peak_wealth, abs=2.0)
    assert result.summary.total_tax == pytest.approx(summary.total_tax, abs=2.0)
    assert result.summary.avg_monthly == pytest.approx(
        summary.avg_monthly, abs=0.05
    )
    assert result.summary.roi_multiple == pytest.approx(
        summary.roi_multiple, abs=0.001
    )


def test_summary_derived_metrics_are_consistent():
    result = plan(1, WizardAnswers(**BASE), scenarios=False, extend_chart=False)
    summary = result.summary
    assert summary is not None

    assert summary.total_net_benefit == pytest.approx(
        summary.total_withdrawn + summary.final_wealth_net, abs=0.05
    )
    assert summary.initial_capital == pytest.approx(150_000)
    assert summary.total_user_contributions > 0
    assert summary.avg_monthly is not None and summary.avg_monthly > 0
    assert summary.tax_efficiency is not None
    assert summary.roi_multiple is not None
    invested = summary.initial_capital + summary.total_user_contributions
    assert summary.private_multiple == pytest.approx(
        (summary.total_withdrawn_private + summary.final_wealth_net) / invested, abs=0.001
    )
    assert summary.private_multiple < summary.roi_multiple


def test_summary_separates_income_from_lifestyle_after_obligations():
    result = plan(1, WizardAnswers(**BASE), scenarios=False, extend_chart=False)
    obligation = TemporaryObligation(
        name="Alimenty", monthly=2_000, start_age=55, end_age=70
    )
    input_data = result.input.model_copy(
        update={"obligations": [obligation]}, deep=True
    )
    simulation = simulate(input_data)
    summary = build_summary(input_data, simulation)

    assert summary.avg_income is not None
    assert summary.avg_monthly is not None
    assert summary.avg_obligations is not None
    assert summary.avg_obligations > 0
    assert summary.avg_income > summary.avg_monthly

    year = next(year for year in simulation.years if year.age == 60)
    assert lifestyle_monthly_net(input_data, year) == pytest.approx(
        year.monthly_withdrawal - 2_000, abs=0.02
    )
    assert year.obligations_monthly == pytest.approx(2_000, abs=0.02)
    assert year.lifestyle_monthly == pytest.approx(
        lifestyle_monthly_net(input_data, year), abs=0.02
    )


def test_summary_reports_no_payout_metrics_gracefully():
    result = plan(1, WizardAnswers(**{**BASE, "capital": {}}), scenarios=False)
    summary = result.summary
    assert summary is not None
    if summary.total_withdrawn <= 0:
        assert summary.avg_monthly is None
        assert summary.tax_efficiency is None


def test_simulate_exposes_projection_for_shared_result_body(client):
    payload = {
        "stages": [
            {
                "stage_type": "accumulation",
                "name": "Akumulacja",
                "start_age": 40,
                "end_age": 55,
                "accounts": {
                    "broker": {
                        "starting_balance": 200_000,
                        "roi": 0.05,
                        "annual_contribution": 24_000,
                    }
                },
            },
            {
                "stage_type": "withdrawal",
                "name": "Emerytura",
                "start_age": 55,
                "end_age": 90,
                "accounts": {"broker": {"roi": 0.04}},
            },
        ],
        "max_age": 90,
    }
    response = client.post("/api/simulate", json=payload)
    assert response.status_code == 200
    body = response.json()
    projection = body["projection"]
    assert projection["phase_metrics"]
    assert projection["account_phases"]
    assert projection["chart"]["ages"] == [year["age"] for year in body["years"]]
    assert "broker" in projection["chart"]["balances"]
    assert body["summary"]["total_net_benefit"] == pytest.approx(
        body["summary"]["total_withdrawn"] + body["summary"]["final_wealth_net"],
        abs=0.05,
    )


def test_summary_min_includes_zero_payout_years():
    from app.simulation.config import default_config
    from app.simulation.schemas import AccountConfig, SimulationInput, StageInput

    cfg = default_config()
    cfg.inflation = 0.0
    cfg.threshold_indexation = None
    data = SimulationInput(
        stages=[
            StageInput(
                stage_type="withdrawal",
                name="Realizacja",
                start_age=45,
                end_age=50,
                accounts={"cash": AccountConfig(starting_balance=10_000, roi=0.0)},
            )
        ],
        max_age=49,
        config=cfg,
    )
    result = simulate(data, 100_000)
    summary = build_summary(data, result)
    assert summary.min_monthly == 0.0
    assert summary.avg_monthly is not None and summary.avg_monthly > 0


def test_tax_efficiency_includes_health_contribution():
    result = plan(1, WizardAnswers(**BASE), scenarios=False, extend_chart=False)
    summary = result.summary
    expected = (
        summary.total_withdrawn
        / (summary.total_withdrawn + summary.total_tax + summary.total_health)
        * 100
    )
    assert summary.tax_efficiency == pytest.approx(min(100.0, expected), abs=0.01)


def test_barista_lifestyle_min_matches_projection_and_portfolio_is_separate():
    a = WizardAnswers(
        gender="m",
        age_now=40,
        employment="employee",
        gross_monthly=12_000,
        capital={"broker": 500_000},
        savings=3_000,
        use_broker=True,
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=45,
        semi_fire_net_monthly=4_500,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=85,
        allocations={"broker": 100},
    )
    result = plan(1, a, scenarios=False, extend_chart=False)
    summary = result.summary
    assert summary is not None
    assert summary.min_monthly is not None
    assert summary.min_monthly > 0
    # Jedna definicja budżetu: summary i projekcja muszą się zgadzać.
    assert summary.min_monthly == pytest.approx(result.projection.min_monthly, abs=1)
    assert summary.avg_monthly == pytest.approx(result.projection.mean_monthly, abs=1)
    # Barista ma pensję 4 500 zł netto; portfel może podnieść budżet powyżej
    # tej kwoty, ale nie może go obniżyć poniżej pensji z części etatu.
    assert result.projection.min_monthly >= 4_500 - 1
    # Wariant portfelowy jest osobnym polem i nie zawiera części etatu.
    assert summary.min_monthly_portfolio is not None
    assert summary.min_monthly_portfolio < summary.min_monthly


def test_phase_metrics_partial_fire_is_contiguous():
    a = WizardAnswers(
        gender="m",
        age_now=40,
        employment="employee",
        gross_monthly=12_000,
        capital={"broker": 500_000},
        savings=3_000,
        use_broker=True,
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=45,
        semi_fire_net_monthly=4_500,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=85,
        allocations={"broker": 100},
    )
    phases = plan(1, a, scenarios=False, extend_chart=False).projection.phase_metrics
    partial = next(phase for phase in phases if phase.key == "partial_fire")
    assert (partial.start_age, partial.end_age) == (45, 55)
    ordered = sorted(phases, key=lambda phase: phase.start_age)
    for left, right in zip(ordered, ordered[1:], strict=False):
        assert left.end_age == right.start_age


def test_logical_stage_summaries_merge_planner_splits_and_count_own_money():
    from app.simulation.schemas import AccountConfig, SimulationInput, StageInput
    from app.simulation.summary import logical_stage_summaries

    accumulation = dict(stage_type="accumulation", origin_stage_id="a")
    data = SimulationInput(
        monthly_gross=10_000,
        stages=[
            StageInput(
                **accumulation,
                name="Akumulacja (z zobowiązaniem)",
                start_age=40,
                end_age=45,
                accounts={"broker": AccountConfig(annual_contribution=12_000)},
            ),
            StageInput(
                **accumulation,
                name="Akumulacja (po zobowiązaniu: Kredyt)",
                start_age=45,
                end_age=50,
                accounts={
                    "broker": AccountConfig(annual_contribution=12_000),
                    "cash": AccountConfig(annual_contribution=12_000),
                },
            ),
        ],
    )
    rows = logical_stage_summaries(data, simulate(data))
    assert len(rows) == 1
    assert rows[0]["name"] == "Akumulacja"
    assert (rows[0]["start_age"], rows[0]["end_age"]) == (40, 50)
    assert rows[0]["accounts"] == ["Broker", "Gotówka"]
    # 1 000 zł/mies. przez 5 lat, potem 2 000 zł/mies. przez 5 lat.
    assert rows[0]["monthly_contribution"] == pytest.approx(1_500)

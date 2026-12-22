"""Wizard projection: stage/phase metrics, account phases, charts."""

import pytest

import app.simulation.planner as P
from app.simulation.config import default_config
from app.simulation.engine import simulate
from app.simulation.planner import (
    suggest_allocations,
)
from app.simulation.planner.projection import _phase_metrics
from app.simulation.planner.solvers import _plan_single
from app.simulation.schemas import (
    AccountConfig,
    SimulationInput,
    StageInput,
    TemporaryObligation,
)
from tests.planner_support import answers, plan


@pytest.mark.slow
def test_stage_metrics_cover_all_stages_and_split_zus():
    r = plan(2, answers(use_zus=True, capital={"broker": 100_000}), 5000)
    metrics = r.projection.stage_metrics
    # One metric per logical stage (segments share origin_stage_id).
    logical = {s.origin_stage_id: s.name for s in r.input.stages}
    assert [m.name for m in metrics] == list(logical.values())

    accum, bridge, supplement, zus = metrics
    assert accum.stage_type == "accumulation"
    assert accum.monthly > 0
    assert bridge.stage_type == "withdrawal"
    assert bridge.monthly > 0
    assert supplement.start_age == zus.start_age == 65
    assert supplement.monthly > 0
    assert zus.monthly > 0
    # The overlapping rows are components of the same payout, not two totals.
    assert supplement.monthly + zus.monthly > zus.monthly


@pytest.mark.slow
def test_scenario_stage_metrics_follow_market_assumptions():
    r = plan(1, answers(capital={"broker": 200_000}), scenarios=True)
    real = r.scenario_projections["base"].stage_metrics
    cautious = r.scenario_projections["conservative"].stage_metrics
    assert real and cautious
    assert [m.monthly for m in real] != [m.monthly for m in cautious]


@pytest.mark.slow
def test_phase_metrics_split_retirement_and_zus_beyond_horizon():
    r = plan(
        1,
        answers(
            retire_early_age=55,
            plan_end_age=77,
            capital={"broker": 200_000},
        ),
    )
    phases = r.projection.phase_metrics
    assert [p.key for p in phases] == [
        "accumulation",
        "bridge",
        "retirement_topup",
        "zus_only",
    ]

    accumulation, bridge, retirement, zus = phases
    assert accumulation.cashflow == "contribution"
    assert (accumulation.start_age, accumulation.end_age) == (30, 55)
    assert accumulation.monthly > 0
    assert (bridge.start_age, bridge.end_age) == (55, 65)
    assert bridge.monthly > 0
    assert (retirement.start_age, retirement.end_age) == (65, 77)
    assert retirement.name == "Emerytura + dopłata"
    assert retirement.portfolio_monthly > 0
    assert retirement.zus_monthly > 0
    assert retirement.monthly == pytest.approx(
        retirement.portfolio_monthly + retirement.zus_monthly, abs=0.05
    )
    assert (zus.start_age, zus.end_age) == (77, 100)
    assert zus.name == "Sama emerytura ZUS"
    assert zus.portfolio_monthly == 0
    assert zus.monthly == pytest.approx(zus.zus_monthly)
    assert zus.monthly > 0


@pytest.mark.slow
def test_phase_metrics_keep_all_accumulation_stages_before_bridge():
    r = plan(
        1,
        answers(
            age_now=40,
            retire_early_age=55,
            retirement_age=65,
            plan_end_age=95,
            obligations=[
                TemporaryObligation(
                    name="Kredyt hipoteczny",
                    monthly=3000,
                    start_age=0,
                    end_age=50,
                    redirect_to_savings=True,
                )
            ],
        ),
    )
    phases = r.projection.phase_metrics
    accumulations = [phase for phase in phases if phase.key == "accumulation"]
    bridge = next(phase for phase in phases if phase.key == "bridge")

    assert [(phase.start_age, phase.end_age) for phase in accumulations] == [
        (40, 50),
        (50, 55),
    ]
    assert [phase.name for phase in accumulations] == [
        "Akumulacja do emerytury (z zobowiązaniem)",
        "Akumulacja do emerytury (po zobowiązaniu: Kredyt hipoteczny)",
    ]
    assert all(phase.monthly > 0 for phase in accumulations)
    assert bridge.start_age == 55
    assert bridge.end_age == 65

    simulation = simulate(r.input)
    accumulation_years = [year for year in simulation.years if 50 <= year.age < 55]
    payout_years = [year for year in simulation.years if 55 <= year.age < 65]
    assert accumulation_years
    assert all(year.monthly_withdrawal == 0 for year in accumulation_years)
    assert payout_years
    expected_bridge = round(
        sum(year.monthly_withdrawal for year in payout_years) / len(payout_years), 2
    )
    assert bridge.monthly == pytest.approx(expected_bridge)


@pytest.mark.slow
def test_phase_metrics_skip_bridge_when_re_equals_retirement():
    r = plan(1, answers(retire_early_age=65, plan_end_age=77))
    assert [p.key for p in r.projection.phase_metrics] == [
        "accumulation",
        "retirement_topup",
        "zus_only",
    ]


def test_phase_metrics_without_zus_end_at_plan_horizon():
    r = plan(1, answers(use_zus=False, plan_end_age=77))
    phases = r.projection.phase_metrics
    assert [p.key for p in phases] == [
        "accumulation",
        "bridge",
        "retirement_topup",
    ]
    assert phases[-1].name == "Emerytura z portfela"
    assert phases[-1].end_age == 77
    assert phases[-1].zus_monthly == 0


@pytest.mark.slow
def test_phase_metrics_no_zus_only_when_horizon_reaches_pension_end():
    r = plan(1, answers(plan_end_age=100))
    keys = [p.key for p in r.projection.phase_metrics]
    assert "zus_only" not in keys
    assert keys[-1] == "retirement_topup"
    assert r.projection.phase_metrics[-1].end_age == 100


def test_phase_metrics_merge_empty_portfolio_retirement_into_zus():
    data = SimulationInput(
        stages=[
            StageInput(
                stage_type="accumulation",
                name="Akumulacja",
                start_age=40,
                end_age=50,
                accounts={"broker": AccountConfig(starting_balance=100_000, roi=0.0)},
            ),
            StageInput(
                stage_type="withdrawal",
                name="Brydż",
                start_age=50,
                end_age=65,
                accounts={"broker": AccountConfig(roi=0.0, buffer=0.0)},
                withdrawal_target_gross_monthly=0.0,
            ),
            StageInput(
                stage_type="withdrawal",
                name="Dopłata",
                start_age=65,
                end_age=77,
                accounts={"broker": AccountConfig(roi=0.0, buffer=0.0)},
                withdrawal_target_gross_monthly=0.0,
            ),
            StageInput(
                stage_type="withdrawal",
                name="Emerytura ZUS",
                start_age=65,
                end_age=100,
                accounts={"zus": AccountConfig(starting_balance=400_000)},
            ),
        ],
        max_age=76,
        config=default_config(),
    )
    phases = _phase_metrics(data, simulate(data))
    assert [p.key for p in phases] == ["accumulation", "bridge", "zus_only"]
    assert phases[-1].name == "Emerytura ZUS"
    assert (phases[-1].start_age, phases[-1].end_age) == (65, 100)
    assert phases[-1].portfolio_monthly == 0
    assert phases[-1].monthly == pytest.approx(phases[-1].zus_monthly)


def test_account_phases_split_by_tax_windows_and_amount():
    a = answers(
        capital={},
        savings=1000,
        use_ppk=False,
        use_ike=False,
        use_ikze=True,
        gross_monthly=8000,
        retire_early_age=55,
        retirement_age=65,
        plan_end_age=100,
    )
    a.allocations = suggest_allocations(a, default_config(), 12_000)
    result = plan(1, a)
    phases = result.projection.account_phases

    ikze = [p for p in phases if p.account == "ikze"]
    ike = [p for p in phases if p.account == "ike"]
    safe_target = [p for p in phases if p.account == "bonds"]
    assert not ikze  # wcześniejszy zwrot: podatek jednorazowy, brak wiersza 0 zł
    assert safe_target and safe_target[0].start_age == 55
    # Netto z IKZE najpierw do IKE do limitu, reszta do bezpiecznego taxable.
    # Dokładny koniec fazy zależy od przyjętych ROI i polityki wypłat
    # (defer_tier vs early_tier); liczy się, że pokrywa kilka lat przed
    # przejściem na IKE.
    assert safe_target[0].last_age >= 59
    # IKE pojawia się dopiero po osiągnięciu progu 60 lat; dokładny rok
    # zależy od ROI i kolejności wypłat.
    assert ike and ike[0].start_age >= 60
    # Start of contributions for the Gantt bar.
    assert ike[0].accumulation_start_age == 30

    first = safe_target[0]
    assert first.lump_tax == 0
    assert first.avg_monthly_net > 0
    assert first.starting_balance > 0
    assert first.total_net > 0
    assert result.projection.early_return_total > 0
    assert result.projection.early_return_tax_total > 0
    assert result.projection.early_return_age == 55
    ikze_accum = [
        phase for phase in result.projection.accumulation_phases if phase.account == "ikze"
    ]
    assert ikze_accum
    assert ikze_accum[0].start_age == 30
    assert ikze_accum[0].end_age == 55
    assert any(
        transfer.from_account == "ikze" and transfer.to_account == "bonds" and transfer.age == 55
        for transfer in result.projection.capital_transfers
    )
    assert sum(result.projection.early_return_allocations.values()) == pytest.approx(
        result.projection.early_return_total, abs=0.02
    )

    zus = [p for p in phases if p.account == "zus"]
    assert len(zus) == 1
    assert zus[0].start_age == 65
    assert zus[0].last_age >= 90
    assert zus[0].accumulation_start_age == 30
    assert zus[0].lump_tax == 0
    assert zus[0].total_net > 0
    assert zus[0].total_health > 0
    assert zus[0].total_net == pytest.approx(
        zus[0].total_gross - zus[0].total_tax - zus[0].total_health, abs=0.02
    )


def test_projection_chart_is_net_and_excludes_zus_capital():
    r = plan(1, answers(use_zus=True, capital={"broker": 200_000}))
    chart = r.projection.chart
    simulation = simulate(r.input)

    assert chart.ages == [year.age for year in simulation.years]
    assert "zus" in chart.withdrawals_net
    assert "broker" in chart.withdrawals_net
    assert "broker" in chart.balances
    assert "zus" not in chart.balances
    assert "zus:ofe" not in chart.balances
    assert all(len(values) == len(chart.ages) for values in chart.withdrawals_net.values())
    assert all(len(values) == len(chart.ages) for values in chart.balances.values())

    payout = next(year for year in simulation.years if year.withdrawals.get("broker", 0) > 0)
    index = chart.ages.index(payout.age)
    expected = (
        payout.withdrawals["broker"]
        - max(0.0, payout.taxes.get("broker", 0.0))
        - max(0.0, payout.health.get("broker", 0.0))
    )
    # YearResult ma składniki zaokrąglone do groszy, a wykres liczy netto
    # z surowych wartości — dopuszczamy niewielką różnicę relative.
    assert chart.withdrawals_net["broker"][index] == pytest.approx(expected, rel=1e-3)
    assert any(value > 0 for value in chart.withdrawals_net["zus"])


def test_result_chart_extends_to_100_beyond_horizon():
    a = answers(plan_end_age=85, use_zus=True)
    r = plan(1, a, scenarios=False, extend_chart=True)
    assert r.projection.chart.ages[0] == a.age_now
    assert r.projection.chart.ages[-1] == 100
    zus = r.projection.chart.withdrawals_net.get("zus", [])
    assert zus and zus[-1] > 0
    base = plan(1, a, scenarios=False)
    assert r.projection.final_wealth == base.projection.final_wealth
    assert r.projection.final_wealth_net == base.projection.final_wealth_net


def test_simulator_projection_extends_zus_chart_to_100():
    a = answers(plan_end_age=85, use_zus=True)
    r = plan(1, a, scenarios=False)
    simulation = simulate(r.input)
    projection = P.build_projection(r.input, simulation)

    assert max(year.age for year in simulation.years) == r.input.max_age
    assert projection.chart.ages[-1] == 100
    assert projection.chart.withdrawals_net["zus"][-1] > 0
    assert len(projection.chart.lifestyle_monthly) == len(projection.chart.ages)
    assert len(projection.chart.obligations_monthly) == len(projection.chart.ages)
    assert len(projection.chart.part_time_monthly) == len(projection.chart.ages)
    assert projection.final_wealth == pytest.approx(simulation.final_wealth)


def test_barista_replay_matches_projection():
    a = answers(
        age_now=40,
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
    data, proj, _solved, result = _plan_single(1, a)
    replay = simulate(data)
    assert replay.total_withdrawn == pytest.approx(result.total_withdrawn, abs=5.0)
    assert replay.final_wealth == pytest.approx(result.final_wealth, abs=5.0)
    assert replay.years[-1].age == result.years[-1].age


def test_stage_lines_merge_segments_count_cash_and_hide_unpaid_zus():
    from app.simulation.planner.projection import _stage_lines
    from app.simulation.schemas import AccountConfig, SimulationInput, StageInput

    withdrawal = dict(stage_type="withdrawal", origin_stage_id="r1")
    data = SimulationInput(
        stages=[
            StageInput(
                stage_type="accumulation",
                name="Akumulacja",
                start_age=40,
                end_age=45,
                accounts={
                    "broker": AccountConfig(starting_balance=500_000, annual_contribution=12_000),
                    "cash": AccountConfig(annual_contribution=6_000),
                },
            ),
            StageInput(
                **withdrawal,
                name="Realizacja (z zobowiązaniem)",
                start_age=45,
                end_age=48,
                accounts={"broker": AccountConfig()},
            ),
            StageInput(
                **withdrawal,
                name="Realizacja (po zobowiązaniu: Kredyt)",
                start_age=48,
                end_age=55,
                accounts={"broker": AccountConfig()},
            ),
        ],
    )
    result = simulate(data)
    lines = _stage_lines(data, result, [])
    assert [(line.kind, line.start_age, line.end_age) for line in lines] == [
        ("accumulation", 40, 45),
        ("withdrawal", 45, 55),
    ]
    assert lines[0].accounts == ["broker", "cash"]
    assert lines[0].monthly == pytest.approx(1_500)
    assert lines[1].monthly > 0


@pytest.mark.slow
def test_stage_lines_show_zus_only_when_it_pays():
    a = answers(age_now=40, retire_early_age=50)
    proj = plan(1, a).projection
    kinds = [line.kind for line in proj.stage_lines]
    assert kinds[0] == "accumulation"
    assert kinds[-1] == "zus"
    for line in proj.stage_lines:
        if line.kind == "withdrawal" and line.end_age <= 65:
            assert "zus" not in line.accounts

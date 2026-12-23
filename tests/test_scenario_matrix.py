"""End-to-end scenario matrix: planner promises, replay and API contracts."""

from dataclasses import dataclass

import pytest

from app.simulation.cashflow import lifestyle_monthly_net
from app.simulation.engine import simulate
from app.simulation.planner.allocation import _with_auto_allocation
from app.simulation.planner.models import WizardAnswers
from app.simulation.planner.scenarios import plan
from app.simulation.planner.solvers import SURPLUS_TOLERANCE, _evaluate, _vary_re
from app.simulation.scenarios import MarketScenario, scenario_input
from app.simulation.schemas import SimulationInput, TemporaryObligation
from app.simulation.summary import build_summary, realization_window
from tests.planner_support import answers

_USER = dict(
    gender="m",
    age_now=41,
    employment="employee",
    gross_monthly=23_000,
    salary_mode="gross",
    capital={
        "broker": 150_000,
        "ike": 100_000,
        "ikze": 100_000,
        "oipe": 0,
        "oki_inw": 100_000,
        "ppk": 12_000,
        "zus": 400_000,
        "zus:ofe": 120_000,
    },
    roi_overrides={"broker": 0.025, "oki_inw": 0.01},
    ofe_member=True,
    voluntary_health=True,
    use_ppk=True,
    ppk_contributions=True,
    use_ikze=True,
    use_ike=True,
    use_oipe=True,
    use_oki_inw=True,
    use_broker=True,
    retirement_age=65,
    plan_end_age=91,
    savings=6_200,
    allocations={
        "ikze": 15.193548387096776,
        "ike": 37.983870967741936,
        "oipe": 37.983870967741936,
        "broker": 8.838709677419356,
    },
    wrapper_vehicles={"ike": "broker", "ikze": "broker", "oipe": "fund"},
    strategy="balanced",
    risk_profile="balanced",
)

_DUPLICATE_NFZ = [
    TemporaryObligation(
        name="Składka zdrowotna (dobrowolna)",
        monthly=845,
        start_age=50,
        end_age=65,
    )
]


@dataclass(frozen=True)
class Scenario:
    name: str
    path: int
    answers: WizardAnswers
    target: float | None = None
    feasible: bool = True
    met: bool = True
    retire_early_age: int | None = None
    overlap_warning: bool = False
    no_cash_warning: bool = False
    auto_invests: bool = False
    check_edges: bool = True


SCENARIOS = [
    Scenario(
        name="path1-standard",
        path=1,
        answers=answers(capital={"broker": 100_000}),
        no_cash_warning=True,
        auto_invests=True,
    ),
    Scenario(
        name="path1-b2b",
        path=1,
        answers=answers(
            employment="b2b",
            gross_monthly=15_000,
            use_ppk=False,
            capital={"broker": 250_000},
            savings=2_000,
        ),
    ),
    Scenario(
        name="path1-bequest",
        path=1,
        answers=answers(
            capital={"broker": 600_000},
            savings=2_000,
            bequest_target=150_000,
        ),
    ),
    Scenario(
        name="path2-standard-auto",
        path=2,
        answers=answers(),
        target=6_000,
        no_cash_warning=True,
        auto_invests=True,
    ),
    Scenario(
        name="path2-manual-6000",
        path=2,
        answers=answers(allocations={"broker": 100}),
        target=6_000,
    ),
    Scenario(
        name="path2-oki",
        path=2,
        answers=WizardAnswers(
            gender="m",
            age_now=40,
            employment="employee",
            gross_monthly=12_000,
            plan_end_age=77,
            savings=1000,
            retire_early_age=55,
            retirement_age=65,
            assumptions="base",
            strategy="balanced",
            allocations={"ike": 45.23, "ikze": 18.09, "oki_inw": 36.68},
        ),
        target=4_000,
    ),
    Scenario(
        name="path3-user-clean",
        path=3,
        answers=WizardAnswers(**_USER, obligations=[]),
        target=7_500,
        retire_early_age=52,
        no_cash_warning=True,
    ),
    Scenario(
        name="path3-user-duplicate-nfz",
        path=3,
        answers=WizardAnswers(**_USER, obligations=_DUPLICATE_NFZ),
        target=7_500,
        retire_early_age=53,
        overlap_warning=True,
    ),
    Scenario(
        name="path3-early-fire",
        path=3,
        answers=answers(
            savings=1500,
            allocations={"broker": 100},
            capital={"broker": 1_000_000},
        ),
        target=6_000,
    ),
    Scenario(
        name="path3-auto",
        path=3,
        answers=answers(
            allocations={},
            savings=4_000,
            capital={"broker": 100_000, "zus": 200_000},
        ),
        target=4_000,
        no_cash_warning=True,
        auto_invests=True,
    ),
    Scenario(
        name="path3-barista",
        path=3,
        answers=WizardAnswers(
            gender="m",
            age_now=40,
            employment="employee",
            gross_monthly=8_000,
            capital={"broker": 500_000},
            savings=8_000,
            semi_fire_enabled=True,
            semi_fire_mode="barista",
            semi_fire_age=48,
            semi_fire_net_monthly=3_000,
            retire_early_age=55,
            retirement_age=65,
            plan_end_age=85,
        ),
        target=3_000,
    ),
    Scenario(
        name="path3-no-income",
        path=3,
        answers=WizardAnswers(
            gender="m",
            age_now=30,
            employment="not_working",
            gross_monthly=0,
            capital={"broker": 1_000_000},
            savings=0,
        ),
        target=4_000,
    ),
    Scenario(
        name="path3-infeasible",
        path=3,
        answers=answers(),
        target=1_000_000_000,
        feasible=False,
        met=False,
        check_edges=False,
    ),
]


def _has_overlap(obligations: list[TemporaryObligation]) -> bool:
    active = [o for o in obligations if o.monthly > 0]
    return any(
        first.name.strip()
        and first.name.strip().casefold() == second.name.strip().casefold()
        and max(first.start_age, second.start_age) < min(first.end_age, second.end_age)
        for index, first in enumerate(active)
        for second in active[index + 1 :]
    )


def _check_replay(
    label: str,
    data: SimulationInput,
    projection,
    summary,
    target,
    scenario_key: MarketScenario = "base",
) -> None:
    shifted = scenario_input(data, scenario_key)
    replay = simulate(shifted)
    replay_summary = build_summary(shifted, replay)
    assert replay_summary.min_monthly == pytest.approx(summary.min_monthly, abs=0.05), label
    assert replay_summary.avg_monthly == pytest.approx(summary.avg_monthly, abs=0.05), label
    assert replay_summary.final_wealth == pytest.approx(summary.final_wealth, abs=0.05), label
    assert replay_summary.final_wealth_net == pytest.approx(summary.final_wealth_net, abs=0.05), (
        label
    )
    assert projection.min_monthly == pytest.approx(summary.min_monthly, abs=0.05), label
    assert projection.mean_monthly == pytest.approx(summary.avg_monthly, abs=0.05), label
    assert projection.final_wealth == pytest.approx(summary.final_wealth, abs=0.05), label
    assert projection.final_wealth_net == pytest.approx(summary.final_wealth_net, abs=0.05), label
    if target and projection.met:
        assert replay_summary.min_monthly is not None, label
        assert replay_summary.min_monthly >= target - 0.5, label

    assert any("nakładają się" in w for w in replay.warnings) is _has_overlap(data.obligations)
    depletion = projection.depletion_age
    assert (any("Prywatne oszczędności" in w for w in replay.warnings)) is (depletion is not None)
    if depletion is not None:
        assert projection.budget_after_depletion_monthly is not None
        end = realization_window(shifted)[1]
        values = [
            lifestyle_monthly_net(shifted, year)
            for year in replay.years
            if depletion <= year.age < end
        ]
        if values:
            assert projection.budget_after_depletion_monthly == pytest.approx(min(values), abs=0.05)
    for phase in projection.phase_metrics:
        assert phase.end_age > phase.start_age


def _check_path3_edges(scenario: Scenario, result) -> None:
    if not result.solved.feasible or result.solved.retire_early_age is None:
        return
    answers_eval = _with_auto_allocation(scenario.answers, 3, scenario.target)
    re = result.solved.retire_early_age
    target = scenario.target
    assert target is not None
    assert _evaluate(_vary_re(answers_eval, re), target).met

    low = answers_eval.age_now + 1
    if answers_eval.semi_fire_enabled and answers_eval.semi_fire_age is not None:
        low = max(low, int(answers_eval.semi_fire_age) + 1)
    if re > low:
        assert not _evaluate(_vary_re(answers_eval, re - 1), target).met

    affordable = result.solved.affordable_monthly
    if affordable is not None:
        assert _evaluate(_vary_re(answers_eval, re), max(0.0, affordable - SURPLUS_TOLERANCE)).met
        assert not _evaluate(_vary_re(answers_eval, re), affordable + 2 * SURPLUS_TOLERANCE).met


@pytest.mark.slow
@pytest.mark.parametrize("scenario", SCENARIOS, ids=lambda scenario: scenario.name)
def test_scenario_contract(scenario: Scenario):
    result = plan(
        scenario.path,
        scenario.answers,
        scenario.target,
        scenarios=False,
        extend_chart=False,
    )
    _check_replay(
        scenario.name,
        result.input,
        result.projection,
        result.summary,
        scenario.target,
    )
    assert result.solved.feasible is scenario.feasible
    assert result.projection.met is scenario.met
    if scenario.retire_early_age is not None:
        assert result.solved.retire_early_age == scenario.retire_early_age
    if scenario.target is not None and result.projection.met:
        assert result.summary is not None
        assert result.summary.min_monthly is not None
        assert result.summary.min_monthly >= scenario.target - 0.5
    if scenario.no_cash_warning:
        assert not any(
            warning.startswith("Z oszczędności") for warning in result.projection.warnings
        )
    overlap_warning = any("nakładają się" in warning for warning in result.projection.warnings)
    assert overlap_warning is scenario.overlap_warning
    if scenario.auto_invests:
        acc = next(stage for stage in result.input.stages if stage.stage_type == "accumulation")
        pool = (
            result.solved.savings_monthly
            if scenario.path == 2 and result.solved.savings_monthly is not None
            else scenario.answers.savings
        ) * 12.0
        non_cash = sum(
            cfg.annual_contribution
            for key, cfg in acc.accounts.items()
            if key not in ("cash", "ppk", "ppe", "zus", "zus:ofe", "real_estate")
        )
        assert non_cash == pytest.approx(pool, abs=2.0)
        assert acc.accounts.get("cash") is None or acc.accounts["cash"].annual_contribution < 1.0

    if scenario.path == 1:
        if scenario.answers.bequest_target > 0 and result.projection.met:
            assert result.projection.bequest_met
    elif scenario.path == 2:
        assert result.solved.savings_monthly is not None
        if result.net_monthly and result.solved.savings_pct is not None:
            assert result.solved.savings_pct == pytest.approx(
                result.solved.savings_monthly / result.net_monthly * 100.0, abs=0.1
            )
    elif scenario.path == 3 and scenario.check_edges:
        _check_path3_edges(scenario, result)


_MARKET_NAMES = {"path1-standard", "path2-standard-auto", "path3-user-clean"}
_MARKET_SCENARIOS = [scenario for scenario in SCENARIOS if scenario.name in _MARKET_NAMES]


@pytest.mark.slow
@pytest.mark.parametrize("scenario", _MARKET_SCENARIOS, ids=lambda scenario: scenario.name)
def test_scenario_market_replays(scenario: Scenario):
    result = plan(
        scenario.path,
        scenario.answers,
        scenario.target,
        scenarios=True,
        extend_chart=False,
    )
    assert list(result.scenario_inputs) == ["conservative", "base", "optimistic"]
    keys: tuple[MarketScenario, ...] = ("conservative", "base", "optimistic")
    for key in keys:
        _check_replay(
            f"{scenario.name}/{key}",
            result.scenario_inputs[key],
            result.scenario_projections[key],
            result.scenario_summaries[key],
            scenario.target,
            key,
        )


@pytest.mark.slow
def test_api_plan_roundtrip_replays_projection(client):
    scenario = next(s for s in SCENARIOS if s.name == "path3-user-clean")
    response = client.post(
        "/api/wizard/plan",
        json={
            "path": scenario.path,
            "target_monthly": scenario.target,
            "answers": scenario.answers.model_dump(mode="json"),
        },
    )
    assert response.status_code == 200, response.text
    body = response.json()

    replay = client.post("/api/simulate", json=body["input"])
    assert replay.status_code == 200, replay.text
    replay_body = replay.json()
    assert replay_body["summary"]["min_monthly"] == pytest.approx(
        body["summary"]["min_monthly"], abs=0.05
    )
    assert replay_body["summary"]["avg_monthly"] == pytest.approx(
        body["summary"]["avg_monthly"], abs=0.05
    )
    assert replay_body["summary"]["final_wealth"] == pytest.approx(
        body["summary"]["final_wealth"], abs=0.05
    )
    assert replay_body["projection"]["min_monthly"] == pytest.approx(
        body["projection"]["min_monthly"], abs=0.05
    )
    assert replay_body["projection"]["final_wealth"] == pytest.approx(
        body["projection"]["final_wealth"], abs=0.05
    )

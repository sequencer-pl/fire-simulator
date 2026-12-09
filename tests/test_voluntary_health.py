"""Voluntary NFZ health contribution between full FIRE and the ZUS pension."""

import pytest

from app.simulation.config import default_config
from app.simulation.planner.stages import VOLUNTARY_HEALTH_NAME, build_stages
from tests.planner_support import answers, plan

CONTRIBUTION = default_config().voluntary_health_monthly


def _health(data):
    return [o for o in data.obligations if o.name == VOLUNTARY_HEALTH_NAME]


def test_contribution_runs_from_fire_to_zus_pension():
    data = build_stages(answers(retire_early_age=50, zus_start_age=67))
    (health,) = _health(data)
    assert (health.start_age, health.end_age) == (50, 67)
    assert health.monthly == pytest.approx(CONTRIBUTION)


def test_insured_otherwise_pays_nothing():
    data = build_stages(answers(retire_early_age=50, voluntary_health=False))
    assert _health(data) == []


def test_barista_work_insures_until_full_fire():
    a = answers(
        retire_early_age=55,
        semi_fire_enabled=True,
        semi_fire_mode="barista",
        semi_fire_age=48,
        semi_fire_net_monthly=3_000,
    )
    (health,) = _health(build_stages(a))
    assert health.start_age == 55


def test_no_gap_when_fire_starts_with_the_pension():
    assert _health(build_stages(answers(retire_early_age=65, zus_start_age=65))) == []


def test_whole_stage_contribution_keeps_stage_names():
    data = build_stages(answers(retire_early_age=50, capital={"ike": 50_000}, use_ike=True))
    names = {stage.name for stage in data.stages}
    assert not any("zobowiąz" in name for name in names), names


@pytest.mark.slow
def test_fire_age_solver_moves_the_contribution_with_fire_age():
    result = plan(3, answers(age_now=35, savings=3_000), 3_500)
    fire_age = result.solved.retire_early_age
    (health,) = _health(result.input)
    assert health.start_age == fire_age


@pytest.mark.slow
def test_contribution_lowers_the_affordable_budget():
    with_health = plan(1, answers(retire_early_age=50)).projection.min_monthly
    without = plan(1, answers(retire_early_age=50, voluntary_health=False)).projection.min_monthly
    assert without - CONTRIBUTION < with_health < without

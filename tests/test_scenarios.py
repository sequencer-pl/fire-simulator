import pytest
from conftest import acc, accumulation_stage, realization_stage

from app.simulation.engine import simulate
from app.simulation.scenarios import scenario_input
from app.simulation.schemas import SimulationInput


def _plan(**kwargs):
    return SimulationInput(
        stages=[
            accumulation_stage(
                {
                    "broker": acc(starting_balance=100_000, roi=0.04, annual_contribution=24_000),
                    "ike": acc(roi=0.03, vehicle="fund", annual_contribution=12_000),
                    "cash": acc(starting_balance=10_000),
                },
                start=40,
                end=55,
            ),
            realization_stage("FIRE", {"broker": acc(roi=0.04), "ike": acc(roi=0.03)}, 55, 85),
        ],
        max_age=84,
        **kwargs,
    )


def test_base_without_crash_is_the_same_plan():
    data = _plan()
    assert scenario_input(data) is data


def test_bear_shifts_account_roi_by_vehicle_and_config():
    data = _plan()
    bear = scenario_input(data, "conservative")
    mod = data.config.scenarios.bear
    broker = bear.stages[0].accounts["broker"]
    ike = bear.stages[0].accounts["ike"]
    assert broker.roi == pytest.approx(0.04 + mod.account_roi_deltas["broker"])
    assert ike.roi == pytest.approx(0.03 + mod.wrapper_roi_deltas["fund"])
    # The vehicle from the first stage applies to later stages of the account.
    assert bear.stages[1].accounts["ike"].roi == pytest.approx(
        0.03 + mod.wrapper_roi_deltas["fund"]
    )
    assert bear.config.inflation == pytest.approx(data.config.inflation + mod.inflation_delta)
    # The original plan stays untouched.
    assert data.stages[0].accounts["broker"].roi == 0.04


def test_bear_shifts_oipe_without_vehicle_like_fund():
    data = SimulationInput(
        stages=[
            accumulation_stage(
                {"oipe": acc(starting_balance=100_000, roi=0.02, annual_contribution=10_000)},
                start=40,
                end=55,
            )
        ],
        max_age=54,
    )
    bear = scenario_input(data, "conservative")
    mod = data.config.scenarios.bear
    oipe = bear.stages[0].accounts["oipe"]
    assert oipe.roi == pytest.approx(0.02 + mod.wrapper_roi_deltas["fund"])
    assert oipe.roi == pytest.approx(bear.config.accounts["oipe"].default_roi)


def test_per_plan_inflation_override_shifts_too():
    data = _plan(inflation=0.03)
    bull = scenario_input(data, "optimistic")
    assert bull.inflation == pytest.approx(0.03 + data.config.scenarios.bull.inflation_delta)


def test_scenarios_order_results():
    data = _plan()
    finals = [
        simulate(scenario_input(data, key)).final_wealth
        for key in ("conservative", "base", "optimistic")
    ]
    assert finals[0] < finals[1] < finals[2]


def test_crash_adds_one_event_at_fire_start():
    data = _plan()
    crashed = scenario_input(data, crash=True)
    assert len(crashed.events) == 1
    event = crashed.events[0]
    assert event.age == 55
    assert event.change == pytest.approx(-data.config.crash.depth)
    assert not data.events


def test_crash_without_realization_is_a_no_op():
    data = SimulationInput(
        stages=[accumulation_stage({"broker": acc(starting_balance=1_000)}, 40, 50)],
        max_age=49,
    )
    assert scenario_input(data, crash=True).events == []


@pytest.mark.slow
def test_simulate_api_accepts_scenario_and_crash(client):
    body = _plan().model_dump(mode="json")
    base = client.post("/api/simulate", json=body).json()
    bear = client.post("/api/simulate?scenario=conservative", json=body).json()
    crash = client.post("/api/simulate?crash=true", json=body).json()
    assert bear["summary"]["final_wealth"] < base["summary"]["final_wealth"]
    assert crash["peak_wealth"] <= base["peak_wealth"]
    assert client.post("/api/simulate?scenario=xyz", json=body).status_code == 422

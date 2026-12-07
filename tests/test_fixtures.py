"""Visual-test fixtures must stay valid against the current schemas."""

import json
from pathlib import Path

import pytest

from app.simulation.planner import WizardPlanResult
from app.simulation.schemas import SimulationInput

FIXTURES = Path(__file__).resolve().parent.parent / "qa" / "visual" / "fixtures"


def _load(name: str):
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))


@pytest.mark.parametrize(
    "name", ["barista-obligation-input.json", "no-zus-obligation-input.json"]
)
def test_simulation_input_fixtures_validate(name: str) -> None:
    SimulationInput.model_validate(_load(name))


def test_handoff_fixtures_validate() -> None:
    for data in _load("handoff-inputs.json").values():
        SimulationInput.model_validate(data)


def test_plan_response_fixture_validates() -> None:
    plan = WizardPlanResult.model_validate(_load("plan-response.json"))
    for data in plan.scenario_inputs.values():
        SimulationInput.model_validate(data.model_dump())

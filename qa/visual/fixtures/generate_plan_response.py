"""Regenerates plan-response.json: a wizard plan (path 1) from the current API.

Run after a change in the plan format or model: ``make visual-fixtures``.
The year is pinned like in the tests and the Playwright server.
"""

import json
import os
from pathlib import Path

os.environ["FIRE_CURRENT_YEAR"] = "2026"

from app.simulation.planner import WizardAnswers, plan  # noqa: E402

ANSWERS = WizardAnswers(
    gender="m",
    age_now=35,
    employment="employee",
    gross_monthly=12_000,
    capital={"broker": 150_000},
    use_broker=True,
    use_ike=True,
    use_ikze=True,
    use_ppk=True,
    savings=3_000,
    strategy="balanced",
    retire_early_age=55,
    zus_start_age=65,
    plan_end_age=96,
    # The base fixture is a plan without obligations; specs for obligations
    # use their own fixtures (*-obligation-input.json).
    voluntary_health=False,
)


def main() -> None:
    result = plan(1, ANSWERS)
    target = Path(__file__).with_name("plan-response.json")
    data = result.model_dump(mode="json")
    target.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    main()

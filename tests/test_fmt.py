"""Polish number format in backend messages (like the front's fmtMoney)."""

import re
from pathlib import Path

import pytest

from app.core.fmt import NBSP, fmt_money, fmt_number, fmt_pct
from app.simulation.config import default_config
from app.simulation.planner.models import PlanProjection
from app.simulation.planner.solvers import _append_cash_warning
from app.simulation.schemas import AccountConfig, SimulationInput, StageInput

APP = Path(__file__).resolve().parent.parent / "app"


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (0, "0"),
        (-0.4, "0"),
        (999.6, "1000"),
        (4774, "4774"),
        (30_099, f"30{NBSP}099"),
        (1_234_567.4, f"1{NBSP}234{NBSP}567"),
        (-12_500, f"-12{NBSP}500"),
    ],
)
def test_fmt_number_groups_from_five_digits(value: float, expected: str) -> None:
    assert fmt_number(value) == expected


def test_fmt_money_and_pct_use_decimal_comma() -> None:
    assert fmt_money(3000) == "3000 zł"
    assert fmt_number(2.345, 2) == "2,35"
    assert fmt_pct(0.025) == "2,5%"
    assert fmt_pct(0.04) == "4%"
    assert fmt_pct(0.19) == "19%"


def test_no_english_number_formats_in_app_messages() -> None:
    english = re.compile(r"\{[^{}]*:,[^{}]*\}|\{[^{}]*:\.[1-9]f\}\s*%")
    offenders = [
        f"{path.relative_to(APP)}:{lineno}"
        for path in APP.rglob("*.py")
        for lineno, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1)
        if english.search(line)
    ]
    assert offenders == []


def test_cash_warning_uses_polish_format() -> None:
    proj = _append_cash_warning(
        PlanProjection(),
        SimulationInput(
            stages=[
                StageInput(
                    stage_type="accumulation",
                    name="Akumulacja",
                    start_age=40,
                    end_age=55,
                    accounts={"cash": AccountConfig(annual_contribution=12_000 * 12)},
                )
            ],
            config=default_config(),
        ),
    )
    cash = [w for w in proj.warnings if w.startswith("Z oszczędności")]
    assert cash, proj.warnings
    assert f"12{NBSP}000 zł/mies." in cash[0]
    assert re.search(r"inflacja \(\d+(,\d+)?%/rok\)", cash[0])

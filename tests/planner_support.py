"""Shared helpers for wizard planner tests."""

import copy

import app.simulation.planner as P
from app.simulation.planner import (
    WizardAnswers,
)
from app.simulation.planner import (
    plan as _plan,
)

_PLAN_CACHE: dict[tuple, P.WizardPlanResult] = {}


def plan(path: int, a: WizardAnswers, target: float | None = None, **kwargs) -> P.WizardPlanResult:
    """Cache identical plans — the solver is deterministic and tests often ask
    for the same ``answers()``. Returns a copy so mutations do not leak."""
    kwargs.setdefault("scenarios", False)
    kwargs.setdefault("extend_chart", False)
    key = (path, a.model_dump_json(), target, tuple(sorted(kwargs.items())))
    if key not in _PLAN_CACHE:
        _PLAN_CACHE[key] = _plan(path, a, target, **kwargs)
    return copy.deepcopy(_PLAN_CACHE[key])


BASE = dict(
    gender="m",
    age_now=30,
    employment="employee",
    gross_monthly=8000,
    capital={"broker": 100_000},
    use_ppk=True,
    savings=1000,
    strategy="balanced",
    retire_early_age=55,
)


def answers(**over):
    merged = dict(BASE)
    merged.update(over)
    return WizardAnswers(**merged)

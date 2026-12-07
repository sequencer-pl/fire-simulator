"""Wizard planner: builds stages from wizard answers and solves the plan.

Modules (dependency order): models → allocation → stages → projection
→ solvers → crash → scenarios. The package exports the public API only;
tests import internals from the submodules.
"""

from app.simulation.planner.allocation import (
    allocation_asset_mix,
    resolve_config,
    suggest_allocation_plan,
    suggest_allocations,
    suggest_priority,
)
from app.simulation.planner.crash import crash_test
from app.simulation.planner.models import (
    PlanProjection,
    SalaryPreviewRequest,
    WizardAnswers,
    WizardPlanRequest,
    WizardPlanResult,
    WizardSuggestRequest,
)
from app.simulation.planner.projection import build_projection
from app.simulation.planner.scenarios import estimate_pool_monthly, plan
from app.simulation.planner.stages import build_stages

__all__ = [
    "PlanProjection",
    "SalaryPreviewRequest",
    "WizardAnswers",
    "WizardPlanRequest",
    "WizardPlanResult",
    "WizardSuggestRequest",
    "allocation_asset_mix",
    "build_projection",
    "build_stages",
    "crash_test",
    "estimate_pool_monthly",
    "plan",
    "resolve_config",
    "suggest_allocation_plan",
    "suggest_allocations",
    "suggest_priority",
]

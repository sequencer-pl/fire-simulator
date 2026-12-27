from functools import lru_cache
from pathlib import Path
from typing import Any

from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import HTMLResponse, Response
from fastapi.templating import Jinja2Templates
from pydantic import BaseModel, Field

from app.simulation.config import (
    ACCOUNT_LABELS,
    BUILTIN_PRESET_YEARS,
    LEGAL_REVIEW_LABEL,
    default_config,
    default_preset_name,
)
from app.simulation.engine import simulate
from app.simulation.longevity import Gender, plan_end_table
from app.simulation.optimizer import (
    PlanOptimizerResult,
    WizardOptimizeRequest,
    optimize_plan,
    plan_optimized,
)
from app.simulation.planner import (
    SalaryPreviewRequest,
    WizardPlanRequest,
    WizardPlanResult,
    WizardSuggestRequest,
    allocation_asset_mix,
    build_projection,
    estimate_pool_monthly,
    plan,
    resolve_config,
    suggest_allocation_plan,
    suggest_allocations,
    suggest_priority,
)
from app.simulation.salary import salary_preview
from app.simulation.scenarios import MarketScenario, scenario_input
from app.simulation.schemas import SimulationInput
from app.simulation.summary import build_summary
from app.web.field_metadata import STAGE_META
from app.web.limits import check_limit

router = APIRouter()
BASE_DIR = Path(__file__).resolve().parents[2]
templates = Jinja2Templates(directory=str(BASE_DIR / "app" / "templates"))

STATIC_DIR = BASE_DIR / "static"


def _asset_version_uncached() -> str:
    """Static asset version from the newest mtime under static/ (cache busting)."""
    mtimes = [path.stat().st_mtime for path in STATIC_DIR.rglob("*") if path.is_file()]
    return str(int(max(mtimes))) if mtimes else "0"


@lru_cache(maxsize=1)
def _asset_version() -> str:
    return _asset_version_uncached()


@router.get("/", response_class=HTMLResponse)
async def landing(request: Request) -> Response:
    return templates.TemplateResponse(
        request,
        "landing.html",
        {
            "version": _asset_version(),
            "legal_review": LEGAL_REVIEW_LABEL,
        },
    )


@router.get("/sim", response_class=HTMLResponse)
async def sim(request: Request) -> Response:
    return templates.TemplateResponse(
        request,
        "simulator.html",
        {
            "version": _asset_version(),
            "stage_types": STAGE_META,
            "default_preset": default_preset_name(),
            "legal_review": LEGAL_REVIEW_LABEL,
        },
    )


@router.get("/compare", response_class=HTMLResponse)
async def compare(request: Request) -> Response:
    return templates.TemplateResponse(
        request,
        "compare.html",
        {
            "version": _asset_version(),
        },
    )


@router.get("/wizard", response_class=HTMLResponse)
async def wizard(request: Request) -> Response:
    """The FIRE wizard — a tree of short questions."""
    return templates.TemplateResponse(
        request,
        "wizard.html",
        {
            "version": _asset_version(),
            "stage_types": STAGE_META,
        },
    )


HELP_BACK_LINKS: dict[str, tuple[str, str]] = {
    "wizard": ("Wróć do Asystenta", "/wizard?restore=1"),
    "sim": ("Wróć do Symulatora", "/sim"),
    "compare": ("Wróć do Porównywarki", "/compare"),
    "home": ("Wróć na stronę główną", "/"),
}


@router.get("/help", response_class=HTMLResponse)
async def help_page(request: Request) -> Response:
    """Where to find the numbers the wizard asks for."""
    back = HELP_BACK_LINKS.get(request.query_params.get("from") or "")
    return templates.TemplateResponse(
        request,
        "help.html",
        {
            "version": _asset_version(),
            "help_back_label": back[0] if back else None,
            "help_back_href": back[1] if back else None,
        },
    )


# --- Simulation API (existing) ---


@router.post("/api/wizard/plan", response_model=None)
def api_wizard_plan(body: WizardPlanRequest, request: Request) -> WizardPlanResult:
    check_limit("wizard_crash" if body.answers.crash_at_fire else "wizard_plan", request)
    try:
        if body.optimize and body.path == 1:
            return plan_optimized(
                body.path, body.answers, body.target_monthly, scenarios=body.scenarios
            )
        return plan(body.path, body.answers, body.target_monthly, scenarios=body.scenarios)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.post("/api/wizard/optimize", response_model=None)
def api_wizard_optimize(body: WizardOptimizeRequest, request: Request) -> PlanOptimizerResult:
    check_limit("wizard_optimize", request)
    try:
        return optimize_plan(
            body.answers,
            objective=body.objective,
            bequest=body.bequest_target,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.post("/api/wizard/suggest", response_model=None)
def api_wizard_suggest(body: WizardSuggestRequest, request: Request) -> dict[str, Any]:
    check_limit("wizard_suggest", request)
    try:
        answers = body.answers
        pool_monthly = estimate_pool_monthly(answers, body.path, body.target_monthly)
        pool = pool_monthly * 12.0
        config = resolve_config(answers)
        allocations, wrapper_vehicles = suggest_allocation_plan(answers, config, pool)
        mix_answers = answers.model_copy(update={"wrapper_vehicles": wrapper_vehicles}, deep=True)
        strategy_previews = {
            strategy: suggest_allocations(
                answers.model_copy(update={"strategy": strategy}), config, pool
            )
            for strategy in ("conservative", "balanced", "aggressive")
        }
        strategy_priorities = {
            strategy: suggest_priority(answers.model_copy(update={"strategy": strategy}), config)
            for strategy in ("conservative", "balanced", "aggressive")
        }
        return {
            "allocations": allocations,
            "wrapper_vehicles": wrapper_vehicles,
            "asset_mix": allocation_asset_mix(mix_answers, config, allocations),
            "pool_monthly": round(pool_monthly, 2),
            "strategy_previews": strategy_previews,
            "strategy_priorities": strategy_priorities,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.post("/api/wizard/salary", response_model=None)
def api_wizard_salary(body: SalaryPreviewRequest, request: Request) -> dict[str, Any]:
    check_limit("wizard_salary", request)
    ppk_pct = body.ppk_employee_pct if body.use_ppk else 0.0
    config = body.base_config or default_config()
    gross, net = salary_preview(
        body.amount,
        body.salary_mode,
        body.employment,
        config,
        ppk_pct=ppk_pct,
        b2b_tax_form=body.b2b_tax_form,
        b2b_lump_rate=body.b2b_lump_rate,
        b2b_zus_mode=body.b2b_zus_mode,
        b2b_custom_zus_base=body.b2b_custom_zus_base,
        b2b_costs_monthly=body.b2b_costs_monthly,
        b2b_sickness=body.b2b_sickness,
        b2b_zus_months_left=body.b2b_zus_months_left,
    )
    return {
        "gross_monthly": round(gross, 2),
        "net_monthly": round(net, 2) if net is not None else None,
    }


def _simulation_payload(input_data: SimulationInput) -> dict[str, Any]:
    result = simulate(input_data)
    payload = result.model_dump(mode="json")
    payload["summary"] = build_summary(input_data, result).model_dump()
    payload["projection"] = build_projection(input_data, result).model_dump()
    return payload


@router.post("/api/simulate", response_model=None)
def api_simulate(
    input_data: SimulationInput,
    request: Request,
    scenario: MarketScenario = "base",
    crash: bool = False,
) -> dict[str, Any]:
    check_limit("simulate", request)
    try:
        return _simulation_payload(scenario_input(input_data, scenario, crash=crash))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@router.get("/api/stage-types", response_model=None)
async def api_stage_types() -> dict[str, Any]:
    return STAGE_META


@router.get("/api/metadata", response_model=None)
async def api_metadata() -> dict[str, Any]:
    return {"account_labels": ACCOUNT_LABELS, "builtin_presets": list(BUILTIN_PRESET_YEARS.keys())}


@router.get("/api/config", response_model=None)
async def api_config() -> dict[str, Any]:
    return default_config().model_dump()


@router.get("/api/longevity/plan-end", response_model=None)
async def api_plan_end(
    growth: float = Query(ge=0.0, le=5.0),
    survival: float = Query(ge=0.05, le=0.5),
) -> dict[Gender, dict[int, int]]:
    """Default plan horizon for every gender and age (wizard)."""
    return plan_end_table(round(growth, 3), round(survival, 3))


@router.get("/api/presets", response_model=None)
async def api_presets() -> dict[str, Any]:
    """Built-in presets and the default one for this year."""
    return {
        "default": default_preset_name(),
        "presets": {
            name: default_config(year).model_dump() for name, year in BUILTIN_PRESET_YEARS.items()
        },
    }


# --- Comparison (stateless JSON) ---


class CompareEvaluateItem(BaseModel):
    name: str = Field(default="Symulacja z pliku", min_length=1, max_length=200)
    input: SimulationInput
    scenario: MarketScenario = "base"


class CompareEvaluatePayload(BaseModel):
    items: list[CompareEvaluateItem] = Field(min_length=1, max_length=4)


@router.post("/api/compare/evaluate", response_model=None)
def api_compare_evaluate(payload: CompareEvaluatePayload, request: Request) -> list[dict[str, Any]]:
    check_limit("simulate", request)
    items: list[dict[str, Any]] = []
    for idx, item in enumerate(payload.items, start=1):
        try:
            result = _simulation_payload(scenario_input(item.input, item.scenario))
        except ValueError as e:
            raise HTTPException(status_code=400, detail=f"{item.name}: {e}") from e
        items.append(
            {
                "name": item.name.strip() or f"Plan #{idx}",
                "input": item.input.model_dump(mode="json"),
                "result": result,
            }
        )
    return items

"""Market scenarios (bear/base/bull) and the crash test as input transforms.

One rule for the Assistant (deltas on the config before planning) and the
Simulator (deltas on a finished plan with explicit account ROI).
"""

from typing import Literal

from app.simulation.config import WRAPPER_ACCOUNTS, ScenarioModifier, TaxConfig, base_account_key
from app.simulation.schemas import MarketEvent, SimulationInput
from app.simulation.summary import realization_window

MarketScenario = Literal["conservative", "base", "optimistic"]


def apply_scenario_modifier(config: TaxConfig, modifier: ScenarioModifier) -> TaxConfig:
    """Apply bear/bull market deltas to the global (or saved) config."""
    data = config.model_dump()
    inflation = data["inflation"] + modifier.inflation_delta
    data["inflation"] = max(-0.99, min(2.0, inflation))

    # Nominal PIT threshold indexation is a fiscal-policy assumption, not a
    # market one, so scenarios do not change it. The real value of thresholds
    # still depends on the scenario's inflation (TaxConfig.threshold_factor).
    data["zus"]["contribution_indexation"] = max(
        0.0,
        min(
            2.0,
            data["zus"]["contribution_indexation"] + modifier.zus_contribution_indexation_delta,
        ),
    )
    data["zus"]["pension_indexation"] = max(
        0.0,
        min(2.0, data["zus"]["pension_indexation"] + modifier.zus_pension_indexation_delta),
    )

    for name, delta in modifier.account_roi_deltas.items():
        if name in data["accounts"]:
            data["accounts"][name]["default_roi"] = max(
                -0.99, data["accounts"][name]["default_roi"] + delta
            )
    for name, delta in modifier.wrapper_roi_deltas.items():
        if name in data["wrapper_vehicles"]:
            data["wrapper_vehicles"][name]["default_roi"] = max(
                -0.99, data["wrapper_vehicles"][name]["default_roi"] + delta
            )
    return TaxConfig.model_validate(data)


def scenario_modifier(config: TaxConfig, scenario: MarketScenario) -> ScenarioModifier | None:
    if scenario == "conservative":
        return config.scenarios.bear
    if scenario == "optimistic":
        return config.scenarios.bull
    return None


def crash_at_fire_event(data: SimulationInput) -> MarketEvent:
    """The configured crash in the first year of the plan's realization (FIRE start)."""
    start, _ = realization_window(data)
    crash = data.config.crash
    return MarketEvent(
        name="Krach",
        age=start,
        change=-crash.depth,
        recovery_years=crash.recovery_years,
    )


def _roi_delta(modifier: ScenarioModifier, name: str, vehicle: str | None) -> float:
    base = base_account_key(name)
    if base in WRAPPER_ACCOUNTS and vehicle is not None:
        return modifier.wrapper_roi_deltas.get(vehicle, 0.0)
    return modifier.account_roi_deltas.get(base, 0.0)


def scenario_input(
    data: SimulationInput, scenario: MarketScenario = "base", *, crash: bool = False
) -> SimulationInput:
    """The same plan under another market scenario and/or with a crash at FIRE.

    Account ROI in a finished plan is explicit, so the scenario's ROI deltas
    shift each account's ROI (IKE/IKZE/OIPE by investment vehicle). Inflation
    and ZUS indexation shift the plan's config; a per-plan inflation override
    shifts with it. Cash keeps ROI = -inflation (the engine derives it).
    """
    modifier = scenario_modifier(data.config, scenario)
    if modifier is None and not crash:
        return data
    out = data.model_copy(deep=True)
    if modifier is not None:
        out.config = apply_scenario_modifier(out.config, modifier)
        if out.inflation is not None:
            out.inflation = max(-0.99, min(2.0, out.inflation + modifier.inflation_delta))
        vehicles: dict[str, str | None] = {}
        for stage in sorted(out.stages, key=lambda s: s.start_age):
            for name, cfg in stage.accounts.items():
                vehicle = vehicles.setdefault(name, cfg.vehicle)
                cfg.roi = max(-0.99, cfg.roi + _roi_delta(modifier, name, vehicle))
    if crash and realization_window(out)[1] > realization_window(out)[0]:
        out.events = [*out.events, crash_at_fire_event(out)]
    return out


def base_form_input(
    data: SimulationInput, scenario: MarketScenario, base_config: TaxConfig
) -> SimulationInput:
    """A scenario-solved input in base form (exports, drafts, simulator hand-off).

    ``scenario_input`` expects a plan whose account ROI and config are the base
    ones and adds the scenario deltas on replay. Wizard scenario variants are
    solved under the modified config, so before leaving ``plan()`` we invert the
    deltas: stage ROI goes back to base and the config becomes the base one.
    Gross targets, buffers, events and ages stay exactly as solved; replaying
    the base form under ``scenario`` reproduces the solved numbers.
    """
    modifier = scenario_modifier(data.config, scenario)
    if modifier is None:
        return data
    out = data.model_copy(deep=True)
    out.config = base_config.model_copy(deep=True)
    if out.inflation is not None:
        out.inflation = max(-0.99, min(2.0, out.inflation - modifier.inflation_delta))
    vehicles: dict[str, str | None] = {}
    for stage in sorted(out.stages, key=lambda s: s.start_age):
        for name, cfg in stage.accounts.items():
            vehicle = vehicles.setdefault(name, cfg.vehicle)
            # The pension-only stage pins the ZUS account ROI at 0; the planner
            # never shifts it with scenarios, so leave it untouched.
            if stage.stage_type == "withdrawal" and name == "zus" and cfg.roi == 0.0:
                continue
            cfg.roi = max(-0.99, cfg.roi - _roi_delta(modifier, name, vehicle))
    return out


__all__ = [
    "MarketScenario",
    "apply_scenario_modifier",
    "base_form_input",
    "crash_at_fire_event",
    "scenario_input",
    "scenario_modifier",
]

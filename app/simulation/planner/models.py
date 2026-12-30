"""Wizard constants and data models (wizard answers, plan results)."""

from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

from app.core.fmt import fmt_money
from app.simulation.config import (
    WRAPPER_ACCOUNTS,
    WRAPPER_VEHICLE_KEYS,
    TaxConfig,
    base_account_key,
)
from app.simulation.schemas import ResultSummary, SimulationInput, TemporaryObligation

SAVINGS_ACCOUNTS = ("broker", "deposit", "bonds", "crypto")

# Tax-sheltered accounts each strategy fills first, in priority order.
STRATEGY_SHELTER_ORDER: dict[str, tuple[str, ...]] = {
    "conservative": ("ikze", "ike"),
    "balanced": ("ikze", "ike"),
    "aggressive": ("ikze", "ike", "oipe"),
}

# Accounts each strategy shows after the shelters on its priority path.
STRATEGY_OVERFLOW_ORDER: dict[str, tuple[str, ...]] = {
    "conservative": ("bonds", "deposit", "oki_osk"),
    "balanced": ("broker", "bonds", "oki_inw", "deposit"),
    "aggressive": ("broker", "oki_inw", "crypto", "bonds", "deposit"),
}

# Below this surplus we do not split across accounts — too many transfers.
MIX_MIN_ANNUAL = 20_000.0
# Below this share the safe remainder may stay in taxable accounts if that
# frees IKE for market assets. Above it IKE takes the safe part.
SMALL_SAFE_SHARE = 5.0
# IKZE vs IKE break-even when the refund is reinvested in IKE/OIPE (exit
# lump-sum tax plus about 0.5 pp for the delayed refund).
IKZE_BREAKEVEN_RATE = 0.105

# Accounts with statutory annual contribution caps (limits in config.limits).
TAX_SHELTER_ACCOUNTS = ("ike", "ikze", "oipe")

# Preferred funding order of tax-privileged vehicles. Funds NOT assigned by the
# user (or overflowing annual limits below) stay in "cash" — the visible,
# worst-case (real −inflation) sink.
TAX_SHELTER_ORDER = ("ikze", "ike", "oipe")
TAX_SHELTER_FLAG = {"ikze": "use_ikze", "ike": "use_ike", "oipe": "use_oipe"}

# Accounts a user can assign a monthly-savings share to. "cash" is never
# here — it is the implicit reservoir for leftovers. Payroll/employer vehicles
# (ZUS, PPK, PPE) cannot receive discretionary savings.
ALLOCATABLE_ACCOUNTS = (
    "broker",
    "ikze",
    "ike",
    "oipe",
    "oki_inw",
    "oki_osk",
    "crypto",
    "deposit",
    "bonds",
)

DEFAULT_PLAN_END = 96  # exclusive — plan covers ages up to 95


class WizardAnswers(BaseModel):
    gender: Literal["f", "m"] = "m"
    age_now: int = Field(default=30, ge=0, le=110)
    employment: Literal["employee", "b2b", "not_working"] = "employee"
    gross_monthly: float = Field(default=0.0, ge=0.0)
    # "net" means gross_monthly carries a take-home amount (etat only); the
    # planner converts it to gross once, before any solver loop.
    salary_mode: Literal["gross", "net"] = "gross"

    # Current capital per account ("zus:ofe" allowed alongside accounts).
    capital: dict[str, float] = Field(default_factory=dict)
    # True when the user explicitly chose "Nie znam" for past ZUS capital.
    # False also for callers that do not report it, so they get no warning.
    zus_capital_omitted: bool = False

    use_zus: bool = True
    ofe_member: bool = False
    # Pays voluntary NFZ health insurance from full FIRE until the ZUS pension;
    # False = insured otherwise (e.g. as a spouse's family member).
    voluntary_health: bool = True
    use_ppk: bool = False
    # A PPK/PPE balance may exist without current contributions (e.g. PPE of a
    # former employer). ``use_*`` means the account itself, ``*_contributions``
    # whether the current job still pays into it.
    ppk_contributions: bool = True
    ppk_employee_pct: float = 0.02
    ppk_employer_pct: float = 0.015
    ppk_state_topups: bool = True
    use_ikze: bool = False
    use_ike: bool = False
    use_oipe: bool = False
    use_ppe: bool = False
    ppe_contributions: bool = True
    ppe_employer_pct: float = 0.035
    use_oki_inw: bool = False
    use_oki_osk: bool = False
    use_crypto: bool = False
    use_deposit: bool = False
    use_bonds: bool = False
    use_broker: bool = False
    use_real_estate: bool = False

    # Parametry B2B (Asystent):
    b2b_tax_form: Literal["lump_sum", "flat", "scale"] = "lump_sum"
    b2b_lump_rate: float = Field(default=0.12, ge=0.0, le=0.5)
    b2b_zus_mode: Literal["full", "preferential", "startup_relief", "custom"] = "full"
    # None = the configured standard B2B ZUS base (TaxConfig.zus.b2b_base_monthly).
    b2b_custom_zus_base: float | None = Field(default=None, ge=0.0, le=1e8)
    b2b_costs_monthly: float = Field(default=0.0, ge=0.0, le=1e8)
    b2b_sickness: bool = False
    # Months of relief/preferential ZUS left; 0 = full ZUS from the start.
    b2b_zus_months_left: int = Field(default=0, ge=0, le=36)
    # Internal horizon for averaging the relief; set in build_stages.
    b2b_zus_horizon_months: int = Field(default=12, ge=1, le=1200, exclude=True)

    # Sabbatical / Coast FIRE / Barista FIRE (part-time work before full FIRE):
    semi_fire_enabled: bool = False
    semi_fire_mode: Literal["coast", "barista"] = "coast"
    semi_fire_age: int | None = Field(default=None, ge=0, le=110)
    semi_fire_net_monthly: float = Field(default=0.0, ge=0.0, le=1e8)
    semi_fire_savings_monthly: float = Field(default=0.0, ge=0.0, le=1e8)

    # Temporary obligations (loan, alimony, rent) and investment real estate:
    # One slot of the simulation limit (20) stays for the voluntary health contribution.
    obligations: list[TemporaryObligation] = Field(default_factory=list, max_length=19)
    real_estate_rental_monthly: float = Field(default=0.0, ge=0.0, le=1e7)
    real_estate_liquidation_age: int | None = Field(default=None, ge=0, le=120)

    # Custom account names (e.g. {"deposit": "Lokata mBank", "deposit:2": "Lokata PKO"}):
    custom_names: dict[str, str] = Field(default_factory=dict)

    retire_early_age: int | None = Field(default=None, ge=0, le=110)
    # Requested ZUS start age. Earlier than statutory is clamped to it.
    retirement_age: int | None = Field(default=None, ge=0, le=110)
    # Age the ZUS pension starts. None = resolved retirement_age. Earlier is
    # clamped to it; later extends the portfolio stage (deferral).
    zus_start_age: int | None = Field(default=None, ge=0, le=110)
    plan_end_age: int = Field(default=DEFAULT_PLAN_END, ge=1, le=120)
    # Minimum net wealth at the end of the horizon (bequest/reserve). The solver
    # maximizes the payout under this constraint; 0 = spend everything.
    bequest_target: float = Field(default=0.0, ge=0.0, le=1e9)

    savings: float = Field(default=1000.0, ge=0.0)

    # Preference from the priorities step (path 1 only): constant budget
    # (max-min) or the highest total payout at a constant monthly amount.
    optimization_objective: Literal["payout", "total"] = "payout"
    # The risk profile limits new contributions (not the existing portfolio).
    risk_profile: Literal["cautious", "balanced", "dynamic"] = "balanced"

    strategy: Literal["conservative", "balanced", "aggressive", "manual"] = "balanced"
    assumptions: Literal["conservative", "base", "optimistic"] = "base"
    life_expectancy_growth_months_per_year: float | None = Field(default=None, ge=0.0, le=5.0)
    # User's saved config sent by the wizard; None = built-in default preset.
    base_config: TaxConfig | None = None
    roi_overrides: dict[str, float] = Field(default_factory=dict)

    # Monthly-savings shares (%) per allocatable account. In plan(), an empty dict
    # means auto-suggestion via _with_auto_allocation; explicit weights below 100%
    # leave unassigned money (or cap overflow) in "cash".
    allocations: dict[str, float] = Field(default_factory=dict)
    # Internal flag: allocations were generated by the auto suggestion, so cap
    # overflow goes to uncapped accounts instead of cash.
    allocations_auto: bool = Field(default=False, exclude=True)
    # Investment vehicle inside IKE/IKZE/OIPE (one per wrapper).
    wrapper_vehicles: dict[str, str] = Field(default_factory=dict)
    # Results toggle: the whole plan computed with a crash at the start of FIRE
    # (TaxConfig.crash). Not a wizard step.
    crash_at_fire: bool = False

    @model_validator(mode="after")
    def validate_allocations(self) -> "WizardAnswers":
        share_sum = 0.0
        for name, weight in self.allocations.items():
            if base_account_key(name) not in ALLOCATABLE_ACCOUNTS:
                raise ValueError(f"Nieznane konto w podziale oszczędności: {name}")
            if base_account_key(name) in WRAPPER_ACCOUNTS and name != base_account_key(name):
                raise ValueError(
                    "IKE, IKZE i OIPE są pojedynczymi opakowaniami — "
                    "nie można tworzyć ich instancji."
                )
            if weight < 0:
                raise ValueError(f"Udział {name} nie może być ujemny.")
            share_sum += weight
        if share_sum > 100 + 1e-6:
            raise ValueError("Suma udziałów przekracza 100%.")
        for name, vehicle in self.wrapper_vehicles.items():
            if name not in WRAPPER_ACCOUNTS:
                raise ValueError(f"Nieznany wrapper w rodzaju inwestycji: {name}")
            if vehicle not in WRAPPER_VEHICLE_KEYS:
                raise ValueError(f"Nieznany rodzaj inwestycji: {vehicle}")
        return self


MIN_TARGET_MONTHLY = 500.0


class WizardPlanRequest(BaseModel):
    path: Literal[1, 2, 3]
    target_monthly: float | None = Field(default=None, ge=0.0)
    answers: WizardAnswers
    # True runs the ZUS age / IKE-IKZE mix optimizer (path 1).
    optimize: bool = False
    # False computes only the answers.assumptions scenario (e.g. the crash
    # toggle recomputes the chosen scenario; cards stay from the base plan).
    scenarios: bool = True

    @model_validator(mode="after")
    def _validate_target(self) -> "WizardPlanRequest":
        if (
            self.path != 1
            and self.target_monthly is not None
            and self.target_monthly < MIN_TARGET_MONTHLY
        ):
            raise ValueError(
                f"Cel budżetu musi wynosić co najmniej {fmt_money(MIN_TARGET_MONTHLY)}/mies."
            )
        return self


class WizardSuggestRequest(BaseModel):
    answers: WizardAnswers
    path: Literal[1, 2, 3] = 1
    target_monthly: float | None = Field(default=None, ge=0.0)

    @model_validator(mode="after")
    def _validate_target(self) -> "WizardSuggestRequest":
        if (
            self.path != 1
            and self.target_monthly is not None
            and self.target_monthly < MIN_TARGET_MONTHLY
        ):
            raise ValueError(
                f"Cel budżetu musi wynosić co najmniej {fmt_money(MIN_TARGET_MONTHLY)}/mies."
            )
        return self


class SalaryPreviewRequest(BaseModel):
    salary_mode: Literal["gross", "net"] = "gross"
    amount: float = Field(default=0.0, ge=0.0)
    employment: Literal["employee", "b2b", "not_working"] = "employee"
    use_ppk: bool = False
    ppk_employee_pct: float = 0.02
    b2b_tax_form: Literal["lump_sum", "flat", "scale"] = "lump_sum"
    b2b_lump_rate: float = Field(default=0.12, ge=0.0, le=0.5)
    b2b_zus_mode: Literal["full", "preferential", "startup_relief", "custom"] = "full"
    # None = the configured standard B2B ZUS base (TaxConfig.zus.b2b_base_monthly).
    b2b_custom_zus_base: float | None = Field(default=None, ge=0.0, le=1e8)
    b2b_costs_monthly: float = Field(default=0.0, ge=0.0, le=1e8)
    b2b_sickness: bool = False
    b2b_zus_months_left: int = Field(default=0, ge=0, le=36)
    # Anonymous wizard sessions send their locally saved config here.
    base_config: TaxConfig | None = None


class StageMetric(BaseModel):
    """Approximate monthly cash flow for one stage.

    ``monthly`` is a contribution during accumulation and a net payout
    during realization. For an overlapping supplement + ZUS period the
    supplement holds only the portfolio part and ZUS its pension part, so
    the two rows add up to the total net payout.
    """

    name: str
    stage_type: Literal["accumulation", "withdrawal"]
    start_age: int
    end_age: int
    monthly: float = 0.0


class StageLine(BaseModel):
    """One row of the stage summary: a span between logical stage boundaries.

    ``accounts`` are the account keys worth showing in the row; ``monthly`` is
    the own monthly contribution in accumulation and the average monthly
    payout in withdrawal. ``kind`` is "zus" for a ZUS-only withdrawal span.
    """

    kind: Literal["accumulation", "withdrawal", "zus"]
    start_age: int
    end_age: int
    accounts: list[str] = Field(default_factory=list)
    monthly: float = 0.0


class PhaseMetric(BaseModel):
    """Non-overlapping display phase for the wizard timeline.

    ``monthly`` is an average contribution during accumulation and an average
    net payout during realization. ``portfolio_monthly`` and ``zus_monthly``
    split the payout into its two sources so the retirement phase can show a
    combined total while the stage metrics still expose the overlapping stages.
    ``part_time_monthly`` is the part-time income in the Barista phase.
    """

    key: Literal["accumulation", "bridge", "partial_fire", "retirement_topup", "zus_only"]
    name: str
    cashflow: Literal["contribution", "payout"]
    start_age: int
    end_age: int
    monthly: float = 0.0
    lifestyle_monthly: float = 0.0
    obligations_monthly: float = 0.0
    portfolio_monthly: float = 0.0
    zus_monthly: float = 0.0
    part_time_monthly: float = 0.0


class AccountPhase(BaseModel):
    """Contiguous payout period from one account (for the table and Gantt)."""

    account: str
    accumulation_start_age: int | None = None
    start_age: int
    last_age: int
    years: int
    months: int
    starting_balance: float = 0.0
    ending_balance: float = 0.0
    total_gross: float = 0.0
    total_tax: float = 0.0
    total_health: float = 0.0
    lump_tax: float = 0.0
    total_net: float = 0.0
    avg_monthly_net: float = 0.0
    min_monthly_net: float = 0.0
    max_monthly_net: float = 0.0


class AccumulationPhase(BaseModel):
    """One accumulation period of an account (for Gantt and the table)."""

    account: str
    start_age: int
    end_age: int
    stage_name: str = ""
    monthly_contribution: float = 0.0
    annual_contribution: float = 0.0
    total_contributions: float = 0.0
    starting_balance: float = 0.0
    ending_balance: float = 0.0
    growth: float = 0.0


class CapitalTransfer(BaseModel):
    """Capital transfer between accounts (e.g. an early IKZE return)."""

    age: int
    from_account: str
    to_account: str
    amount: float = 0.0
    kind: str = "early_ikze_return"


class ProjectionChart(BaseModel):
    """Compact yearly series for the result charts.

    ``withdrawals_net`` holds net payouts per account (after PIT and health
    contribution, including ZUS). ``balances`` holds private end-of-year
    balances without ZUS/OFE, which is the capital the user actually controls.
    """

    ages: list[int] = Field(default_factory=list)
    withdrawals_net: dict[str, list[float]] = Field(default_factory=dict)
    balances: dict[str, list[float]] = Field(default_factory=dict)
    lifestyle_monthly: list[float] = Field(default_factory=list)
    obligations_monthly: list[float] = Field(default_factory=list)
    part_time_monthly: list[float] = Field(default_factory=list)


class PlanProjection(BaseModel):
    """Plan result; ``min_monthly`` and ``mean_monthly`` are the living budget
    after obligations, not the sum of portfolio payouts."""

    met: bool = False
    target_monthly: float | None = None
    min_monthly: float = 0.0
    mean_monthly: float = 0.0
    min_lifestyle_monthly: float = 0.0
    mean_lifestyle_monthly: float = 0.0
    avg_obligations_monthly: float = 0.0
    final_wealth: float = 0.0
    final_wealth_net: float = 0.0
    total_withdrawn: float = 0.0
    withdrawal_policy: str = "defer_tier"
    ikze_refund_account: str | None = None
    ikze_refund_total: float = 0.0
    ikze_refund_allocations: dict[str, float] = Field(default_factory=dict)
    early_return_total: float = 0.0
    early_return_tax_total: float = 0.0
    early_return_age: int | None = None
    early_return_allocations: dict[str, float] = Field(default_factory=dict)
    peak_wealth: float = 0.0
    exhaust_age: int | None = None
    # First year with spendable private balances exhausted at year start, and the
    # minimum living budget from that year to the end of the payout window.
    depletion_age: int | None = None
    budget_after_depletion_monthly: float | None = None
    bequest_target: float = 0.0
    bequest_met: bool = True
    warnings: list[str] = Field(default_factory=list)
    stage_metrics: list[StageMetric] = Field(default_factory=list)
    phase_metrics: list[PhaseMetric] = Field(default_factory=list)
    stage_lines: list[StageLine] = Field(default_factory=list)
    account_phases: list[AccountPhase] = Field(default_factory=list)
    accumulation_phases: list[AccumulationPhase] = Field(default_factory=list)
    capital_transfers: list[CapitalTransfer] = Field(default_factory=list)
    chart: ProjectionChart = Field(default_factory=ProjectionChart)


class PlanSolved(BaseModel):
    savings_monthly: float | None = None
    savings_pct: float | None = None
    retire_early_age: int | None = None
    # Path 3: the highest constant budget at the solved FIRE age when it clearly
    # exceeds the target (FIRE age is whole years, so there is slack). Kept in the
    # API for a future one-line explanation at the FIRE answer, consistent across
    # scenarios; the tile above key numbers was removed as confusing
    # (see docs/tasks/2027-po-przerwie.md).
    affordable_monthly: float | None = None
    feasible: bool = True
    note: str = ""


class CrashTest(BaseModel):
    """Plan test: the same plan (gross targets unchanged) with a crash in the FIRE year."""

    crash_age: int
    depth: float
    recovery_years: int
    target_monthly: float
    horizon_end: int
    holds: bool
    min_budget_monthly: float
    depletion_age: int | None = None
    budget_after_depletion_monthly: float | None = None


class ScenarioSummary(BaseModel):
    assumptions: Literal["conservative", "base", "optimistic"]
    label: str
    feasible: bool = True
    payout_monthly: float | None = None
    savings_monthly: float | None = None
    savings_pct: float | None = None
    retire_early_age: int | None = None
    final_wealth: float = 0.0
    final_wealth_net: float = 0.0
    peak_wealth: float = 0.0
    total_withdrawn: float = 0.0
    withdrawal_policy: str = "defer_tier"
    crash_test: CrashTest | None = None


class WizardPlanResult(BaseModel):
    path: int
    input: SimulationInput
    net_monthly: float | None = None
    projection: PlanProjection
    solved: PlanSolved
    summary: ResultSummary | None = None
    wrapper_vehicles: dict[str, str] = Field(default_factory=dict)
    asset_mix: dict[str, float] = Field(default_factory=dict)
    scenarios: dict[str, ScenarioSummary] = Field(default_factory=dict)
    scenario_summaries: dict[str, ResultSummary] = Field(default_factory=dict)
    scenario_inputs: dict[str, SimulationInput] = Field(default_factory=dict)
    scenario_projections: dict[str, PlanProjection] = Field(default_factory=dict)
    scenario_solved: dict[str, PlanSolved] = Field(default_factory=dict)
    crash_test: CrashTest | None = None
    # Optimizer output (a dict so the planner does not import optimizer.py).
    optimization: dict[str, Any] | None = None

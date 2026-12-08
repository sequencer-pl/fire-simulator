from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.simulation.config import (
    TaxConfig,
    base_account_key,
    default_config,
)

MAX_LOGICAL_STAGES = 20

_ALLOWED_IKZE_TARGETS = {
    "",
    "auto",
    "none",
    "broker",
    "deposit",
    "bonds",
    "oki_inw",
    "oki_osk",
    "crypto",
    "cash",
    "ike",
    "oipe",
}


class AccountConfig(BaseModel):
    custom_name: str = Field(default="", max_length=80)
    starting_balance: float = Field(default=0.0, ge=0.0, le=1e12)
    cost_basis_enabled: bool = False
    cost_basis: float | None = Field(default=None, ge=0.0, le=1e12)
    roi: float = Field(default=0.02, ge=-0.99, le=10.0)
    deposit_term_months: Literal[1, 2, 3, 4, 6, 12, 24, 36, 60] = 12
    annual_contribution: float = Field(default=0.0, ge=0.0, le=1e9)
    buffer: float = Field(default=0.0, ge=0.0, le=1e12)
    monthly_pension: float = Field(default=0.0, ge=0.0, le=1e7)
    ikze_limit: str = "employee"
    # Tax form of the income the IKZE contribution is deducted from:
    # "scale" = PIT scale, "flat_19" = B2B flat tax,
    # "lump_sum" = B2B lump-sum tax at ikze_lump_sum_rate.
    ikze_tax_regime: Literal["scale", "flat_19", "lump_sum"] = "scale"
    ikze_lump_sum_rate: float = Field(default=0.12, ge=0.0, le=0.5)
    # Annual income for the IKZE relief on the PIT scale. The planner sets it
    # for employees and B2B so the engine does not guess it from ``monthly_base``.
    ikze_income_annual: float | None = Field(default=None, ge=0.0, le=1e12)
    # Where the IKZE tax refund goes: "auto", "none" or a specific account in
    # the stage (instances included, e.g. "broker:2", "deposit:2").
    ikze_refund_target: str = "auto"
    base_override_enabled: bool = False
    monthly_base: float = Field(default=0.0, ge=0.0, le=1e9)
    ofe_member: bool = False
    starting_balance_ofe: float = Field(default=0.0, ge=0.0, le=1e12)
    # Investment vehicle in IKE/IKZE/OIPE (TaxConfig.wrapper_vehicles). Sets the
    # account's risk class in market events; None = market.
    vehicle: Literal["broker", "fund", "savings"] | None = None
    contribution_indexation: float | None = Field(default=None, ge=-0.99, le=2.0)
    pension_indexation: float | None = Field(default=None, ge=-0.99, le=2.0)
    employee_pct: float = Field(default=0.02, ge=0.0, le=1.0)
    employer_pct: float = Field(default=0.015, ge=0.0, le=1.0)
    state_topups: bool = True
    asset_exemption: float | None = Field(default=None, ge=0.0, le=1e12)
    # Investment real estate: monthly rental revenue (before the rental lump-sum
    # tax) and an optional sale age (0 or None = never sell).
    rental_income_monthly: float = Field(default=0.0, ge=0.0, le=1e7)
    liquidation_age: int | None = Field(default=None, ge=0, le=120)

    @field_validator("ikze_refund_target")
    @classmethod
    def _validate_ikze_refund_target(cls, v: str) -> str:
        if v in _ALLOWED_IKZE_TARGETS:
            return v
        base = base_account_key(v)
        if base in _ALLOWED_IKZE_TARGETS and base not in ("", "auto", "none"):
            return v
        raise ValueError(f"Nieprawidłowy cel zwrotu IKZE: {v}")


class StageInput(BaseModel):
    stage_type: Literal["accumulation", "withdrawal"]
    name: str = Field(default="", max_length=200)
    # ID of the user's logical stage. The planner may split withdrawal into
    # technical segments at obligation boundaries — they all inherit this ID
    # so phases and summaries can merge them back.
    origin_stage_id: str | None = Field(default=None, max_length=64)
    start_age: int = Field(ge=0, le=119)
    end_age: int = Field(ge=1, le=120)
    accounts: dict[str, AccountConfig] = Field(default_factory=dict)
    withdrawal_target_gross_monthly: float = Field(
        default=0.0,
        ge=0.0,
        le=1e9,
        description=(
            "Stały cel wypłaty brutto (zł/mies.) dla fazy realizacji bez ZUS. "
            ">0 = tryb stałego celu (wypłata z portfela, pomniejszona o rentę ZUS); "
            "0 = klasyczna annuitetyzacja PMT."
        ),
    )
    part_time_net_monthly: float = Field(
        default=0.0,
        ge=0.0,
        le=1e8,
        description=(
            "Miesięczny dochód netto z pracy na część etatu w okresie częściowego FIRE "
            "(Barista FIRE / Sabbatical), zmniejszający zapotrzebowanie na wypłatę z portfela."
        ),
    )
    part_time_gross_monthly: float = Field(
        default=0.0,
        ge=0.0,
        le=1e8,
        description=(
            "Monthly gross part-time income; the engine subtracts it from the gross "
            "withdrawal target."
        ),
    )
    part_time_zus_base: float = Field(
        default=0.0,
        ge=0.0,
        le=1e8,
        description=(
            "Podstawa miesięczna ZUS z pracy na część etatu w okresie częściowego FIRE "
            "(dopisuje składki do kapitału ZUS przed osiągnięciem wieku emerytalnego)."
        ),
    )

    @model_validator(mode="after")
    def _validate_age_range(self) -> "StageInput":
        if self.end_age <= self.start_age:
            raise ValueError("Wiek końca etapu musi być większy niż wiek start.")
        return self


class TemporaryObligation(BaseModel):
    """Temporary obligation outside the portfolio (loan, alimony, rent)."""

    name: str = Field(default="Zobowiązanie", max_length=200)
    monthly: float = Field(default=0.0, ge=0.0, le=1e7)
    start_age: int = Field(default=0, ge=0, le=120)
    end_age: int = Field(default=1, ge=1, le=120)
    redirect_to_savings: bool = False

    @model_validator(mode="after")
    def _validate_age_range(self) -> "TemporaryObligation":
        if self.end_age <= self.start_age:
            raise ValueError("Wiek końca zobowiązania musi być większy niż wiek start.")
        return self


class MarketEvent(BaseModel):
    """Change in market asset value at the start of a year (crash, boom).

    ``change`` is the price change (−0.3 = a 30% drop). Over the next
    ``recovery_years`` years the change reverses until, without withdrawals,
    the balance is back on the no-event path; 0 = permanent change.
    """

    kind: Literal["market"] = "market"
    name: str = Field(default="Krach", max_length=80)
    age: int = Field(ge=0, le=120)
    change: float = Field(ge=-0.9, le=2.0)
    recovery_years: int = Field(default=5, ge=0, le=30)


class CashEvent(BaseModel):
    """One-off cash flow at the start of a year, in today's zloty.

    ``amount`` < 0 is an expense paid from the portfolio (net, after withdrawal
    tax); > 0 is an inflow (inheritance, sale, bonus).
    """

    kind: Literal["cash"] = "cash"
    name: str = Field(default="Wydatek", max_length=80)
    age: int = Field(ge=0, le=120)
    amount: float = Field(ge=-1e9, le=1e9)


SimulationEvent = Annotated[MarketEvent | CashEvent, Field(discriminator="kind")]


class SimulationInput(BaseModel):
    # The limit applies to logical stages (validated by the planner). Solver
    # segments can be more numerous, since they split at obligation boundaries.
    stages: list[StageInput] = Field(default_factory=list, max_length=128)
    obligations: list[TemporaryObligation] = Field(default_factory=list, max_length=20)
    # True when accumulation stages already include obligations redirected to
    # savings. The simulator must not add them a second time.
    redirects_applied: bool = False
    max_age: int = Field(
        default=100,
        ge=0,
        le=120,
        description=(
            "Górny limit symulacji (włącznie). Planner ustawia plan_end - 1; "
            "etapy mogą wystawać poza horyzont (np. ZUS do 100 r.ż.) i służą "
            "wtedy tylko do projekcji. Symulacja nigdy nie wychodzi poza "
            "ostatni etap (end_age - 1)."
        ),
    )
    gender: Literal["f", "m"] = "m"
    events: list[SimulationEvent] = Field(default_factory=list, max_length=20)
    monthly_gross: float = Field(default=0.0, ge=0.0, le=1e9)
    start_year: int | None = Field(
        default=None,
        ge=1900,
        le=2200,
        description=(
            "Calendar year corresponding to the first stage's start age. None = use config.year."
        ),
    )
    inflation: float | None = Field(
        default=None,
        ge=-0.99,
        le=2.0,
        description="Per-sim inflation override; None = use config.inflation",
    )
    # Withdrawal policy for withdrawal stages:
    # - defer_tier: liquid accounts and IKE first, IKZE later,
    # - early_tier: tax the whole IKZE at the start of realization before 65
    #   (net is reinvested into the target account).
    # "auto" is expanded by the wizard; simulate() treats it as defer_tier.
    withdrawal_policy: Literal["auto", "defer_tier", "early_tier"] = "defer_tier"
    config: TaxConfig = Field(default_factory=default_config)

    @model_validator(mode="after")
    def _validate_logical_stage_limit(self) -> "SimulationInput":
        keys = {
            stage.origin_stage_id or f"stage-without-id-{index}"
            for index, stage in enumerate(self.stages)
        }
        if len(keys) > MAX_LOGICAL_STAGES:
            raise ValueError(f"Plan może mieć maksymalnie {MAX_LOGICAL_STAGES} etapów logicznych.")
        return self


class YearResult(BaseModel):
    age: int
    stage_name: str
    balances: dict[str, float] = Field(default_factory=dict)
    # End-of-year private wealth without ZUS/OFE capital (the "Majątek" column).
    private_wealth: float = 0.0
    annual_withdrawal: float = 0.0
    monthly_withdrawal: float = 0.0
    zus_monthly: float = 0.0
    # Living budget for the year: net income + part-time work - obligations.
    # The engine does not model salary in accumulation, so these are zero there.
    part_time_monthly: float = 0.0
    obligations_monthly: float = 0.0
    lifestyle_monthly: float = 0.0
    tax_paid: float = 0.0
    # Health contribution on the ZUS pension — not a tax, but it lowers the
    # take-home amount.
    health_paid: float = 0.0
    # Per-account flows — for showing account payouts (Gantt/table).
    withdrawals: dict[str, float] = Field(default_factory=dict)
    taxes: dict[str, float] = Field(default_factory=dict)
    health: dict[str, float] = Field(default_factory=dict)
    ending_balances: dict[str, float] = Field(default_factory=dict)
    early_return_tax_by_account: dict[str, float] = Field(default_factory=dict)
    # One-off event flows: signed net (+ inflow, − expense) and the withdrawal
    # tax on expenses. Not part of the living budget.
    event_flow: float = 0.0
    event_tax: float = 0.0


class SimulationResult(BaseModel):
    years: list[YearResult]
    accounts: list[str] = Field(default_factory=list)
    account_labels: dict[str, str] = Field(default_factory=dict)
    final_wealth: float
    peak_wealth: float
    total_withdrawn: float
    total_tax: float
    total_health: float = 0.0
    # Early IKZE return: net after tax and its reinvestment.
    early_return_total: float = 0.0
    early_return_tax_total: float = 0.0
    early_return_allocations: dict[str, float] = Field(default_factory=dict)
    # Tax that would be paid on liquidating all balances at the end of the
    # plan, under each account's regime at that age.
    exit_tax: float = 0.0
    final_wealth_net: float = 0.0
    # Total IKZE relief (positive), so it is not confused with a negative total_tax.
    total_tax_refund: float = 0.0
    # Rozbicie zwrotu IKZE po kontach docelowych (np. {"ike": 11304, "broker": 7896}).
    ikze_refund_allocations: dict[str, float] = Field(default_factory=dict)
    has_pension: bool = False
    warnings: list[str] = Field(default_factory=list)


class ResultSummary(BaseModel):
    """Shared presentation metrics for every results screen.

    Values come from the engine only; the front end does not recompute them.
    """

    final_wealth: float
    final_wealth_net: float
    exit_tax: float = 0.0
    peak_wealth: float
    total_withdrawn: float
    total_tax: float
    total_health: float = 0.0
    total_tax_refund: float = 0.0
    total_net_benefit: float
    total_withdrawn_private: float = 0.0
    total_withdrawn_zus: float = 0.0
    avg_monthly: float | None = None
    min_monthly: float | None = None
    max_monthly: float | None = None
    avg_income: float | None = None
    min_income: float | None = None
    max_income: float | None = None
    avg_obligations: float | None = None
    avg_monthly_portfolio: float | None = None
    min_monthly_portfolio: float | None = None
    zus_monthly: float | None = None
    payout_years: int = 0
    tax_efficiency: float | None = None
    roi_multiple: float | None = None
    private_multiple: float | None = None
    initial_capital: float = 0.0
    total_user_contributions: float = 0.0
    years: int = 0
    start_age: int | None = None
    end_age: int | None = None
    has_pension: bool = False
    warnings_count: int = 0
    accounts: list[str] = Field(default_factory=list)
    account_labels: dict[str, str] = Field(default_factory=dict)

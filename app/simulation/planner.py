from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.core.tax import scale_tax
from app.simulation.config import (
    WRAPPER_ACCOUNTS,
    WRAPPER_VEHICLE_KEYS,
    ScenarioModifier,
    TaxConfig,
    backfill_tax_config,
    base_account_key,
    default_config,
)
from app.simulation.constants import MONTHS_PER_YEAR, PPE_ZUS_FRACTION
from app.simulation.engine import simulate
from app.simulation.salary import (
    b2b_gross_from_net,
    b2b_net_from_gross,
    b2b_social_timeboxed,
    etat_taxable_income,
    gross_from_net,
    net_from_gross,
)
from app.simulation.schemas import (
    MAX_LOGICAL_STAGES,
    AccountConfig,
    ResultSummary,
    SimulationInput,
    SimulationResult,
    StageInput,
    TemporaryObligation,
)
from app.simulation.summary import (
    build_summary,
    lifestyle_monthly_net,
    obligations_monthly,
    realization_window,
    total_net_income_monthly,
)

SAVINGS_ACCOUNTS = ("broker", "lokata", "obligacje", "krypto")

# Legacy order używany przez małą pulę i stare podglądy priorytetów. Główny
# podział (suggest_allocation_plan) bierze cel safe/market/high z profilu i
# capacity-aware role wrapperów; STRATEGY_MIX nie steruje już nowymi wpłatami.
STRATEGY_SHELTER_ORDER: dict[str, tuple[str, ...]] = {
    "konserwatywna": ("ikze", "ike"),
    "zbilansowana": ("ikze", "ike"),
    "agresywna": ("ikze", "ike", "oipe"),
}

# Miks nadwyżki PO wypełnieniu ulg (procenty nadwyżki, nie całej puli).
STRATEGY_MIX: dict[str, dict[str, float]] = {
    "konserwatywna": {"obligacje": 50, "lokata": 30, "oki_osk": 20},
    "zbilansowana": {
        "broker": 50,
        "obligacje": 25,
        "oki_inw": 15,
        "lokata": 10,
    },
    "agresywna": {
        "broker": 45,
        "oki_inw": 15,
        "krypto": 20,
        "obligacje": 10,
        "lokata": 10,
    },
}

# Poniżej tej nadwyżki nie dzielimy na kilka kont — szkoda mnogości wpłat.
MIX_MIN_ANNUAL = 20_000.0
# Poniżej tego udziału bezpieczną resztę można zostawić w taxable, jeśli
# uwolni to IKE dla rynku. Powyżej — IKE przejmuje safe.
SMALL_SAFE_SHARE = 5.0
# Próg opłacalności IKZE vs IKE przy reinwestycji zwrotu w IKE/OIPE (10%
# ryczałtu + ok. 0,5 p.p. opóźnienia zwrotu).
IKZE_BREAKEVEN_RATE = 0.105

# Accounts with statutory annual contribution caps (limits in config.limits).
TAX_SHELTER_ACCOUNTS = ("ike", "ikze", "oipe")

# Preferred funding order of tax-privileged vehicles. Funds NOT assigned by the
# user (or overflowing annual limits below) stay in "gotowka" — the visible,
# worst-case (real −inflation) sink.
TAX_SHELTER_ORDER = ("ikze", "ike", "oipe")
TAX_SHELTER_FLAG = {"ikze": "use_ikze", "ike": "use_ike", "oipe": "use_oipe"}

# Accounts a user can assign a monthly-savings share to. "gotowka" is never
# here — it is the implicit reservoir for leftovers. Payroll/employer vehicles
# (ZUS, PPK, PPE) cannot receive discretionary savings.
ALLOCATABLE_ACCOUNTS = (
    "broker",
    "ikze",
    "ike",
    "oipe",
    "oki_inw",
    "oki_osk",
    "krypto",
    "lokata",
    "obligacje",
)

DEFAULT_PLAN_END = 96  # exclusive — plan covers ages up to 95
DEFAULT_ZUS_ROI = 0.05


class WizardAnswers(BaseModel):
    gender: Literal["k", "m"] = "m"
    age_now: int = Field(default=30, ge=0, le=110)
    employment: Literal["etat", "b2b", "niepracujacy"] = "etat"
    gross_monthly: float = Field(default=0.0, ge=0.0)
    # "net" means gross_monthly carries a take-home amount (etat only); the
    # planner converts it to gross once, before any solver loop.
    salary_mode: Literal["gross", "net"] = "gross"

    # Current capital per account ("zus:ofe" allowed alongside accounts).
    capital: dict[str, float] = Field(default_factory=dict)

    use_zus: bool = True
    ofe_member: bool = False
    use_ppk: bool = False
    # Saldo PPK/PPE może istnieć bez bieżących wpłat (np. PPE byłego
    # pracodawcy). ``use_*`` oznacza samo konto, a ``*_contributions`` —
    # czy w obecnej pracy nadal trafiają do niego składki.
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
    use_krypto: bool = False
    use_lokata: bool = False
    use_obligacje: bool = False
    use_broker: bool = False
    use_nieruchomosc: bool = False

    # Parametry B2B (Asystent):
    b2b_tax_form: Literal["ryczalt", "liniowy", "skala"] | None = None
    b2b_lump_rate: float = Field(default=0.12, ge=0.0, le=0.5)
    b2b_zus_mode: Literal["duzy", "maly", "ulga", "custom"] = "duzy"
    b2b_custom_zus_base: float = Field(default=5652.0, ge=0.0, le=1e8)
    b2b_costs_monthly: float = Field(default=0.0, ge=0.0, le=1e8)
    b2b_sickness: bool = False
    # None = stare plany (tryb stały); 0 = pełny ZUS; >0 = ulga przez X mies.
    b2b_zus_months_left: int | None = Field(default=None, ge=0, le=36)
    # Wewnętrzny horyzont do uśrednienia ulgi; ustawiany w build_stages.
    b2b_zus_horizon_months: int = Field(default=12, ge=1, le=1200, exclude=True)

    # Sabbatical / Coast FIRE / Barista FIRE (część etatu przed pełnym FIRE):
    semi_fire_enabled: bool = False
    semi_fire_mode: Literal["coast", "barista"] = "coast"
    semi_fire_age: int | None = Field(default=None, ge=0, le=110)
    semi_fire_net_monthly: float = Field(default=0.0, ge=0.0, le=1e8)
    semi_fire_savings_monthly: float = Field(default=0.0, ge=0.0, le=1e8)

    # Zobowiązania czasowe (kredyt, alimenty, czynsz) i Nieruchomość inwestycyjna:
    obligations: list[TemporaryObligation] = Field(default_factory=list, max_length=20)
    mortgage_monthly: float = Field(default=0.0, ge=0.0, le=1e7)
    mortgage_end_age: int | None = Field(default=None, ge=0, le=120)
    redirect_mortgage_to_savings: bool = True
    real_estate_rental_monthly: float = Field(default=0.0, ge=0.0, le=1e7)
    real_estate_liquidation_age: int | None = Field(default=None, ge=0, le=120)

    # Własne nazwy kont (np. {"lokata": "Lokata mBank", "lokata:2": "Lokata PKO"}):
    custom_names: dict[str, str] = Field(default_factory=dict)

    retire_early_age: int | None = Field(default=None, ge=0, le=110)
    retirement_age: int | None = Field(default=None, ge=0, le=110)
    # Wiek rozpoczęcia pobierania ZUS. None = wiek ustawowy. Wcześniej niż
    # ustawowy jest przycinany; później wydłuża etap portfela (deferral).
    zus_start_age: int | None = Field(default=None, ge=0, le=110)
    plan_end_age: int = Field(default=DEFAULT_PLAN_END, ge=1, le=120)
    # Minimalny majątek netto na koniec horyzontu (spadek/rezerwa). Solver
    # maksymalizuje wypłatę przy tym ograniczeniu; 0 = wydać wszystko.
    bequest_target: float = Field(default=0.0, ge=0.0, le=1e9)

    savings: float = Field(default=1000.0, ge=0.0)

    # Preferencja z kroku „Priorytety” (tylko ścieżka 1): stały budżet
    # (max-min) albo najwyższa suma wypłat przy stałej miesięcznej kwocie.
    optimization_objective: Literal["payout", "total"] = "payout"
    # Profil ryzyka ogranicza nowe wpłaty (nie istniejący portfel).
    risk_profile: Literal["spokojny", "zrownowazony", "dynamiczny"] = "zrownowazony"

    strategy: Literal["konserwatywna", "zbilansowana", "agresywna", "manualna"] = "zbilansowana"
    assumptions: Literal["konserwatywne", "realne", "optymistyczne"] = "realne"
    life_expectancy_growth_months_per_year: float | None = Field(default=None, ge=0.0, le=5.0)
    # Server-injected saved config. Wizard endpoints overwrite it from the
    # user's saved configuration; None keeps the legacy built-in preset path.
    base_config: TaxConfig | None = None
    roi_overrides: dict[str, float] = Field(default_factory=dict)

    # Monthly-savings shares (%) per allocatable account. Money NOT assigned
    # here (or exceeding a shelter's annual limit) lands in "gotowka".
    allocations: dict[str, float] = Field(default_factory=dict)
    # Rodzaj inwestycji wewnątrz IKE/IKZE/OIPE (jeden na wrapper).
    wrapper_vehicles: dict[str, str] = Field(default_factory=dict)

    @field_validator("base_config", mode="before")
    @classmethod
    def _backfill_saved_config(cls, value):
        if isinstance(value, dict):
            return backfill_tax_config(dict(value))
        return value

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

    def effective_obligations(self) -> list[TemporaryObligation]:
        if self.obligations:
            return list(self.obligations)
        if self.mortgage_monthly > 0 and self.mortgage_end_age is not None:
            return [
                TemporaryObligation(
                    name="Kredyt hipoteczny",
                    monthly=self.mortgage_monthly,
                    start_age=0,
                    end_age=self.mortgage_end_age,
                    redirect_to_savings=self.redirect_mortgage_to_savings,
                )
            ]
        return []


MIN_TARGET_MONTHLY = 500.0


class WizardPlanRequest(BaseModel):
    path: Literal[1, 2, 3]
    target_monthly: float | None = Field(default=None, ge=0.0)
    answers: WizardAnswers
    # True uruchamia optymalizator wieku ZUS / mixu IKE-IKZE (ścieżka 1).
    optimize: bool = False

    @model_validator(mode="after")
    def _validate_target(self) -> "WizardPlanRequest":
        if (
            self.path != 1
            and self.target_monthly is not None
            and self.target_monthly < MIN_TARGET_MONTHLY
        ):
            raise ValueError(
                f"Cel budżetu musi wynosić co najmniej {MIN_TARGET_MONTHLY:.0f} zł/mies."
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
                f"Cel budżetu musi wynosić co najmniej {MIN_TARGET_MONTHLY:.0f} zł/mies."
            )
        return self


class SalaryPreviewRequest(BaseModel):
    salary_mode: Literal["gross", "net"] = "gross"
    amount: float = Field(default=0.0, ge=0.0)
    employment: Literal["etat", "b2b", "niepracujacy"] = "etat"
    use_ppk: bool = False
    ppk_employee_pct: float = 0.02
    b2b_tax_form: Literal["ryczalt", "liniowy", "skala"] | None = None
    b2b_lump_rate: float = Field(default=0.12, ge=0.0, le=0.5)
    b2b_zus_mode: Literal["duzy", "maly", "ulga", "custom"] = "duzy"
    b2b_custom_zus_base: float = Field(default=5652.0, ge=0.0, le=1e8)
    b2b_costs_monthly: float = Field(default=0.0, ge=0.0, le=1e8)
    b2b_sickness: bool = False
    b2b_zus_months_left: int | None = Field(default=None, ge=0, le=36)
    # Anonymous wizard sessions send their locally saved config here.
    base_config: TaxConfig | None = None

    @field_validator("base_config", mode="before")
    @classmethod
    def _backfill_saved_config(cls, value):
        if isinstance(value, dict):
            return backfill_tax_config(dict(value))
        return value


class StageMetric(BaseModel):
    """Approximate monthly cash flow for one stage.

    ``monthly`` is a contribution during accumulation and a net payout
    during realization. For an overlapping supplement + ZUS period the
    supplement holds only the portfolio part and ZUS its pension part, so
    the two rows add up to the total net payout.
    """

    name: str
    stage_type: Literal["akumulacja", "realizacja"]
    start_age: int
    end_age: int
    monthly: float = 0.0


class PhaseMetric(BaseModel):
    """Non-overlapping display phase for the wizard timeline.

    ``monthly`` is an average contribution during accumulation and an average
    net payout during realization. ``portfolio_monthly`` and ``zus_monthly``
    split the payout into its two sources so the retirement phase can show a
    combined total while the stage metrics still expose the overlapping stages.
    ``part_time_monthly`` pokazuje dochód z części etatu w fazie Barista.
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
    mortgage_monthly: float = 0.0


class AccountPhase(BaseModel):
    """Zwarty okres wypłat z jednego konta (do tabeli i Gantta)."""

    account: str
    accumulation_start_age: int | None = None
    accumulation_end_age: int | None = None
    accumulation_start_balance: float = 0.0
    accumulation_annual_contribution: float = 0.0
    accumulation_total_contributions: float = 0.0
    accumulation_end_balance: float = 0.0
    accumulation_growth: float = 0.0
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
    """Jeden etap akumulacji danego konta (do Gantta i tabeli)."""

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
    """Transfer kapitału między kontami (np. wcześniejszy zwrot IKZE)."""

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
    """Wynik planu; ``min_monthly`` i ``mean_monthly`` to budżet na życie
    po zobowiązaniach, a nie suma wypłat z portfela."""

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
    bequest_target: float = 0.0
    bequest_met: bool = True
    warnings: list[str] = Field(default_factory=list)
    stage_metrics: list[StageMetric] = Field(default_factory=list)
    phase_metrics: list[PhaseMetric] = Field(default_factory=list)
    account_phases: list[AccountPhase] = Field(default_factory=list)
    accumulation_phases: list[AccumulationPhase] = Field(default_factory=list)
    capital_transfers: list[CapitalTransfer] = Field(default_factory=list)
    chart: ProjectionChart = Field(default_factory=ProjectionChart)


class PlanSolved(BaseModel):
    savings_monthly: float | None = None
    savings_pct: float | None = None
    retire_early_age: int | None = None
    feasible: bool = True
    note: str = ""


class ScenarioSummary(BaseModel):
    assumptions: Literal["konserwatywne", "realne", "optymistyczne"]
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
    # Wynik optymalizatora (dict, żeby planner nie importował optimizer.py).
    optimization: dict | None = None


def _retirement_age(a: WizardAnswers, config) -> int:
    """Resolve pension age: explicit answer or ZUS default by gender."""
    if a.retirement_age is not None:
        return a.retirement_age
    return config.zus.wiek_emerytalny_k if a.gender == "k" else config.zus.wiek_emerytalny_m


def _savings_monthly(a: WizardAnswers) -> float:
    return a.savings


def _answers_net_monthly(a: WizardAnswers) -> float | None:
    """Net pay for an etat or B2B (when b2b_tax_form is specified)."""
    if a.gross_monthly <= 0:
        return None
    if a.employment == "etat":
        ppk_pct = a.ppk_employee_pct if (a.use_ppk and a.ppk_contributions) else 0.0
        return net_from_gross(
            a.gross_monthly, _config_for_answers(a), ppk_pct=ppk_pct
        )
    if a.employment == "b2b" and a.b2b_tax_form in ("ryczalt", "liniowy", "skala"):
        return b2b_net_from_gross(
            a.gross_monthly,
            _config_for_answers(a),
            tax_form=a.b2b_tax_form,
            lump_rate=a.b2b_lump_rate,
            zus_mode=a.b2b_zus_mode,
            custom_zus_base=a.b2b_custom_zus_base,
            costs_monthly=a.b2b_costs_monthly,
            sickness=a.b2b_sickness,
            zus_months_left=a.b2b_zus_months_left,
        )
    return None


def _normalize_salary(a: WizardAnswers) -> WizardAnswers:
    """Convert a net declaration to gross once, before planning/solving."""
    if a.salary_mode != "net":
        return a
    if a.employment == "etat":
        ppk_pct = a.ppk_employee_pct if (a.use_ppk and a.ppk_contributions) else 0.0
        gross = gross_from_net(
            a.gross_monthly, _config_for_answers(a), ppk_pct=ppk_pct
        )
        return a.model_copy(update={"gross_monthly": gross, "salary_mode": "gross"})
    if a.employment == "b2b" and a.b2b_tax_form in ("ryczalt", "liniowy", "skala"):
        gross = b2b_gross_from_net(
            a.gross_monthly,
            _config_for_answers(a),
            tax_form=a.b2b_tax_form,
            lump_rate=a.b2b_lump_rate,
            zus_mode=a.b2b_zus_mode,
            custom_zus_base=a.b2b_custom_zus_base,
            costs_monthly=a.b2b_costs_monthly,
            sickness=a.b2b_sickness,
            zus_months_left=a.b2b_zus_months_left,
        )
        return a.model_copy(update={"gross_monthly": gross, "salary_mode": "gross"})
    return a.model_copy(update={"salary_mode": "gross"})


def estimate_pool_monthly(
    a: WizardAnswers, path: int = 1, target_monthly: float | None = None
) -> float:
    """Monthly savings pool: direct for paths 1/3, solved from target for path 2."""
    a = _normalize_salary(a)
    if path == 2 and target_monthly is not None and target_monthly > 0:
        na = a.model_copy(deep=True)
        if not na.allocations:
            na.allocations = suggest_allocations(
                na, _config_for_answers(na), max(12_000.0, target_monthly * 12.0)
            )
        amount, _ = _solve_savings(na, target_monthly)
        return round(amount, 2)
    return _savings_monthly(a)


def _apply_scenario_modifier(config: TaxConfig, modifier: ScenarioModifier) -> TaxConfig:
    """Nakłada delty rynkowe bessy/hossy na globalny (lub zapisany) config."""
    data = config.model_dump()
    inflation = data["inflation"] + modifier.inflation_delta
    data["inflation"] = max(-0.99, min(2.0, inflation))

    if modifier.prog_indexation_full:
        data["prog_indexation"] = None
    elif (
        modifier.prog_indexation_delta is not None
        and data["prog_indexation"] is not None
    ):
        data["prog_indexation"] = data["prog_indexation"] + modifier.prog_indexation_delta

    data["zus"]["waloryzacja_skladek"] = max(
        0.0,
        min(2.0, data["zus"]["waloryzacja_skladek"] + modifier.zus_skladki_delta),
    )
    data["zus"]["waloryzacja_swiadczenia"] = max(
        0.0,
        min(2.0, data["zus"]["waloryzacja_swiadczenia"] + modifier.zus_swiadczenie_delta),
    )

    if modifier.oki_rate_delta:
        data["oki_rate_2027"] = max(
            0.0, data["oki_rate_2027"] + modifier.oki_rate_delta
        )
        from_2028 = data["oki_rate_from_2028"]
        if from_2028 is None:
            from_2028 = max(
                data["oki_rate_floor"],
                data["oki_nbp_tax_rate"] * data["oki_nbp_reference_rate"],
            )
        data["oki_rate_from_2028"] = max(0.0, from_2028 + modifier.oki_rate_delta)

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


def _config_for_answers(a: WizardAnswers) -> TaxConfig:
    config = (
        a.base_config.model_copy(deep=True)
        if a.base_config is not None
        else default_config()
    )
    if a.assumptions == "konserwatywne":
        config = _apply_scenario_modifier(config, config.scenarios.bear)
    elif a.assumptions == "optymistyczne":
        config = _apply_scenario_modifier(config, config.scenarios.bull)
    if a.life_expectancy_growth_months_per_year is not None:
        config.longevity.growth_months_per_year = a.life_expectancy_growth_months_per_year
    return config


def resolve_config(a: WizardAnswers) -> TaxConfig:
    """Effective config for one assistant run (saved base + scenario deltas)."""
    return _config_for_answers(a)


def _allowed_wrapper_vehicles(config: TaxConfig, wrapper: str) -> list[str]:
    allowed = config.wrapper_vehicle_options.get(wrapper, [])
    return [v for v in allowed if v in config.wrapper_vehicles]


def _vehicle_risk_class(config: TaxConfig, vehicle: str | None) -> str:
    rules = config.wrapper_vehicles.get(vehicle or "")
    return rules.risk_class if rules is not None else "market"


def _vehicle_roi(config: TaxConfig, vehicle: str | None, fallback: float = 0.04) -> float:
    rules = config.wrapper_vehicles.get(vehicle or "")
    return rules.default_roi if rules is not None else fallback


def _wrapper_vehicle(a: WizardAnswers, name: str, config: TaxConfig) -> str | None:
    """Rodzaj inwestycji dla wrappera: jawny wybór albo sensowny default."""
    base = base_account_key(name)
    if base not in WRAPPER_ACCOUNTS:
        return None
    allowed = _allowed_wrapper_vehicles(config, base)
    explicit = a.wrapper_vehicles.get(base)
    if explicit in allowed:
        return explicit
    preferences = {
        "spokojny": ("savings", "fund", "broker"),
        "zrownowazony": ("broker", "fund", "savings"),
        "dynamiczny": ("broker", "fund", "savings"),
    }
    for vehicle in preferences.get(a.risk_profile, ("broker", "fund", "savings")):
        if vehicle in allowed:
            return vehicle
    return allowed[0] if allowed else None


def _roi(a: WizardAnswers, name: str, config: TaxConfig | None = None) -> float:
    base = base_account_key(name)
    if name in a.roi_overrides:
        return a.roi_overrides[name]
    if base in a.roi_overrides:
        return a.roi_overrides[base]
    if config is not None:
        if base in WRAPPER_ACCOUNTS:
            vehicle = _wrapper_vehicle(a, base, config)
            if vehicle is not None:
                return _vehicle_roi(config, vehicle)
        rules = config.get_account_rules(name)
        if rules is not None:
            return rules.default_roi
    return 0.04


def allocation_asset_mix(
    a: WizardAnswers,
    config: TaxConfig,
    allocations: dict[str, float] | None = None,
) -> dict[str, float]:
    """Udział klas aktywów w nowych wpłatach (safe/market/high), w procentach."""
    mix = {"safe": 0.0, "market": 0.0, "high": 0.0}
    for name, weight in (allocations or a.allocations).items():
        value = max(0.0, float(weight or 0.0))
        if value <= 0:
            continue
        base = base_account_key(name)
        if base in WRAPPER_ACCOUNTS:
            vehicle = _wrapper_vehicle(a, base, config)
            risk = _vehicle_risk_class(config, vehicle)
        elif base == "krypto":
            risk = "high"
        elif base in ("broker", "oki_inw"):
            risk = "market"
        else:
            risk = "safe"
        mix[risk] = mix.get(risk, 0.0) + value
    return {key: round(value, 2) for key, value in mix.items()}


def _with_basis(name: str) -> bool:
    return base_account_key(name) in ("broker", "obligacje", "krypto", "ike", "oipe")


def _shelter_cap(a: WizardAnswers, config, name: str) -> float:
    base = base_account_key(name)
    limits = config.limits
    if base == "ikze":
        return limits.ikze_annual_self_employed if a.employment == "b2b" else limits.ikze_annual
    if base == "ike":
        return limits.ike_annual
    if base == "oipe":
        return limits.oipe_annual
    return 0.0


TINY_CASH_ANNUAL = 120.0


def _resolve_allocation(a: WizardAnswers, config, annual_pool: float) -> dict[str, float]:
    """Split the discretionary pool by user weights; shelters cap at annual
    limits; whatever is not assigned stays in "gotowka" (the visible sink).

    Resztki zaokrągleń poniżej 10 zł/mies. nie tworzą konta gotówki — dokładamy
    je do największego konta bez limitu, żeby nie straszyć użytkownika
    „2 zł/rok w gotówce”.
    """
    alloc: dict[str, float] = {}
    used_by_base: dict[str, float] = {}
    for inst, weight in a.allocations.items():
        target = annual_pool * weight / 100.0
        base = base_account_key(inst)
        cap = _shelter_cap(a, config, inst)
        if cap:
            cap = max(0.0, cap - used_by_base.get(base, 0.0))
        contrib = min(target, cap) if cap else target
        if contrib > 1e-6:
            alloc[inst] = round(contrib, 2)
            used_by_base[base] = used_by_base.get(base, 0.0) + contrib
    used = sum(alloc.values())
    overflow = max(0.0, annual_pool - used)
    if overflow > TINY_CASH_ANNUAL:
        alloc["gotowka"] = round(overflow, 2)
    elif overflow > 1e-6 and alloc:
        uncapped = [name for name in alloc if _shelter_cap(a, config, name) <= 0]
        if uncapped:
            biggest = max(uncapped, key=lambda name: alloc[name])
            alloc[biggest] = round(alloc[biggest] + overflow, 2)
    return alloc


def _ikze_taxable_income(a: WizardAnswers, config: TaxConfig, gross: float) -> float:
    """Roczny dochód do ulgi IKZE (skala PIT) dla etatu/B2B."""
    gross = max(0.0, gross)
    if gross <= 0:
        return 0.0
    if a.employment == "etat":
        return etat_taxable_income(gross, config)
    if a.employment == "b2b" and a.b2b_tax_form == "skala":
        _base, social_m = b2b_social_timeboxed(
            a.b2b_zus_mode,
            a.b2b_zus_months_left,
            MONTHS_PER_YEAR,
            config,
            a.b2b_custom_zus_base,
            sickness=a.b2b_sickness,
        )
        annual_income = max(0.0, gross - a.b2b_costs_monthly) * MONTHS_PER_YEAR
        return max(0.0, annual_income - social_m * MONTHS_PER_YEAR)
    return 0.0


def _ikze_deduction_rate(a: WizardAnswers, config: TaxConfig) -> float:
    """Średnia ulga PIT od wpłaty IKZE (0–1) — do progu IKZE vs IKE."""
    gross = max(0.0, a.gross_monthly)
    if gross <= 0:
        return 0.0
    if a.employment == "b2b" and a.b2b_tax_form == "liniowy":
        return 0.19
    if a.employment == "b2b" and a.b2b_tax_form == "ryczalt":
        return max(0.0, a.b2b_lump_rate)
    income = _ikze_taxable_income(a, config, gross)
    limit = (
        config.limits.ikze_annual_self_employed
        if a.employment == "b2b"
        else config.limits.ikze_annual
    )
    if income <= 0 or limit <= 0:
        return 0.0
    before = scale_tax(income, **config.scale_kwargs())
    after = scale_tax(max(0.0, income - limit), **config.scale_kwargs())
    return max(0.0, before - after) / limit


def _prefer_ikze(a: WizardAnswers, config: TaxConfig) -> bool:
    """IKZE przed IKE, gdy ulga bije 10% ryczałtu (z reinwestycją w IKE/OIPE)."""
    return _ikze_deduction_rate(a, config) > IKZE_BREAKEVEN_RATE


def _shelter_order(
    a: WizardAnswers, active: set[str], config: TaxConfig
) -> list[str]:
    """Priority order for filling the annual pool into tax-sheltered accounts.

    Shelters are opened even when the user does not hold them yet — that is the
    point of the suggestion. The strategy decides which shelters are considered
    (OIPE only in the aggressive one unless already held); the IKZE/IKE order
    depends on whether the IKZE deduction beats the 10% exit lump sum. The
    amount above the limits is split by STRATEGY_MIX."""
    strat_key = "zbilansowana" if a.strategy == "manualna" else a.strategy
    order = list(STRATEGY_SHELTER_ORDER[strat_key])
    if not _prefer_ikze(a, config) and "ike" in order and "ikze" in order:
        order.remove("ike")
        order.insert(order.index("ikze"), "ike")
    order += [n for n in TAX_SHELTER_ACCOUNTS if n in active and n not in order]
    return order


def suggest_priority(a: WizardAnswers, config) -> list[str]:
    """Ordered list of accounts the strategy funds — without amounts or shares.

    Used by the wizard to show the priority path on strategy cards, so the card
    does not repeat the proposed split. The list includes shelters even when the
    user does not hold them yet (the suggestion opens them) and the strategy's
    overflow accounts in STRATEGY_MIX order."""
    a = _normalize_salary(a)
    strat_key = "zbilansowana" if a.strategy == "manualna" else a.strategy
    active = {n for n in ALLOCATABLE_ACCOUNTS if _account_present(a, n, {})}
    order = _shelter_order(a, active, config)
    for name in STRATEGY_MIX.get(strat_key, {}):
        if name not in order:
            order.append(name)
    return order


def _target_asset_mix(a: WizardAnswers, config: TaxConfig) -> tuple[float, float, float]:
    """Cel profilu: (safe, market, high) w procentach całej puli."""
    profile = config.risk_profiles.get(a.risk_profile) or config.risk_profiles["zrownowazony"]
    high = max(0.0, min(profile.max_crypto * 100.0, 100.0 - profile.min_safe * 100.0))
    market = max(
        0.0,
        min(
            profile.max_market * 100.0,
            100.0 - profile.min_safe * 100.0 - high,
        ),
    )
    safe = max(0.0, 100.0 - high - market)
    return safe, market, high


def _oki_exemption_room(a: WizardAnswers, config: TaxConfig) -> tuple[float, float]:
    """Wolne miejsce w uldze OKI: (limit łączny, limit oszczędnościowy).

    Bierzemy istniejące salda OKI z odpowiedzi użytkownika. To przybliżenie:
    limit dotyczy średniego rocznego stanu, ale dla sugestii bieżące saldo
    jest wystarczające i konserwatywne.
    """
    total_limit = max(
        (
            rules.asset_exemption
            for name in ("oki_inw", "oki_osk")
            if (rules := config.get_account_rules(name)) is not None
        ),
        default=0.0,
    )
    savings_rules = config.get_account_rules("oki_osk")
    savings_limit = savings_rules.asset_exemption if savings_rules else 0.0
    existing_total = sum(
        value
        for name, value in a.capital.items()
        if base_account_key(name) in ("oki_inw", "oki_osk")
    )
    existing_savings = sum(
        value
        for name, value in a.capital.items()
        if base_account_key(name) == "oki_osk"
    )
    return (
        max(0.0, total_limit - existing_total),
        max(0.0, savings_limit - existing_savings),
    )


def _add_taxable_market(
    amounts: dict[str, float],
    share: float,
    annual_pool: float,
    profile,
    oki_rooms: dict[str, float] | None = None,
) -> None:
    if share <= 1e-6:
        return
    if annual_pool * share / 100.0 < MIX_MIN_ANNUAL:
        amounts["broker"] = amounts.get("broker", 0.0) + share
        return
    single_cap = max(0.0, profile.max_single_taxable * 100.0)
    oki_room = (oki_rooms or {}).get("total", 0.0)
    oki_cap = min(
        single_cap,
        oki_room / annual_pool * 100.0 if annual_pool > 0 else 0.0,
    )
    broker = min(share, single_cap)
    rest = share - broker
    oki = min(rest, oki_cap)
    rest -= oki
    if broker > 1e-6:
        amounts["broker"] = amounts.get("broker", 0.0) + broker
    if oki > 1e-6:
        amounts["oki_inw"] = amounts.get("oki_inw", 0.0) + oki
        if oki_rooms is not None:
            oki_rooms["total"] = max(
                0.0, oki_rooms.get("total", 0.0) - oki / 100.0 * annual_pool
            )
    if rest > 1e-6:
        # Profil ogranicza pojedyncze konto taxable. Reszta, której nie da się
        # ulokować w OKI, trafia do gotówki (widoczny, bezpieczny sink), a nie
        # ponad limit brokera.
        amounts["gotowka"] = amounts.get("gotowka", 0.0) + rest


def _add_taxable_safe(
    amounts: dict[str, float],
    share: float,
    annual_pool: float,
    oki_rooms: dict[str, float] | None = None,
) -> None:
    if share <= 1e-6:
        return
    if annual_pool * share / 100.0 < MIX_MIN_ANNUAL:
        amounts["obligacje"] = amounts.get("obligacje", 0.0) + share
        return
    rooms = oki_rooms or {}
    oki_room = min(rooms.get("total", 0.0), rooms.get("savings", 0.0))
    oki_share = min(
        share * 20.0 / 100.0,
        oki_room / annual_pool * 100.0 if annual_pool > 0 else 0.0,
    )
    safe_rest = share - oki_share
    for name, pct in (("obligacje", 50.0), ("lokata", 30.0)):
        part = safe_rest * pct / 80.0
        if part > 1e-6:
            amounts[name] = amounts.get(name, 0.0) + part
    if oki_share > 1e-6:
        amounts["oki_osk"] = amounts.get("oki_osk", 0.0) + oki_share
        if oki_rooms is not None:
            amount = oki_share / 100.0 * annual_pool
            oki_rooms["total"] = max(0.0, oki_rooms.get("total", 0.0) - amount)
            oki_rooms["savings"] = max(
                0.0, oki_rooms.get("savings", 0.0) - amount
            )


def suggest_allocation_plan(
    a: WizardAnswers, config: TaxConfig, annual_pool: float
) -> tuple[dict[str, float], dict[str, str]]:
    """Podział puli wg profilu i limitów wrapperów.

    Najpierw bezpieczne aktywa wypełniają IKZE (ulga), potem IKE, jeśli IKZE
    nie mieści całej bezpiecznej części. Reszta IKE idzie na rynek. Dzięki
    temu rola IKE zależy od limitu IKZE i wielkości puli, a nie od etykiety
    profilu. Mała pula (< MIX_MIN_ANNUAL) trafia do jednego wrappera, żeby nie
    mnożyć wpłat.
    """
    if annual_pool <= 0:
        return {}, {}
    a = _normalize_salary(a)
    profile = config.risk_profiles.get(a.risk_profile) or config.risk_profiles["zrownowazony"]
    safe_target, market_target, high_target = _target_asset_mix(a, config)
    oki_total_room, oki_savings_room = _oki_exemption_room(a, config)
    oki_rooms = {"total": oki_total_room, "savings": oki_savings_room}

    if annual_pool < MIX_MIN_ANNUAL:
        active = {n for n in ALLOCATABLE_ACCOUNTS if _account_present(a, n, {})}
        order = _shelter_order(a, active, config)
        if not order:
            return {}, {}
        preference = (
            ("savings", "fund", "broker")
            if safe_target >= market_target
            else ("broker", "fund", "savings")
        )
        small_amounts: dict[str, float] = {}
        small_vehicles: dict[str, str] = {}
        remaining = annual_pool
        for name in order:
            if remaining <= 1e-6:
                break
            allowed = _allowed_wrapper_vehicles(config, name)
            vehicle = next((v for v in preference if v in allowed), None)
            cap = _shelter_cap(a, config, name)
            if vehicle is None or cap <= 0:
                continue
            take = min(cap, remaining)
            if take <= 1e-6:
                continue
            small_amounts[name] = round(take / annual_pool * 100.0, 2)
            small_vehicles[name] = vehicle
            remaining -= take
        if remaining > 1e-6:
            small_amounts["gotowka"] = round(remaining / annual_pool * 100.0, 2)
        drift = 100.0 - sum(small_amounts.values())
        if abs(drift) > 1e-6 and small_amounts:
            biggest = max(small_amounts, key=small_amounts.__getitem__)
            small_amounts[biggest] = round(small_amounts[biggest] + drift, 2)
        return small_amounts, small_vehicles

    amounts: dict[str, float] = {}
    vehicles: dict[str, str] = {}
    caps = {
        name: _shelter_cap(a, config, name) / annual_pool * 100.0
        for name in WRAPPER_ACCOUNTS
    }

    # Specjaliści: IKZE (ulga) i OIPE (jeśli kiedyś dopuści safe) na bezpieczne.
    safe_left = safe_target
    for name in ("ikze", "oipe"):
        if safe_left <= 1e-6:
            break
        if name not in caps or caps[name] <= 1e-6:
            continue
        if "savings" not in _allowed_wrapper_vehicles(config, name):
            continue
        take = min(caps[name], safe_left)
        if take > 1e-6:
            amounts[name] = amounts.get(name, 0.0) + take
            vehicles[name] = "savings"
            safe_left -= take

    # Specjaliści rynkowi: OIPE (funduszowe) przed taxable; IKZE zwykle safe.
    market_left = market_target

    # IKE jest buforem. Najpierw decydujemy, czy dostaje safe, czy market —
    # dopiero potem wypełniamy OIPE, żeby OIPE nie było preferowane nad IKE
    # tylko dlatego, że zostało wypełnione wcześniej.
    if "ike" in caps and caps["ike"] > 1e-6 and "ike" not in vehicles:
        allowed = _allowed_wrapper_vehicles(config, "ike")
        safe_vehicle = "savings" if "savings" in allowed else None
        market_vehicle = (
            "broker" if "broker" in allowed else ("fund" if "fund" in allowed else None)
        )
        choose_market = False
        if safe_vehicle is None:
            choose_market = True
        elif market_vehicle is not None:
            if safe_left <= 1e-6:
                choose_market = True
            elif safe_left < SMALL_SAFE_SHARE and market_left > safe_left:
                choose_market = True
        if choose_market and market_vehicle is not None:
            take = min(caps["ike"], market_left)
            if take > 1e-6:
                amounts["ike"] = amounts.get("ike", 0.0) + take
                vehicles["ike"] = market_vehicle
                market_left -= take
        elif safe_vehicle is not None:
            take = min(caps["ike"], safe_left)
            if take > 1e-6:
                amounts["ike"] = amounts.get("ike", 0.0) + take
                vehicles["ike"] = safe_vehicle
                safe_left -= take

    # OIPE (domyślnie funduszowe) dopiero po IKE. IKZE jest zwykle zajęte
    # przez safe; jeśli nie, może dostać resztę rynku.
    for name in ("oipe", "ikze"):
        if market_left <= 1e-6:
            break
        if name in vehicles or name not in caps or caps[name] <= 1e-6:
            continue
        allowed = _allowed_wrapper_vehicles(config, name)
        market_vehicle = (
            "broker" if "broker" in allowed else ("fund" if "fund" in allowed else None)
        )
        if market_vehicle is None:
            continue
        take = min(caps[name], market_left)
        if take > 1e-6:
            amounts[name] = amounts.get(name, 0.0) + take
            vehicles[name] = market_vehicle
            market_left -= take

    if high_target > 1e-6:
        amounts["krypto"] = amounts.get("krypto", 0.0) + high_target
    if market_left > 1e-6:
        _add_taxable_market(
            amounts, market_left, annual_pool, profile, oki_rooms
        )
    if safe_left > 1e-6:
        _add_taxable_safe(amounts, safe_left, annual_pool, oki_rooms)

    total = sum(amounts.values())
    if total <= 0:
        return {}, {}
    out = {name: round(value, 2) for name, value in amounts.items() if value > 1e-6}
    drift = 100.0 - sum(out.values())
    if abs(drift) > 1e-6 and out:
        biggest = max(out, key=out.__getitem__)
        out[biggest] = round(out[biggest] + drift, 2)
    return out, vehicles


def suggest_allocations(a: WizardAnswers, config, annual_pool: float) -> dict[str, float]:
    """Backward-compatible wrapper: tylko udziały, bez rodzajów inwestycji."""
    allocations, _vehicles = suggest_allocation_plan(a, config, annual_pool)
    return allocations


def _investment_used(a: WizardAnswers, name: str) -> bool:
    base = base_account_key(name)
    flag = {
        "broker": "use_broker",
        "lokata": "use_lokata",
        "obligacje": "use_obligacje",
        "krypto": "use_krypto",
        "oki_inw": "use_oki_inw",
        "oki_osk": "use_oki_osk",
        "nieruchomosc": "use_nieruchomosc",
    }.get(name if name == base else "")
    if flag is not None:
        return bool(getattr(a, flag, False))
    if name in TAX_SHELTER_FLAG:
        return bool(getattr(a, TAX_SHELTER_FLAG[name]))
    return False


def _account_present(a: WizardAnswers, name: str, alloc: dict[str, float]) -> bool:
    """Account should appear in the accum stage: any capital, funded share or use flag."""
    if a.capital.get(name, 0.0) > 0:
        return True
    if alloc.get(name, 0.0) > 0:
        return True
    return _investment_used(a, name)


def _base_account(a: WizardAnswers, name: str, starting: float, roi) -> dict:
    cfg: dict = {
        "starting_balance": starting,
        "roi": roi,
    }
    if name in a.custom_names and a.custom_names[name].strip():
        cfg["custom_name"] = a.custom_names[name].strip()
    if _with_basis(name):
        cfg["cost_basis_enabled"] = True
        cfg["cost_basis"] = starting
    return cfg


def _b2b_zus_base(a: WizardAnswers, config: TaxConfig) -> float:
    base, _social = b2b_social_timeboxed(
        a.b2b_zus_mode,
        a.b2b_zus_months_left,
        a.b2b_zus_horizon_months,
        config,
        a.b2b_custom_zus_base,
        sickness=a.b2b_sickness,
    )
    return base


def _ikze_regime_for_answers(a: WizardAnswers) -> tuple[str, float]:
    if a.employment == "b2b":
        if a.b2b_tax_form == "liniowy":
            return "flat_19", 0.19
        if a.b2b_tax_form == "ryczalt":
            return "lump_sum", a.b2b_lump_rate
    return "scale", 0.12


def _build_accum_stage_accounts(
    a: WizardAnswers,
    config: TaxConfig,
    inv_names: list[str],
    alloc: dict[str, float],
    cash_present: bool,
    employed: bool,
    gross: float,
    zus_base_override: float | None = None,
    include_starting: bool = True,
    payroll_contributions: bool = True,
) -> dict[str, AccountConfig]:
    accum_accounts: dict[str, AccountConfig] = {}
    regime, lump_rate = _ikze_regime_for_answers(a)
    for name in inv_names:
        starting = a.capital.get(name, 0.0) if include_starting else 0.0
        contrib = alloc.get(name, 0.0)
        cfg = _base_account(a, name, starting, _roi(a, name, config))
        cfg["annual_contribution"] = contrib
        if name == "ikze":
            cfg["ikze_limit"] = "self_employed" if a.employment == "b2b" else "etat"
            cfg["monthly_base"] = gross
            cfg["ikze_tax_regime"] = regime
            cfg["ikze_lump_sum_rate"] = lump_rate
            if regime == "scale":
                cfg["ikze_income_annual"] = _ikze_taxable_income(a, config, gross)
        accum_accounts[name] = AccountConfig(**cfg)
    if a.use_nieruchomosc or a.capital.get("nieruchomosc", 0.0) > 0:
        re_start = a.capital.get("nieruchomosc", 0.0) if include_starting else 0.0
        re_cfg = _base_account(a, "nieruchomosc", re_start, _roi(a, "nieruchomosc", config))
        re_cfg["rental_income_monthly"] = a.real_estate_rental_monthly
        re_cfg["liquidation_age"] = a.real_estate_liquidation_age
        accum_accounts["nieruchomosc"] = AccountConfig(**re_cfg)
    if cash_present or alloc.get("gotowka", 0.0) >= TINY_CASH_ANNUAL:
        accum_accounts["gotowka"] = AccountConfig(
            starting_balance=a.capital.get("gotowka", 0.0) if include_starting else 0.0,
            annual_contribution=alloc.get("gotowka", 0.0),
            roi=0.0,
        )
    ppk_active = employed and payroll_contributions and a.use_ppk and a.ppk_contributions
    ppk_present = a.use_ppk or a.capital.get("ppk", 0.0) > 0
    if ppk_present and (
        ppk_active or (include_starting and a.capital.get("ppk", 0.0) > 0)
    ):
        accum_accounts["ppk"] = AccountConfig(
            starting_balance=a.capital.get("ppk", 0.0) if include_starting else 0.0,
            monthly_base=gross if ppk_active else 0.0,
            employee_pct=a.ppk_employee_pct if ppk_active else 0.0,
            employer_pct=a.ppk_employer_pct if ppk_active else 0.0,
            state_topups=a.ppk_state_topups if ppk_active else False,
            roi=_roi(a, "ppk", config),
        )
    ppe_active = employed and payroll_contributions and a.use_ppe and a.ppe_contributions
    ppe_present = a.use_ppe or a.capital.get("ppe", 0.0) > 0
    if ppe_present and (
        ppe_active or (include_starting and a.capital.get("ppe", 0.0) > 0)
    ):
        accum_accounts["ppe"] = AccountConfig(
            starting_balance=a.capital.get("ppe", 0.0) if include_starting else 0.0,
            monthly_base=gross if ppe_active else 0.0,
            employer_pct=a.ppe_employer_pct if ppe_active else 0.0,
            annual_contribution=0.0,
            roi=_roi(a, "ppe", config),
        )
    has_zus_capital = (
        a.capital.get("zus", 0.0) > 0 or a.capital.get("zus:ofe", 0.0) > 0
    )
    if a.use_zus and (employed or has_zus_capital):
        if zus_base_override is not None:
            zus_base = zus_base_override
            zus_base_explicit = True
        elif a.employment == "b2b" and employed:
            zus_base = (
                _b2b_zus_base(a, config)
                if a.b2b_tax_form is not None or a.b2b_zus_mode != "duzy"
                else min(gross, config.zus.b2b_base_monthly)
            )
            # B2B ma zawsze jawną podstawę — także 0 zł przy uldze na start.
            zus_base_explicit = True
        else:
            zus_base = gross if employed else 0.0
            zus_base_explicit = False
        accum_accounts["zus"] = AccountConfig(
            starting_balance=a.capital.get("zus", 0.0) if include_starting else 0.0,
            starting_balance_ofe=a.capital.get("zus:ofe", 0.0) if include_starting else 0.0,
            ofe_member=a.ofe_member,
            base_override_enabled=zus_base_explicit,
            monthly_base=zus_base,
            roi=_roi(a, "zus", config),
        )
    return accum_accounts


def _boost_stage_contributions(
    stage: StageInput,
    extra_monthly: float,
    config: TaxConfig,
    gross: float,
) -> StageInput:
    """Dodaj uwolnioną kwotę do wpłat etapu, proporcjonalnie do obecnych wpłat."""
    boosted = stage.model_copy(deep=True)
    if extra_monthly <= 0:
        return boosted
    weights: dict[str, float] = {}
    for name, cfg in boosted.accounts.items():
        base = base_account_key(name)
        if base in ("ppk", "ppe", "zus"):
            continue
        monthly = _monthly_contribution(name, cfg, gross, config)
        if monthly > 0:
            weights[name] = monthly
    total = sum(weights.values())
    if total <= 0:
        # Brak zwykłych wpłat — uwolniona kwota trafia do gotówki.
        cash = boosted.accounts.get("gotowka")
        if cash is None:
            boosted.accounts["gotowka"] = AccountConfig(
                annual_contribution=round(extra_monthly * 12.0, 2),
                roi=0.0,
            )
        else:
            cash.annual_contribution = round(
                cash.annual_contribution + extra_monthly * 12.0, 2
            )
        return boosted
    for name, weight in weights.items():
        share = extra_monthly * (weight / total)
        cfg = boosted.accounts[name]
        cfg.annual_contribution = round(cfg.annual_contribution + share * 12.0, 2)
    return boosted


def _split_realization_for_obligations(
    stages: list[StageInput],
    obligations: list[TemporaryObligation],
) -> list[StageInput]:
    """Podziel etapy realizacji na granicach zobowiązań.

    Dzięki temu każdy segment ma stały zestaw aktywnych zobowiązań, a solver
    może ustawić osobny cel brutto: budżet + aktywne zobowiązania.
    """
    active = [
        obligation
        for obligation in obligations
        if obligation.monthly > 0 and obligation.end_age > obligation.start_age
    ]
    if not active:
        return list(stages)

    result: list[StageInput] = []
    for stage in stages:
        if stage.stage_type != "realizacja" or "zus" in stage.accounts:
            result.append(stage)
            continue
        boundaries = {stage.start_age, stage.end_age}
        for obligation in active:
            for boundary in (obligation.start_age, obligation.end_age):
                if stage.start_age < boundary < stage.end_age:
                    boundaries.add(int(boundary))
        points = sorted(boundaries)
        if len(points) == 2:
            result.append(stage)
            continue
        for start, end in zip(points, points[1:], strict=False):
            segment = stage.model_copy(deep=True)
            segment.start_age = start
            segment.end_age = end
            current = [
                obligation
                for obligation in active
                if obligation.start_age < end and obligation.end_age > start
            ]
            if current:
                segment.name = f"{stage.name} (z zobowiązaniem)"
            elif start > stage.start_age:
                segment.name = f"{stage.name} (po zobowiązaniu)"
            result.append(segment)
    return result


def _validate_logical_stages(stages: list[StageInput]) -> None:
    """Waliduj limit etapów użytkownika i nadaj im tożsamość logiczną.

    Limit dotyczy etapów przed ekspansją solvera; techniczne segmenty powstają
    później i nie powinny wywalać walidacji pydantic.
    """
    if len(stages) > MAX_LOGICAL_STAGES:
        raise ValueError(
            f"Plan może mieć maksymalnie {MAX_LOGICAL_STAGES} etapów. "
            "Usuń część etapów lub połącz je w jeden."
        )
    for index, stage in enumerate(stages):
        if not stage.origin_stage_id:
            stage.origin_stage_id = f"stage-{index}"


def _has_accumulation_after(stages: list[StageInput], end_age: int) -> bool:
    """Czy po zakończeniu zobowiązania jest jeszcze etap akumulacji?

    To jedyne miejsce, w którym przekierowanie uwolnionej kwoty ma pokrycie
    we wpłatach. W Baricie akumulacja kończy się na starcie części etatu,
    a w Coast trwa do pełnego FIRE — decyduje rzeczywisty harmonogram etapów.
    """
    return any(
        stage.stage_type == "akumulacja" and stage.end_age > end_age
        for stage in stages
    )


def _apply_obligation_savings(
    stages: list[StageInput],
    obligations: list[TemporaryObligation],
    a: WizardAnswers,
    config: TaxConfig,
    gross: float,
    retirement_age: int,
) -> list[StageInput]:
    """Podziel akumulację po zakończeniu zobowiązań i podnieś wpłaty.

    Zobowiązania działają w budżecie na życie; dodatkowy etap akumulacji
    pojawia się tylko wtedy, gdy użytkownik chce przekierować uwolnioną kwotę
    i zobowiązanie kończy się jeszcze przed etapem realizacji.
    """
    result = list(stages)
    relevant = sorted(
        (
            obligation
            for obligation in obligations
            if obligation.redirect_to_savings
            and obligation.monthly > 0
            and a.age_now < obligation.end_age < retirement_age
            and _has_accumulation_after(stages, obligation.end_age)
        ),
        key=lambda obligation: obligation.end_age,
    )
    for obligation in relevant:
        end_age = obligation.end_age
        for index, stage in enumerate(result):
            if stage.stage_type != "akumulacja":
                continue
            if stage.start_age == end_age:
                result[index] = _boost_stage_contributions(
                    stage, obligation.monthly, config, gross
                )
                break
            if stage.start_age < end_age < stage.end_age:
                first = stage.model_copy(deep=True)
                first.end_age = end_age
                first.name = f"{stage.name} (z zobowiązaniem)"
                second = _boost_stage_contributions(
                    stage, obligation.monthly, config, gross
                )
                second.start_age = end_age
                second.name = f"{stage.name} (po zobowiązaniu: {obligation.name})"
                result[index:index + 1] = [first, second]
                break
            if stage.end_age == end_age:
                for following in range(index + 1, len(result)):
                    if result[following].stage_type == "akumulacja":
                        result[following] = _boost_stage_contributions(
                            result[following], obligation.monthly, config, gross
                        )
                        break
                break
    return result


def build_stages(a: WizardAnswers) -> SimulationInput:
    a = _normalize_salary(a)
    obligations = a.effective_obligations()
    # Zobowiązania są teraz generyczne. Zerujemy stare pola kredytu, żeby
    # nie uruchamiały dwóch równoległych ścieżek podziału akumulacji.
    a = a.model_copy(
        update={
            "mortgage_monthly": 0.0,
            "mortgage_end_age": None,
            "redirect_mortgage_to_savings": False,
        }
    )
    config = _config_for_answers(a)
    gross = max(0.0, a.gross_monthly)
    employed = a.employment in ("etat", "b2b") and gross > 0
    statutory_retirement = _retirement_age(a, config)
    re = a.retire_early_age if a.retire_early_age is not None else statutory_retirement
    re = max(re, a.age_now)
    zus_start = a.zus_start_age if a.zus_start_age is not None else statutory_retirement
    zus_start = max(zus_start, statutory_retirement, re)
    plan_end = max(a.plan_end_age, zus_start + 1)
    annual_pool = _savings_monthly(a) * 12.0
    alloc = _resolve_allocation(a, config, annual_pool)
    cash_present = (
        a.capital.get("gotowka", 0.0) > 0
        or alloc.get("gotowka", 0.0) >= TINY_CASH_ANNUAL
    )

    stages: list[StageInput] = []

    base_inv = list(SAVINGS_ACCOUNTS + ("ike", "ikze", "oipe", "oki_inw", "oki_osk"))
    extra_instances = [
        k
        for k in list(a.capital.keys()) + list(a.allocations.keys())
        if ":" in k
        and k != "zus:ofe"
        and base_account_key(k) in base_inv
    ]
    all_candidates = list(dict.fromkeys(base_inv + extra_instances))
    inv_names = [n for n in all_candidates if _account_present(a, n, alloc)]

    semi_active = (
        a.semi_fire_enabled
        and a.semi_fire_age is not None
        and a.age_now < a.semi_fire_age < re
    )
    barista_active = semi_active and a.semi_fire_mode == "barista"
    coast_active = semi_active and a.semi_fire_mode == "coast"
    accum_end = int(a.semi_fire_age) if barista_active and a.semi_fire_age is not None else re
    a = a.model_copy(
        update={
            "b2b_zus_horizon_months": max(
                1, (accum_end - a.age_now) * MONTHS_PER_YEAR
            )
        }
    )

    has_zus_capital = (
        a.use_zus
        and (a.capital.get("zus", 0.0) > 0 or a.capital.get("zus:ofe", 0.0) > 0)
    )
    has_payroll_capital = (
        a.capital.get("ppk", 0.0) > 0 or a.capital.get("ppe", 0.0) > 0
    )
    # --- Stage A: accumulation from today until FIRE (or Barista FIRE start) ---
    if a.age_now < accum_end and (
        employed
        or annual_pool > 0
        or coast_active
        or bool(inv_names)
        or cash_present
        or has_zus_capital
        or has_payroll_capital
    ):
        if coast_active and a.semi_fire_age is not None:
            semi_age = int(a.semi_fire_age)
            redirect = (
                a.redirect_mortgage_to_savings
                and a.mortgage_monthly > 0
                and a.mortgage_end_age is not None
            )
            m_end = int(a.mortgage_end_age) if a.mortgage_end_age is not None else None

            # Faza 1: pełna praca do semi_age, z ewentualnym podziałem
            # akumulacji przy spłacie kredytu hipotecznego.
            phase1_boosted = redirect and m_end is not None and m_end <= a.age_now
            phase1_pool_monthly = _savings_monthly(a) + (
                a.mortgage_monthly if phase1_boosted else 0.0
            )
            phase1_alloc = _resolve_allocation(a, config, phase1_pool_monthly * 12.0)
            if redirect and m_end is not None and a.age_now < m_end < semi_age:
                acc1 = _build_accum_stage_accounts(
                    a,
                    config,
                    inv_names,
                    alloc,
                    cash_present,
                    employed,
                    gross,
                    include_starting=True,
                )
                if acc1:
                    stages.append(
                        StageInput(
                            stage_type="akumulacja",
                            name="Akumulacja (z kredytem)",
                            start_age=a.age_now,
                            end_age=m_end,
                            accounts=acc1,
                        )
                    )
                boosted_pool = (_savings_monthly(a) + a.mortgage_monthly) * 12.0
                boosted_alloc = _resolve_allocation(a, config, boosted_pool)
                acc1b = _build_accum_stage_accounts(
                    a,
                    config,
                    inv_names,
                    boosted_alloc,
                    cash_present,
                    employed,
                    gross,
                    include_starting=False,
                )
                if acc1b:
                    stages.append(
                        StageInput(
                            stage_type="akumulacja",
                            name="Akumulacja (po spłacie kredytu)",
                            start_age=m_end,
                            end_age=semi_age,
                            accounts=acc1b,
                        )
                    )
            else:
                acc1 = _build_accum_stage_accounts(
                    a,
                    config,
                    inv_names,
                    phase1_alloc,
                    cash_present,
                    employed,
                    gross,
                    include_starting=True,
                )
                if acc1:
                    stages.append(
                        StageInput(
                            stage_type="akumulacja",
                            name="Akumulacja do emerytury",
                            start_age=a.age_now,
                            end_age=semi_age,
                            accounts=acc1,
                        )
                    )

            # Faza 2: Coast FIRE / część etatu od semi_age do re, z ewentualnym
            # podziałem przy spłacie kredytu hipotecznego.
            coast_base_monthly = a.semi_fire_savings_monthly
            coast_pool_boosted_from_start = redirect and m_end is not None and m_end <= semi_age
            if coast_pool_boosted_from_start:
                coast_base_monthly = coast_base_monthly + a.mortgage_monthly
            coast_pool = max(0.0, coast_base_monthly) * 12.0
            coast_alloc = _resolve_allocation(a, config, coast_pool) if coast_pool > 0 else {}
            coast_gross = (
                gross_from_net(a.semi_fire_net_monthly, config)
                if a.employment == "etat" and a.semi_fire_net_monthly > 0
                else a.semi_fire_net_monthly
            )
            coast_zus = (
                _b2b_zus_base(a, config)
                if a.employment == "b2b"
                else coast_gross
            )
            if redirect and m_end is not None and semi_age < m_end < re:
                acc2 = _build_accum_stage_accounts(
                    a, config, inv_names, coast_alloc, cash_present,
                    employed and coast_gross > 0, coast_gross,
                    zus_base_override=coast_zus, include_starting=False,
                    payroll_contributions=False,
                )
                if acc2:
                    stages.append(
                        StageInput(
                            stage_type="akumulacja",
                            name="Coast FIRE (z kredytem)",
                            start_age=semi_age,
                            end_age=m_end,
                            accounts=acc2,
                        )
                    )
                boosted_coast_pool = (
                    max(0.0, a.semi_fire_savings_monthly) + a.mortgage_monthly
                ) * 12.0
                boosted_coast_alloc = (
                    _resolve_allocation(a, config, boosted_coast_pool)
                    if boosted_coast_pool > 0
                    else {}
                )
                acc2b = _build_accum_stage_accounts(
                    a, config, inv_names, boosted_coast_alloc, cash_present,
                    employed and coast_gross > 0, coast_gross,
                    zus_base_override=coast_zus, include_starting=False,
                    payroll_contributions=False,
                )
                if acc2b:
                    stages.append(
                        StageInput(
                            stage_type="akumulacja",
                            name="Coast FIRE (po spłacie kredytu)",
                            start_age=m_end,
                            end_age=re,
                            accounts=acc2b,
                        )
                    )
            else:
                acc2 = _build_accum_stage_accounts(
                    a, config, inv_names, coast_alloc, cash_present,
                    employed and coast_gross > 0, coast_gross,
                    zus_base_override=coast_zus, include_starting=False,
                    payroll_contributions=False,
                )
                if acc2:
                    stages.append(
                        StageInput(
                            stage_type="akumulacja",
                            name="Coast FIRE (część etatu)",
                            start_age=semi_age,
                            end_age=re,
                            accounts=acc2,
                        )
                    )
        elif (
            a.mortgage_monthly > 0
            and a.mortgage_end_age is not None
            and a.redirect_mortgage_to_savings
            and a.age_now < a.mortgage_end_age < accum_end
        ):
            # Podział akumulacji w momencie spłaty kredytu hipotecznego:
            # po spłacie kredytu rata powiększa miesięczne oszczędności.
            m_end = int(a.mortgage_end_age)
            acc1 = _build_accum_stage_accounts(
                a, config, inv_names, alloc, cash_present, employed, gross, include_starting=True
            )
            if acc1:
                stages.append(
                    StageInput(
                        stage_type="akumulacja",
                        name="Akumulacja (z kredytem)",
                        start_age=a.age_now,
                        end_age=m_end,
                        accounts=acc1,
                    )
                )
            boosted_pool = (_savings_monthly(a) + a.mortgage_monthly) * 12.0
            boosted_alloc = _resolve_allocation(a, config, boosted_pool)
            acc2 = _build_accum_stage_accounts(
                a,
                config,
                inv_names,
                boosted_alloc,
                cash_present,
                employed,
                gross,
                include_starting=False,
            )
            if acc2:
                stages.append(
                    StageInput(
                        stage_type="akumulacja",
                        name="Akumulacja (po spłacie kredytu)",
                        start_age=m_end,
                        end_age=accum_end,
                        accounts=acc2,
                    )
                )
        else:
            accum_accounts = _build_accum_stage_accounts(
                a, config, inv_names, alloc, cash_present, employed, gross, include_starting=True
            )
            if accum_accounts:
                stages.append(
                    StageInput(
                        stage_type="akumulacja",
                        name="Akumulacja do emerytury",
                        start_age=a.age_now,
                        end_age=accum_end,
                        accounts=accum_accounts,
                    )
                )

    # --- Stage B: FIRE bridge & supplement realization ---
    bridge_accounts: dict[str, AccountConfig] = {}
    for name in inv_names:
        b_cfg = _base_account(a, name, a.capital.get(name, 0.0), _roi(a, name, config))
        b_cfg.pop("cost_basis_enabled", None)
        b_cfg.pop("cost_basis", None)
        b_cfg["buffer"] = 0.0
        bridge_accounts[name] = AccountConfig(**b_cfg)
    if a.use_nieruchomosc or a.capital.get("nieruchomosc", 0.0) > 0:
        re_b = _base_account(
            a, "nieruchomosc", a.capital.get("nieruchomosc", 0.0), _roi(a, "nieruchomosc", config)
        )
        re_b["rental_income_monthly"] = a.real_estate_rental_monthly
        re_b["liquidation_age"] = a.real_estate_liquidation_age
        re_b["buffer"] = 0.0
        bridge_accounts["nieruchomosc"] = AccountConfig(**re_b)
    if cash_present:
        bridge_accounts["gotowka"] = AccountConfig(
            starting_balance=a.capital.get("gotowka", 0.0),
            roi=0.0,
            buffer=0.0,
        )
    if a.use_ppk:
        bridge_accounts["ppk"] = AccountConfig(
            starting_balance=a.capital.get("ppk", 0.0),
            roi=_roi(a, "ppk", config),
            buffer=0.0,
        )
    if a.use_ppe:
        bridge_accounts["ppe"] = AccountConfig(
            starting_balance=a.capital.get("ppe", 0.0),
            roi=_roi(a, "ppe", config),
            buffer=0.0,
        )
    if bridge_accounts:
        if barista_active and a.semi_fire_age is not None:
            semi_age = int(a.semi_fire_age)
            pt_zus = (
                gross_from_net(a.semi_fire_net_monthly, config)
                if a.employment == "etat" and a.semi_fire_net_monthly > 0
                else (
                    _b2b_zus_base(a, config)
                    if a.employment == "b2b" and a.semi_fire_net_monthly > 0
                    else 0.0
                )
            )
            if a.employment == "b2b" and a.semi_fire_net_monthly > 0 and a.b2b_tax_form:
                pt_gross = b2b_gross_from_net(
                    a.semi_fire_net_monthly,
                    config,
                    tax_form=a.b2b_tax_form,
                    lump_rate=a.b2b_lump_rate,
                    zus_mode=a.b2b_zus_mode,
                    custom_zus_base=a.b2b_custom_zus_base,
                )
            elif a.employment == "etat" and a.semi_fire_net_monthly > 0:
                pt_gross = gross_from_net(a.semi_fire_net_monthly, config)
            else:
                pt_gross = a.semi_fire_net_monthly
            stages.append(
                StageInput(
                    stage_type="realizacja",
                    name="Częściowe FIRE (praca + portfel)",
                    start_age=semi_age,
                    end_age=re,
                    part_time_net_monthly=a.semi_fire_net_monthly,
                    part_time_gross_monthly=pt_gross,
                    part_time_zus_base=pt_zus if a.use_zus else 0.0,
                    accounts={
                        k: v.model_copy(deep=True) for k, v in bridge_accounts.items()
                    },
                )
            )
        if re < zus_start:
            stages.append(
                StageInput(
                    stage_type="realizacja",
                    name="Brydż do emerytury",
                    start_age=re,
                    end_age=zus_start,
                    accounts={
                        k: v.model_copy(deep=True) for k, v in bridge_accounts.items()
                    },
                )
            )
        if zus_start < plan_end:
            stages.append(
                StageInput(
                    stage_type="realizacja",
                    name=(
                        "Dopłata do emerytury"
                        if (re < zus_start or barista_active)
                        else "Brydż do emerytury"
                    ),
                    start_age=zus_start,
                    end_age=plan_end,
                    accounts={
                        k: v.model_copy(deep=True) for k, v in bridge_accounts.items()
                    },
                )
            )

    # --- Stage C: ZUS-only realization from pension age ---
    # Pension capital is converted to a lifetime annuity (ŚDTŻ) at retirement;
    # it continues until the end of the simulation (lifetime).
    zus_end = max(plan_end, 100)
    if a.use_zus:
        stages.append(
            StageInput(
                stage_type="realizacja",
                name="Emerytura ZUS",
                start_age=zus_start,
                end_age=zus_end,
                accounts={
                    "zus": AccountConfig(
                        starting_balance=a.capital.get("zus", 0.0),
                        starting_balance_ofe=a.capital.get("zus:ofe", 0.0),
                        ofe_member=a.ofe_member,
                        roi=0.0,
                        buffer=0.0,
                        waloryzacja_swiadczenia=None,
                    )
                },
            )
        )

    _validate_logical_stages(stages)
    redirects_applied = any(
        obligation.redirect_to_savings
        and obligation.monthly > 0
        and a.age_now < obligation.end_age < re
        and _has_accumulation_after(stages, obligation.end_age)
        for obligation in obligations
    )
    stages = _apply_obligation_savings(
        stages, obligations, a, config, gross, retirement_age=re
    )
    stages = _split_realization_for_obligations(stages, obligations)
    return SimulationInput(
        stages=stages,
        obligations=obligations,
        redirects_applied=redirects_applied,
        max_age=plan_end - 1,
        gender=a.gender,
        monthly_gross=gross,
        config=config,
    )


def _tl(target: float) -> float:
    """Solver/gross-up accuracy band — a draw within this of the target counts
    as "met" (the constant-target gross-up converges to min ≈ target ± tol)."""
    return max(0.3, target * 1e-5)


def _monthly_contribution(
    name: str, cfg: AccountConfig, monthly_gross: float, config: TaxConfig
) -> float:
    """Average monthly inflow for one accumulation account.

    Mirrors the engine: regular accounts contribute their annual amount,
    PPK adds employee + employer percentages plus the annual state top-up,
    PPE adds the employer part (70 % after the ZUS transfer) and any extra
    contribution. ZUS contributions are excluded — they fund the pension,
    not the investable portfolio.
    """
    if name == "zus":
        return 0.0
    if name == "ppk":
        total = cfg.monthly_base * (cfg.employee_pct + cfg.employer_pct)
        if cfg.state_topups:
            threshold = (
                config.ppk.min_wage
                * config.ppk.state_topup_min_wage_multiple
                * config.ppk.state_topup_min_rate
            )
            annual_basic = total * MONTHS_PER_YEAR
            if annual_basic >= threshold:
                total += config.ppk.state_annual / MONTHS_PER_YEAR
        return total
    if name == "ppe":
        total = cfg.monthly_base * cfg.employer_pct * (1.0 - PPE_ZUS_FRACTION)
        total += cfg.annual_contribution / MONTHS_PER_YEAR
        return total
    return cfg.annual_contribution / MONTHS_PER_YEAR


def _logical_stage_name(name: str) -> str:
    """Usuń techniczny sufiks dodany przy podziale etapu."""
    for marker in (" (z zobowiązaniem)", " (po zobowiązaniu"):
        if marker in name:
            return name.split(marker, 1)[0]
    return name


def _logical_realization_groups(
    stages: list[StageInput],
) -> list[tuple[StageInput, int, int, str]]:
    """Połącz techniczne segmenty w logiczne etapy realizacji.

    Zwraca ``(pierwszy_segment, start, end, nazwa)`` w kolejności występowania.
    Etapy bez ``origin_stage_id`` (np. stare importy) pozostają osobno.
    """
    groups: dict[str, list[StageInput]] = {}
    order: list[str] = []
    for stage in stages:
        if stage.stage_type != "realizacja":
            continue
        key = stage.origin_stage_id or f"solo-{id(stage)}"
        if key not in groups:
            groups[key] = []
            order.append(key)
        groups[key].append(stage)
    result: list[tuple[StageInput, int, int, str]] = []
    for key in order:
        group = groups[key]
        first = group[0]
        result.append(
            (
                first,
                min(stage.start_age for stage in group),
                max(stage.end_age for stage in group),
                _logical_stage_name(first.name),
            )
        )
    return result


def _stage_group_key(stage: StageInput) -> str:
    return stage.origin_stage_id or f"solo-{id(stage)}"


def _stage_metrics(
    data: SimulationInput, result: SimulationResult
) -> list[StageMetric]:
    """Per-stage monthly amounts aligned with ``data.stages``.

    Accumulation shows average contributions; realization shows the average
    positive net payout. A ZUS-only stage reports its pension, while other
    realization stages report the portfolio component (total net minus ZUS)
    so overlapping supplement + ZUS rows sum to the actual payout.
    """
    metrics: list[StageMetric] = []
    groups = _logical_realization_groups(data.stages)
    groups_by_key = {
        _stage_group_key(first): (first, start, end, name)
        for first, start, end, name in groups
    }
    seen_realization: set[str] = set()
    for stage in data.stages:
        if stage.stage_type == "akumulacja":
            monthly = sum(
                _monthly_contribution(name, cfg, data.monthly_gross, data.config)
                for name, cfg in stage.accounts.items()
            )
            name = stage.name or "Akumulacja"
            start_age, end_age = stage.start_age, stage.end_age
        else:
            key = _stage_group_key(stage)
            if key in seen_realization:
                continue
            seen_realization.add(key)
            first, start_age, end_age, name = groups_by_key.get(
                key, (stage, stage.start_age, stage.end_age, stage.name)
            )
            zus_only = set(first.accounts) == {"zus"}
            values: list[float] = []
            for year in result.years:
                if not (start_age <= year.age < end_age):
                    continue
                value = (
                    year.zus_monthly
                    if zus_only
                    else max(0.0, year.monthly_withdrawal - year.zus_monthly)
                )
                if value > 0:
                    values.append(value)
            monthly = sum(values) / len(values) if values else 0.0
            name = name or "Realizacja"
        metrics.append(
            StageMetric(
                name=name,
                stage_type=stage.stage_type,  # type: ignore[arg-type]
                start_age=start_age,
                end_age=end_age,
                monthly=round(monthly, 2),
            )
        )
    return metrics


def _average(values: list[float]) -> float:
    return sum(values) / len(values) if values else 0.0


def _payout_averages(
    result: SimulationResult, start_age: int, end_age: int
) -> tuple[float, float, float]:
    """Average monthly total, portfolio and ZUS payout in an age window."""
    years = [year for year in result.years if start_age <= year.age < end_age]
    if not years:
        return 0.0, 0.0, 0.0
    monthly = _average([year.monthly_withdrawal for year in years])
    zus = _average([year.zus_monthly for year in years])
    portfolio = _average(
        [max(0.0, year.monthly_withdrawal - year.zus_monthly) for year in years]
    )
    return monthly, portfolio, zus


def _lifestyle_averages(
    data: SimulationInput, result: SimulationResult, start_age: int, end_age: int
) -> tuple[float, float, float, float, float, float]:
    """Średni dochód netto, budżet, portfel, ZUS, praca i zobowiązania."""
    years = [year for year in result.years if start_age <= year.age < end_age]
    if not years:
        return 0.0, 0.0, 0.0, 0.0, 0.0, 0.0
    income = _average([total_net_income_monthly(data, year) for year in years])
    lifestyle = _average([lifestyle_monthly_net(data, year) for year in years])
    obligations = _average([
        obligations_monthly(data, year.age) for year in years
    ])
    _monthly, portfolio, zus = _payout_averages(result, start_age, end_age)
    part_time = 0.0
    for si in data.stages:
        if (
            si.stage_type == "realizacja"
            and si.part_time_net_monthly > 0
            and si.start_age < end_age
            and si.end_age > start_age
        ):
            part_time = max(part_time, si.part_time_net_monthly)
    return income, lifestyle, portfolio, zus, part_time, obligations


def _average_obligations(
    data: SimulationInput, start_age: int, end_age: int
) -> float:
    ages = range(max(0, start_age), max(0, end_age))
    return _average([obligations_monthly(data, age) for age in ages])


def _zus_indexation(data: SimulationInput, zus_stage: StageInput | None) -> float:
    if zus_stage is not None:
        override = zus_stage.accounts["zus"].waloryzacja_swiadczenia
        if override is not None:
            return override
    return data.config.zus.waloryzacja_swiadczenia


def _projected_zus_values(
    result: SimulationResult, start_age: int, end_age: int, rate: float
) -> list[float]:
    """ZUS payouts in a window, extending beyond the simulated plan horizon.

    The engine stops at ``plan_end - 1``; the lifetime ZUS benefit continues
    afterwards. Use the last known benefit and index it with the same annual
    rate as the engine so the "Sama emerytura ZUS" phase has a real estimate.
    """
    if start_age >= end_age:
        return []
    actual = [
        year.zus_monthly
        for year in result.years
        if start_age <= year.age < end_age and year.zus_monthly > 0
    ]
    last = max(
        (year for year in result.years if year.zus_monthly > 0),
        key=lambda year: year.age,
        default=None,
    )
    if last is None:
        return actual
    value = last.zus_monthly
    projected: list[float] = []
    for age in range(last.age + 1, end_age):
        value *= 1.0 + rate
        if age >= start_age:
            projected.append(value)
    return actual + projected


def _mortgage_in_window(data: SimulationInput, start_age: int, end_age: int) -> float:
    """Średnia rata w oknie wiekowym — tylko za lata faktycznej spłaty."""
    if data.mortgage_monthly <= 0 or data.mortgage_end_age is None:
        return 0.0
    years = end_age - start_age
    if years <= 0:
        return 0.0
    overlap = max(0, min(end_age, data.mortgage_end_age) - start_age)
    return float(data.mortgage_monthly) * overlap / years


def _phase_metrics(
    data: SimulationInput, result: SimulationResult
) -> list[PhaseMetric]:
    """Build non-overlapping display phases for the wizard timeline."""
    if not data.stages:
        return []

    accumulation_stages = sorted(
        (stage for stage in data.stages if stage.stage_type == "akumulacja"),
        key=lambda stage: (stage.start_age, stage.end_age),
    )
    realizations = [
        first.model_copy(
            update={"start_age": start, "end_age": end, "name": name}
        )
        for first, start, end, name in _logical_realization_groups(data.stages)
    ]
    zus_stage = next(
        (stage for stage in realizations if set(stage.accounts) == {"zus"}),
        None,
    )
    portfolio_stages = [
        stage for stage in realizations if "zus" not in stage.accounts
    ]
    plan_end = data.max_age + 1
    phases: list[PhaseMetric] = []

    if accumulation_stages:
        for index, stage in enumerate(accumulation_stages):
            contribution = sum(
                _monthly_contribution(name, cfg, data.monthly_gross, data.config)
                for name, cfg in stage.accounts.items()
            )
            name = stage.name or (
                "Akumulacja do emerytury"
                if len(accumulation_stages) == 1
                else f"Akumulacja {index + 1}"
            )
            phases.append(
                PhaseMetric(
                    key="accumulation",
                    name=name,
                    cashflow="contribution",
                    start_age=stage.start_age,
                    end_age=stage.end_age,
                    monthly=round(contribution, 2),
                )
            )
        re = accumulation_stages[-1].end_age
    else:
        re = min(stage.start_age for stage in data.stages)

    if zus_stage is not None:
        retirement = zus_stage.start_age
    elif len(portfolio_stages) >= 2:
        retirement = portfolio_stages[-1].start_age
    elif portfolio_stages:
        retirement = portfolio_stages[0].start_age
    else:
        retirement = re
    retirement = max(re, retirement)

    partial_stage = next(
        (
            stage
            for stage in portfolio_stages
            if stage.part_time_net_monthly > 0 and stage.start_age < retirement
        ),
        None,
    )
    if partial_stage is not None and partial_stage.start_age >= re:
        part_end = min(partial_stage.end_age, retirement)
        income, lifestyle, portfolio, zus, part_time, obligations = _lifestyle_averages(
            data, result, partial_stage.start_age, part_end
        )
        phases.append(
            PhaseMetric(
                key="partial_fire",
                name=partial_stage.name or "Częściowe FIRE",
                cashflow="payout",
                start_age=partial_stage.start_age,
                end_age=part_end,
                monthly=round(income, 2),
                lifestyle_monthly=round(lifestyle, 2),
                obligations_monthly=round(obligations, 2),
                portfolio_monthly=round(portfolio, 2),
                zus_monthly=round(zus, 2),
                part_time_monthly=round(part_time, 2),
            )
        )
        re = max(re, part_end)

    if re < retirement:
        income, lifestyle, portfolio, zus, _part, obligations = _lifestyle_averages(
            data, result, re, retirement
        )
        phases.append(
            PhaseMetric(
                key="bridge",
                name="Brydż do emerytury",
                cashflow="payout",
                start_age=re,
                end_age=retirement,
                monthly=round(income, 2),
                lifestyle_monthly=round(lifestyle, 2),
                obligations_monthly=round(obligations, 2),
                portfolio_monthly=round(portfolio, 2),
                zus_monthly=round(zus, 2),
            )
        )

    has_portfolio_retirement = any(
        stage.start_age < plan_end and stage.end_age > retirement
        for stage in portfolio_stages
    )
    if retirement < plan_end and has_portfolio_retirement:
        income, lifestyle, portfolio, zus, _part, obligations = _lifestyle_averages(
            data, result, retirement, plan_end
        )
        if portfolio <= 0 and zus_stage is not None:
            values = _projected_zus_values(
                result,
                retirement,
                zus_stage.end_age,
                _zus_indexation(data, zus_stage),
            )
            zus_monthly = _average(values)
            phases.append(
                PhaseMetric(
                    key="zus_only",
                    name="Emerytura ZUS",
                    cashflow="payout",
                    start_age=retirement,
                    end_age=zus_stage.end_age,
                    monthly=round(zus_monthly, 2),
                    lifestyle_monthly=round(
                        max(
                            0.0,
                            zus_monthly
                            - _average_obligations(
                                data, retirement, zus_stage.end_age
                            ),
                        ),
                        2,
                    ),
                    obligations_monthly=round(
                        _average_obligations(data, retirement, zus_stage.end_age), 2
                    ),
                    zus_monthly=round(zus_monthly, 2),
                )
            )
            return phases
        phases.append(
            PhaseMetric(
                key="retirement_topup",
                name=(
                    "Emerytura + dopłata"
                    if zus > 0 and portfolio > 0
                    else "Emerytura z portfela"
                ),
                cashflow="payout",
                start_age=retirement,
                end_age=plan_end,
                monthly=round(income, 2),
                lifestyle_monthly=round(lifestyle, 2),
                obligations_monthly=round(obligations, 2),
                portfolio_monthly=round(portfolio, 2),
                zus_monthly=round(zus, 2),
            )
        )
    elif retirement < plan_end and zus_stage is not None:
        zus_end = zus_stage.end_age
        values = _projected_zus_values(
            result,
            retirement,
            zus_end,
            _zus_indexation(data, zus_stage),
        )
        monthly = _average(values)
        phases.append(
            PhaseMetric(
                key="zus_only",
                name="Emerytura ZUS",
                cashflow="payout",
                start_age=retirement,
                end_age=zus_end,
                monthly=round(monthly, 2),
                lifestyle_monthly=round(
                    max(0.0, monthly - _average_obligations(data, retirement, zus_end)),
                    2,
                ),
                obligations_monthly=round(
                    _average_obligations(data, retirement, zus_end), 2
                ),
                zus_monthly=round(monthly, 2),
            )
        )
        return phases

    if (
        zus_stage is not None
        and has_portfolio_retirement
        and plan_end < zus_stage.end_age
    ):
        values = _projected_zus_values(
            result,
            plan_end,
            zus_stage.end_age,
            _zus_indexation(data, zus_stage),
        )
        monthly = _average(values)
        phases.append(
            PhaseMetric(
                key="zus_only",
                name="Sama emerytura ZUS",
                cashflow="payout",
                start_age=plan_end,
                end_age=zus_stage.end_age,
                monthly=round(monthly, 2),
                lifestyle_monthly=round(
                    max(
                        0.0,
                        monthly
                        - _average_obligations(
                            data, plan_end, zus_stage.end_age
                        ),
                    ),
                    2,
                ),
                obligations_monthly=round(
                    _average_obligations(data, plan_end, zus_stage.end_age), 2
                ),
                zus_monthly=round(monthly, 2),
            )
        )

    return phases


def _accumulation_phases(
    data: SimulationInput, result: SimulationResult
) -> list[AccumulationPhase]:
    """Etapy akumulacji per konto — także dla kont, które później znikają."""
    phases: list[AccumulationPhase] = []
    years_by_age = {year.age: year for year in result.years}
    first_accum_start = min(
        (stage.start_age for stage in data.stages if stage.stage_type == "akumulacja"),
        default=None,
    )
    for stage in sorted(data.stages, key=lambda item: (item.start_age, item.end_age)):
        if stage.stage_type != "akumulacja":
            continue
        stage_years = max(0, stage.end_age - stage.start_age)
        if stage_years <= 0:
            continue
        for name, cfg in stage.accounts.items():
            base = base_account_key(name)
            if base in ("zus", "zus:ofe"):
                continue
            funded = cfg.starting_balance > 0 or cfg.annual_contribution > 0
            if base in ("ppk", "ppe"):
                funded = funded or (
                    cfg.monthly_base > 0
                    or cfg.employee_pct > 0
                    or cfg.employer_pct > 0
                )
            if not funded:
                continue
            monthly = _monthly_contribution(name, cfg, data.monthly_gross, data.config)
            annual = monthly * MONTHS_PER_YEAR
            total = annual * stage_years
            if (
                base == "ppk"
                and cfg.state_topups
                and cfg.starting_balance <= 0
                and stage.start_age == first_accum_start
            ):
                total += data.config.ppk.state_welcoming
            start_year = years_by_age.get(stage.start_age - 1)
            starting = (
                start_year.ending_balances.get(name, 0.0)
                if start_year is not None
                else cfg.starting_balance
            )
            end_year = years_by_age.get(stage.end_age - 1)
            ending = end_year.ending_balances.get(name, starting) if end_year else starting
            phases.append(
                AccumulationPhase(
                    account=name,
                    start_age=stage.start_age,
                    end_age=stage.end_age,
                    stage_name=stage.name or "",
                    monthly_contribution=round(monthly, 2),
                    annual_contribution=round(annual, 2),
                    total_contributions=round(total, 2),
                    starting_balance=round(starting, 2),
                    ending_balance=round(ending, 2),
                    growth=round(ending - starting - total, 2),
                )
            )
    return phases


def _account_phases(
    data: SimulationInput, result: SimulationResult
) -> list[AccountPhase]:
    """Grupuje lata z wypłatami danego konta w zwarte fazy.

    Podatek jednorazowy IKZE (zwrot przed 65) jest pokazywany osobno: wypłata
    w tym roku pochodzi już z kapitału netto, więc nie odejmujemy go drugi raz
    od miesięcznej kwoty.
    """
    accum_start: dict[str, int] = {}
    accum_stage: dict[str, StageInput] = {}
    for si in data.stages:
        if si.stage_type != "akumulacja":
            continue
        for acc, cfg in si.accounts.items():
            # Konta dodane w locie po wcześniejszym zwrocie (broker/lokata)
            # mają zerowe saldo i wpłaty w akumulacji — nie rysuj tam paska.
            funded = cfg.starting_balance > 0 or cfg.annual_contribution > 0
            if acc == "zus":
                funded = funded or cfg.monthly_base > 0
            if acc in ("ppk", "ppe"):
                funded = funded or (
                    cfg.monthly_base > 0
                    or cfg.employee_pct > 0
                    or cfg.employer_pct > 0
                )
            if funded:
                accum_start.setdefault(acc, si.start_age)
                accum_stage.setdefault(acc, si)

    accounts: set[str] = set()
    for year in result.years:
        accounts.update(year.withdrawals.keys())
        accounts.update(year.early_return_tax_by_account.keys())

    phases: list[AccountPhase] = []
    for account in sorted(accounts):
        if account == "zus:ofe":
            continue
        rules = data.config.get_account_rules(account)
        boundary_ages: set[int] = set()
        if rules and rules.min_withdrawal_age > 0:
            boundary_ages.add(rules.min_withdrawal_age)
        current: dict | None = None

        def flush(acc: str) -> None:
            nonlocal current
            if current is None:
                return
            years = current["last_age"] - current["start_age"] + 1
            months = years * MONTHS_PER_YEAR
            monthlies = current["monthlies"] or [0.0]
            stage = accum_stage.get(acc)
            accum_end_age: int | None = None
            accum_start_balance = 0.0
            accum_annual = 0.0
            accum_total = 0.0
            accum_end_balance = 0.0
            accum_growth = 0.0
            if stage is not None and acc in stage.accounts:
                cfg = stage.accounts[acc]
                accum_end_age = stage.end_age
                accum_start_balance = cfg.starting_balance
                accum_annual = (
                    _monthly_contribution(acc, cfg, data.monthly_gross, data.config)
                    * MONTHS_PER_YEAR
                )
                accum_years = max(0, stage.end_age - stage.start_age)
                accum_total = accum_annual * accum_years
                if acc == "ppk" and cfg.state_topups and cfg.starting_balance <= 0:
                    accum_total += data.config.ppk.state_welcoming
                accum_end_balance = next(
                    (
                        year.ending_balances.get(acc, 0.0)
                        for year in result.years
                        if year.age == accum_end_age - 1
                    ),
                    0.0,
                )
                if accum_end_age <= stage.start_age:
                    accum_end_balance = accum_start_balance
                accum_growth = accum_end_balance - accum_start_balance - accum_total
            phases.append(
                AccountPhase(
                    account=acc,
                    accumulation_start_age=accum_start.get(acc),
                    accumulation_end_age=accum_end_age,
                    accumulation_start_balance=round(accum_start_balance, 2),
                    accumulation_annual_contribution=round(accum_annual, 2),
                    accumulation_total_contributions=round(accum_total, 2),
                    accumulation_end_balance=round(accum_end_balance, 2),
                    accumulation_growth=round(accum_growth, 2),
                    start_age=current["start_age"],
                    last_age=current["last_age"],
                    years=years,
                    months=months,
                    starting_balance=round(current["starting_balance"], 2),
                    ending_balance=round(current["ending_balance"], 2),
                    total_gross=round(current["gross"], 2),
                    total_tax=round(current["tax"], 2),
                    total_health=round(current["health"], 2),
                    lump_tax=round(current["lump"], 2),
                    total_net=round(current["net"], 2),
                    avg_monthly_net=round(current["net"] / months, 2),
                    min_monthly_net=round(min(monthlies), 2),
                    max_monthly_net=round(max(monthlies), 2),
                )
            )
            current = None

        for year in result.years:
            gross = year.withdrawals.get(account, 0.0)
            tax = year.taxes.get(account, 0.0)
            health = year.health.get(account, 0.0)
            lump = year.early_return_tax_by_account.get(account, 0.0)
            active = gross > 0.005 or lump > 0.005
            if not active:
                flush(account)
                continue
            # Wcześniejszy zwrot IKZE: to jednorazowy podatek, a netto jest
            # reinwestowane w innym koncie — nie pokazujemy wiersza „0 zł”.
            if gross <= 0.005 and lump > 0.005:
                flush(account)
                continue
            net = gross if lump > 0 else max(0.0, gross - tax - health)
            monthly = net / MONTHS_PER_YEAR
            if current is not None:
                prev_monthly = current["last_monthly"]
                crossed_boundary = year.age in boundary_ages and year.age > current["start_age"]
                changed = abs(monthly - prev_monthly) > max(100.0, prev_monthly * 0.2)
                if crossed_boundary or changed:
                    flush(account)
            if current is None:
                current = {
                    "start_age": year.age,
                    "last_age": year.age,
                    "starting_balance": year.balances.get(account, 0.0),
                    "ending_balance": year.ending_balances.get(account, 0.0),
                    "gross": 0.0,
                    "tax": 0.0,
                    "health": 0.0,
                    "lump": 0.0,
                    "net": 0.0,
                    "monthlies": [],
                    "last_monthly": 0.0,
                }
            current["last_age"] = year.age
            current["last_monthly"] = monthly
            current["ending_balance"] = year.ending_balances.get(account, 0.0)
            current["gross"] += gross
            current["tax"] += tax
            current["health"] += health
            current["lump"] += lump
            current["net"] += net
            current["monthlies"].append(net / MONTHS_PER_YEAR)
        flush(account)

    first_start: dict[str, int] = {}
    for phase in phases:
        first_start[phase.account] = min(
            first_start.get(phase.account, phase.start_age), phase.start_age
        )
    phases.sort(key=lambda p: (first_start[p.account], p.start_age))
    return phases


def _projection_chart(result: SimulationResult) -> ProjectionChart:
    """Build compact yearly series for the two result charts.

    Withdrawals are net of PIT and the health contribution. An early IKZE
    return is excluded: the tax is deducted from capital and the net amount is
    reinvested, so it is not money spent in that year. Private balances skip
    ZUS and OFE because they are pension capital, not the FIRE portfolio.
    """
    ages = [year.age for year in result.years]
    count = len(ages)
    withdrawals: dict[str, dict[int, float]] = {}
    balances: dict[str, dict[int, float]] = {}

    for index, year in enumerate(result.years):
        for account, gross in year.withdrawals.items():
            if account == "zus:ofe" or gross <= 0.005:
                continue
            tax = max(0.0, year.taxes.get(account, 0.0))
            health = max(0.0, year.health.get(account, 0.0))
            net = max(0.0, gross - tax - health)
            if net > 0.005:
                withdrawals.setdefault(account, {})[index] = round(net, 2)

        for account, balance in year.ending_balances.items():
            if account in ("zus", "zus:ofe") or balance <= 0.005:
                continue
            balances.setdefault(account, {})[index] = round(balance, 2)

    return ProjectionChart(
        ages=ages,
        withdrawals_net={
            account: [values.get(index, 0.0) for index in range(count)]
            for account, values in withdrawals.items()
        },
        balances={
            account: [values.get(index, 0.0) for index in range(count)]
            for account, values in balances.items()
        },
        lifestyle_monthly=[round(year.lifestyle_monthly, 2) for year in result.years],
        obligations_monthly=[round(year.obligations_monthly, 2) for year in result.years],
        part_time_monthly=[round(year.part_time_monthly, 2) for year in result.years],
    )


def _extend_chart_to_100(
    data: SimulationInput,
    projection: PlanProjection,
    *,
    max_age: int = 100,
) -> PlanProjection:
    """Dorysuj wykresy do 100 r.ż., nawet gdy horyzont planu jest krótszy.

    Gantt już pokazuje ZUS do 100, bo etap ZUS wystaje poza horyzont. Wykresy
    korzystają z lat symulacji, więc bez tej dogrywki kończyły się na horyzoncie.
    Liczymy tylko ciąg dalszy (ZUS + pasywny wzrost portfela) i podmieniamy
    wyłącznie ``chart`` — metryki planu nadal dotyczą horyzontu.
    """
    if data.max_age >= max_age:
        return projection
    chart_data = data.model_copy(deep=True)
    chart_data.max_age = max_age

    zus_stage = next(
        (
            si
            for si in chart_data.stages
            if si.stage_type == "realizacja" and "zus" in si.accounts
        ),
        None,
    )
    if zus_stage is not None:
        zus_stage.end_age = max(zus_stage.end_age, max_age + 1)
    if not any(si.start_age <= max_age < si.end_age for si in chart_data.stages):
        start = min(data.max_age + 1, max_age)
        chart_data.stages.append(
            StageInput(
                stage_type="realizacja",
                name="",
                start_age=start,
                end_age=max_age + 1,
                accounts={},
            )
        )

    # Wykres nie może ponownie rozwiązywać planu: targety etapów są już
    # wypieczone przez solver. Replay z ``None`` zachowuje je i pozwala
    # wyliczyć wyłącznie kontynuację po horyzoncie.
    try:
        chart_result = simulate(chart_data, None)
    except ValueError:
        return projection
    projection.chart = _projection_chart(chart_result)
    return projection


def _project(
    data: SimulationInput,
    result: SimulationResult,
    target: float | None,
    bequest: float = 0.0,
) -> PlanProjection:
    start, end = realization_window(data)
    lifestyle_months = [
        (year.age, lifestyle_monthly_net(data, year))
        for year in result.years
        if start <= year.age < end
    ]
    values = [m for _, m in lifestyle_months]
    min_m = min(values) if values else 0.0
    mean_m = sum(values) / len(values) if values else 0.0
    lifestyle_values = [m for _, m in lifestyle_months]
    obligations_values = [
        obligations_monthly(data, year.age)
        for year in result.years
        if start <= year.age < end
    ]
    # Cel jest budżetem na życie po zobowiązaniach. Metryka jest spełniona,
    # gdy w żadnym roku realizacji budżet nie spada poniżej celu.
    tolerance = max(0.5, _tl(target)) if target and target > 0 else 0.5
    floor = (target - tolerance) if target and target > 0 else 0.5
    exhaust = None
    for age, m in lifestyle_months:
        if m < floor:
            exhaust = age
            break
    bequest_met = bequest <= 0 or result.final_wealth_net >= bequest - _tl(bequest)
    early_return_age = next(
        (
            year.age
            for year in result.years
            if year.early_return_tax_by_account
        ),
        None,
    )
    capital_transfers: list[CapitalTransfer] = []
    if early_return_age is not None and result.early_return_total > 0:
        for to_account, amount in result.early_return_allocations.items():
            if amount > 0.5:
                capital_transfers.append(
                    CapitalTransfer(
                        age=early_return_age,
                        from_account="ikze",
                        to_account=to_account,
                        amount=round(amount, 2),
                        kind="early_ikze_return",
                    )
                )
    return PlanProjection(
        met=(target is None or exhaust is None) and bequest_met,
        target_monthly=target,
        min_monthly=round(min_m, 2),
        mean_monthly=round(mean_m, 2),
        min_lifestyle_monthly=round(min(lifestyle_values), 2) if lifestyle_values else 0.0,
        mean_lifestyle_monthly=(
            round(sum(lifestyle_values) / len(lifestyle_values), 2)
            if lifestyle_values else 0.0
        ),
        avg_obligations_monthly=(
            round(sum(obligations_values) / len(obligations_values), 2)
            if obligations_values else 0.0
        ),
        final_wealth=round(result.final_wealth, 2),
        final_wealth_net=round(result.final_wealth_net, 2),
        total_withdrawn=round(result.total_withdrawn, 2),
        withdrawal_policy=data.withdrawal_policy,
        ikze_refund_account=next(iter(result.ikze_refund_allocations), None),
        ikze_refund_total=round(result.total_tax_refund, 2),
        ikze_refund_allocations=result.ikze_refund_allocations,
        early_return_total=round(result.early_return_total, 2),
        early_return_tax_total=round(result.early_return_tax_total, 2),
        early_return_age=early_return_age,
        early_return_allocations=result.early_return_allocations,
        peak_wealth=round(result.peak_wealth, 2),
        exhaust_age=exhaust,
        bequest_target=round(bequest, 2),
        bequest_met=bequest_met,
        warnings=result.warnings,
        stage_metrics=_stage_metrics(data, result),
        phase_metrics=_phase_metrics(data, result),
        account_phases=_account_phases(data, result),
        accumulation_phases=_accumulation_phases(data, result),
        capital_transfers=capital_transfers,
        chart=_projection_chart(result),
    )


def _extend_chart_for_simulator(
    data: SimulationInput, projection: PlanProjection, *, max_age: int = 100
) -> PlanProjection:
    """Dograj sam ZUS po horyzoncie, jeśli etap ZUS wystaje poza symulację.

    Symulator liczy metryki do ``max_age``, ale Gantt pokazuje ZUS do 100.
    Bez tej dogrywki wykres wypłat kończył się wcześniej niż w Asystencie.
    """
    if data.max_age >= max_age:
        return projection
    zus_ends = [
        stage.end_age
        for stage in data.stages
        if stage.stage_type == "realizacja" and "zus" in stage.accounts
    ]
    if not zus_ends or max(zus_ends) <= data.max_age + 1:
        return projection
    # Nie przedłużaj wykresu, jeśli po horyzoncie działa jeszcze etap
    # z portfelem — wtedy limity/cele mogłyby się różnić od oryginału.
    portfolio_after = any(
        stage.stage_type == "realizacja"
        and stage.end_age > data.max_age + 1
        and any(base_account_key(account) != "zus" for account in stage.accounts)
        for stage in data.stages
    )
    if portfolio_after:
        return projection
    return _extend_chart_to_100(data, projection, max_age=max_age)


def build_projection(
    data: SimulationInput,
    result: SimulationResult,
    target: float | None = None,
    bequest: float = 0.0,
) -> PlanProjection:
    """Publiczny wrapper: projekcja prezentacyjna dla dowolnego wyniku.

    Używany przez Symulator, żeby pokazać ten sam timeline, Gantt i wykresy
    co Asystent, bez przechodzenia przez solver kreatora.
    """
    projection = _project(data, result, target, bequest)
    if target is None or target <= 0:
        projection = _extend_chart_for_simulator(data, projection)
    return projection


def _stage_budget_values(
    data: SimulationInput,
    result: SimulationResult,
    stage: StageInput,
) -> list[float]:
    return [
        lifestyle_monthly_net(data, year)
        for year in result.years
        if stage.start_age <= year.age < stage.end_age
    ]


def _stage_obligations_average(data: SimulationInput, stage: StageInput) -> float:
    values = [
        obligations_monthly(data, age)
        for age in range(stage.start_age, stage.end_age)
    ]
    return sum(values) / len(values) if values else 0.0


def _solve_stage_targets(
    data: SimulationInput,
    target: float,
    max_iter: int = 30,
) -> SimulationResult:
    """Ustaw cele brutto etapów realizacji tak, by budżet po zobowiązaniach
    był co najmniej równy ``target``.

    Etapy realizacji są wcześniej dzielone na granicach zobowiązań, więc
    wewnątrz segmentu aktywne zobowiązania są stałe. Solver prowadzi osobny
    bracket dla każdego segmentu: nie zakłada, że budżet reaguje liniowo na
    brutto, i nie przerywa przy budżecie zero. To ostatnie jest ważne przy
    Baricie, gdzie portfel zaczyna wypłacać dopiero po przekroczeniu pensji
    z części etatu.
    """
    working = data.model_copy(deep=True)
    stages = [
        stage
        for stage in working.stages
        if stage.stage_type == "realizacja" and "zus" not in stage.accounts
    ]
    if not stages:
        data.stages = working.stages
        return simulate(data, None)

    tolerance = max(0.5, _tl(target))
    upper_margin = max(1.0, target * 0.002)
    cap = 1e9
    states: list[dict[str, float | int | bool | None]] = []

    for stage in stages:
        active = _stage_obligations_average(working, stage)
        part_time = stage.part_time_gross_monthly or stage.part_time_net_monthly
        # Start powyżej progu pensji z części etatu. Bez tego portfel może
        # wypłacać zero i wyglądać na niewykonalny mimo dużego kapitału.
        stage.withdrawal_target_gross_monthly = max(
            1.0,
            target + active,
            part_time + active + min(target, 1_000.0),
        )
        states.append(
            {
                "last_gross": None,
                "last_actual": None,
                "low": None,
                "low_actual": None,
                "high": None,
                "high_actual": None,
                "zero_attempts": 0,
                "no_response": 0,
                "stalled": False,
            }
        )

    result = simulate(working, None)
    for _ in range(max(1, max_iter)):
        changed = False
        for index, stage in enumerate(stages):
            state = states[index]
            if state["stalled"]:
                continue
            values = _stage_budget_values(working, result, stage)
            if not values:
                continue
            actual = min(values)
            gross = stage.withdrawal_target_gross_monthly
            if target - tolerance <= actual <= target + upper_margin:
                state["high"] = gross
                state["high_actual"] = actual
                state["last_gross"] = gross
                state["last_actual"] = actual
                continue

            if actual < target - tolerance:
                state["low"] = gross
                state["low_actual"] = actual
                last_gross = state["last_gross"]
                last_actual = state["last_actual"]
                if (
                    isinstance(last_gross, float)
                    and isinstance(last_actual, float)
                    and gross > last_gross + 0.01
                    and actual <= last_actual + 0.01
                ):
                    no_response = state["no_response"]
                    no_response = (
                        no_response + 1 if isinstance(no_response, int) else 1
                    )
                    state["no_response"] = no_response
                    if no_response >= 3:
                        state["stalled"] = True
                        continue
                else:
                    state["no_response"] = 0
                high = state["high"]
                high_actual = state["high_actual"]
                if (
                    isinstance(high, float)
                    and isinstance(high_actual, float)
                    and high > gross + 0.01
                    and high_actual - actual > 0.05
                ):
                    proposed = gross + (target - actual) * (
                        (high - gross) / (high_actual - actual)
                    )
                    span = high - gross
                    proposed = max(
                        gross + span * 0.05,
                        min(high - span * 0.05, proposed),
                    )
                elif actual <= 0.01:
                    zero_attempts = state["zero_attempts"]
                    zero_attempts = (
                        zero_attempts + 1 if isinstance(zero_attempts, int) else 1
                    )
                    state["zero_attempts"] = zero_attempts
                    if zero_attempts > 10:
                        state["stalled"] = True
                        continue
                    proposed = gross * 2.0
                else:
                    last_gross = state["last_gross"]
                    last_actual = state["last_actual"]
                    if (
                        isinstance(last_gross, float)
                        and isinstance(last_actual, float)
                        and abs(actual - last_actual) > 0.05
                    ):
                        slope = (gross - last_gross) / (actual - last_actual)
                        proposed = (
                            gross + (target - actual) * slope
                            if slope > 0
                            else gross * target / actual
                        )
                    else:
                        proposed = gross * target / actual
                    proposed = max(gross * 1.02, min(gross * 3.0, proposed))
            else:
                last_gross = state["last_gross"]
                last_actual = state["last_actual"]
                if (
                    isinstance(last_gross, float)
                    and isinstance(last_actual, float)
                    and gross < last_gross - 0.01
                    and actual <= last_actual + 0.01
                ):
                    # Niższe brutto nie obniża już budżetu (np. ZUS/praca
                    # pokrywają go niezależnie od portfela). Dalsze kręcenie
                    # w dół nic nie da.
                    state["stalled"] = True
                    continue
                state["high"] = gross
                state["high_actual"] = actual
                low = state["low"]
                low_actual = state["low_actual"]
                if (
                    isinstance(low, float)
                    and isinstance(low_actual, float)
                    and gross > low + 0.01
                    and actual - low_actual > 0.05
                ):
                    proposed = low + (target - low_actual) * (
                        (gross - low) / (actual - low_actual)
                    )
                    span = gross - low
                    proposed = max(
                        low + span * 0.05,
                        min(gross - span * 0.05, proposed),
                    )
                elif gross <= 1.01:
                    state["stalled"] = True
                    continue
                else:
                    proposed = gross * target / actual
                    proposed = max(gross * 0.5, min(gross * 0.98, proposed))

            proposed = max(1.0, min(cap, proposed))
            if abs(proposed - gross) <= 0.01:
                state["stalled"] = True
                continue
            state["last_gross"] = gross
            state["last_actual"] = actual
            stage.withdrawal_target_gross_monthly = proposed
            changed = True

        if not changed or all(bool(state["stalled"]) for state in states):
            break
        result = simulate(working, None)

    data.stages = working.stages
    # Każdy zwrócony wynik musi odpowiadać dokładnie targetom w ``data``.
    return simulate(data, None)


def _evaluate_with_result(
    data: SimulationInput,
    target: float | None,
    bequest: float = 0.0,
    grossup_iter: int = 25,
) -> tuple[PlanProjection, SimulationResult]:
    if target is None or target <= 0:
        res = simulate(data, target)
    else:
        res = _solve_stage_targets(data, target, grossup_iter)
    return _project(data, res, target, bequest), res


def _evaluate(
    data: SimulationInput,
    target: float | None,
    bequest: float = 0.0,
    grossup_iter: int = 25,
) -> PlanProjection:
    return _evaluate_with_result(data, target, bequest, grossup_iter)[0]


def _solve_payout_unconstrained(
    data: SimulationInput, bisection_iter: int = 24, grossup_iter: int = 25
) -> tuple[float, bool]:
    """Highest constant monthly payout without a bequest constraint."""
    start, end = realization_window(data)
    if start >= end:
        return 0.0, True

    lo = 0.0
    hi = max(100.0, data.monthly_gross)
    while _evaluate(data, hi, grossup_iter=grossup_iter).met and hi < 1e9:
        hi *= 2.0
    for _ in range(max(1, bisection_iter)):
        mid = (lo + hi) / 2.0
        if _evaluate(data, mid, grossup_iter=grossup_iter).met:
            lo = mid
        else:
            hi = mid
    return lo, True


def _solve_payout(
    data: SimulationInput,
    bequest: float = 0.0,
    bisection_iter: int = 24,
    grossup_iter: int = 25,
) -> tuple[float, bool]:
    """Highest constant monthly payout that also leaves ``bequest`` net.

    Without a bequest this is the legacy max-min solver. With a positive
    bequest we first find the unconstrained ceiling, then bisect below it —
    a higher payout always lowers the ending estate, so ``met`` is monotone.
    """
    if bequest <= 0:
        return _solve_payout_unconstrained(data, bisection_iter, grossup_iter)

    hi, _ = _solve_payout_unconstrained(data, bisection_iter, grossup_iter)
    # Target 0.01 (a hair above zero) keeps the engine in constant-target
    # mode; a literal 0 falls back to PMT and would drain the portfolio.
    if hi <= 0 or not _evaluate(data, 0.01, bequest, grossup_iter).met:
        return 0.0, False

    lo = 0.0
    for _ in range(max(1, bisection_iter)):
        mid = (lo + hi) / 2.0
        if _evaluate(data, mid, bequest, grossup_iter).met:
            lo = mid
        else:
            hi = mid
    return (lo, True) if lo > 0 else (0.0, False)


def _append_cash_warning(proj: PlanProjection, data: SimulationInput) -> PlanProjection:
    for etap in data.stages:
        if etap.stage_type == "akumulacja" and "gotowka" in etap.accounts:
            monthly = etap.accounts["gotowka"].annual_contribution / 12.0
            if monthly >= 1.0:
                infl = data.config.inflation * 100.0
                proj.warnings.append(
                    f"Z oszczędności {round(monthly):,} zł/mies. pozostaje w gotówce "
                    f"— inflacja ({infl:.1f}%/rok) realnie je zjada. Rozważ broker, "
                    f"lokatę lub obligacje (zaznacz w kroku „Instrumenty”)."
                )
            break
    return proj


def _append_semi_warning(
    proj: PlanProjection, a: WizardAnswers, data: SimulationInput
) -> PlanProjection:
    """Ostrzega, gdy wybrane Coast/Barista nie zmieściło się przed FIRE."""
    if not a.semi_fire_enabled:
        return proj
    if a.semi_fire_mode == "coast":
        has_part_time = any(
            si.stage_type == "akumulacja" and si.name.startswith("Coast FIRE")
            for si in data.stages
        )
    else:
        has_part_time = any(
            si.stage_type == "realizacja" and si.part_time_net_monthly > 0
            for si in data.stages
        )
    if not has_part_time:
        proj.warnings.append(
            "Coast/Barista FIRE nie został uwzględniony: wiek części etatu musi być "
            "wcześniejszy niż wiek pełnego FIRE. Podnieś wiek FIRE albo obniż wiek "
            "przejścia na część etatu."
        )
    return proj


def _append_b2b_warning(proj: PlanProjection, a: WizardAnswers) -> PlanProjection:
    if a.employment != "b2b":
        return proj
    if a.b2b_zus_mode == "ulga":
        if a.b2b_zus_months_left is None:
            proj.warnings.append(
                "B2B: ulga na start trwa 6 miesięcy, a model liczy 0 zł społecznych "
                "przez cały plan. Ustaw liczbę pozostałych miesięcy albo duży ZUS."
            )
        else:
            months = max(0, min(36, a.b2b_zus_months_left))
            proj.warnings.append(
                f"B2B: ulga na start działa przez pierwsze {months} mies. horyzontu, "
                "potem model przechodzi na duży ZUS."
            )
    elif a.b2b_zus_mode == "maly":
        if a.b2b_zus_months_left is None:
            proj.warnings.append(
                "B2B: mały/preferencyjny ZUS trwa 24 miesiące, a model liczy go przez "
                "cały plan. Ustaw liczbę pozostałych miesięcy albo duży ZUS."
            )
        else:
            months = max(0, min(36, a.b2b_zus_months_left))
            proj.warnings.append(
                f"B2B: mały/preferencyjny ZUS działa przez pierwsze {months} mies. "
                "horyzontu, potem model przechodzi na duży ZUS."
            )
    return proj


def _append_coast_warning(
    proj: PlanProjection,
    a: WizardAnswers,
    target: float | None,
) -> PlanProjection:
    """Coast nie wypłaca z portfela — pensja musi pokryć życie."""
    if not a.semi_fire_enabled or a.semi_fire_mode != "coast":
        return proj
    reference = target if target and target > 0 else proj.min_monthly
    coast_start = int(a.semi_fire_age if a.semi_fire_age is not None else a.age_now)
    coast_end = int(
        a.retire_early_age
        if a.retire_early_age is not None
        else _retirement_age(a, _config_for_answers(a))
    )
    obligations = a.effective_obligations()
    first_deficit: tuple[int, float, float, float] | None = None
    for age in range(coast_start, coast_end):
        active = sum(
            obligation.monthly
            for obligation in obligations
            if obligation.start_age <= age < obligation.end_age
        )
        required = reference + active + a.semi_fire_savings_monthly
        if a.semi_fire_net_monthly < required - 1:
            first_deficit = (
                age,
                active,
                required,
                required - a.semi_fire_net_monthly,
            )
            break
    if first_deficit is not None:
        age, active, required, shortfall = first_deficit
        proj.warnings.append(
            "Coast FIRE zakłada, że pensja z części etatu pokrywa życie, "
            "zobowiązania i ewentualne oszczędności. "
            f"W wieku {age} r.ż. wymagany przepływ to ok. {required:,.0f} zł/mies. "
            f"(budżet {reference:,.0f} + zobowiązania {active:,.0f} "
            f"+ oszczędności {a.semi_fire_savings_monthly:,.0f}), a pensja "
            f"z części etatu to {a.semi_fire_net_monthly:,.0f} zł/mies. "
            f"Brakuje ok. {shortfall:,.0f} zł/mies. Plan może być zbyt optymistyczny."
        )
    return proj


def _vary_savings(a: WizardAnswers, amount: float) -> SimulationInput:
    na = a.model_copy(deep=True)
    na.savings = amount
    return build_stages(na)


def _vary_re(a: WizardAnswers, re: int) -> SimulationInput:
    na = a.model_copy(deep=True)
    na.retire_early_age = re
    return build_stages(na)


def _max_concurrent_obligations(
    a: WizardAnswers, start_age: float, end_age: float
) -> float:
    """Najwyższa suma zobowiązań aktywnych równolegle w oknie realizacji."""
    if end_age <= start_age:
        return 0.0
    obligations = a.effective_obligations()
    return max(
        (
            sum(
                obligation.monthly
                for obligation in obligations
                if obligation.start_age <= age < obligation.end_age
            )
            for age in range(int(start_age), int(end_age))
        ),
        default=0.0,
    )


def _savings_upper_bound(a: WizardAnswers, target: float) -> float:
    """Numeric cap for the savings bisection — derived from plan geometry,
    not income. Contributions alone (without returns) funding the whole
    realization horizon are enough with non-negative ROI and withdrawal-only
    taxes, so a hit on this cap is never a salary artifact. Balance-proportional
    taxes (OKI) can still make the cap unreachable — ``_solve_savings`` walks
    down from it in that case. The 2x factor absorbs taxes and drag on withdrawal."""
    config = _config_for_answers(a)
    retirement = _retirement_age(a, config)
    re = float(a.retire_early_age if a.retire_early_age is not None else retirement)
    horizon = max(1.0, float(a.plan_end_age) - re)
    window = max(0.1, re - float(a.age_now))
    # Portfel musi finansować budżet ORAZ zobowiązania aktywne w realizacji.
    effective_target = target + _max_concurrent_obligations(
        a, re, float(a.plan_end_age)
    )
    return max(1.0, 2.0 * effective_target * 12.0 * horizon / window)


def _solve_savings(a: WizardAnswers, target: float) -> tuple[float, bool]:
    """Minimum monthly savings whose projected payout meets target (bisection).

    There is no income cap: the answer is a pure number and stays informative
    even when it exceeds the salary (the UI surfaces it as a warning + % of pay).
    """
    tol = _tl(target)

    def meets(amount: float) -> bool:
        projected = _evaluate(
            _vary_savings(a, amount), target, a.bequest_target
        )
        return projected.met

    if meets(0.0):
        return 0.0, True

    hi = _savings_upper_bound(a, target)
    if not meets(hi):
        # Najpierw sprawdź, czy pułap nie jest po prostu za niski (np. duże
        # zobowiązania). Dopiero potem schodź w dół — bardzo wysokie
        # oszczędności mogą być gorsze przez podatek od aktywów OKI.
        original_hi = hi
        expanded = hi
        found_above = False
        for _ in range(4):
            expanded *= 2.0
            if meets(expanded):
                hi = expanded
                found_above = True
                break
        if not found_above:
            lo = original_hi
            for _ in range(24):
                lo /= 2.0
                if lo < tol:
                    return original_hi, False
                if meets(lo):
                    hi = lo
                    break
            else:
                return original_hi, False

    lo = 0.0
    for _ in range(24):
        mid = (lo + hi) / 2.0
        if meets(mid):
            hi = mid
        else:
            lo = mid
    return hi, True


def _solve_re(a: WizardAnswers, target: float) -> tuple[int | None, bool]:
    """Earliest FIRE age whose projected payout meets target (binary search)."""
    low = a.age_now + 1
    if a.semi_fire_enabled and a.semi_fire_age is not None:
        # Częściowe FIRE kończy się przed pełnym FIRE — nie szukamy re, przy
        # którym etap Barista/Coast zostałby po cichu pominięty.
        low = max(low, int(a.semi_fire_age) + 1)
    high = int(a.plan_end_age) - 1
    if high < low:
        # Barista/Coast wypada poza zadeklarowanym horyzontem — nie szukamy
        # rozwiązania, które wymagałoby wydłużenia planu.
        return None, False
    if not _evaluate(_vary_re(a, high), target, a.bequest_target).met:
        return None, False
    while low < high:
        mid = (low + high) // 2
        if _evaluate(_vary_re(a, mid), target, a.bequest_target).met:
            high = mid
        else:
            low = mid + 1
    return low, True


def _bake_realization_targets(data: SimulationInput, target_net: float | None) -> None:
    """Persist solved gross targets and ending buffers into realization stages.

    Targets are per segment because realization is split at obligation
    boundaries. Replaying ``data`` with ``simulate(data, None)`` then matches
    the wizard projection; buffers remain for PMT/legacy replay.
    """
    if target_net is None or target_net <= 0:
        return
    result = _solve_stage_targets(data, target_net)
    for si in data.stages:
        if si.stage_type == "realizacja" and "zus" not in si.accounts:
            end_state = next(
                (year for year in result.years if year.age == si.end_age - 1),
                None,
            )
            if end_state is None:
                continue
            for acc_name in si.accounts:
                if acc_name in end_state.ending_balances:
                    si.accounts[acc_name].buffer = round(
                        max(0.0, end_state.ending_balances[acc_name]), 2
                    )


WIZARD_POLICIES = (
    "defer_tier",
    "early_tier",
    "defer_roi",
    "early_roi",
    "defer_tax",
    "early_tax",
)


def _policy_score(proj: PlanProjection) -> tuple[bool, float, float]:
    """Najpierw spełnienie celu, potem wartość netto (wypłaty + majątek netto)."""
    return (
        bool(proj.met),
        proj.total_withdrawn + proj.final_wealth_net,
        proj.mean_monthly,
    )


def _best_policy(
    data: SimulationInput, target: float | None, bequest: float = 0.0
) -> tuple[SimulationInput, PlanProjection]:
    """Porównuje warianty wypłat (kiedy zwrócić IKZE i wg jakiego ROI)."""
    best: tuple[tuple[bool, float, float], SimulationInput, PlanProjection] | None = None
    for policy in WIZARD_POLICIES:
        candidate = data.model_copy(
            update={"withdrawal_policy": policy}, deep=True
        )
        proj = _append_cash_warning(
            _evaluate(candidate, target, bequest), candidate
        )
        score = _policy_score(proj)
        if best is None or score > best[0]:
            best = (score, candidate, proj)
    assert best is not None
    return best[1], best[2]


def _plan_single(
    path: int, a: WizardAnswers, target: float | None = None
) -> tuple[SimulationInput, PlanProjection, PlanSolved, SimulationResult]:
    if path == 1:
        data = build_stages(a)
        payout, feasible = _solve_payout(data, a.bequest_target)
        # 0.01 keeps the engine in constant-target mode for an infeasible
        # bequest; a literal 0 would fall back to PMT and drain the portfolio.
        display_payout = payout if payout > 0 else 0.01
        _bake_realization_targets(data, display_payout)
        data, proj = _best_policy(data, display_payout, a.bequest_target)
        if data.withdrawal_policy != "defer_tier":
            payout, feasible = _solve_payout(data, a.bequest_target)
            display_payout = payout if payout > 0 else 0.01
            _bake_realization_targets(data, display_payout)
            proj = _append_cash_warning(
                _evaluate(data, display_payout, a.bequest_target), data
            )
        note = ""
        if not feasible:
            note = (
                "Nie da się jednocześnie utrzymać budżetu i zostawić "
                f"{a.bequest_target:,.0f} zł na koniec horyzontu. "
                "Obniż spadek, wydłuż horyzont lub zwiększ oszczędności."
            )
        _, result = _evaluate_with_result(data, display_payout, a.bequest_target)
        return data, proj, PlanSolved(feasible=feasible, note=note), result

    if target is None or target <= 0:
        raise ValueError("target_monthly jest wymagany dla tej ścieżki.")
    if target < MIN_TARGET_MONTHLY:
        raise ValueError(
            f"Cel budżetu musi wynosić co najmniej {MIN_TARGET_MONTHLY:.0f} zł/mies."
        )

    if path == 2:
        amount, feasible = _solve_savings(a, target)
        data = _vary_savings(a, amount)
        _bake_realization_targets(data, target)
        data, proj = _best_policy(data, target, a.bequest_target)
        net = _answers_net_monthly(a)
        pct = None
        if net is not None and net > 0:
            pct = round(amount / net * 100.0, 1)
            if feasible and amount > 0 and amount > net:
                proj.warnings.append(
                    f"Wymagane oszczędności ({amount:,.0f} zł/mies.) przekraczają "
                    f"Twoją pensję netto ({net:,.0f} zł/mies.) — to "
                    f"{pct:,.0f}% pensji netto. Symulacja zakłada wzrost dochodów, "
                    "cięcie kosztów lub dłuższy horyzont."
                )
        note = ""
        if not feasible:
            note = (
                "Cel budżetu nieosiągalny nawet przy bardzo wysokiej skali "
                "oszczędności — rozważ późniejsze FIRE, niższy budżet lub "
                "bardziej agresywną strategię."
            )
        _, result = _evaluate_with_result(data, target, a.bequest_target)
        return (
            data,
            proj,
            PlanSolved(
                savings_monthly=round(amount),
                savings_pct=pct,
                feasible=feasible,
                note=note,
            ),
            result,
        )

    re, feasible = _solve_re(a, target)
    if re is None:
        data = build_stages(a)
        _bake_realization_targets(data, target)
        note = (
            "Nie znaleziono wieku FIRE spełniającego cel budżetu — także przy "
            "pracy do pełnego wieku emerytalnego. Rozważ niższy budżet, "
            "większe oszczędności lub agresywniejszą strategię."
        )
        _, result = _evaluate_with_result(data, target)
        return (
            data,
            _append_cash_warning(_evaluate(data, target), data),
            PlanSolved(feasible=False, note=note),
            result,
        )
    data = _vary_re(a, re)
    _bake_realization_targets(data, target)
    data, proj = _best_policy(data, target, a.bequest_target)
    _, result = _evaluate_with_result(data, target, a.bequest_target)
    return (
        data,
        proj,
        PlanSolved(
            retire_early_age=re,
            feasible=feasible,
            note=(
                f"Najwcześniejszy wiek FIRE z gwarancją budżetu {target:,.0f} zł/mies. to {re} lat."
                if re <= _retirement_age(a, _config_for_answers(a))
                else (
                    f"Wiek FIRE {re} lat — po ustawowym wieku emerytalnym; "
                    "ZUS startuje z końcem pracy."
                )
            ),
        ),
        result,
    )


SCENARIO_LABELS: dict[str, str] = {
    "konserwatywne": "Kryzys / bessa",
    "realne": "Realne / bazowe",
    "optymistyczne": "Hossa / optymistyczne",
}


def plan(
    path: int,
    a: WizardAnswers,
    target: float | None = None,
    *,
    scenarios: bool = True,
    extend_chart: bool = True,
) -> WizardPlanResult:
    """Plan dla jednej ścieżki; ``scenarios=False`` pomija 3 scenariusze rynkowe.

    Asystent zawsze potrzebuje scenariuszy (karty w kroku 6), ale testy i
    wewnętrzne wywołania, które patrzą tylko na wynik główny, mogą je pominąć —
    to oszczędza dwa pełne przeliczenia solvera.
    """
    a = _normalize_salary(a)
    plan_config = _config_for_answers(a)
    used_wrappers = {
        base_account_key(name)
        for name, weight in a.allocations.items()
        if weight > 0 and base_account_key(name) in WRAPPER_ACCOUNTS
    }
    used_wrappers |= {
        wrapper for wrapper in WRAPPER_ACCOUNTS if a.capital.get(wrapper, 0.0) > 0
    }
    effective_vehicles = {
        wrapper: vehicle
        for wrapper in used_wrappers
        if (vehicle := _wrapper_vehicle(a, wrapper, plan_config)) is not None
    }
    main_input, main_proj, main_solved, main_result = _plan_single(path, a, target)
    main_proj = _append_semi_warning(main_proj, a, main_input)
    main_proj = _append_coast_warning(main_proj, a, target)
    main_proj = _append_b2b_warning(main_proj, a)
    main_summary = build_summary(main_input, main_result)
    if extend_chart:
        main_proj = _extend_chart_to_100(main_input, main_proj)

    scenarios_out: dict[str, ScenarioSummary] = {}
    scenario_summaries: dict[str, ResultSummary] = {}
    scenario_inputs: dict[str, SimulationInput] = {}
    scenario_projections: dict[str, PlanProjection] = {}
    scenario_solved: dict[str, PlanSolved] = {}

    if scenarios:
        for key in ("konserwatywne", "realne", "optymistyczne"):
            if key == a.assumptions:
                s_in, s_proj, s_solved, s_result = (
                    main_input,
                    main_proj,
                    main_solved,
                    main_result,
                )
            else:
                sa = a.model_copy(deep=True)
                sa.assumptions = key  # type: ignore[assignment]
                s_in, s_proj, s_solved, s_result = _plan_single(path, sa, target)
                s_proj = _append_semi_warning(s_proj, sa, s_in)
                s_proj = _append_coast_warning(s_proj, sa, target)
                s_proj = _append_b2b_warning(s_proj, sa)
                if extend_chart:
                    s_proj = _extend_chart_to_100(s_in, s_proj)
            scenario_inputs[key] = s_in
            scenario_projections[key] = s_proj
            scenario_solved[key] = s_solved
            scenario_summaries[key] = build_summary(s_in, s_result)
            scenarios_out[key] = ScenarioSummary(
                assumptions=key,  # type: ignore[arg-type]
                label=SCENARIO_LABELS[key],
                feasible=s_solved.feasible and s_proj.met,
                payout_monthly=round(s_proj.min_monthly) if path == 1 else target,
                savings_monthly=s_solved.savings_monthly,
                savings_pct=s_solved.savings_pct,
                retire_early_age=s_solved.retire_early_age,
                final_wealth=s_proj.final_wealth,
                final_wealth_net=s_proj.final_wealth_net,
                peak_wealth=s_proj.peak_wealth,
                total_withdrawn=s_proj.total_withdrawn,
                withdrawal_policy=s_proj.withdrawal_policy,
            )

    return WizardPlanResult(
        path=path,
        input=main_input,
        net_monthly=_answers_net_monthly(a),
        projection=main_proj,
        solved=main_solved,
        summary=main_summary,
        wrapper_vehicles=effective_vehicles,
        asset_mix=allocation_asset_mix(a, plan_config, a.allocations),
        scenarios=scenarios_out,
        scenario_summaries=scenario_summaries,
        scenario_inputs=scenario_inputs,
        scenario_projections=scenario_projections,
        scenario_solved=scenario_solved,
    )

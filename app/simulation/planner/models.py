"""Stałe Asystenta i modele danych (odpowiedzi kreatora, wyniki planu)."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.simulation.config import (
    WRAPPER_ACCOUNTS,
    WRAPPER_VEHICLE_KEYS,
    TaxConfig,
    backfill_tax_config,
    base_account_key,
)
from app.simulation.schemas import ResultSummary, SimulationInput, TemporaryObligation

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
    # Przełącznik w wynikach: cały plan liczony z krachem na starcie FIRE
    # (TaxConfig.crash). Nie jest krokiem kreatora.
    crash_at_fire: bool = False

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
    # False liczy tylko scenariusz z answers.assumptions (np. przełącznik
    # krachu przelicza wybrany scenariusz, karty zostają z planu bazowego).
    scenarios: bool = True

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
    # Ścieżka 3: najwyższy stały budżet przy wyliczonym wieku FIRE, gdy
    # wyraźnie przekracza cel (wiek FIRE to pełne lata, więc zostaje zapas).
    affordable_monthly: float | None = None
    feasible: bool = True
    note: str = ""


class CrashTest(BaseModel):
    """Test planu: ten sam plan (cele brutto bez zmian) z krachem w roku FIRE."""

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
    # Wynik optymalizatora (dict, żeby planner nie importował optimizer.py).
    optimization: dict | None = None

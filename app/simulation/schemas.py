from typing import Annotated, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from app.simulation.config import (
    TaxConfig,
    backfill_tax_config,
    base_account_key,
    default_config,
)

MAX_LOGICAL_STAGES = 20

_ALLOWED_IKZE_TARGETS = {
    "",
    "auto",
    "none",
    "broker",
    "lokata",
    "obligacje",
    "oki_inw",
    "oki_osk",
    "krypto",
    "gotowka",
    "ike",
    "oipe",
}


class AccountConfig(BaseModel):
    custom_name: str = Field(default="", max_length=80)
    starting_balance: float = Field(default=0.0, ge=0.0, le=1e12)
    cost_basis_enabled: bool = False
    cost_basis: float | None = Field(default=None, ge=0.0, le=1e12)
    roi: float = Field(default=0.02, ge=-0.99, le=10.0)
    lokata_term_months: Literal[1, 2, 3, 4, 6, 12, 24, 36, 60] = 12
    annual_contribution: float = Field(default=0.0, ge=0.0, le=1e9)
    buffer: float = Field(default=0.0, ge=0.0, le=1e12)
    monthly_pension: float = Field(default=0.0, ge=0.0, le=1e7)
    ikze_limit: str = "etat"
    # Forma opodatkowania dochodu, od którego odliczana jest wpłata na IKZE:
    # "scale" = skala PIT (12%/32%), "flat_19" = liniowy 19% (B2B),
    # "lump_sum" = ryczałt ewidencjonowany wg stawki ikze_lump_sum_rate (B2B).
    ikze_tax_regime: Literal["scale", "flat_19", "lump_sum"] = "scale"
    ikze_lump_sum_rate: float = Field(default=0.12, ge=0.0, le=0.5)
    # Roczny dochód do wyliczenia ulgi IKZE na skali PIT. Planner ustawia go
    # dla etatu/B2B, żeby silnik nie zgadywał podstawy z ``monthly_base``.
    ikze_income_annual: float | None = Field(default=None, ge=0.0, le=1e12)
    # Gdzie trafia zwrot podatku z ulgi IKZE: "auto", "none" albo konkretne konto
    # w etapie (w tym sub-konta np. "broker:2", "lokata:2").
    ikze_refund_target: str = "auto"
    base_override_enabled: bool = False
    monthly_base: float = Field(default=0.0, ge=0.0, le=1e9)
    ofe_member: bool = False
    starting_balance_ofe: float = Field(default=0.0, ge=0.0, le=1e12)
    # Rodzaj inwestycji w IKE/IKZE/OIPE (TaxConfig.wrapper_vehicles). Decyduje
    # o klasie ryzyka konta w zdarzeniach rynkowych; None = rynek.
    vehicle: Literal["broker", "fund", "savings"] | None = None
    waloryzacja_skladek: float | None = Field(default=None, ge=-0.99, le=2.0)
    waloryzacja_swiadczenia: float | None = Field(default=None, ge=-0.99, le=2.0)
    employee_pct: float = Field(default=0.02, ge=0.0, le=1.0)
    employer_pct: float = Field(default=0.015, ge=0.0, le=1.0)
    state_topups: bool = True
    asset_exemption: float | None = Field(default=None, ge=0.0, le=1e12)
    # Nieruchomość inwestycyjna: miesięczny przychód z najmu (przed ryczałtem 8,5%/12,5%)
    # oraz opcjonalny wiek sprzedaży nieruchomości (0 lub None = nie sprzedawaj).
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
    stage_type: Literal["akumulacja", "realizacja"]
    name: str = Field(default="", max_length=200)
    # ID logicznego etapu użytkownika. Planner może rozbić realizację na
    # techniczne segmenty przy granicach zobowiązań — wszystkie dziedziczą
    # ten identyfikator, żeby fazy i podsumowania mogły je z powrotem scalić.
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
            "Miesięczny dochód brutto z pracy na część etatu. Silnik odejmuje go od "
            "brutto celu wypłaty; 0 = użyj wartości netto (zachowanie legacy)."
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
    """Czasowe zobowiązanie poza portfelem (kredyt, alimenty, czynsz)."""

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
    """Zmiana wartości aktywów rynkowych na początku roku (krach, hossa).

    ``change`` to zmiana cen (−0,3 = spadek o 30%). Przez ``recovery_years``
    kolejnych lat zmiana się odwraca, aż bez wypłat saldo wróci na ścieżkę
    bez zdarzenia; 0 = zmiana trwała.
    """

    kind: Literal["market"] = "market"
    name: str = Field(default="Krach", max_length=80)
    age: int = Field(ge=0, le=120)
    change: float = Field(ge=-0.9, le=2.0)
    recovery_years: int = Field(default=5, ge=0, le=30)


class CashEvent(BaseModel):
    """Jednorazowy przepływ na początku roku, w dzisiejszych złotych.

    ``amount`` < 0 to wydatek opłacony z portfela (netto, po podatku od
    wypłaty), > 0 to wpływ do portfela (spadek, sprzedaż, premia).
    """

    kind: Literal["cash"] = "cash"
    name: str = Field(default="Wydatek", max_length=80)
    age: int = Field(ge=0, le=120)
    amount: float = Field(ge=-1e9, le=1e9)


SimulationEvent = Annotated[MarketEvent | CashEvent, Field(discriminator="kind")]


class SimulationInput(BaseModel):
    # Limit dotyczy etapów logicznych (waliduje go planner). Segmenty solvera
    # mogą być liczniejsze, bo powstają przy granicach zobowiązań.
    stages: list[StageInput] = Field(default_factory=list, max_length=128)
    obligations: list[TemporaryObligation] = Field(default_factory=list, max_length=20)
    # True, gdy etapy akumulacji zawierają już materializację przekierowania
    # zobowiązań na oszczędności. Symulator nie może doliczyć jej drugi raz.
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
    gender: Literal["k", "m"] = "m"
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
    # Polityka wypłat w etapach realizacji:
    # - defer_tier: najpierw konta dostępne/IKE, IKZE później (zachowanie legacy),
    # - early_tier: wymuś opodatkowanie całości IKZE na starcie realizacji przed 65
    #   (netto jest reinwestowane w konto docelowe),
    # - defer_roi / early_roi: jak wyżej, ale w ramach progu podatkowego najpierw
    #   konta o niższym ROI (chroni wysokostopowe konta dłużej).
    # "auto" rozwija Asystent; samo simulate() traktuje je jak defer_tier.
    withdrawal_policy: Literal[
        "auto",
        "defer_tier",
        "early_tier",
        "defer_roi",
        "early_roi",
        "defer_tax",
        "early_tax",
    ] = "defer_tier"
    # Kredyt hipoteczny (mieszkanie własne): miesięczna rata i wiek końca spłaty.
    mortgage_monthly: float = Field(default=0.0, ge=0.0, le=1e7)
    mortgage_end_age: int | None = Field(default=None, ge=0, le=120)
    config: TaxConfig = Field(default_factory=default_config)

    @field_validator("config", mode="before")
    @classmethod
    def _backfill_saved_config(cls, value):
        if isinstance(value, dict):
            return backfill_tax_config(dict(value))
        return value

    def effective_obligations(self) -> list[TemporaryObligation]:
        """Zobowiązania planu; stare pola kredytu działają jako fallback."""
        if self.obligations:
            return list(self.obligations)
        if self.mortgage_monthly > 0 and self.mortgage_end_age is not None:
            return [
                TemporaryObligation(
                    name="Kredyt hipoteczny",
                    monthly=self.mortgage_monthly,
                    start_age=0,
                    end_age=self.mortgage_end_age,
                )
            ]
        return []

    @model_validator(mode="after")
    def _validate_mortgage(self) -> "SimulationInput":
        if self.mortgage_monthly > 0 and self.mortgage_end_age is None:
            raise ValueError(
                "Podaj wiek końca spłaty kredytu, jeśli rata jest większa od zera."
            )
        # Kredyt zakończony przed startem planu jest poprawny — build_stages
        # nie dokłada wtedy raty do puli oszczędności (phase1_boosted = False).
        return self

    @model_validator(mode="after")
    def _validate_logical_stage_limit(self) -> "SimulationInput":
        keys = {
            stage.origin_stage_id or f"stage-without-id-{index}"
            for index, stage in enumerate(self.stages)
        }
        if len(keys) > MAX_LOGICAL_STAGES:
            raise ValueError(
                f"Plan może mieć maksymalnie {MAX_LOGICAL_STAGES} etapów logicznych."
            )
        return self


class YearResult(BaseModel):
    age: int
    stage_name: str
    balances: dict[str, float] = Field(default_factory=dict)
    total_wealth: float = 0.0
    annual_withdrawal: float = 0.0
    monthly_withdrawal: float = 0.0
    zus_monthly: float = 0.0
    # Budżet na życie w danym roku: dochód netto + część etatu - zobowiązania.
    # W akumulacji silnik nie modeluje pensji, więc te pola są tam zerowe.
    part_time_monthly: float = 0.0
    obligations_monthly: float = 0.0
    lifestyle_monthly: float = 0.0
    tax_paid: float = 0.0
    # Składka zdrowotna (9%) od emerytury ZUS — nie jest podatkiem, ale
    # pomniejsza kwotę „na rękę”.
    health_paid: float = 0.0
    # Przepływy per konto — do prezentacji wypłat z kont (Gantt/tabela).
    withdrawals: dict[str, float] = Field(default_factory=dict)
    taxes: dict[str, float] = Field(default_factory=dict)
    health: dict[str, float] = Field(default_factory=dict)
    ending_balances: dict[str, float] = Field(default_factory=dict)
    early_return_tax_by_account: dict[str, float] = Field(default_factory=dict)
    # Jednorazowe przepływy z zdarzeń: netto ze znakiem (+ wpływ, − wydatek)
    # i podatek od wypłaty na wydatek. Nie wchodzą do budżetu na życie.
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
    # Wcześniejszy zwrot IKZE: netto po podatku i jego reinwestycja.
    early_return_total: float = 0.0
    early_return_tax_total: float = 0.0
    early_return_allocations: dict[str, float] = Field(default_factory=dict)
    # Podatek, który zostałby zapłacony przy likwidacji wszystkich sald na
    # koniec planu (IKZE 10% po 65 r.ż., skala przed; IKE 0%; broker 19% od zysku).
    exit_tax: float = 0.0
    final_wealth_net: float = 0.0
    # Suma ulg IKZE (dodatnia), żeby nie mylić jej z ujemnym „total_tax".
    total_tax_refund: float = 0.0
    # Rozbicie zwrotu IKZE po kontach docelowych (np. {"ike": 11304, "broker": 7896}).
    ikze_refund_allocations: dict[str, float] = Field(default_factory=dict)
    has_pension: bool = False
    warnings: list[str] = Field(default_factory=list)


class ResultSummary(BaseModel):
    """Wspólne metryki prezentacyjne dla wszystkich ekranów wyników.

    Wartości pochodzą wyłącznie z silnika; front nie przelicza ich ponownie.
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

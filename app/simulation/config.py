from typing import Literal

from pydantic import BaseModel, Field, model_validator

ACCOUNT_LABELS = {
    "broker": "Broker",
    "gotowka": "Gotówka",
    "ike": "IKE",
    "ikze": "IKZE",
    "krypto": "Krypto",
    "lokata": "Lokata",
    "nieruchomosc": "Nieruchomość",
    "obligacje": "Obligacje",
    "oipe": "OIPE",
    "oki_inw": "OKI inwestycyjne",
    "oki_osk": "OKI oszczędnościowe",
    "ppe": "PPE",
    "ppk": "PPK",
    "zus": "ZUS (emerytura)",
}

# Konta, których można mieć wiele niezależnych instancji (np. lokata:2, broker:2).
MULTI_INSTANCE_ACCOUNTS = (
    "broker",
    "lokata",
    "obligacje",
    "krypto",
    "gotowka",
    "nieruchomosc",
)


# Wcześniejsza wypłata z PPK/PPE kosztuje więcej niż Belka od zysku: dopłaty
# państwa przepadają, a 30% środków od pracodawcy trafia do ZUS. Przed progiem
# wieku silnik sięga po nie dopiero, gdy zabraknie IKE i OIPE.
EARLY_PENALTY_ACCOUNTS = frozenset({"ppk", "ppe"})


def base_account_key(name: str) -> str:
    """Zwraca bazowy typ konta (np. 'lokata' dla 'lokata:2', 'zus:ofe' bez zmian)."""
    if name == "zus:ofe":
        return "zus:ofe"
    return name.split(":", 1)[0]


def account_display_label(name: str, custom_name: str = "") -> str:
    """Czytelna etykieta konta uwzględniająca nazwę własną oraz numer instancji."""
    if custom_name and custom_name.strip():
        return custom_name.strip()
    if name in ACCOUNT_LABELS:
        return ACCOUNT_LABELS[name]
    base = base_account_key(name)
    if base in ACCOUNT_LABELS and ":" in name:
        suffix = name.split(":", 1)[1]
        return f"{ACCOUNT_LABELS[base]} #{suffix}"
    return ACCOUNT_LABELS.get(base, name)


class AccountRules(BaseModel):
    """Tax and availability rules for an account (varies by country/institution).

    Regimes:
      - "none": no tax
      - "flat": flat-rate tax (tax_rate) on the tax_basis base
      - "scale": income taxed on PIT scale (on the full amount)
      - "assets": annual asset value tax (OKI) — stawka z
        ``TaxConfig.oki_rate_at`` od średniego stanu ponad asset_exemption;
        wypłaty bez Belki.

    Before min_withdrawal_age the account withdraws under the "early_*"
    regime (e.g. IKZE before 65 — scale; IKE before 60 — Belka on gains).
    """

    tax_model: str = "none"
    tax_rate: float = 0.0
    tax_basis: str = "gains"  # "gains" | "full" (tylko dla "flat")
    tax_periodic: bool = False  # tax deducted during accumulation on each interval
    min_withdrawal_age: int = 0
    early_tax_model: str = "none"
    early_tax_rate: float = 0.0
    early_tax_basis: str = "full"  # "gains" | "full" (tylko dla "flat")
    asset_exemption: float = 0.0
    asset_group: str | None = None  # accounts with the same asset_group share a common limit
    asset_class: str | None = None  # "inwestycyjne" | "oszczednosciowe" w ramach grupy
    risk_class: str = "market"  # safe | market | high | wrapper | illiquid
    default_roi: float = 0.04  # domyślna realna stopa zwrotu (ponad inflacją)


class Limits(BaseModel):
    """Annual contribution limits (MRPiPS announcement 2026).

    oipe_annual (28,260 PLN) = 3× projected average salary (9,420 PLN),
    independent of IKE/IKZE. ppe_additional_annual (42,390 PLN) = 4.5× average
    (limit for additional contributions by PPE participants).
    """

    ike_annual: float = 28_260
    ikze_annual: float = 11_304
    ikze_annual_self_employed: float = 16_956
    oipe_annual: float = 28_260
    ppe_additional_annual: float = 42_390


def default_account_rules() -> dict[str, AccountRules]:
    return {
        "broker": AccountRules(
            tax_model="flat", tax_rate=0.19, risk_class="market", default_roi=0.035
        ),
        "krypto": AccountRules(
            tax_model="flat", tax_rate=0.19, risk_class="high", default_roi=0.0
        ),
        "lokata": AccountRules(
            tax_model="flat", tax_rate=0.19, tax_periodic=True,
            risk_class="safe", default_roi=0.01
        ),
        "obligacje": AccountRules(
            tax_model="flat", tax_rate=0.19, risk_class="safe", default_roi=0.015
        ),
        "gotowka": AccountRules(tax_model="none", risk_class="safe", default_roi=0.0),
        "ike": AccountRules(
            tax_model="flat",
            tax_rate=0.0,
            tax_basis="gains",
            min_withdrawal_age=60,
            early_tax_model="flat",
            early_tax_rate=0.19,
            early_tax_basis="gains",
            risk_class="wrapper",
            default_roi=0.035,
        ),
        "ikze": AccountRules(
            tax_model="flat",
            tax_rate=0.10,
            tax_basis="full",
            min_withdrawal_age=65,
            early_tax_model="scale",
            risk_class="wrapper",
            default_roi=0.035,
        ),
        "ppk": AccountRules(
            tax_model="none",
            min_withdrawal_age=60,
            early_tax_model="flat",
            early_tax_rate=0.19,
            early_tax_basis="gains",
            risk_class="wrapper",
            default_roi=0.03,
        ),
        "ppe": AccountRules(
            tax_model="none",
            min_withdrawal_age=60,
            early_tax_model="flat",
            early_tax_rate=0.19,
            early_tax_basis="gains",
            risk_class="wrapper",
            default_roi=0.03,
        ),
        "oipe": AccountRules(
            tax_model="flat",
            tax_rate=0.0,
            tax_basis="gains",
            min_withdrawal_age=60,
            early_tax_model="flat",
            early_tax_rate=0.19,
            early_tax_basis="gains",
            risk_class="wrapper",
            default_roi=0.035,
        ),
        "oki_inw": AccountRules(
            tax_model="assets",
            asset_exemption=100_000,
            asset_group="oki",
            asset_class="inwestycyjne",
            risk_class="market",
            default_roi=0.03,
        ),
        "oki_osk": AccountRules(
            tax_model="assets",
            asset_exemption=25_000,
            asset_group="oki",
            asset_class="oszczednosciowe",
            risk_class="safe",
            default_roi=0.01,
        ),
        "zus": AccountRules(tax_model="scale", risk_class="wrapper", default_roi=0.03),
        "nieruchomosc": AccountRules(
            tax_model="none", risk_class="illiquid", default_roi=0.01
        ),
    }


class ZusConfig(BaseModel):
    """Pension system parameters (ZUS).

    Pension contribution: 19.52% of base (employee + employer); for OFE
    members, 2.92 pp goes to OFE, the remainder (16.6 pp) is indexed in ZUS.
    limit_base_annual = 30 × projected average salary (0 = no limit).
    """

    skladka_rate: float = 0.1952
    employee_rate: float = 0.1371
    # Employee contribution components. Pension + disability are subject to
    # the annual 30× base cap; sickness contribution is not.
    employee_pension_rate: float = 0.0976
    employee_rent_rate: float = 0.015
    employee_sickness_rate: float = 0.0245
    ofe_rate: float = 0.0292
    # 30 × 9,420 (average salary used for 2026 IKE/IKZE/OIPE limits).
    limit_base_annual: float = 282_600
    waloryzacja_skladek: float = 0.02
    waloryzacja_swiadczenia: float = 0.01
    wiek_emerytalny_k: int = 60
    wiek_emerytalny_m: int = 65
    min_emerytura: float = 2_000
    b2b_base_monthly: float = 5_652.0


class B2bConfig(BaseModel):
    """Stałe B2B (JDG) na dany rok.

    Trzymamy je w configu, bo preset 2027 musi je aktualizować razem z PIT
    i limitami IKE/IKZE. Wartości 2027 są tam uzupełniane w ``default_config``.
    """

    preferential_base_monthly: float = 1_442.0
    social_rate_full: float = 0.3164
    social_rate_preferential: float = 0.2919
    # Components used for the annual 30× base cap: pension + disability are
    # capped, accident and Labour Fund contributions are not.
    pension_rent_rate: float = 0.2752
    accident_rate: float = 0.0167
    fp_rate: float = 0.0245
    # Dobrowolna składka chorobowa B2B (nie buduje kapitału emerytalnego).
    sickness_rate: float = 0.0245
    # Składka zdrowotna: minimalna oraz progi ryczałtu (przychód roczny).
    min_health_monthly: float = 432.54
    lump_health_thresholds: tuple[float, float] = (60_000.0, 300_000.0)
    lump_health_amounts: tuple[float, float, float] = (498.35, 830.58, 1_495.04)
    # True tylko dla presetów, w których kwoty zdrowotnej są projekcją.
    health_amounts_projected: bool = False
    linear_health_rate: float = 0.049
    linear_health_deduction_annual: float = 14_100.0
    # Fundusz Pracy (2,45%) jest obowiązkowy od podstawy równej co najmniej
    # płacy minimalnej; poniżej progu obowiązują stawki bez FP.
    min_wage: float = 4_806.0


class PpkConfig(BaseModel):
    """PPK parameters (PPK Act, auto-enrolment since 2019).

    Base contributions: employee 2%, employer 1.5% of base (total max 8%).
    State: 250 PLN welcoming payment (one-time) + 240 PLN annual top-up.
    Annual top-up requires basic contributions of at least 3,5% of 6× minimum
    wage in that year (PPK Act).
    """

    employee_pct: float = 0.02
    employer_pct: float = 0.015
    max_total_pct: float = 0.08
    state_welcoming: float = 250.0
    state_annual: float = 240.0
    state_topup_min_rate: float = 0.035
    state_topup_min_wage_multiple: float = 6.0
    min_wage: float = 4_806.0


class PpeConfig(BaseModel):
    """PPE parameters (PPE Act).

    Base contribution funded by the employer — max 7% of salary.
    Participant's additional contribution capped at Limits.ppe_additional_annual.
    """

    employer_pct: float = Field(default=0.035, ge=0.0, le=0.07)
    max_employer_pct: float = 0.07


class LongevityConfig(BaseModel):
    """Assumed annual improvement in remaining life expectancy.

    ``growth_months_per_year`` is the number of months added to the 2026 GUS
    life-expectancy table for each calendar year after 2026. It is used both
    for the ZUS capital-to-pension conversion (future SDTZ table) and for the
    default FIRE horizon in the wizard (cohort approximation).
    """

    growth_months_per_year: float = Field(default=1.5, ge=0.0, le=5.0)
    # Domyślny horyzont Asystenta: wiek, którego dożywa taki odsetek osób
    # (app/simulation/longevity.py). 0,5 = mediana, mniej = ostrożniej.
    plan_survival_probability: float = Field(default=0.25, ge=0.05, le=0.5)


class CrashConfig(BaseModel):
    """Zdarzenia rynkowe: domyślny krach Asystenta i mnożnik krypto.

    ``depth`` i ``recovery_years`` opisują krach, który Asystent wstawia na
    start FIRE. ``high_risk_multiplier`` dotyczy każdego zdarzenia rynkowego:
    aktywa wysokiego ryzyka zmieniają się o tyle razy więcej niż rynek.
    """

    depth: float = Field(default=0.30, ge=0.0, le=0.9)
    recovery_years: int = Field(default=5, ge=1, le=20)
    high_risk_multiplier: float = Field(default=2.0, ge=0.0, le=3.0)


class RiskProfile(BaseModel):
    """Limity koncentracji nowych wpłat dla profilu ryzyka.

    Procenty odnoszą się do miesięcznej puli wpłat (nie do istniejącego
    portfela). ``max_market`` i ``max_crypto`` dotyczą całej puli — także
    rynkowych wariantów IKE/IKZE/OIPE — a ``max_single_taxable`` tylko kont
    taxable. ``min_safe`` liczy bezpieczne aktywa w całej puli, w tym
    bezpieczne warianty wrapperów.
    """

    label: str
    max_crypto: float = Field(default=0.05, ge=0.0, le=1.0)
    max_market: float = Field(default=0.55, ge=0.0, le=1.0)
    max_single_taxable: float = Field(default=0.35, ge=0.0, le=1.0)
    min_safe: float = Field(default=0.20, ge=0.0, le=1.0)

    @model_validator(mode="before")
    @classmethod
    def _alias_old_market_key(cls, data):
        # Stare configi miały max_taxable_market; po zmianie semantyki to
        # pole oznacza łączny udział rynkowy (w tym wrapperów).
        if isinstance(data, dict) and "max_market" not in data and "max_taxable_market" in data:
            data = dict(data)
            data["max_market"] = data.pop("max_taxable_market")
        return data


def default_risk_profiles() -> dict[str, RiskProfile]:
    return {
        # Trzy punkty skali: 100% safe -> 100% market -> 70/30 market/krypto.
        "spokojny": RiskProfile(
            label="Spokojny",
            max_crypto=0.0,
            max_market=0.0,
            max_single_taxable=0.0,
            min_safe=1.0,
        ),
        "zrownowazony": RiskProfile(
            label="Rynkowy",
            max_crypto=0.0,
            max_market=1.0,
            max_single_taxable=0.50,
            min_safe=0.0,
        ),
        "dynamiczny": RiskProfile(
            label="Dynamiczny",
            max_crypto=0.30,
            max_market=0.70,
            max_single_taxable=0.50,
            min_safe=0.0,
        ),
    }


class WrapperVehicle(BaseModel):
    """Rodzaj inwestycji wewnątrz opakowania IKE/IKZE/OIPE."""

    label: str
    risk_class: Literal["safe", "market"] = "market"
    default_roi: float = Field(default=0.045, ge=-0.99, le=10.0)


WRAPPER_ACCOUNTS = ("ike", "ikze", "oipe")
WRAPPER_VEHICLE_KEYS = ("broker", "fund", "savings")


def default_wrapper_vehicles() -> dict[str, WrapperVehicle]:
    return {
        "broker": WrapperVehicle(
            label="Maklerskie", risk_class="market", default_roi=0.035
        ),
        "fund": WrapperVehicle(
            label="Funduszowe", risk_class="market", default_roi=0.03
        ),
        "savings": WrapperVehicle(
            label="Oszczędnościowe", risk_class="safe", default_roi=0.01
        ),
    }


def default_wrapper_vehicle_options() -> dict[str, list[str]]:
    return {
        "ike": ["broker", "fund", "savings"],
        "ikze": ["broker", "fund", "savings"],
        "oipe": ["fund"],
    }


class ScenarioModifier(BaseModel):
    """Delty rynkowe nakładane na globalny config dla bessy/hossy.

    Scenariusz zmienia tylko założenia rynkowe (inflacja, ROI, waloryzacja ZUS).
    Indeksacja progów PIT pozostaje założeniem z configu.
    """

    label: str = ""
    inflation_delta: float = 0.0
    zus_skladki_delta: float = 0.0
    zus_swiadczenie_delta: float = 0.0
    account_roi_deltas: dict[str, float] = Field(default_factory=dict)
    wrapper_roi_deltas: dict[str, float] = Field(default_factory=dict)


class ScenarioConfig(BaseModel):
    bear: ScenarioModifier
    bull: ScenarioModifier


def default_scenarios() -> ScenarioConfig:
    return ScenarioConfig(
        bear=ScenarioModifier(
            label="Kryzys / bessa",
            inflation_delta=0.010,
            zus_skladki_delta=-0.010,
            zus_swiadczenie_delta=-0.010,
            account_roi_deltas={
                "broker": -0.035, "ike": -0.035, "ikze": -0.035, "oipe": -0.035,
                "ppk": -0.025, "ppe": -0.025, "oki_inw": -0.025, "oki_osk": -0.010,
                "obligacje": -0.010, "lokata": -0.010, "krypto": -0.080,
                "zus": -0.020, "nieruchomosc": -0.010,
            },
            wrapper_roi_deltas={"broker": -0.035, "fund": -0.025, "savings": -0.010},
        ),
        bull=ScenarioModifier(
            label="Hossa / optymistyczne",
            inflation_delta=-0.010,
            zus_skladki_delta=0.005,
            zus_swiadczenie_delta=0.010,
            account_roi_deltas={
                "broker": 0.030, "ike": 0.030, "ikze": 0.030, "oipe": 0.030,
                "ppk": 0.025, "ppe": 0.025, "oki_inw": 0.030, "oki_osk": 0.015,
                "obligacje": 0.010, "lokata": 0.012, "krypto": 0.080,
                "zus": 0.020, "nieruchomosc": 0.015,
            },
            wrapper_roi_deltas={"broker": 0.030, "fund": 0.025, "savings": 0.012},
        ),
    )


class TaxConfig(BaseModel):
    year: int = 2026
    kwota_wolna: float = 30_000
    prog: float = 120_000
    rate_lower: float = 0.12
    rate_upper: float = 0.32
    # Trzy progi PIT (wariant ręczny; projekt UD458 zawetowany 27.11.2026):
    # None = skala 2-progowa.
    prog2: float | None = None
    rate_middle: float | None = None
    # Danina solidarnościowa od nadwyżki ponad próg (4% w 2026 i 2027;
    # 5% tylko jako ręczny wariant — projekt UD458 zawetowany).
    danina_prog: float = 1_000_000
    danina_rate: float = 0.04
    # Składka zdrowotna pracownika (9% podstawy po odjęciu ZUS pracownika).
    health_rate: float = 0.09
    # Limit przychodów dla 50% KUP (120k w 2026 i 2027; 130k tylko ręcznie).
    kup_50_limit: float = 120_000
    kup: float = 3600.0
    inflation: float = 0.025
    # Nominalna indeksacja progów PIT (kwota wolna, progi, KUP, próg daniny).
    # None = indeksacja równa inflacji (progi stałe realnie); 0.0 = progi
    # zamrożone nominalnie, więc realnie maleją co roku o inflację.
    prog_indexation: float | None = 0.015
    limits: Limits = Field(default_factory=Limits)
    accounts: dict[str, AccountRules] = Field(default_factory=default_account_rules)
    zus: ZusConfig = Field(default_factory=ZusConfig)
    b2b: B2bConfig = Field(default_factory=B2bConfig)
    longevity: LongevityConfig = Field(default_factory=LongevityConfig)
    crash: CrashConfig = Field(default_factory=CrashConfig)
    ppk: PpkConfig = Field(default_factory=PpkConfig)
    ppe: PpeConfig = Field(default_factory=PpeConfig)
    # OKI (ustawa o OKI): 0,85% ustawowo w 2027; od 2028 19% stopy referencyjnej
    # NBP z 31 października roku poprzedniego, nie mniej niż 0,1%. Stopa NBP to
    # założenie stałe na cały horyzont — aktualizuj po obwieszczeniu MF.
    oki_rate_2027: float = 0.0085
    # Private rental lump-sum tax (ustawa o zryczałtowanym podatku dochodowym):
    # lower rate up to the annual revenue threshold, upper rate on the excess.
    rental_lump_threshold: float = 100_000
    rental_lump_rate_lower: float = 0.085
    rental_lump_rate_upper: float = 0.125
    oki_nbp_reference_rate: float = 0.045
    oki_nbp_tax_rate: float = 0.19
    oki_rate_floor: float = 0.001
    risk_profiles: dict[str, RiskProfile] = Field(default_factory=default_risk_profiles)
    scenarios: ScenarioConfig = Field(default_factory=default_scenarios)
    wrapper_vehicles: dict[str, WrapperVehicle] = Field(
        default_factory=default_wrapper_vehicles
    )
    wrapper_vehicle_options: dict[str, list[str]] = Field(
        default_factory=default_wrapper_vehicle_options
    )

    def oki_rate_at(self, year: int) -> float:
        """Stawka podatku od aktywów OKI dla roku kalendarzowego.

        2026: brak podatku (OKI startują od 2027). 2027: 0,85%. Od 2028:
        19% stopy referencyjnej NBP, nie mniej niż ``oki_rate_floor``.
        """
        if year < 2027:
            return 0.0
        if year == 2027:
            return self.oki_rate_2027
        return max(
            self.oki_rate_floor,
            self.oki_nbp_tax_rate * self.oki_nbp_reference_rate,
        )

    @model_validator(mode="after")
    def _backfill_risk_metadata(self) -> "TaxConfig":
        if not self.risk_profiles:
            self.risk_profiles = default_risk_profiles()
        for key, profile in default_risk_profiles().items():
            self.risk_profiles.setdefault(key, profile)
        defaults = default_account_rules()
        for key, rules in self.accounts.items():
            base = defaults.get(base_account_key(key))
            if base is not None:
                rules.risk_class = base.risk_class
        defaults_vehicles = default_wrapper_vehicles()
        for key, vehicle in defaults_vehicles.items():
            if key not in self.wrapper_vehicles:
                self.wrapper_vehicles[key] = vehicle
        options = default_wrapper_vehicle_options()
        for key in WRAPPER_ACCOUNTS:
            allowed = [
                v for v in self.wrapper_vehicle_options.get(key, [])
                if v in self.wrapper_vehicles
            ]
            if not allowed:
                allowed = options[key]
            self.wrapper_vehicle_options[key] = allowed
        return self

    def threshold_factor(self, years: int = 0) -> float:
        """Realny mnożnik progów nominalnych po ``years`` latach od startu.

        Progi indeksowane stopą ``prog_indexation`` w świecie o inflacji
        ``inflation`` zmieniają się realnie o ((1+idx)/(1+infl))^lata.
        None = indeksacja równa inflacji, czyli progi stałe realnie (mnożnik 1).
        """
        if self.prog_indexation is None or years <= 0:
            return 1.0
        return ((1 + self.prog_indexation) / (1 + self.inflation)) ** years

    def scale_kwargs(self, years: int = 0) -> dict:
        """Parametry skali PIT do przekazania wprost do scale_tax().

        ``years`` — lata od startu symulacji; progi i kwota wolna są
        przeliczane na wartości realne przez ``threshold_factor``.
        """
        factor = self.threshold_factor(years)
        return {
            "kwota_wolna": self.kwota_wolna * factor,
            "prog": self.prog * factor,
            "rate_lower": self.rate_lower,
            "rate_upper": self.rate_upper,
            "prog2": None if self.prog2 is None else self.prog2 * factor,
            "rate_middle": self.rate_middle,
        }

    def danina_prog_at(self, years: int = 0) -> float:
        """Realny próg daniny solidarnościowej po ``years`` latach."""
        return self.danina_prog * self.threshold_factor(years)

    def kup_at(self, years: int = 0) -> float:
        """Realne roczne koszty uzyskania przychodu po ``years`` latach."""
        return self.kup * self.threshold_factor(years)

    def get_account_rules(self, name: str) -> AccountRules | None:
        """Zwraca reguły konta, wspierając wielokrotne instancje (np. 'lokata:2')."""
        if name in self.accounts:
            return self.accounts[name]
        return self.accounts.get(base_account_key(name))


def default_config(year: int = 2026) -> TaxConfig:
    cfg = TaxConfig(year=year)
    if year == 2027:
        # Projekt UD458 (skala 12/24/32%, progi 130/150 tys., danina 5%)
        # został zawetowany 27.11.2026 i nie został opublikowany. Preset 2027
        # aktualizuje tylko limity i składki; PIT zostaje taki jak w 2026.
        # Oficjalne limity MRPiPS na 2027 (Monitor Polski, październik 2026).
        cfg.limits = Limits(
            ike_annual=30_099.0,
            ikze_annual=12_039.60,
            ikze_annual_self_employed=18_059.40,
            oipe_annual=30_099.0,
            ppe_additional_annual=45_148.50,
        )
        cfg.zus.limit_base_annual = 300_990.0
        # 60% × 10 033 zł (przeciętne wynagrodzenie użyte do limitów 2027).
        cfg.zus.b2b_base_monthly = 6_019.80
        cfg.b2b = B2bConfig(
            preferential_base_monthly=1_485.0,
            min_health_monthly=445.50,
            # GUS ogłasza podstawę zdrowotnej ryczałtu dopiero w styczniu
            # następnego roku; do tego czasu spójna projekcja od 10 033 zł
            # (60% / 100% / 180% × 9%).
            lump_health_amounts=(541.78, 902.97, 1_625.35),
            health_amounts_projected=True,
            linear_health_deduction_annual=15_100.0,
            min_wage=4_950.0,
        )
        cfg.ppk.min_wage = 4_950.0
    return cfg


def backfill_tax_config(data: dict) -> dict:
    """Uzupełnia stare zapisane configi o brakujące pola (bez migracji SQL)."""
    try:
        year = int(data.get("year", 2026))
    except (TypeError, ValueError):
        year = 2026
    defaults = default_config(year).model_dump()
    for key, val in defaults.items():
        if isinstance(val, dict) and isinstance(data.get(key), dict):
            for sub_key, sub_val in val.items():
                data[key].setdefault(sub_key, sub_val)
        else:
            data.setdefault(key, val)
    return data


# Dwie bazy: 2026 i 2027. Reszta to scenariusze (delty w TaxConfig.scenarios).
BUILTIN_PRESET_YEARS: dict[str, int] = {
    "Domyślny 2026": 2026,
    "Domyślny 2027": 2027,
}


def get_builtin_preset(name: str) -> dict | None:
    year = BUILTIN_PRESET_YEARS.get(name)
    if year is None:
        return None
    return default_config(year).model_dump()

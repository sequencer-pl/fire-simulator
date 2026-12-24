import os
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field, model_validator

ACCOUNT_LABELS = {
    "broker": "Broker",
    "cash": "Gotówka",
    "ike": "IKE",
    "ikze": "IKZE",
    "crypto": "Krypto",
    "deposit": "Lokata",
    "real_estate": "Nieruchomość",
    "bonds": "Obligacje",
    "oipe": "OIPE",
    "oki_inw": "OKI inwestycyjne",
    "oki_osk": "OKI oszczędnościowe",
    "ppe": "PPE",
    "ppk": "PPK",
    "zus": "ZUS (emerytura)",
}

# Accounts that can have several independent instances (e.g. deposit:2, broker:2).
MULTI_INSTANCE_ACCOUNTS = (
    "broker",
    "deposit",
    "bonds",
    "crypto",
    "cash",
    "real_estate",
)


# An early PPK/PPE payout costs more than Belka on gains: state top-ups are
# forfeited and 30% of the employer money goes to ZUS. Before the age threshold
# the engine taps them only after IKE and OIPE run out.
EARLY_PENALTY_ACCOUNTS = frozenset({"ppk", "ppe"})


def base_account_key(name: str) -> str:
    """Base account type ('deposit' for 'deposit:2'; 'zus:ofe' unchanged)."""
    if name == "zus:ofe":
        return "zus:ofe"
    return name.split(":", 1)[0]


def account_display_label(name: str, custom_name: str = "") -> str:
    """Readable account label, honouring a custom name and the instance number."""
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
      - "assets": annual asset value tax (OKI) — rate from
        ``TaxConfig.oki_rate_at`` on the average balance above asset_exemption;
        payouts without Belka.

    Before min_withdrawal_age the account withdraws under the "early_*"
    regime (e.g. IKZE before 65 — scale; IKE before 60 — Belka on gains).
    """

    tax_model: str = "none"
    tax_rate: float = 0.0
    tax_basis: str = "gains"  # "gains" | "full" ("flat" only)
    tax_periodic: bool = False  # tax deducted during accumulation on each interval
    min_withdrawal_age: int = 0
    early_tax_model: str = "none"
    early_tax_rate: float = 0.0
    early_tax_basis: str = "full"  # "gains" | "full" ("flat" only)
    asset_exemption: float = 0.0
    asset_group: str | None = None  # accounts with the same asset_group share a common limit
    # Class within an exemption group (OKI): investment or savings.
    asset_class: Literal["investment", "savings"] | None = None
    risk_class: str = "market"  # safe | market | high | wrapper | illiquid
    default_roi: float = 0.04  # default real rate of return (above inflation)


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
            tax_model="flat", tax_rate=0.19, risk_class="market", default_roi=0.03
        ),
        "crypto": AccountRules(tax_model="flat", tax_rate=0.19, risk_class="high", default_roi=0.0),
        "deposit": AccountRules(
            tax_model="flat", tax_rate=0.19, tax_periodic=True, risk_class="safe", default_roi=0.005
        ),
        "bonds": AccountRules(
            tax_model="flat", tax_rate=0.19, risk_class="safe", default_roi=0.015
        ),
        "cash": AccountRules(tax_model="none", risk_class="safe", default_roi=0.0),
        "ike": AccountRules(
            tax_model="flat",
            tax_rate=0.0,
            tax_basis="gains",
            min_withdrawal_age=60,
            early_tax_model="flat",
            early_tax_rate=0.19,
            early_tax_basis="gains",
            risk_class="wrapper",
            default_roi=0.03,
        ),
        "ikze": AccountRules(
            tax_model="flat",
            tax_rate=0.10,
            tax_basis="full",
            min_withdrawal_age=65,
            early_tax_model="scale",
            risk_class="wrapper",
            default_roi=0.03,
        ),
        "ppk": AccountRules(
            tax_model="none",
            min_withdrawal_age=60,
            early_tax_model="flat",
            early_tax_rate=0.19,
            early_tax_basis="gains",
            risk_class="wrapper",
            default_roi=0.025,
        ),
        "ppe": AccountRules(
            tax_model="none",
            min_withdrawal_age=60,
            early_tax_model="flat",
            early_tax_rate=0.19,
            early_tax_basis="gains",
            risk_class="wrapper",
            default_roi=0.025,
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
            # Fund-only PEPP in the wrapper layer; default ROI follows fund.
            default_roi=0.02,
        ),
        "oki_inw": AccountRules(
            tax_model="assets",
            asset_exemption=100_000,
            asset_group="oki",
            asset_class="investment",
            risk_class="market",
            default_roi=0.03,
        ),
        "oki_osk": AccountRules(
            tax_model="assets",
            asset_exemption=25_000,
            asset_group="oki",
            asset_class="savings",
            risk_class="safe",
            default_roi=0.005,
        ),
        "zus": AccountRules(tax_model="scale", risk_class="wrapper", default_roi=0.03),
        "real_estate": AccountRules(tax_model="none", risk_class="illiquid", default_roi=0.005),
    }


class ZusConfig(BaseModel):
    """Pension system parameters (ZUS).

    Pension contribution: 19.52% of base (employee + employer); for OFE
    members, 2.92 pp goes to OFE, the remainder (16.6 pp) is indexed in ZUS.
    limit_base_annual = 30 × projected average salary (0 = no limit).
    """

    contribution_rate: float = 0.1952
    employee_rate: float = 0.1371
    # Employee contribution components. Pension + disability are subject to
    # the annual 30× base cap; sickness contribution is not.
    employee_pension_rate: float = 0.0976
    employee_rent_rate: float = 0.015
    employee_sickness_rate: float = 0.0245
    ofe_rate: float = 0.0292
    # 30 × 9,420 (average salary used for 2026 IKE/IKZE/OIPE limits).
    limit_base_annual: float = 282_600
    contribution_indexation: float = 0.015
    # Statutory minimum: prices + 20% of real wage growth (FUS Act, art. 89).
    pension_indexation: float = 0.005
    retirement_age_f: int = 60
    retirement_age_m: int = 65
    min_pension: float = 1_978.49
    b2b_base_monthly: float = 5_652.0


class B2bConfig(BaseModel):
    """B2B (sole proprietorship) constants for a given year.

    Kept in the config because the 2027 preset updates them together with PIT
    and the IKE/IKZE limits; ``default_config`` fills in the 2027 values.
    """

    preferential_base_monthly: float = 1_442.0
    social_rate_full: float = 0.3164
    social_rate_preferential: float = 0.2919
    # Components used for the annual 30× base cap: pension + disability are
    # capped, accident and Labour Fund contributions are not.
    pension_rent_rate: float = 0.2752
    accident_rate: float = 0.0167
    fp_rate: float = 0.0245
    # Voluntary B2B sickness contribution (does not build pension capital).
    sickness_rate: float = 0.0245
    # Health contribution: minimum and lump-sum tax brackets (annual revenue).
    min_health_monthly: float = 432.54
    lump_health_thresholds: tuple[float, float] = (60_000.0, 300_000.0)
    lump_health_amounts: tuple[float, float, float] = (498.35, 830.58, 1_495.04)
    # True only for presets whose health contribution amounts are a projection.
    health_amounts_projected: bool = False
    linear_health_rate: float = 0.049
    linear_health_deduction_annual: float = 14_100.0
    # Fundusz Pracy (2.45%) is mandatory for a base of at least the minimum
    # wage; below it the rates without FP apply.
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
    # Default wizard horizon: the age this share of people survives to
    # (app/simulation/longevity.py). 0.5 = median, lower = more cautious.
    plan_survival_probability: float = Field(default=0.25, ge=0.05, le=0.5)


class CrashConfig(BaseModel):
    """Market events: the wizard's default crash and the crypto multiplier.

    ``depth`` and ``recovery_years`` describe the crash the wizard places at
    the start of FIRE. ``high_risk_multiplier`` applies to every market event:
    high-risk assets move this many times more than the market.
    """

    depth: float = Field(default=0.30, ge=0.0, le=0.9)
    recovery_years: int = Field(default=5, ge=1, le=20)
    high_risk_multiplier: float = Field(default=2.0, ge=0.0, le=3.0)


class RiskProfile(BaseModel):
    """Concentration limits for new contributions in a risk profile.

    Percentages refer to the monthly contribution pool (not the existing
    portfolio). ``max_market`` and ``max_crypto`` cover the whole pool —
    including market variants of IKE/IKZE/OIPE — and ``max_single_taxable``
    only taxable accounts. ``min_safe`` counts safe assets in the whole pool,
    safe wrapper variants included.
    """

    label: str
    max_crypto: float = Field(default=0.05, ge=0.0, le=1.0)
    max_market: float = Field(default=0.55, ge=0.0, le=1.0)
    max_single_taxable: float = Field(default=0.35, ge=0.0, le=1.0)
    min_safe: float = Field(default=0.20, ge=0.0, le=1.0)


def default_risk_profiles() -> dict[str, RiskProfile]:
    return {
        # Trzy punkty skali: 100% safe -> 100% market -> 70/30 market/krypto.
        "cautious": RiskProfile(
            label="Spokojny",
            max_crypto=0.0,
            max_market=0.0,
            max_single_taxable=0.0,
            min_safe=1.0,
        ),
        "balanced": RiskProfile(
            label="Rynkowy",
            max_crypto=0.0,
            max_market=1.0,
            max_single_taxable=0.50,
            min_safe=0.0,
        ),
        "dynamic": RiskProfile(
            label="Dynamiczny",
            max_crypto=0.30,
            max_market=0.70,
            max_single_taxable=0.50,
            min_safe=0.0,
        ),
    }


class WrapperVehicle(BaseModel):
    """Investment vehicle inside an IKE/IKZE/OIPE wrapper."""

    label: str
    risk_class: Literal["safe", "market"] = "market"
    default_roi: float = Field(default=0.045, ge=-0.99, le=10.0)


WRAPPER_ACCOUNTS = ("ike", "ikze", "oipe")
WRAPPER_VEHICLE_KEYS = ("broker", "fund", "savings")


def default_wrapper_vehicles() -> dict[str, WrapperVehicle]:
    return {
        "broker": WrapperVehicle(label="Maklerskie", risk_class="market", default_roi=0.03),
        "fund": WrapperVehicle(label="Funduszowe", risk_class="market", default_roi=0.02),
        "savings": WrapperVehicle(label="Oszczędnościowe", risk_class="safe", default_roi=0.005),
    }


def default_wrapper_vehicle_options() -> dict[str, list[str]]:
    return {
        "ike": ["broker", "fund", "savings"],
        "ikze": ["broker", "fund", "savings"],
        "oipe": ["fund"],
    }


class ScenarioModifier(BaseModel):
    """Market deltas applied to the global config for bear/bull scenarios.

    A scenario changes market assumptions only (inflation, ROI, ZUS
    indexation). PIT threshold indexation stays a config assumption.
    """

    label: str = ""
    inflation_delta: float = 0.0
    zus_contribution_indexation_delta: float = 0.0
    zus_pension_indexation_delta: float = 0.0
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
            zus_contribution_indexation_delta=-0.010,
            # Down to 0% real, not below: pensions get at least prices (art. 89).
            zus_pension_indexation_delta=-0.005,
            account_roi_deltas={
                "broker": -0.035,
                "ike": -0.035,
                "ikze": -0.035,
                "oipe": -0.025,
                "ppk": -0.025,
                "ppe": -0.025,
                "oki_inw": -0.025,
                "oki_osk": -0.010,
                "bonds": -0.010,
                "deposit": -0.010,
                "crypto": -0.080,
                "zus": -0.020,
                "real_estate": -0.010,
            },
            wrapper_roi_deltas={"broker": -0.035, "fund": -0.025, "savings": -0.010},
        ),
        bull=ScenarioModifier(
            label="Hossa / optymistyczne",
            inflation_delta=-0.010,
            zus_contribution_indexation_delta=0.005,
            zus_pension_indexation_delta=0.005,
            account_roi_deltas={
                "broker": 0.030,
                "ike": 0.030,
                "ikze": 0.030,
                "oipe": 0.025,
                "ppk": 0.025,
                "ppe": 0.025,
                "oki_inw": 0.030,
                "oki_osk": 0.015,
                "bonds": 0.010,
                "deposit": 0.012,
                "crypto": 0.080,
                "zus": 0.020,
                "real_estate": 0.015,
            },
            wrapper_roi_deltas={"broker": 0.030, "fund": 0.025, "savings": 0.012},
        ),
    )


class TaxConfig(BaseModel):
    # Tax year the rates and limits come from (built-in preset), not "today".
    year: int = 2026
    tax_free_amount: float = 30_000
    threshold: float = 120_000
    rate_lower: float = 0.12
    rate_upper: float = 0.32
    # Third PIT threshold (manual variant; draft UD458 vetoed on 27.11.2026):
    # None = two-threshold scale.
    threshold2: float | None = None
    rate_middle: float | None = None
    # Solidarity levy on income above the threshold (4% in 2026 and 2027;
    # 5% only as a manual variant — draft UD458 vetoed).
    solidarity_levy_threshold: float = 1_000_000
    solidarity_levy_rate: float = 0.04
    # Employee health contribution (9% of the base after employee ZUS).
    health_rate: float = 0.09
    # Voluntary NFZ health insurance between FIRE and the ZUS pension: 9% of the
    # average enterprise-sector wage from the previous quarter (art. 68(4)(1),
    # art. 79(1), art. 5(31) of the Act of 27.08.2004; NFZ: 844.77 PLN for
    # Q4 2026). Constant in real terms, like contribution limits.
    voluntary_health_monthly: float = Field(default=844.77, ge=0.0, le=100_000.0)
    # Income cap for 50% author costs (120k in 2026 and 2027; 130k manual only).
    author_costs_limit: float = 120_000
    # Standard employee costs (PIT Act, art. 22(2)(1)): 250 PLN a month.
    deductible_costs: float = 3000.0
    inflation: float = 0.03
    # Nominal indexation of PIT thresholds (tax-free amount, thresholds, KUP,
    # levy threshold). None = indexed with inflation (constant in real terms);
    # 0.0 = frozen nominally, so they shrink in real terms by inflation.
    threshold_indexation: float | None = 0.015
    limits: Limits = Field(default_factory=Limits)
    accounts: dict[str, AccountRules] = Field(default_factory=default_account_rules)
    zus: ZusConfig = Field(default_factory=ZusConfig)
    b2b: B2bConfig = Field(default_factory=B2bConfig)
    longevity: LongevityConfig = Field(default_factory=LongevityConfig)
    crash: CrashConfig = Field(default_factory=CrashConfig)
    ppk: PpkConfig = Field(default_factory=PpkConfig)
    ppe: PpeConfig = Field(default_factory=PpeConfig)
    # OKI (OKI act): statutory 0.85% in 2027; from 2028 19% of the NBP reference
    # rate as of 31 October of the previous year, at least 0.1%. The NBP rate is
    # a constant assumption for the whole horizon — update after the MF notice.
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
    wrapper_vehicles: dict[str, WrapperVehicle] = Field(default_factory=default_wrapper_vehicles)
    wrapper_vehicle_options: dict[str, list[str]] = Field(
        default_factory=default_wrapper_vehicle_options
    )

    def oki_rate_at(self, year: int) -> float:
        """OKI asset tax rate for a calendar year.

        2026: no tax (OKI start in 2027). 2027: 0.85%. From 2028: 19% of the
        NBP reference rate, at least ``oki_rate_floor``.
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
    def _validate_wrapper_vehicle_options(self) -> "TaxConfig":
        for key, options in self.wrapper_vehicle_options.items():
            unknown = [v for v in options if v not in self.wrapper_vehicles]
            if not options or unknown:
                raise ValueError(f"Invalid vehicle options for {key}: {options}")
        return self

    def threshold_factor(self, years: int = 0) -> float:
        """Real multiplier of nominal thresholds ``years`` after the start.

        Thresholds indexed at ``threshold_indexation`` under ``inflation``
        change in real terms by ((1+idx)/(1+infl))^years. None = indexed with
        inflation, i.e. constant in real terms (multiplier 1).
        """
        if self.threshold_indexation is None or years <= 0:
            return 1.0
        return ((1 + self.threshold_indexation) / (1 + self.inflation)) ** years

    def scale_kwargs(self, years: int = 0) -> dict[str, Any]:
        """PIT scale parameters to pass straight to scale_tax().

        ``years`` — years since the simulation start; thresholds and the
        tax-free amount are converted to real values by ``threshold_factor``.
        """
        factor = self.threshold_factor(years)
        return {
            "tax_free_amount": self.tax_free_amount * factor,
            "threshold": self.threshold * factor,
            "rate_lower": self.rate_lower,
            "rate_upper": self.rate_upper,
            "threshold2": None if self.threshold2 is None else self.threshold2 * factor,
            "rate_middle": self.rate_middle,
        }

    def solidarity_levy_threshold_at(self, years: int = 0) -> float:
        """Real solidarity levy threshold after ``years`` years."""
        return self.solidarity_levy_threshold * self.threshold_factor(years)

    def deductible_costs_at(self, years: int = 0) -> float:
        """Realne roczne koszty uzyskania przychodu po ``years`` latach."""
        return self.deductible_costs * self.threshold_factor(years)

    def get_account_rules(self, name: str) -> AccountRules | None:
        """Account rules, supporting multiple instances (e.g. 'deposit:2')."""
        if name in self.accounts:
            return self.accounts[name]
        return self.accounts.get(base_account_key(name))


def default_config(year: int | None = None) -> TaxConfig:
    """Built-in preset for ``year``; None = the default preset for today."""
    if year is None:
        year = default_preset_year()
    cfg = TaxConfig(year=year)
    if year == 2027:
        # Draft UD458 (12/24/32% scale, 130/150k thresholds, 5% levy) was
        # vetoed on 27.11.2026 and never published. The 2027 preset updates
        # only limits and contributions; PIT stays as in 2026.
        # Official MRPiPS limits for 2027 (Monitor Polski, October 2026).
        cfg.limits = Limits(
            ike_annual=30_099.0,
            ikze_annual=12_039.60,
            ikze_annual_self_employed=18_059.40,
            oipe_annual=30_099.0,
            ppe_additional_annual=45_148.50,
        )
        cfg.zus.limit_base_annual = 300_990.0
        # 60% × 10,033 zł (average wage used for the 2027 limits).
        cfg.zus.b2b_base_monthly = 6_019.80
        cfg.b2b = B2bConfig(
            preferential_base_monthly=1_485.0,
            min_health_monthly=445.50,
            # GUS publishes the lump-sum health base only in January of the
            # following year; until then a consistent projection from 10,033 zł
            # (60% / 100% / 180% × 9%).
            lump_health_amounts=(541.78, 902.97, 1_625.35),
            health_amounts_projected=True,
            linear_health_deduction_annual=15_100.0,
            min_wage=4_950.0,
        )
        cfg.ppk.min_wage = 4_950.0
    return cfg


# Dwie bazy: 2026 i 2027. Reszta to scenariusze (delty w TaxConfig.scenarios).
BUILTIN_PRESET_YEARS: dict[str, int] = {
    "Domyślny 2026": 2026,
    "Domyślny 2027": 2027,
}

# Month of the last review of rates, limits and rules against the statutes.
# Update it with the yearly checklist in docs/model.md §21.
LEGAL_REVIEW_LABEL = "grudzień 2026"


def current_year() -> int:
    """Calendar year of today; plans start in it.

    Tests and the e2e server pin it with ``FIRE_CURRENT_YEAR`` so results and
    screenshots do not change on New Year's Day; production ignores the pin.
    """
    pinned = os.environ.get("FIRE_CURRENT_YEAR")
    if pinned and os.environ.get("FIRE_ENV") != "production":
        return int(pinned)
    return date.today().year


def default_preset_year() -> int:
    """Newest built-in preset not later than this year (the oldest if none)."""
    years = sorted(BUILTIN_PRESET_YEARS.values())
    eligible = [year for year in years if year <= current_year()]
    return eligible[-1] if eligible else years[0]


def default_preset_name() -> str:
    year = default_preset_year()
    return next(name for name, value in BUILTIN_PRESET_YEARS.items() if value == year)


def get_builtin_preset(name: str) -> dict[str, Any] | None:
    year = BUILTIN_PRESET_YEARS.get(name)
    if year is None:
        return None
    return default_config(year).model_dump()

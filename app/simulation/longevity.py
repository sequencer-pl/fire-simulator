"""Default plan horizon: the age a given share of people survives to.

A plan that spends the portfolio down at the average life expectancy leaves
about half of people without money. So the horizon comes from survival: by
default the age that a configured share of people of a given age and gender
reaches.

Survival follows a Gompertz model (mortality grows exponentially with age)
with a fixed slope per gender. The level parameter is fitted so that the
expected remaining lifetime matches the GUS table, extended by the assumed
longevity growth. It is an approximation — enough, because it sets an age to
within a year, not amounts.
"""

from __future__ import annotations

import math
from functools import lru_cache
from typing import Literal

Gender = Literal["m", "f"]

# Life expectancy (years) by age and gender — GUS, 2024 table.
LIFE_EXPECTANCY_2024: dict[Gender, dict[int, float]] = {
    "m": {
        16: 59.4,
        17: 58.4,
        18: 57.4,
        19: 56.5,
        20: 55.5,
        21: 54.5,
        22: 53.5,
        23: 52.6,
        24: 51.6,
        25: 50.7,
        26: 49.7,
        27: 48.8,
        28: 47.8,
        29: 46.9,
        30: 45.9,
        31: 45.0,
        32: 44.0,
        33: 43.1,
        34: 42.2,
        35: 41.2,
        36: 40.3,
        37: 39.4,
        38: 38.5,
        39: 37.5,
        40: 36.6,
        41: 35.7,
        42: 34.8,
        43: 33.9,
        44: 33.0,
        45: 32.1,
        46: 31.2,
        47: 30.4,
        48: 29.5,
        49: 28.6,
        50: 27.8,
        51: 26.9,
        52: 26.1,
        53: 25.2,
        54: 24.4,
        55: 23.6,
        56: 22.8,
        57: 22.1,
        58: 21.3,
        59: 20.5,
        60: 19.8,
        61: 19.1,
        62: 18.4,
        63: 17.7,
        64: 17.0,
        65: 16.3,
        66: 15.7,
        67: 15.0,
        68: 14.4,
        69: 13.8,
        70: 13.2,
        71: 12.6,
        72: 12.1,
        73: 11.5,
        74: 10.9,
        75: 10.4,
        76: 9.9,
        77: 9.4,
        78: 8.8,
        79: 8.4,
        80: 7.9,
        81: 7.4,
        82: 7.0,
        83: 6.5,
        84: 6.1,
        85: 5.7,
        86: 5.4,
        87: 5.0,
        88: 4.7,
        89: 4.4,
        90: 4.2,
    },
    "f": {
        16: 66.6,
        17: 65.6,
        18: 64.7,
        19: 63.7,
        20: 62.7,
        21: 61.7,
        22: 60.7,
        23: 59.7,
        24: 58.8,
        25: 57.8,
        26: 56.8,
        27: 55.8,
        28: 54.8,
        29: 53.8,
        30: 52.8,
        31: 51.9,
        32: 50.9,
        33: 49.9,
        34: 48.9,
        35: 48.0,
        36: 47.0,
        37: 46.0,
        38: 45.0,
        39: 44.1,
        40: 43.1,
        41: 42.1,
        42: 41.2,
        43: 40.2,
        44: 39.3,
        45: 38.3,
        46: 37.4,
        47: 36.4,
        48: 35.5,
        49: 34.5,
        50: 33.6,
        51: 32.6,
        52: 31.7,
        53: 30.8,
        54: 29.9,
        55: 29.0,
        56: 28.1,
        57: 27.2,
        58: 26.3,
        59: 25.4,
        60: 24.5,
        61: 23.7,
        62: 22.8,
        63: 22.0,
        64: 21.1,
        65: 20.3,
        66: 19.5,
        67: 18.7,
        68: 17.9,
        69: 17.1,
        70: 16.4,
        71: 15.6,
        72: 14.9,
        73: 14.1,
        74: 13.4,
        75: 12.7,
        76: 12.0,
        77: 11.4,
        78: 10.7,
        79: 10.1,
        80: 9.4,
        81: 8.8,
        82: 8.3,
        83: 7.7,
        84: 7.2,
        85: 6.7,
        86: 6.2,
        87: 5.8,
        88: 5.4,
        89: 5.0,
        90: 4.6,
    },
}

# Gompertz slope (how fast mortality grows with age). With it the model
# reproduces the typical Polish probability of a 65-year-old reaching 90:
# about 15–17% for men and 30–33% for women.
GOMPERTZ_SLOPE: dict[Gender, float] = {"m": 0.09, "f": 0.11}

MIN_AGE = min(LIFE_EXPECTANCY_2024["m"])
MAX_AGE = max(LIFE_EXPECTANCY_2024["m"])
MIN_PLAN_END = 55
MAX_PLAN_END = 120


def _survival(level: float, slope: float, age: int, years: float) -> float:
    """P(reaching age + years | alive at age) in the Gompertz model."""
    return math.exp(-level / slope * math.exp(slope * age) * (math.exp(slope * years) - 1.0))


def _expectancy(level: float, slope: float, age: int) -> float:
    return sum(_survival(level, slope, age, t + 0.5) for t in range(MAX_PLAN_END))


def _fit_level(expectancy: float, slope: float, age: int) -> float:
    lo, hi = 1e-12, 1.0
    for _ in range(80):
        mid = math.sqrt(lo * hi)
        if _expectancy(mid, slope, age) > expectancy:
            lo = mid
        else:
            hi = mid
    return math.sqrt(lo * hi)


def life_expectancy(gender: Gender, age: int, growth_months_per_year: float) -> float:
    """GUS life expectancy extended by longevity growth.

    Cohort approximation: each remaining year of life gets longer by
    ``growth_months_per_year`` months.
    """
    table = LIFE_EXPECTANCY_2024[gender]
    years = table[min(MAX_AGE, max(MIN_AGE, age))]
    return years * (1.0 + max(0.0, growth_months_per_year) / 12.0)


@lru_cache(maxsize=256)
def plan_end_age(gender: Gender, age: int, growth_months_per_year: float, survival: float) -> int:
    """Age reached by a ``survival`` share of people aged ``age`` (rounded)."""
    slope = GOMPERTZ_SLOPE[gender]
    ref_age = min(MAX_AGE, max(MIN_AGE, age))
    level = _fit_level(life_expectancy(gender, age, growth_months_per_year), slope, ref_age)
    # S(t) = survival  =>  t = ln(1 + slope * (-ln s) / (level * e^(slope*age))) / slope
    hazard0 = level * math.exp(slope * ref_age)
    years = math.log(1.0 + slope * -math.log(survival) / hazard0) / slope
    return min(MAX_PLAN_END, max(MIN_PLAN_END, age + 1, round(age + years)))


def plan_end_table(growth_months_per_year: float, survival: float) -> dict[Gender, dict[int, int]]:
    """Default horizon for every gender and age in the table (for the front end)."""
    return {
        gender: {
            age: plan_end_age(gender, age, growth_months_per_year, survival)
            for age in LIFE_EXPECTANCY_2024[gender]
        }
        for gender in ("m", "f")
    }

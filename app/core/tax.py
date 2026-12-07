"""Income taxes — PIT scale and flat-rate taxes (Poland 2026/2027 draft UD458)."""

from functools import lru_cache


@lru_cache(maxsize=4096)
def _scale_tax_cached(
    income: float,
    tax_free_amount: float,
    threshold: float,
    rate_lower: float,
    rate_upper: float,
    threshold2: float | None = None,
    rate_middle: float | None = None,
) -> float:
    if income <= 0:
        return 0.0
    tax_reducing_amount = tax_free_amount * rate_lower
    if income <= tax_free_amount:
        return 0.0
    if income <= threshold:
        return max(0.0, income * rate_lower - tax_reducing_amount)
    # Three brackets (manual variant; draft UD458 vetoed on 27.11.2026):
    # rate_middle between threshold and threshold2, rate_upper above.
    if threshold2 is not None and rate_middle is not None and threshold2 > threshold:
        if income <= threshold2:
            base = threshold * rate_lower - tax_reducing_amount
            return base + (income - threshold) * rate_middle
        base = threshold * rate_lower - tax_reducing_amount
        base += (threshold2 - threshold) * rate_middle
        return base + (income - threshold2) * rate_upper
    base = threshold * rate_lower - tax_reducing_amount
    return base + (income - threshold) * rate_upper


def solidarity_levy(
    income: float,
    *,
    threshold: float = 1_000_000,
    rate: float = 0.04,
) -> float:
    """Solidarity levy on income above the threshold."""
    if income <= threshold:
        return 0.0
    return (income - threshold) * rate


def rental_lump_tax(
    annual_rent: float, threshold: float, rate_lower: float, rate_upper: float
) -> float:
    """Private rental lump-sum tax: ``rate_lower`` up to ``threshold``, ``rate_upper`` above."""
    if annual_rent <= 0:
        return 0.0
    return min(annual_rent, threshold) * rate_lower + max(0.0, annual_rent - threshold) * rate_upper


def scale_tax(
    income: float,
    *,
    tax_free_amount: float = 30_000,
    threshold: float = 120_000,
    rate_lower: float = 0.12,
    rate_upper: float = 0.32,
    threshold2: float | None = None,
    rate_middle: float | None = None,
) -> float:
    """PIT tax on scale (Art. 27 of the PIT Act).

    2026 scale: tax-free allowance 30,000 PLN, 12% up to 120,000 PLN, 32% above.
    2027 draft (UD458): 12% up to 130,000 PLN, 24% up to 150,000 PLN, 32% above.
    The tax-reducing amount is derived from the tax-free allowance (tax_free_amount * rate_lower).

    Args:
        income: annual income taxed on scale.
        tax_free_amount: annual tax-free allowance (0 tax up to this amount).
        threshold: first tax threshold above which the middle/higher rate applies.
        rate_lower: rate in bracket I.
        rate_upper: rate in the top bracket.
        threshold2: second threshold for the 3-bracket scale (None = 2-bracket scale).
        rate_middle: rate between threshold and threshold2 (None = 2-bracket scale).

    Returns:
        Tax due (>= 0).
    """
    return _scale_tax_cached(
        round(income, 2),
        tax_free_amount,
        threshold,
        rate_lower,
        rate_upper,
        threshold2,
        rate_middle,
    )

"""Polish number formatting for user-facing messages.

Matches the front's ``toLocaleString("pl-PL")``: decimal comma, and digit
groups separated by a non-breaking space only from five integer digits up
(``4774``, ``30 099``).
"""

NBSP = " "


def fmt_number(value: float, decimals: int = 0) -> str:
    rounded = round(value, decimals)
    if rounded == 0:
        rounded = 0.0
    integer, _, fraction = f"{abs(rounded):,.{decimals}f}".partition(".")
    digits = integer.replace(",", "")
    integer = integer.replace(",", NBSP) if len(digits) >= 5 else digits
    text = integer + ("," + fraction if fraction else "")
    return "-" + text if rounded < 0 else text


def fmt_money(value: float) -> str:
    """Whole złoty: ``3000 zł``, ``30 099 zł``."""
    return f"{fmt_number(value)} zł"


def fmt_pct(rate: float, decimals: int = 1) -> str:
    """Percent from a fraction, without trailing zeros: ``2,5%``, ``4%``."""
    text = fmt_number(rate * 100.0, decimals)
    if "," in text:
        text = text.rstrip("0").rstrip(",")
    return f"{text}%"

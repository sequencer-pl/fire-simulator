from typing import Any

MONTHS_PER_YEAR = 12


def resolve_base(cfg: dict[str, Any], global_monthly_gross: float) -> float:
    base = cfg.get("monthly_base", 0.0)
    # ``base_override_enabled`` allows a deliberate base of 0 (e.g. the B2B
    # startup relief). Without the flag 0 means "use gross salary".
    if cfg.get("base_override_enabled") or base > 0:
        return float(base)
    return global_monthly_gross

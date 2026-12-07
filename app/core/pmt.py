def pmt(rate: float, nper: int, pv: float, fv: float = 0.0, when: int = 0) -> float:
    """Annuity payment (annual withdrawal) — a faithful copy of Excel PMT.

    PMT(rate, nper, pv, [fv], [type])

    Args:
        rate: interest rate per period (e.g. 0.02 = 2%)
        nper: number of periods
        pv: present value (balance, negative as in Excel)
        fv: future value (buffer, default 0)
        when: 0 = end of period, 1 = beginning

    Returns:
        Payment amount (annual withdrawal)
    """
    if nper <= 0:
        return 0.0

    if rate <= -1:
        raise ValueError(f"Stopa musi być większa od -100% (otrzymano {rate * 100:.0f}%).")

    if rate == 0:
        return -(pv + fv) / nper

    if when:
        pay_rate = 1 + rate
    else:
        pay_rate = 1.0

    temp = pow(1 + rate, nper)
    result = (-pv * temp * rate - fv * rate) / (pay_rate * (temp - 1))
    return result

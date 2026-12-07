import pytest
from conftest import acc, accumulation_stage, realization_stage

from app.simulation.config import TaxConfig
from app.simulation.engine import simulate
from app.simulation.planner import _account_phases
from app.simulation.schemas import SimulationInput

CFG_NOINFL = TaxConfig(inflation=0.0, threshold_indexation=None)

# --- Składki i dopłaty państwa ---


def test_ppk_contributions_from_pct_of_base():
    # podstawa 8000 zł/mies. -> (2% + 1,5%) * 96 000 = 3 360 zł/rok
    stages = [
        accumulation_stage(
            {
                "ppk": acc(
                    base_override_enabled=True,
                    monthly_base=8000,
                    employee_pct=0.02,
                    employer_pct=0.015,
                    state_topups=True,
                    roi=0.0,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=CFG_NOINFL))
    # 3 360 + dopłata roczna 240 + powitalna 250 = 3 850
    assert result.years[1].balances["ppk"] == pytest.approx(3850.0)


def test_ppk_state_welcoming_one_time():
    stages = [
        accumulation_stage(
            {
                "ppk": acc(
                    base_override_enabled=True,
                    monthly_base=8000,
                    employee_pct=0.02,
                    employer_pct=0.015,
                    state_topups=True,
                    roi=0.0,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=42, config=CFG_NOINFL))
    # rok 2: 3 850 + 3 360 + 240 (bez powitalnej) = 7 450
    assert result.years[1].balances["ppk"] == pytest.approx(3850.0)
    assert result.years[2].balances["ppk"] == pytest.approx(7450.0)


def test_ppk_state_topups_optional():
    stages = [
        accumulation_stage(
            {
                "ppk": acc(
                    base_override_enabled=True,
                    monthly_base=8000,
                    employee_pct=0.02,
                    employer_pct=0.015,
                    state_topups=False,
                    roi=0.0,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=CFG_NOINFL))
    assert result.years[1].balances["ppk"] == pytest.approx(8000 * 12 * 0.035)


def test_ppk_growth_and_contribution():
    stages = [
        accumulation_stage(
            {
                "ppk": acc(
                    base_override_enabled=True,
                    starting_balance=10000,
                    monthly_base=8000,
                    employee_pct=0.02,
                    employer_pct=0.015,
                    state_topups=True,
                    roi=0.06,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=41, config=CFG_NOINFL))
    # Saldo startowe oznacza, że powitalna została już wypłacona wcześniej.
    assert result.years[1].balances["ppk"] == pytest.approx(10000 * 1.06 + 3360 + 240)


# --- Wypłaty ---


def test_ppk_withdrawal_after_60_tax_free():
    stages = [
        accumulation_stage(
            {
                "ppk": acc(
                    base_override_enabled=True,
                    starting_balance=200000,
                    monthly_base=8000,
                    employee_pct=0.02,
                    employer_pct=0.015,
                    state_topups=True,
                    roi=0.02,
                )
            },
            start=40,
            end=65,
        ),
        realization_stage("PPK", {"ppk": acc(roi=0.02, buffer=0)}, 65, 70),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=69, config=CFG_NOINFL))
    assert result.total_tax == 0.0
    assert result.total_withdrawn > 0


def test_ppk_early_withdrawal_forfeits_employer_state():
    """Zwrot przed 60: dopłaty państwa przepadają, 30% środków pracodawcy idzie do ZUS."""
    base = 8000
    accumulation = accumulation_stage(
        {
            "ppk": acc(
                base_override_enabled=True,
                monthly_base=base,
                employee_pct=0.02,
                employer_pct=0.015,
                state_topups=True,
                roi=0.06,
            )
        },
        start=40,
        end=55,
    )
    emp_basis = base * 12 * 0.02 * 15  # 28 800
    employer_basis = base * 12 * 0.015 * 15  # 21 600
    total_basis = (base * 12 * 0.035 + 250 + 240) + (base * 12 * 0.035 + 240) * 14
    kept_basis = emp_basis + employer_basis * 0.7

    stages = [
        accumulation,
        realization_stage("PPK przed 60", {"ppk": acc(roi=0.02, buffer=0)}, 55, 56),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=55, config=CFG_NOINFL))
    y = result.years[-1]
    remaining = y.balances["ppk"]
    expected_tax = (remaining - kept_basis) * 0.19
    assert y.tax_paid == pytest.approx(expected_tax, abs=1.0)
    # Pozostało więcej niż same wpłaty własne (70% środków pracodawcy zostaje).
    assert remaining > emp_basis * 1.0
    assert result.total_withdrawn < remaining * total_basis / kept_basis


def test_ppk_in_accounts_list():
    stages = [accumulation_stage({"ppk": acc(base_override_enabled=True, monthly_base=8000)})]
    result = simulate(SimulationInput(stages=stages, max_age=40, config=CFG_NOINFL))
    assert "ppk" in result.accounts


# --- Ostrzeżenia ---


def test_ppk_warning_sum_over_8pct():
    stages = [
        accumulation_stage(
            {
                "ppk": acc(
                    base_override_enabled=True,
                    monthly_base=8000,
                    employee_pct=0.06,
                    employer_pct=0.04,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=40, config=CFG_NOINFL))
    assert any("przekracza ustawowy limit 8%" in w for w in result.warnings)


def test_ppk_early_withdrawal_forfeit_no_warning():
    stages = [
        accumulation_stage(
            {"ppk": acc(base_override_enabled=True, starting_balance=50000, monthly_base=8000)},
            start=40,
            end=55,
        ),
        realization_stage("PPK przed 60", {"ppk": acc(roi=0.02, buffer=0)}, 55, 60),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=59, config=CFG_NOINFL))
    # Przepadek jest zamodelowany — brak ostrzeżenia "tylko wpłaty własne"
    assert not any("tylko wpłaty własne" in w for w in result.warnings)
    assert result.total_withdrawn > 0


def test_ppk_early_warning_is_single_and_complete():
    stages = [
        accumulation_stage(
            {"ppk": acc(base_override_enabled=True, starting_balance=50000, monthly_base=8000)},
            start=40,
            end=47,
        ),
        realization_stage("PPK przed 60", {"ppk": acc(roi=0.02, buffer=0)}, 47, 60),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=59, config=CFG_NOINFL))
    warnings = [w for w in result.warnings if w.startswith("PPK:")]
    assert len(warnings) == 1
    assert "pierwsza wypłata w wieku 47 lat" in warnings[0]
    assert "przepadają" in warnings[0]
    assert "po 60 r.ż. 0%" in warnings[0]


def test_ppk_starting_balance_treated_as_employee_money():
    # starting_balance bez składek — nie powinien ulec przepadkowi
    stages = [
        accumulation_stage({"ppk": acc(starting_balance=10000)}, start=40, end=55),
        realization_stage("PPK przed 60", {"ppk": acc(roi=0.0, buffer=0)}, 55, 60),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=59, config=CFG_NOINFL))
    # Saldo startowe = pieniądze pracownika → nie przepadają
    # Wypłacono co najmniej saldo startowe (brak przepadku)
    assert result.total_withdrawn >= 10000


def test_ppk_accumulation_details_include_state_topups():
    data = SimulationInput(
        stages=[
            accumulation_stage(
                {
                    "ppk": acc(
                        starting_balance=6000,
                        base_override_enabled=True,
                        monthly_base=8000,
                        roi=0.0,
                    )
                },
                start=40,
                end=47,
            ),
            realization_stage("PPK przed 60", {"ppk": acc(roi=0.0, buffer=0)}, 47, 60),
        ],
        max_age=59,
        config=CFG_NOINFL,
    )
    result = simulate(data)
    phase = next(p for p in _account_phases(data, result) if p.account == "ppk")
    # (2% + 1,5%) * 96 000 + 240 zł dopłaty rocznej; powitalnej nie ma,
    # bo konto ma już saldo startowe.
    assert phase.accumulation_annual_contribution == pytest.approx(3600.0)
    # 7 lat wpłat + 7 × 240 zł dopłaty rocznej
    assert phase.accumulation_total_contributions == pytest.approx(25_200.0)
    assert phase.accumulation_end_balance == pytest.approx(31_200.0)
    assert phase.accumulation_growth == pytest.approx(0.0)


def test_ppk_state_topup_requires_minimum_basic_contributions():
    # 2 000 zł/mies. × 3,5% = 840 zł/rok < 1 009,26 zł progu ustawowego.
    stages = [
        accumulation_stage(
            {
                "ppk": acc(
                    base_override_enabled=True,
                    monthly_base=2_000,
                    employee_pct=0.02,
                    employer_pct=0.015,
                    state_topups=True,
                    roi=0.0,
                )
            }
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=42, config=CFG_NOINFL))
    # rok 2: 2 × wpłaty podstawowe + powitalna 250 zł, bez dopłaty rocznej
    # (próg 3,5% × 6 × płaca min.).
    assert result.years[2].balances["ppk"] == pytest.approx(2_000 * 12 * 0.035 * 2 + 250)


def test_ppk_early_withdrawal_moves_employer_share_to_zus():
    def run(with_ppk_payout: bool) -> float:
        accounts = {
            "ppk": acc(base_override_enabled=True, monthly_base=8000, roi=0.0),
            "zus": acc(base_override_enabled=True, monthly_base=8000),
        }
        real = {"ppk": acc(roi=0.0, buffer=0)} if with_ppk_payout else {"cash": acc()}
        stages = [
            accumulation_stage(accounts, start=40, end=55),
            realization_stage("Przed 60", real, 55, 56),
        ]
        result = simulate(SimulationInput(stages=stages, max_age=55, config=CFG_NOINFL))
        return result.years[-1].balances["zus"]

    employer_total = 8000 * 12 * 0.015 * 15
    assert run(True) - run(False) == pytest.approx(employer_total * 0.3, rel=1e-6)

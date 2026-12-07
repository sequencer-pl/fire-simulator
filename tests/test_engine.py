import pytest
from conftest import acc, accumulation_stage, realization_stage

from app.simulation.config import TaxConfig
from app.simulation.engine import simulate
from app.simulation.schemas import SimulationInput, StageInput

CFG_NOINFL = TaxConfig(inflation=0.0, health_rate=0.0, threshold_indexation=None)


def test_stage_order_irrelevant_for_sequential():
    # Kolejność etapów w liście nie ma wpływu na wyniki dla etapów sekwencyjnych
    # (silnik przetwarza wieki chronologicznie)
    stage_a = accumulation_stage(
        {"broker": acc(starting_balance=100000, roi=0.02, annual_contribution=24000)},
        end=45,
    )
    stage_b = realization_stage("Broker", {"broker": acc(roi=0.02, buffer=100000)}, 45, 50)

    def months(stages):
        r = simulate(SimulationInput(stages=stages, max_age=49, config=CFG_NOINFL))
        return [(y.monthly_withdrawal, y.total_wealth) for y in r.years]

    assert months([stage_a, stage_b]) == months([stage_b, stage_a])


# --- Akumulacja ---


def test_passive_growth_uses_last_started_stage_roi():
    stages = [
        accumulation_stage({"broker": acc(starting_balance=1000, roi=0.02)}, start=40, end=50),
        accumulation_stage({"broker": acc(roi=0.10)}, start=60, end=70),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=60, config=CFG_NOINFL))
    year_60 = next(y for y in result.years if y.age == 60)
    assert year_60.balances["broker"] == pytest.approx(1000 * 1.02**20, abs=0.01)


def test_accumulation_growth_only():
    stages = [
        accumulation_stage(
            {"broker": acc(starting_balance=100000, roi=0.02)},
            start=40,
            end=45,
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=44, config=CFG_NOINFL))
    assert result.years[0].balances["broker"] == pytest.approx(100000)
    assert result.years[1].balances["broker"] == pytest.approx(102000)
    assert result.years[4].balances["broker"] == pytest.approx(108243.22, rel=1e-4)


def test_accumulation_with_contribution():
    stages = [
        accumulation_stage(
            {"broker": acc(starting_balance=100000, roi=0.02, annual_contribution=24000)},
            start=40,
            end=45,
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=44, config=CFG_NOINFL))
    assert result.years[1].balances["broker"] == pytest.approx(126000)
    assert result.years[2].balances["broker"] == pytest.approx(152520)


# --- Realizacja ---


def test_realization_pmt_with_buffer():
    stages = [
        accumulation_stage({"broker": acc(starting_balance=1000000, roi=0.02)}, start=40, end=45),
        realization_stage("Broker", {"broker": acc(roi=0.02, buffer=100000)}, 45, 60),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=59, config=CFG_NOINFL))
    # Saldo rośnie do ~1.08M, potem wypłaty PMT
    y = result.years[5]
    assert y.annual_withdrawal > 0
    assert y.stage_name == "Broker"


def test_passive_growth_for_unhandled_accounts():
    stages = [
        accumulation_stage(
            {
                "broker": acc(starting_balance=100000, roi=0.02),
                "ike": acc(starting_balance=100000, roi=0.02),
            },
            end=45,
        ),
        realization_stage("Broker", {"broker": acc(roi=0.02, buffer=100000)}, 45, 50),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=49, config=CFG_NOINFL))
    # IKE rośnie pasywnie 2% rocznie mimo braku w etapie realizacji
    ike_balances = [y.balances["ike"] for y in result.years[5:]]
    for i in range(1, len(ike_balances)):
        assert ike_balances[i] > ike_balances[i - 1]


# --- Nakładające się etapy ---


def test_realization_cannot_overlap_accumulation():
    stages = [
        accumulation_stage({"broker": acc(starting_balance=100000, roi=0.02)}, start=40, end=50),
        realization_stage("Broker", {"broker": acc(roi=0.02, buffer=0)}, 45, 60),
    ]
    with pytest.raises(ValueError, match="przed końcem etapu akumulacji"):
        simulate(SimulationInput(stages=stages, max_age=59, config=CFG_NOINFL))


def test_realization_after_accumulation_ok():
    stages = [
        accumulation_stage({"broker": acc(starting_balance=100000, roi=0.02)}, start=40, end=50),
        realization_stage("Broker", {"broker": acc(roi=0.02, buffer=0)}, 50, 60),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=59, config=CFG_NOINFL))
    assert result.years[0].age == 40
    assert result.years[-1].age == 59


def test_realization_only_without_accumulation_ok():
    stages = [
        realization_stage(
            "Broker",
            {"broker": acc(starting_balance=100000, roi=0.02, buffer=0)},
            45,
            60,
        )
    ]
    result = simulate(SimulationInput(stages=stages, max_age=59, config=CFG_NOINFL))
    assert result.years[0].annual_withdrawal > 0


def test_overlapping_stages_merge_withdrawal():
    stages = [
        accumulation_stage({"ike": acc(starting_balance=300000, roi=0.02)}, start=40, end=45),
        realization_stage(
            "IKE+ZUS",
            {"ike": acc(roi=0.02, buffer=0), "zus": acc(monthly_pension=4000)},
            45,
            50,
        ),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=49, config=CFG_NOINFL))
    y = result.years[5]
    # ZUS 4000*12 = 48000 + PMT z IKE
    assert y.annual_withdrawal > 48000
    assert y.monthly_withdrawal == pytest.approx(y.annual_withdrawal / 12)
    assert result.has_pension


def test_deduplication_same_account():
    stages = [
        realization_stage(
            "ZUS+IKE",
            {
                "zus": acc(monthly_pension=4000),
                "ike": acc(starting_balance=300000, roi=0.02, buffer=0),
            },
            45,
            55,
        ),
        realization_stage(
            "ZUS+IKZE",
            {
                "zus": acc(monthly_pension=5000),
                "ikze": acc(starting_balance=200000, roi=0.02, buffer=0),
            },
            50,
            60,
        ),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=59, config=CFG_NOINFL))
    # Na wieku 50-54 ZUS przetwarzany raz (pierwszy etap wygrywa): 4000*12 = 48000
    overlapping = [y for y in result.years if y.age >= 50 and y.age < 55]
    for y in overlapping:
        # ZUS nie może być policzony podwójnie (48000, nie 108000)
        assert y.annual_withdrawal < 108000


# --- ZUS ---


def test_zus_has_pension_flag():
    stages = [realization_stage("ZUS", {"zus": acc(monthly_pension=4000)}, 67, 100)]
    result = simulate(SimulationInput(stages=stages, max_age=100, config=CFG_NOINFL))
    assert result.has_pension
    assert "zus" not in result.accounts


def test_no_pension_flag_without_zus():
    stages = [
        accumulation_stage({"broker": acc(starting_balance=100000, roi=0.02)}, end=45),
        realization_stage("Broker", {"broker": acc(roi=0.02, buffer=0)}, 45, 50),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=49, config=CFG_NOINFL))
    assert not result.has_pension


def test_zus_sequential_stages():
    stages = [
        realization_stage("ZUS", {"zus": acc(monthly_pension=3000)}, 45, 50),
        realization_stage("ZUS", {"zus": acc(monthly_pension=3500)}, 50, 52),
        realization_stage("ZUS", {"zus": acc(monthly_pension=4000)}, 52, 100),
    ]
    result = simulate(SimulationInput(stages=stages, max_age=100, config=CFG_NOINFL))
    # Rosnąca emerytura: 3000 -> 3500 -> 4000 PLN/mies. (netto po skali PIT)
    assert result.years[0].monthly_withdrawal == pytest.approx(2940.0)
    assert result.years[5].monthly_withdrawal == pytest.approx(3380.0)
    assert result.years[7].monthly_withdrawal == pytest.approx(3820.0)
    assert result.years[-1].annual_withdrawal == pytest.approx(45840.0)


# --- Constant-target realization mode (wizard FIRE bridge) -------------------


def test_withdrawal_target_field_accepted():
    s = StageInput(
        stage_type="withdrawal",
        start_age=55,
        end_age=95,
        withdrawal_target_gross_monthly=1500,
    )
    assert s.withdrawal_target_gross_monthly == 1500


def test_no_target_keeps_pmt_annuitization():
    stages = [
        realization_stage(
            "Realizacja",
            {"broker": acc(starting_balance=500000, roi=0.05, buffer=0)},
            55,
            95,
        )
    ]
    nets = [
        y.monthly_withdrawal
        for y in simulate(SimulationInput(stages=stages, max_age=94, config=CFG_NOINFL)).years
    ]
    # PMT annuity: gross payments stay put, net declines as more of the draw
    # is taxable gain — late years pay steadily less than early ones.
    assert nets[0] > nets[-1]
    assert nets[-1] > 0


def test_constant_target_pays_flat_instead_of_declining():
    stage = realization_stage(
        "Brydż",
        {"broker": acc(starting_balance=500000, roi=0.05, buffer=0)},
        55,
        95,
    )
    stage.withdrawal_target_gross_monthly = 2000
    nets = [
        y.monthly_withdrawal
        for y in simulate(SimulationInput(stages=[stage], max_age=94, config=CFG_NOINFL)).years
    ]
    # Flat-ish take-home around the target instead of a PMT annuity tail.
    assert min(nets) > 2000 * 0.6
    assert max(nets) - min(nets) < 600


def test_constant_target_zus_offset_keeps_total_stable():
    bridge = realization_stage(
        "Brydż",
        {"broker": acc(starting_balance=1000000, roi=0.05, buffer=0)},
        55,
        95,
    )
    bridge.withdrawal_target_gross_monthly = 5000
    zus = realization_stage(
        "Emerytura", {"zus": acc(monthly_pension=2000)}, 65, 95
    )
    by = {
        y.age: y.monthly_withdrawal
        for y in simulate(
            SimulationInput(stages=[bridge, zus], max_age=94, config=CFG_NOINFL)
        ).years
    }
    # The pension replaces part of the portfolio draw — total income stays near
    # the target instead of jumping by the full pension.
    assert by[60] > 0
    assert by[60] - by[90] < 1000
    assert by[80] > 4000

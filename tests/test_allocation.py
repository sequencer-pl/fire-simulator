"""Contribution pool allocation and suggestions."""

import pytest
from pydantic import ValidationError

import app.simulation.planner as P
from app.simulation.config import default_config
from app.simulation.planner import (
    WizardAnswers,
    suggest_allocation_plan,
    suggest_allocations,
    suggest_priority,
)
from app.simulation.planner.allocation import _resolve_allocation, _roi
from tests.planner_support import answers


def test_tiny_cap_overflow_is_absorbed_into_uncapped_account():
    a = answers(
        savings=4600,
        allocations={"ike": 51.2, "ikze": 20.5, "broker": 28.3},
        use_ike=True,
        use_ikze=True,
        use_broker=True,
    )
    alloc = _resolve_allocation(a, default_config(), 55_200)
    assert alloc.get("cash", 0) == 0
    assert alloc["ike"] == pytest.approx(28_260, abs=0.01)
    assert alloc["ikze"] == pytest.approx(11_304, abs=0.01)
    assert alloc["broker"] == pytest.approx(15_636, abs=0.01)


def test_large_cap_overflow_still_goes_to_cash():
    a = answers(
        savings=5000,
        allocations={"ike": 51.2, "ikze": 20.5, "broker": 28.3},
        use_ike=True,
        use_ikze=True,
        use_broker=True,
    )
    alloc = _resolve_allocation(a, default_config(), 60_000)
    assert alloc.get("cash", 0) > 0


def test_auto_cap_overflow_goes_to_uncapped_accounts():
    a = answers(
        savings=41_000,
        allocations={"ike": 29.4, "ikze": 11.8, "oipe": 29.4, "oki_inw": 29.4},
        use_ike=True,
        use_ikze=True,
        use_oipe=True,
        use_oki_inw=True,
        use_broker=True,
        risk_profile="balanced",
        strategy="balanced",
    ).model_copy(update={"allocations_auto": True})
    alloc = _resolve_allocation(a, default_config(), 492_000)
    assert alloc.get("cash", 0) == 0
    assert alloc["oki_inw"] == pytest.approx(100_000, abs=0.01)
    assert alloc["broker"] > 0
    assert sum(alloc.values()) == pytest.approx(492_000, abs=0.05)


def test_allocation_split():
    alloc = _resolve_allocation(answers(allocations={"broker": 100}), default_config(), 12_000)
    assert alloc.get("broker") == 12_000
    assert alloc.get("cash", 0) < 1e-6


def test_allocation_no_assignments_is_cash():
    a = answers(allocations={})
    alloc = _resolve_allocation(a, default_config(), 12_000)
    assert abs(alloc.get("cash", 0) - 12_000) < 0.01
    assert "broker" not in alloc


def test_allocation_split_multiple_accounts():
    a = answers(allocations={"broker": 50, "crypto": 50})
    alloc = _resolve_allocation(a, default_config(), 12_000)
    assert abs(alloc.get("broker", 0) - 6_000) < 1
    assert abs(alloc.get("crypto", 0) - 6_000) < 1
    assert abs(alloc.get("cash", 0)) < 1


def test_allocation_ikze_cap_clamp():
    a = answers(
        allocations={"ikze": 100},
        use_ikze=True,
        savings=1000,
    )
    alloc = _resolve_allocation(a, default_config(), 12_000)
    limits = default_config().limits
    assert abs(alloc.get("ikze", 0) - limits.ikze_annual) < 0.01
    assert alloc.get("cash", 0) > 0


def test_allocation_ikze_b2b_cap_clamp():
    limits = default_config().limits
    etat = _resolve_allocation(
        answers(allocations={"ikze": 100}, use_ikze=True, savings=2000),
        default_config(),
        24_000,
    )
    b2b = _resolve_allocation(
        answers(
            allocations={"ikze": 100},
            use_ikze=True,
            employment="b2b",
            savings=2000,
        ),
        default_config(),
        24_000,
    )
    assert abs(etat.get("ikze", 0) - limits.ikze_annual) < 0.01
    assert abs(b2b.get("ikze", 0) - limits.ikze_annual_self_employed) < 0.01
    assert etat.get("ikze", 0) < b2b.get("ikze", 0)


def test_allocation_over_100_rejected():
    with pytest.raises(ValidationError):
        answers(allocations={"broker": 60, "crypto": 50})


def test_allocation_unknown_account_rejected():
    with pytest.raises(ValidationError):
        answers(allocations={"cash": 100})


def test_suggest_capital_holder_opens_shelter():
    # BASE capital: broker 100k. Mała pula otwiera najpierw ulgi, nie broker.
    out = suggest_allocations(answers(allocations={}), default_config(), 12_000)
    assert out == {"ikze": 94.2, "ike": 5.8}


def test_capital_payroll_instruments_seeded():
    a = answers(
        use_ppk=True,
        use_ppe=True,
        capital={"ppk": 50_000, "ppe": 20_000, "zus": 100_000},
        allocations={},
    )
    accum = P.build_stages(a).stages[0].accounts
    assert accum["ppk"].starting_balance == 50_000
    assert accum["ppe"].starting_balance == 20_000
    assert accum["zus"].starting_balance == 100_000


def test_suggest_minimal_single_account_for_small_pool():
    # 2 000 zł/rok → jedno konto, nie 15 kont.
    a = answers(allocations={}, capital={}, gross_monthly=0)
    s = suggest_allocations(a, default_config(), 2_000)
    assert s == {"ike": 100.0}


def test_suggest_rynkowy_uses_market_wrappers():
    # 40k/rok, profil Rynkowy: 100% rynku, zero safe i krypto; bez dochodu
    # ulga IKZE nie przebija ryczałtu na wyjściu.
    a = answers(allocations={}, capital={}, gross_monthly=0)
    alloc, vehicles = suggest_allocation_plan(a, default_config(), 40_000)
    assert vehicles == {"ike": "broker", "oipe": "fund"}
    assert alloc["ike"] == pytest.approx(70.65, abs=0.05)
    assert alloc["oipe"] == pytest.approx(29.35, abs=0.05)
    assert "ikze" not in alloc
    assert "crypto" not in alloc
    assert sum(alloc.values()) == pytest.approx(100.0, abs=0.02)


def test_suggest_equal_capacity_fills_wrappers_then_taxable():
    a = answers(
        allocations={},
        use_ikze=True,
        use_ike=True,
        use_oipe=True,
        use_broker=True,
        gross_monthly=0,
    )
    small, small_vehicles = suggest_allocation_plan(a, default_config(), 40_000)
    assert small_vehicles == {"ike": "broker", "oipe": "fund"}
    assert set(small) >= {"ike", "oipe"}
    large, large_vehicles = suggest_allocation_plan(a, default_config(), 200_000)
    assert large_vehicles == {"ike": "broker", "oipe": "fund", "ikze": "broker"}
    assert large["ikze"] == pytest.approx(11_304 / 200_000 * 100, abs=0.02)
    assert large["ike"] == pytest.approx(28_260 / 200_000 * 100, abs=0.02)
    assert large["oipe"] == pytest.approx(28_260 / 200_000 * 100, abs=0.02)
    assert large["broker"] > 0
    assert large["oki_inw"] > 0
    assert sum(large.values()) == pytest.approx(100.0, abs=0.02)


def test_suggest_respects_existing_oki_balance():
    # Limit OKI to 100 tys. — jeśli już jest wykorzystany, nowe wpłaty idą
    # do brokera, a nie do OKI.
    full = answers(
        risk_profile="balanced",
        allocations={},
        capital={"oki_inw": 100_000},
    )
    alloc_full, _ = suggest_allocation_plan(full, default_config(), 200_000)
    assert "oki_inw" not in alloc_full
    # Rynkowy nie ma już twardego limitu brokera: nadwyżka po ulgach idzie
    # do brokera, a nie do gotówki.
    assert alloc_full["broker"] > 50.0
    assert alloc_full.get("cash", 0.0) == 0.0
    assert sum(alloc_full.values()) == pytest.approx(100.0, abs=0.02)

    empty = answers(risk_profile="balanced", allocations={}, capital={})
    alloc_empty, _ = suggest_allocation_plan(empty, default_config(), 200_000)
    assert alloc_empty["oki_inw"] > 0
    assert alloc_empty["broker"] > 0
    assert alloc_empty.get("cash", 0.0) == 0.0


def test_suggest_respects_existing_oki_savings_balance():
    a = answers(
        risk_profile="cautious",
        allocations={},
        capital={"oki_osk": 25_000},
        use_ike=True,
        use_ikze=True,
    )
    alloc, _vehicles = suggest_allocation_plan(a, default_config(), 60_000)
    assert "oki_osk" not in alloc
    assert alloc["bonds"] > 0


def test_suggest_sole_active_account_opens_shelters_then_mix():
    s, vehicles = suggest_allocation_plan(
        answers(
            risk_profile="dynamic",
            allocations={},
            capital={},
            use_crypto=True,
        ),
        default_config(),
        120_000,
    )
    assert vehicles["oipe"] == "fund"
    assert vehicles["ike"] in ("broker", "fund")
    assert s["crypto"] == pytest.approx(30.0, abs=0.05)
    assert sum(s.values()) == pytest.approx(100.0, abs=0.02)


def test_suggest_spokojny_fills_safe_wrappers():
    a = answers(
        risk_profile="cautious",
        allocations={},
        use_ikze=True,
        use_ike=True,
        use_oipe=True,
        use_broker=True,
        use_deposit=True,
    )
    s, vehicles = suggest_allocation_plan(a, default_config(), 60_000)
    assert vehicles["ike"] == "savings"
    assert vehicles["ikze"] == "savings"
    assert "oipe" not in vehicles
    assert s["ike"] == pytest.approx(47.1, abs=0.1)
    assert s["ikze"] == pytest.approx(18.84, abs=0.1)
    assert s["bonds"] == pytest.approx(17.03, abs=0.1)
    assert s["deposit"] == pytest.approx(10.22, abs=0.1)
    assert s["oki_osk"] == pytest.approx(6.81, abs=0.1)
    assert "crypto" not in s
    assert "broker" not in s
    assert sum(s.values()) == pytest.approx(100.0, abs=0.02)


def test_suggest_dynamiczny_uses_market_wrappers():
    s, vehicles = suggest_allocation_plan(
        answers(
            risk_profile="dynamic",
            use_crypto=True,
            use_broker=True,
            use_bonds=True,
            use_deposit=True,
        ),
        default_config(),
        90_000,
    )
    assert vehicles["ike"] == "broker"
    assert vehicles["ikze"] == "broker"
    assert vehicles["oipe"] == "fund"
    assert s["crypto"] == pytest.approx(30.0, abs=0.05)
    assert s.get("bonds", 0) == 0
    assert sum(s.values()) == pytest.approx(100.0, abs=0.02)


def test_suggest_low_tax_rate_prefers_ike():
    # 0 PIT → ulga IKZE nic nie daje, więc IKE pierwsze.
    s = suggest_allocations(
        answers(allocations={}, capital={}, gross_monthly=0),
        default_config(),
        12_000,
    )
    assert s == {"ike": 100.0}


def test_suggest_tax_rate_above_break_even_prefers_ikze():
    # 12% > progu 10,5% → IKZE pierwsze.
    s = suggest_allocations(
        answers(allocations={}, capital={}, gross_monthly=8_000),
        default_config(),
        12_000,
    )
    assert s == {"ikze": 94.2, "ike": 5.8}


def test_suggest_ikze_b2b_higher_capacity():
    # b2b ma wyższy limit IKZE, więc przy dużej puli więcej mieści się w IKZE.
    etat = suggest_allocations(answers(allocations={}, capital={}), default_config(), 120_000)
    b2b = suggest_allocations(
        answers(allocations={}, capital={}, employment="b2b"),
        default_config(),
        120_000,
    )
    assert etat["ikze"] == pytest.approx(9.42, abs=0.05)
    assert b2b["ikze"] == pytest.approx(14.13, abs=0.05)
    assert b2b["ikze"] > etat["ikze"]
    assert sum(etat.values()) <= 100 + 1e-6
    assert sum(b2b.values()) <= 100 + 1e-6


def test_suggest_priority_lists_shelters_then_strategy_mix():
    conservative = suggest_priority(
        answers(allocations={}, strategy="conservative"), default_config()
    )
    assert conservative[:2] == ["ikze", "ike"]
    assert "bonds" in conservative
    assert "broker" not in conservative

    aggressive = suggest_priority(answers(allocations={}, strategy="aggressive"), default_config())
    assert aggressive[:3] == ["ikze", "ike", "oipe"]
    assert aggressive.index("broker") < aggressive.index("bonds")

    low_tax = suggest_priority(answers(allocations={}, gross_monthly=0), default_config())
    assert low_tax[:2] == ["ike", "ikze"]


def test_suggest_market_profiles_fill_wrappers_with_market():
    a = answers(risk_profile="dynamic", allocations={}, capital={}, use_crypto=True)
    alloc, vehicles = suggest_allocation_plan(a, default_config(), 120_000)
    assert vehicles["ike"] == "broker"
    assert vehicles["ikze"] == "broker"
    assert vehicles["oipe"] == "fund"
    assert alloc.get("bonds", 0) == 0
    assert alloc.get("crypto", 0) == pytest.approx(30.0, abs=0.1)

    a = answers(risk_profile="balanced", allocations={}, capital={})
    alloc, vehicles = suggest_allocation_plan(a, default_config(), 60_000)
    assert vehicles["ike"] == "broker"
    assert vehicles["ikze"] == "broker"
    assert alloc.get("crypto", 0) == 0
    assert alloc.get("bonds", 0) == 0


def test_suggest_small_pool_uses_one_market_wrapper():
    a = answers(risk_profile="balanced", allocations={}, capital={}, gross_monthly=0)
    alloc, vehicles = suggest_allocation_plan(a, default_config(), 20_000)
    assert vehicles.get("ike") == "broker"
    assert "ikze" not in vehicles
    assert alloc["ike"] == pytest.approx(100.0, abs=0.1)


def test_roi_precedence_explicit_over_vehicle_over_default():
    a = answers(
        risk_profile="cautious",
        wrapper_vehicles={"ike": "savings"},
        roi_overrides={},
    )
    cfg = default_config()
    assert _roi(a, "ike", cfg) == pytest.approx(cfg.wrapper_vehicles["savings"].default_roi)
    a.roi_overrides = {"ike": 0.031}
    assert _roi(a, "ike", cfg) == pytest.approx(0.031)


def test_oipe_only_fund_by_default_but_configurable():
    cfg = default_config()
    assert cfg.wrapper_vehicle_options["oipe"] == ["fund"]
    assert cfg.accounts["oipe"].default_roi == pytest.approx(
        cfg.wrapper_vehicles["fund"].default_roi
    )
    a = answers(risk_profile="balanced", allocations={}, capital={})
    assert _roi(a, "oipe", cfg) == pytest.approx(cfg.accounts["oipe"].default_roi)
    alloc, vehicles = suggest_allocation_plan(a, cfg, 60_000)
    assert vehicles["oipe"] == "fund"

    cfg.wrapper_vehicle_options["oipe"] = ["fund", "broker"]
    alloc, vehicles = suggest_allocation_plan(a, cfg, 60_000)
    assert vehicles["oipe"] in ("fund", "broker")


def test_wrapper_vehicle_unknown_rejected():
    with pytest.raises(ValidationError):
        WizardAnswers(wrapper_vehicles={"ike": "bondy"})


def test_suggest_small_dynamic_prefers_ike_market_over_oipe():
    a = answers(risk_profile="dynamic", allocations={}, capital={}, gross_monthly=0)
    alloc, vehicles = suggest_allocation_plan(a, default_config(), 20_000)
    assert vehicles.get("ike") == "broker"
    assert "oipe" not in vehicles
    assert alloc["ike"] == pytest.approx(70.0, abs=0.1)


def test_suggest_large_pool_fills_ikze_first_when_relief_beats_exit_tax():
    # 15k brutto: ulga IKZE po 32%, więc IKZE do limitu przed IKE i OIPE.
    a = answers(allocations={}, capital={}, gross_monthly=15_000)
    pool = 60_000
    alloc, vehicles = suggest_allocation_plan(a, default_config(), pool)
    limits = default_config().limits
    assert vehicles["ikze"] == "broker"
    assert alloc["ikze"] == pytest.approx(limits.ikze_annual / pool * 100, abs=0.02)
    assert alloc["ike"] == pytest.approx(limits.ike_annual / pool * 100, abs=0.02)
    assert sum(alloc.values()) == pytest.approx(100.0, abs=0.02)


def test_suggest_small_balanced_prefers_ike_market_over_oipe():
    a = answers(risk_profile="balanced", allocations={}, capital={}, gross_monthly=0)
    alloc, vehicles = suggest_allocation_plan(a, default_config(), 20_000)
    assert vehicles.get("ike") == "broker"
    assert "oipe" not in vehicles
    assert alloc["ike"] == pytest.approx(100.0, abs=0.1)


def test_suggest_balanced_large_pool_has_no_cash():
    a = answers(risk_profile="balanced", allocations={}, capital={}, gross_monthly=0)
    alloc, _ = suggest_allocation_plan(a, default_config(), 455_000)
    assert alloc.get("cash", 0) == 0
    assert alloc["broker"] > 50
    assert alloc["oki_inw"] > 0
    assert sum(alloc.values()) == pytest.approx(100.0, abs=0.02)


def test_suggest_large_balanced_uses_market_wrappers():
    a = answers(risk_profile="balanced", allocations={}, capital={}, gross_monthly=0)
    alloc, vehicles = suggest_allocation_plan(a, default_config(), 60_000)
    assert vehicles.get("ike") == "broker"
    assert vehicles.get("oipe") == "fund"
    assert alloc["ike"] == pytest.approx(47.1, abs=0.1)
    assert alloc["oipe"] == pytest.approx(47.1, abs=0.1)


def test_suggest_respects_shared_oki_limit_for_custom_profile():
    cfg = default_config()
    profile = cfg.risk_profiles["balanced"]
    profile.min_safe = 0.5
    profile.max_market = 0.5
    profile.max_single_taxable = 0.2
    a = answers(risk_profile="balanced", allocations={}, capital={})
    pool = 500_000.0
    alloc, _ = suggest_allocation_plan(a, cfg, pool)
    oki_total = (alloc.get("oki_inw", 0.0) + alloc.get("oki_osk", 0.0)) / 100.0 * pool
    assert oki_total <= 100_000 + 1.0
    assert alloc.get("broker", 0.0) <= 20.0 + 1e-6

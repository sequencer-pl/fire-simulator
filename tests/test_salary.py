"""Gross↔net salary conversion and the wizard salary preview."""

import pytest

from app.simulation.config import default_config
from app.simulation.planner import WizardAnswers, plan
from app.simulation.salary import (
    b2b_gross_from_net,
    b2b_net_from_gross,
    gross_from_net,
    net_from_gross,
    salary_preview,
)

CFG = default_config()

BASE = dict(
    gender="m",
    age_now=30,
    employment="employee",
    capital={"broker": 100_000},
    savings=1000,
    strategy="balanced",
    retire_early_age=55,
)


def test_net_from_gross_8000():
    # 8000 − ZUS 13,71% − zdrowotna 9% − PIT 12% (z KUP i kwotą wolną)
    assert net_from_gross(8_000, CFG) == pytest.approx(5_789.53, abs=0.02)


def test_net_from_gross_12000():
    assert net_from_gross(12_000, CFG) == pytest.approx(8_505.33, abs=0.02)


def test_net_from_gross_zero():
    assert net_from_gross(0, CFG) == 0.0
    assert gross_from_net(0, CFG) == 0.0


def test_net_from_gross_with_ppk():
    assert net_from_gross(8_000, CFG, ppk_pct=0.02) == pytest.approx(5_629.53, abs=0.02)


@pytest.mark.parametrize("gross", [3_000, 8_000, 12_000, 25_000, 80_000])
def test_gross_net_round_trip(gross):
    net = net_from_gross(gross, CFG)
    assert gross_from_net(net, CFG) == pytest.approx(gross, rel=1e-6)


def test_gross_from_net_with_ppk_round_trip():
    net = net_from_gross(8_000, CFG, ppk_pct=0.02)
    assert gross_from_net(net, CFG, ppk_pct=0.02) == pytest.approx(8_000, rel=1e-6)


def test_salary_preview_b2b_defaults_to_lump_sum():
    default = salary_preview(25_000, "net", "b2b", CFG)
    lump_sum = salary_preview(25_000, "net", "b2b", CFG, b2b_tax_form="lump_sum")
    assert default == lump_sum
    assert default[1] == pytest.approx(25_000, abs=1)


def test_salary_endpoint_gross(client):
    resp = client.post(
        "/api/wizard/salary",
        json={"salary_mode": "gross", "amount": 8_000, "employment": "employee"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["gross_monthly"] == pytest.approx(8_000)
    assert body["net_monthly"] == pytest.approx(5_789.53, abs=0.02)


def test_salary_endpoint_net(client):
    resp = client.post(
        "/api/wizard/salary",
        json={"salary_mode": "net", "amount": 5_789.53, "employment": "employee"},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["gross_monthly"] == pytest.approx(8_000, abs=0.05)
    assert body["net_monthly"] == pytest.approx(5_789.53, abs=0.05)


def test_salary_endpoint_ppk(client):
    resp = client.post(
        "/api/wizard/salary",
        json={
            "salary_mode": "gross",
            "amount": 8_000,
            "employment": "employee",
            "use_ppk": True,
        },
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["net_monthly"] == pytest.approx(5_629.53, abs=0.02)


@pytest.mark.slow
def test_planner_net_salary_mode_matches_gross():
    gross_plan = plan(1, WizardAnswers(**BASE, gross_monthly=8_000), scenarios=False)
    net_plan = plan(
        1,
        WizardAnswers(**BASE, gross_monthly=5_789.53, salary_mode="net"),
        scenarios=False,
    )
    assert net_plan.input.monthly_gross == pytest.approx(gross_plan.input.monthly_gross, rel=1e-3)
    assert net_plan.net_monthly == pytest.approx(5_789.53, abs=0.1)


@pytest.mark.slow
def test_planner_net_monthly_includes_ppk():
    result = plan(1, WizardAnswers(**BASE, gross_monthly=8_000, use_ppk=True), scenarios=False)
    assert result.net_monthly == pytest.approx(5_629.53, abs=0.1)


B2B_TAX_FORMS = [
    ("lump_sum", 0.12),
    ("flat", 0.12),
    ("scale", 0.12),
]
B2B_ZUS_MODES = ["full", "preferential", "startup_relief", "custom"]


@pytest.mark.parametrize(("tax_form", "lump_rate"), B2B_TAX_FORMS)
@pytest.mark.parametrize("zus_mode", B2B_ZUS_MODES)
@pytest.mark.parametrize("gross", [8_000, 20_000])
def test_b2b_gross_net_round_trip(tax_form, lump_rate, zus_mode, gross):
    kwargs = dict(
        tax_form=tax_form,
        lump_rate=lump_rate,
        zus_mode=zus_mode,
        custom_zus_base=CFG.zus.b2b_base_monthly,
    )
    net = b2b_net_from_gross(gross, CFG, **kwargs)
    assert net > 0
    recovered_gross = b2b_gross_from_net(net, CFG, **kwargs)
    assert b2b_net_from_gross(recovered_gross, CFG, **kwargs) == pytest.approx(
        net, rel=1e-6
    )


def test_b2b_net_uses_higher_ikze_limit_for_self_employed():
    from app.simulation.planner import build_stages

    a = WizardAnswers(
        **dict(
            BASE,
            employment="b2b",
            gross_monthly=20_000,
            b2b_tax_form="flat",
            b2b_zus_mode="full",
            use_ppk=False,
            use_ikze=True,
            allocations={"ikze": 100.0},
        )
    )
    stages = build_stages(a).stages
    accumulation = next(stage for stage in stages if stage.stage_type == "accumulation")
    ikze = accumulation.accounts["ikze"]
    assert ikze.ikze_limit == "self_employed"
    assert ikze.ikze_tax_regime == "flat_19"
    assert ikze.annual_contribution == pytest.approx(12_000.0)


@pytest.mark.parametrize(("tax_form", "lump_rate"), B2B_TAX_FORMS)
def test_salary_endpoint_b2b_gross(client, tax_form, lump_rate):
    resp = client.post(
        "/api/wizard/salary",
        json={
            "salary_mode": "gross",
            "amount": 20_000,
            "employment": "b2b",
            "b2b_tax_form": tax_form,
            "b2b_lump_rate": lump_rate,
            "b2b_zus_mode": "full",
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    expected = b2b_net_from_gross(
        20_000, CFG, tax_form=tax_form, lump_rate=lump_rate, zus_mode="full"
    )
    assert body["gross_monthly"] == pytest.approx(20_000)
    assert body["net_monthly"] == pytest.approx(expected, abs=0.02)


@pytest.mark.parametrize(("tax_form", "lump_rate"), B2B_TAX_FORMS)
def test_salary_endpoint_b2b_net(client, tax_form, lump_rate):
    net = b2b_net_from_gross(
        20_000, CFG, tax_form=tax_form, lump_rate=lump_rate, zus_mode="preferential"
    )
    resp = client.post(
        "/api/wizard/salary",
        json={
            "salary_mode": "net",
            "amount": net,
            "employment": "b2b",
            "b2b_tax_form": tax_form,
            "b2b_lump_rate": lump_rate,
            "b2b_zus_mode": "preferential",
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["net_monthly"] == pytest.approx(net, abs=0.02)
    assert body["gross_monthly"] == pytest.approx(20_000, rel=1e-5)


def test_salary_endpoint_b2b_costs_sickness_and_timebox(client):
    payload = {
        "salary_mode": "gross",
        "amount": 20_000,
        "employment": "b2b",
        "b2b_tax_form": "lump_sum",
        "b2b_lump_rate": 0.12,
        "b2b_zus_mode": "startup_relief",
        "b2b_zus_months_left": 6,
        "b2b_costs_monthly": 4_000,
        "b2b_sickness": True,
    }
    resp = client.post("/api/wizard/salary", json=payload)
    assert resp.status_code == 200, resp.text
    expected = b2b_net_from_gross(
        20_000,
        CFG,
        tax_form="lump_sum",
        lump_rate=0.12,
        zus_mode="startup_relief",
        costs_monthly=4_000,
        sickness=True,
        zus_months_left=6,
    )
    assert resp.json()["net_monthly"] == pytest.approx(expected, abs=0.02)


def test_etat_net_respects_annual_zus_cap():
    no_cap = CFG.model_copy(deep=True)
    no_cap.zus.limit_base_annual = 0
    capped = net_from_gross(30_000, CFG)
    uncapped = net_from_gross(30_000, no_cap)
    # Po przekroczeniu 30× emerytalna+rentowa przestają schodzić; różnica
    # netto to ok. 429 zł/mies. (składka + zdrowotna + PIT).
    assert capped - uncapped == pytest.approx(428.7, abs=1.5)


def test_b2b_social_base_respects_annual_cap():
    from app.simulation.salary import b2b_social_monthly

    base, social = b2b_social_monthly("custom", CFG, 25_000)
    assert base == pytest.approx(25_000)
    assert social < 25_000 * CFG.b2b.social_rate_full


def test_b2b_custom_base_below_minimum_wage_has_no_fundusz_pracy():
    from app.simulation.salary import b2b_social_monthly

    base, social = b2b_social_monthly("custom", CFG, 3_500)
    assert base == pytest.approx(3_500)
    assert social == pytest.approx(
        base * (CFG.b2b.pension_rent_rate + CFG.b2b.accident_rate), abs=0.01
    )
    assert social < base * CFG.b2b.social_rate_full


def test_b2b_custom_base_at_minimum_wage_includes_fundusz_pracy():
    from app.simulation.salary import b2b_social_monthly

    base, social = b2b_social_monthly("custom", CFG, CFG.b2b.min_wage)
    assert social == pytest.approx(base * CFG.b2b.social_rate_full, abs=0.01)


@pytest.mark.parametrize(
    ("revenue", "expected_net"),
    [
        (5_000, 2_357.85),
        (5_001, 2_358.73),
        (6_000, 3_237.85),
        (10_000, 6_627.73),
        (20_000, 15_323.63),
        (26_000, 20_577.61),
        (30_000, 23_993.51),
    ],
)
def test_b2b_ryczalt_health_threshold_uses_revenue_after_social(revenue, expected_net):
    net = b2b_net_from_gross(
        revenue, CFG, tax_form="lump_sum", lump_rate=0.12, zus_mode="full"
    )
    assert net == pytest.approx(expected_net, abs=0.02)


def test_b2b_ryczalt_costs_only_reduce_cash():
    no_costs = b2b_net_from_gross(
        20_000, CFG, tax_form="lump_sum", lump_rate=0.12, zus_mode="full"
    )
    with_costs = b2b_net_from_gross(
        20_000,
        CFG,
        tax_form="lump_sum",
        lump_rate=0.12,
        zus_mode="full",
        costs_monthly=5_000,
    )
    assert with_costs == pytest.approx(no_costs - 5_000, abs=0.02)


def test_b2b_linear_costs_reduce_taxable_income():
    no_costs = b2b_net_from_gross(
        20_000, CFG, tax_form="flat", lump_rate=0.12, zus_mode="full"
    )
    with_costs = b2b_net_from_gross(
        20_000,
        CFG,
        tax_form="flat",
        lump_rate=0.12,
        zus_mode="full",
        costs_monthly=5_000,
    )
    assert no_costs - with_costs == pytest.approx(3_851.55, abs=0.02)


def test_b2b_scale_costs_reduce_taxable_income():
    no_costs = b2b_net_from_gross(
        20_000, CFG, tax_form="scale", lump_rate=0.12, zus_mode="full"
    )
    with_costs = b2b_net_from_gross(
        20_000,
        CFG,
        tax_form="scale",
        lump_rate=0.12,
        zus_mode="full",
        costs_monthly=5_000,
    )
    assert no_costs - with_costs == pytest.approx(2_950.00, abs=0.02)


def test_b2b_costs_round_trip():
    for tax_form in ("lump_sum", "flat", "scale"):
        kwargs = dict(
            tax_form=tax_form,
            lump_rate=0.12,
            zus_mode="full",
            costs_monthly=4_000,
            sickness=True,
            zus_months_left=6,
        )
        net = b2b_net_from_gross(20_000, CFG, **kwargs)
        recovered = b2b_gross_from_net(net, CFG, **kwargs)
        assert b2b_net_from_gross(recovered, CFG, **kwargs) == pytest.approx(
            net, rel=1e-6
        )


def test_b2b_sickness_reduces_net_for_all_tax_forms():
    expected = {"lump_sum": 121.86, "flat": 106.67, "scale": 81.70}
    for tax_form, delta in expected.items():
        without = b2b_net_from_gross(
            20_000, CFG, tax_form=tax_form, lump_rate=0.12, zus_mode="full"
        )
        with_sickness = b2b_net_from_gross(
            20_000,
            CFG,
            tax_form=tax_form,
            lump_rate=0.12,
            zus_mode="full",
            sickness=True,
        )
        assert without - with_sickness == pytest.approx(delta, abs=0.02)


def test_b2b_timeboxed_social_mixes_relief_and_full():
    from app.simulation.salary import b2b_social_timeboxed

    base, social = b2b_social_timeboxed("startup_relief", 6, 12, CFG)
    assert base == pytest.approx(2_826.0)
    assert social == pytest.approx(894.15, abs=0.01)

    base, social = b2b_social_timeboxed("preferential", 6, 12, CFG)
    assert base == pytest.approx(3_547.0)
    assert social == pytest.approx(1_104.61, abs=0.01)


def test_b2b_timeboxed_zero_months_uses_full_zus():
    from app.simulation.salary import b2b_social_timeboxed

    base, social = b2b_social_timeboxed("startup_relief", 0, 12, CFG)
    assert base == pytest.approx(CFG.zus.b2b_base_monthly)
    assert social == pytest.approx(1_788.29, abs=0.01)


def test_b2b_timeboxed_net_sits_between_whole_year_ulga_and_full_zus():
    whole_year = b2b_net_from_gross(
        20_000,
        CFG,
        tax_form="lump_sum",
        lump_rate=0.12,
        zus_mode="startup_relief",
        zus_months_left=12,
    )
    timeboxed = b2b_net_from_gross(
        20_000,
        CFG,
        tax_form="lump_sum",
        lump_rate=0.12,
        zus_mode="startup_relief",
        zus_months_left=6,
    )
    full = b2b_net_from_gross(
        20_000, CFG, tax_form="lump_sum", lump_rate=0.12, zus_mode="full"
    )
    assert whole_year > timeboxed > full


def test_b2b_2027_constants_are_in_config():
    from app.simulation.config import default_config as dc

    cfg = dc(2027)
    assert cfg.zus.limit_base_annual == pytest.approx(300_990)
    assert cfg.zus.b2b_base_monthly == pytest.approx(6_019.80)
    assert cfg.b2b.preferential_base_monthly == pytest.approx(1_485)
    assert cfg.b2b.min_health_monthly == pytest.approx(445.50)
    assert cfg.b2b.linear_health_deduction_annual == pytest.approx(15_100)
    assert cfg.b2b.min_wage == pytest.approx(4_950)
    assert cfg.b2b.health_amounts_projected is True
    assert cfg.b2b.lump_health_amounts == pytest.approx(
        (541.78, 902.97, 1_625.35)
    )
    assert default_config(2026).b2b.health_amounts_projected is False


def test_custom_zus_base_defaults_to_configured_standard_base():
    from app.simulation.salary import b2b_social_monthly

    for cfg in (CFG, default_config(2027)):
        base, _social = b2b_social_monthly("custom", cfg)
        assert base == cfg.zus.b2b_base_monthly

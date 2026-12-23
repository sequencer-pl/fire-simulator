"""Wizard API endpoints."""

import pytest

from app.simulation.config import default_config
from app.simulation.planner import (
    WizardAnswers,
)
from tests.planner_support import BASE, answers, plan


@pytest.mark.slow
def test_api_path1(client):
    resp = client.post(
        "/api/wizard/plan",
        json={"path": 1, "answers": dict(BASE, capital={"broker": 50_000})},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["projection"]["min_monthly"] > 0
    assert body["input"]["stages"]
    assert body["projection"]["stage_metrics"]
    assert body["projection"]["phase_metrics"]
    assert body["projection"]["chart"]["ages"]
    assert body["projection"]["chart"]["withdrawals_net"]
    assert body["projection"]["chart"]["balances"]
    assert list(body["scenarios"]) == ["conservative", "base", "optimistic"]
    assert list(body["scenario_projections"]) == ["conservative", "base", "optimistic"]
    assert list(body["scenario_solved"]) == ["conservative", "base", "optimistic"]
    assert body["scenario_projections"]["base"]["min_monthly"] == body["projection"]["min_monthly"]
    assert (
        body["scenario_projections"]["base"]["stage_metrics"] == body["projection"]["stage_metrics"]
    )
    assert (
        body["scenario_projections"]["base"]["phase_metrics"] == body["projection"]["phase_metrics"]
    )


@pytest.mark.slow
def test_api_wizard_plan_uses_client_base_config(client):
    payload = {"path": 1, "answers": dict(BASE, capital={"broker": 50_000})}
    before = client.post("/api/wizard/plan", json=payload).json()

    base = default_config()
    base.inflation = 0.10
    base.zus.contribution_indexation = 0.0
    payload_with_config = {
        "path": 1,
        "answers": dict(
            BASE,
            capital={"broker": 50_000},
            base_config=base.model_dump(),
        ),
    }
    after = client.post("/api/wizard/plan", json=payload_with_config).json()
    assert after["projection"]["min_monthly"] != pytest.approx(before["projection"]["min_monthly"])


def test_api_wizard_salary_uses_client_base_config(client):
    payload = {"amount": 10_000, "salary_mode": "gross", "employment": "employee"}
    before = client.post("/api/wizard/salary", json=payload).json()

    base = default_config()
    base.tax_free_amount = 0.0
    base.rate_lower = 0.30
    base.rate_upper = 0.30
    after = client.post(
        "/api/wizard/salary",
        json={**payload, "base_config": base.model_dump()},
    ).json()
    assert after["net_monthly"] < before["net_monthly"]


@pytest.mark.slow
def test_api_path2(client):
    resp = client.post(
        "/api/wizard/plan",
        json={"path": 2, "target_monthly": 12_000, "answers": dict(BASE)},
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["solved"]["savings_monthly"] > 0


@pytest.mark.slow
def test_api_path3(client):
    resp = client.post(
        "/api/wizard/plan",
        json={"path": 3, "target_monthly": 5_000, "answers": dict(BASE)},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["solved"]["retire_early_age"] is not None
    assert body["projection"]["met"] is True


def test_api_missing_target_400(client):
    resp = client.post("/api/wizard/plan", json={"path": 2, "answers": dict(BASE)})
    assert resp.status_code == 400


def test_api_rejects_target_below_ui_minimum(client):
    resp = client.post(
        "/api/wizard/plan",
        json={"path": 2, "target_monthly": 499, "answers": dict(BASE)},
    )
    assert resp.status_code == 422
    with pytest.raises(ValueError, match="co najmniej 500"):
        plan(2, answers(), 499)


@pytest.mark.slow
def test_compare_evaluate_applies_scenario(client):
    input_data = {
        "stages": [
            {
                "stage_type": "accumulation",
                "name": "Akumulacja",
                "start_age": 40,
                "end_age": 50,
                "accounts": {
                    "broker": {
                        "starting_balance": 100_000,
                        "roi": 0.05,
                        "annual_contribution": 12_000,
                    }
                },
            }
        ],
        "max_age": 50,
    }
    resp = client.post(
        "/api/compare/evaluate",
        json={
            "items": [
                {"name": "Bessa", "input": input_data, "scenario": "conservative"},
                {"name": "Realne", "input": input_data},
                {"name": "Hossa", "input": input_data, "scenario": "optimistic"},
            ]
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    wealth = {item["name"]: item["result"]["summary"]["final_wealth"] for item in body}
    assert wealth["Hossa"] > wealth["Realne"] > wealth["Bessa"]
    assert all(item["input"] == body[0]["input"] for item in body)


def test_api_invalid_path_422(client):
    resp = client.post("/api/wizard/plan", json={"path": 9, "answers": dict(BASE)})
    assert resp.status_code == 422


@pytest.mark.slow
def test_suggest_endpoint_path2_returns_estimated_pool(client):
    resp = client.post(
        "/api/wizard/suggest",
        json={
            "path": 2,
            "target_monthly": 6000,
            "answers": dict(BASE, allocations={}),
        },
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["pool_monthly"] > 0
    assert sum(body["allocations"].values()) <= 100 + 1e-6


@pytest.mark.slow
def test_suggest_endpoint_path2_oki_flow_is_feasible(client):
    payload = {
        "gender": "m",
        "age_now": 40,
        "employment": "employee",
        "gross_monthly": 12_000,
        "savings": 1000,
        "retire_early_age": 55,
        "retirement_age": 65,
        "plan_end_age": 77,
        "strategy": "balanced",
        "assumptions": "base",
        "allocations": {},
    }
    resp = client.post(
        "/api/wizard/suggest",
        json={"path": 2, "target_monthly": 4000, "answers": payload},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["pool_monthly"] < 5000
    a = WizardAnswers(**{**payload, "allocations": body["allocations"]})
    r = plan(2, a, 4000)
    assert r.solved.feasible
    assert r.projection.met

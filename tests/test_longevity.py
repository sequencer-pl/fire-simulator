import pytest

from app.simulation.longevity import plan_end_age, plan_end_table


def test_median_close_to_expectancy_and_p25_longer():
    median = plan_end_age("m", 40, 0.0, 0.5)
    p25 = plan_end_age("m", 40, 0.0, 0.25)
    # Mediana blisko średniej (40 + 36,6), p25 wyraźnie dłużej.
    assert 75 <= median <= 80
    assert p25 >= median + 5


def test_women_live_longer_and_growth_extends_horizon():
    assert plan_end_age("k", 40, 0.0, 0.25) > plan_end_age("m", 40, 0.0, 0.25)
    assert plan_end_age("m", 40, 1.5, 0.25) > plan_end_age("m", 40, 0.0, 0.25)


@pytest.mark.parametrize(("gender", "low", "high"), [("m", 0.12, 0.2), ("k", 0.25, 0.38)])
def test_survival_to_90_from_65_is_realistic(gender, low, high):
    # Odsetek 65-latków dożywających 90 lat: horyzont dla tego odsetka ≈ 90.
    assert plan_end_age(gender, 65, 0.0, high) <= 90 <= plan_end_age(gender, 65, 0.0, low)


def test_table_covers_ages_and_is_bounded():
    table = plan_end_table(1.5, 0.25)
    assert set(table) == {"m", "k"}
    assert all(age < end <= 120 for age, end in table["m"].items())


def test_endpoint(client):
    response = client.get("/api/longevity/plan-end", params={"growth": 1.5, "survival": 0.25})
    assert response.status_code == 200
    assert response.json()["m"]["40"] == plan_end_age("m", 40, 1.5, 0.25)

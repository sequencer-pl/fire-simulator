import pytest

from app.simulation.config import default_config
from app.simulation.schemas import AccountConfig, StageInput


def acc(**kwargs):
    return AccountConfig(**kwargs)


def accumulation_stage(accounts, start=40, end=65):
    return StageInput(
        stage_type="accumulation",
        name="Akumulacja",
        start_age=start,
        end_age=end,
        accounts=accounts,
    )


def realization_stage(name, accounts, start, end):
    return StageInput(
        stage_type="withdrawal",
        name=name,
        start_age=start,
        end_age=end,
        accounts=accounts,
    )


def no_tax_config():
    cfg = default_config()
    cfg.tax_free_amount = 0.0
    cfg.rate_lower = 0.0
    cfg.rate_upper = 0.0
    cfg.health_rate = 0.0
    return cfg


@pytest.fixture()
def client():
    from fastapi.testclient import TestClient

    from app.main import app
    from app.web.limits import reset_rate_limits

    reset_rate_limits()
    with TestClient(app) as c:
        yield c
    reset_rate_limits()

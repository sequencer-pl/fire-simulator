from app.stages.accumulation import AccumulationStage
from app.stages.base import BaseStage
from app.stages.metadata import STAGE_META
from app.stages.withdrawal import WithdrawalStage

STAGE_CLASSES: dict[str, type[BaseStage]] = {
    "accumulation": AccumulationStage,
    "withdrawal": WithdrawalStage,
}


def create_stage(stage_type: str) -> BaseStage:
    cls = STAGE_CLASSES.get(stage_type)
    if not cls:
        raise ValueError(f"Nieznany typ etapu: {stage_type}")
    return cls()


def get_all_stage_types() -> dict:
    return STAGE_META

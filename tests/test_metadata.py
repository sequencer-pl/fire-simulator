from app.web.field_metadata import ROI_HINTS, STAGE_META


def _roi_hint(stage_type: str, account: str) -> str:
    return STAGE_META[stage_type]["available_accounts"][account]["fields"]["roi"]["hint"]


def test_roi_hints_are_gross_before_tax():
    assert "brutto" in ROI_HINTS["broker"]
    assert "przed Belką" in ROI_HINTS["broker"]
    assert "brutto" in ROI_HINTS["deposit"]
    assert "przed Belką" in ROI_HINTS["deposit"]
    assert "netto" not in ROI_HINTS["deposit"]
    assert "brutto" in ROI_HINTS["oki_inw"]


def test_stage_metadata_uses_account_specific_roi_hints():
    assert _roi_hint("accumulation", "broker") == ROI_HINTS["broker"]
    assert _roi_hint("accumulation", "deposit") == ROI_HINTS["deposit"]
    assert _roi_hint("withdrawal", "deposit") == ROI_HINTS["deposit"]
    assert _roi_hint("accumulation", "ikze") == ROI_HINTS["ikze"]

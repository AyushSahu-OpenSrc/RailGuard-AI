"""Unit tests for deterministic defect matching, ambiguity detection, and evaluation."""

from railguard_ml.matching import (
    ObservationRecord,
    evaluate_against_synthetic_ground_truth,
    match_observations,
)


def _obs(
    oid: str,
    spec: str | None,
    uid: str | None,
    ch: float,
    *,
    zone: str = "HEAD",
    family: str = "TRANSVERSE_SIM",
    size: float | None = 20.0,
    amp: float | None = 40.0,
    dup: bool = False,
    miss: bool = False,
) -> ObservationRecord:
    return ObservationRecord(
        obs_id=oid,
        obs_code=oid,
        specimen_code=spec,
        track_defect_uid=uid,
        chainage_index=ch,
        zone_label=zone,
        defect_family=family,
        severity_label="OBS_DEMO",
        size_index=size,
        amplitude_index=amp,
        is_duplicate_flag=dup,
        has_missing_data_flag=miss,
    )


def test_clean_match_new_and_missing_records() -> None:
    baseline = [
        _obs("B1", "VR-1", "TD-1", 100.0, size=20.0, amp=35.0),
        _obs("B2", "VR-2", "TD-2", 120.0, size=15.0, amp=30.0),
    ]
    target = [
        _obs("T1", "VR-1", "TD-1", 100.2, size=26.5, amp=42.0),
        _obs("T3", "VR-3", "TD-3", 140.0, size=11.0, amp=25.0),
    ]
    outcomes = match_observations(baseline, target, algorithm="OPTIMAL_HUNGARIAN")
    by_status = {o.match_status for o in outcomes}
    assert by_status == {"MATCHED", "MISSING_FROM_TARGET", "NEW_OBSERVATION"}

    m1 = next(o for o in outcomes if o.baseline_obs_id == "B1")
    assert m1.target_obs_id == "T1"
    assert m1.size_delta == 6.5
    assert m1.confidence_score > 0.85

    metrics = evaluate_against_synthetic_ground_truth(baseline, target, outcomes)
    assert metrics.precision == 1.0
    assert metrics.recall == 1.0
    assert metrics.f1_score == 1.0
    assert metrics.false_match_rate == 0.0


def test_duplicate_inconsistent_and_ambiguous_require_human_review() -> None:
    # Duplicate target candidate flags ambiguity
    base_dup = [_obs("B1", "VR-1", "TD-1", 100.0)]
    tgt_dup = [
        _obs("T1", "VR-1", "TD-1", 100.1),
        _obs("T1-DUP", "VR-1", "TD-1", 100.1, dup=True),
    ]
    out_dup = match_observations(base_dup, tgt_dup, algorithm="OPTIMAL_HUNGARIAN")
    matched = next(o for o in out_dup if o.baseline_obs_id == "B1")
    assert matched.match_status == "AMBIGUOUS_REVIEW_REQUIRED"

    # Conflicting specimen references within tolerance flagged inconsistent
    base_inc = [_obs("B1", "VR-A", "TD-1", 100.0)]
    tgt_inc = [_obs("T1", "VR-B", "TD-2", 100.05)]
    out_inc = match_observations(base_inc, tgt_inc, algorithm="OPTIMAL_HUNGARIAN")
    inc = next(o for o in out_inc if o.baseline_obs_id == "B1")
    assert inc.inconsistent_asset_ref is True
    assert inc.match_status == "AMBIGUOUS_REVIEW_REQUIRED"
    assert inc.ground_truth_correct is False


def test_missing_value_delta_stays_none_and_exact_vs_hungarian_compare() -> None:
    # Specimen code missing in target -> EXACT_ID misses it, HUNGARIAN recovers it
    base = [_obs("B1", "VR-1", "TD-1", 50.0, size=18.0)]
    tgt = [_obs("T1", None, "TD-1", 50.1, size=None, miss=True)]

    exact_out = match_observations(base, tgt, algorithm="EXACT_ID")
    exact_metrics = evaluate_against_synthetic_ground_truth(base, tgt, exact_out)
    assert exact_metrics.recall == 0.0

    hung_out = match_observations(base, tgt, algorithm="OPTIMAL_HUNGARIAN")
    pair = next(o for o in hung_out if o.baseline_obs_id == "B1")
    assert pair.target_obs_id == "T1"
    assert pair.size_delta is None  # missing value NEVER fabricated
    assert pair.has_missing_data is True

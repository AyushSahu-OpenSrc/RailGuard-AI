"""Unit tests for Phase 08 Defect Growth Trend Analysis & Statistical Change Detection."""

from datetime import UTC, datetime, timedelta

from railguard_ml.trends import (
    LongitudinalPoint,
    analyze_batch_trends,
    analyze_track,
    compute_transition_matrix,
)


def _pt(
    track_key: str,
    seq: int,
    size: float | None,
    *,
    amp: float | None = 50.0,
    exposure: float | None = None,
    severity: str = "OBS_DEMO",
    family: str = "TRANSVERSE_SIM",
    zone: str = "HEAD",
    spec_type: str = "PLAIN_RAIL_VIRTUAL",
    dup: bool = False,
) -> LongitudinalPoint:
    base = datetime(2025, 1, 1, 8, 0, tzinfo=UTC) + timedelta(days=(seq - 1) * 90)
    return LongitudinalPoint(
        obs_id=f"{track_key}-o{seq}{'-d' if dup else ''}",
        obs_code=f"OBS-{track_key}-{seq}{'-D' if dup else ''}",
        track_key=track_key,
        specimen_id=f"sp-{track_key}",
        specimen_code=f"VR-{track_key}",
        specimen_type=spec_type,
        division_scope="NR",
        zone_label=zone,
        defect_family=family,
        severity_label=severity,
        run_sequence=seq,
        run_date=base,
        exposure_index=exposure if exposure is not None else seq * 15.0,
        size_index=size,
        amplitude_index=amp,
        is_duplicate_flag=dup,
        has_missing_data_flag=size is None,
    )


def test_minimum_observation_guard_and_qa_exclusions() -> None:
    # Only 2 clean points once duplicate & missing are excluded -> INSUFFICIENT_DATA
    pts = [
        _pt("T-SHORT", 1, 20.0),
        _pt("T-SHORT", 2, 24.0),
        _pt("T-SHORT", 2, 99.0, dup=True),
        _pt("T-SHORT", 3, None),
    ]
    res = analyze_track("T-SHORT", pts)
    assert res.usable_points == 2
    assert res.excluded_duplicates == 1
    assert res.excluded_missing == 1
    assert res.trend_classification == "INSUFFICIENT_DATA"
    assert res.theil_sen_slope_per_run is None
    assert res.mk_p_value is None


def test_steady_and_accelerating_growth_detection() -> None:
    steady = [_pt("T-ST", i, 20.0 + (i - 1) * 5.0) for i in range(1, 7)]
    res_steady = analyze_track("T-ST", steady, noise_floor=2.0, change_threshold=10.0)
    assert res_steady.trend_classification == "STEADY_GROWTH"
    assert res_steady.theil_sen_slope_per_run is not None
    assert abs(res_steady.theil_sen_slope_per_run - 5.0) < 1e-3
    assert res_steady.ols_r_squared == 1.0
    assert res_steady.mk_p_value is not None and res_steady.mk_p_value < 0.05

    accel = [
        _pt("T-AC", 1, 20.0, severity="OBS_DEMO"),
        _pt("T-AC", 2, 23.0, severity="OBS_DEMO"),
        _pt("T-AC", 3, 27.0, severity="OBS_DEMO"),
        _pt("T-AC", 4, 34.0, severity="OBS_DEMO"),
        _pt("T-AC", 5, 48.0, severity="REM_DEMO"),
    ]
    res_accel = analyze_track("T-AC", accel, noise_floor=2.0, change_threshold=10.0)
    assert res_accel.trend_classification == "ACCELERATING_GROWTH"
    assert res_accel.change_detected is True
    assert res_accel.max_severity_escalated is True
    assert any(e.event_type == "POSITIVE_STEP_JUMP" for e in res_accel.change_events)


def test_stable_within_noise_and_negative_drop_artifact() -> None:
    stable = [
        _pt("T-FLAT", 1, 25.0),
        _pt("T-FLAT", 2, 25.4),
        _pt("T-FLAT", 3, 24.8),
        _pt("T-FLAT", 4, 25.2),
        _pt("T-FLAT", 5, 25.0),
    ]
    res_flat = analyze_track("T-FLAT", stable, noise_floor=2.5)
    assert res_flat.trend_classification == "STABLE_WITHIN_NOISE"
    assert not res_flat.change_detected

    drop = [
        _pt("T-DROP", 1, 55.0, severity="REM_DEMO"),
        _pt("T-DROP", 2, 54.5, severity="REM_DEMO"),
        _pt("T-DROP", 3, 35.0, severity="OBS_DEMO"),
        _pt("T-DROP", 4, 34.0, severity="OBS_DEMO"),
    ]
    res_drop = analyze_track("T-DROP", drop, noise_floor=2.5, change_threshold=8.0)
    assert res_drop.trend_classification in ("DECREASING_OR_ARTIFACT", "VOLATILE_OR_ANOMALOUS")
    assert any(e.event_type == "NEGATIVE_STEP_DROP" for e in res_drop.change_events)


def test_transition_matrix_and_batch_cohorts() -> None:
    t1 = [
        _pt("T1", 1, 30.0, severity="OBS_DEMO", family="TRANSVERSE_SIM", zone="HEAD"),
        _pt("T1", 2, 42.0, severity="REM_DEMO", family="TRANSVERSE_SIM", zone="HEAD"),
        _pt("T1", 3, 55.0, severity="REM_DEMO", family="TRANSVERSE_SIM", zone="HEAD"),
        _pt("T1", 4, 72.0, severity="IMR_DEMO", family="TRANSVERSE_SIM", zone="HEAD"),
    ]
    t2 = [
        _pt("T2", 1, 22.0, severity="OBS_DEMO", family="WELD_INCLUSION_SIM", zone="WELD_ZONE"),
        _pt("T2", 2, 22.5, severity="OBS_DEMO", family="WELD_INCLUSION_SIM", zone="WELD_ZONE"),
        _pt("T2", 3, 22.2, severity="OBS_DEMO", family="WELD_INCLUSION_SIM", zone="WELD_ZONE"),
    ]
    batch = analyze_batch_trends(t1 + t2, noise_floor=2.5, change_threshold=10.0)
    tm = compute_transition_matrix(batch.track_results)
    assert tm.total_transitions == 5
    assert tm.escalation_count == 2
    assert tm.counts["OBS_DEMO"]["REM_DEMO"] == 1
    assert tm.counts["REM_DEMO"]["IMR_DEMO"] == 1
    assert batch.summary["total_tracks"] == 2
    assert batch.summary["escalated_tracks"] == 1
    fam_cohorts = {c.cohort_value: c for c in batch.cohorts if c.dimension == "defect_family"}
    assert fam_cohorts["TRANSVERSE_SIM"].growing_count == 1
    assert fam_cohorts["WELD_INCLUSION_SIM"].growing_count == 0

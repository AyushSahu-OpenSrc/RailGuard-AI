"""Unit tests for reproducible ML sensitivity experiments."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from railguard_ml.forecasting import ForecastInputPoint
from railguard_ml.sensitivity import run_sensitivity_experiments


def _make_synthetic_points(n_tracks: int = 12, n_runs: int = 6) -> list[ForecastInputPoint]:
    base = datetime(2026, 1, 1, tzinfo=UTC)
    pts: list[ForecastInputPoint] = []
    for t in range(n_tracks):
        slope = 3.0 + (t % 4) * 1.1
        for r in range(n_runs):
            size = 18.0 + slope * r + (0.4 * r * r if t % 3 == 0 else 0.0)
            pts.append(
                ForecastInputPoint(
                    obs_id=f"obs-{t}-{r}",
                    track_key=f"TRK-{t:02d}",
                    specimen_id=f"sp-{t}",
                    specimen_code=f"VR-{t:02d}",
                    division_scope="CR",
                    zone_label="WELD_ZONE" if t % 2 == 0 else "HEAD",
                    defect_family="WELD_INCLUSION" if t % 2 == 0 else "TRANSVERSE",
                    run_sequence=r + 1,
                    run_date=base + timedelta(days=30 * r),
                    exposure_index=float((r + 1) * 10),
                    size_index=size,
                    amplitude_index=35.0 + size * 0.45,
                )
            )
    return pts


def test_sensitivity_experiments_reproducible_and_monotonic_missingness() -> None:
    pts = _make_synthetic_points()
    res_a = run_sensitivity_experiments(pts, random_seed=42, repeated_splits=2)
    res_b = run_sensitivity_experiments(pts, random_seed=42, repeated_splits=2)

    def _strip_timing(rows: list[dict[str, object]]) -> list[dict[str, object]]:
        return [{k: v for k, v in r.items() if k != "elapsed_ms"} for r in rows]

    assert _strip_timing(res_a["missing_sweep"]) == _strip_timing(res_b["missing_sweep"])
    assert _strip_timing(res_a["noise_sweep"]) == _strip_timing(res_b["noise_sweep"])
    assert len(res_a["missing_sweep"]) == 5
    # 0% missing should retain at least as many usable step pairs as 30% missing
    assert res_a["missing_sweep"][0]["usable_pairs"] >= res_a["missing_sweep"][-1]["usable_pairs"]
    # Duplicate injection must not alter usable pairs because duplicates are excluded
    assert (
        res_a["duplicate_sweep"][0]["usable_pairs"]
        == res_a["duplicate_sweep"][-1]["usable_pairs"]
    )
    # Temporal holdout must return 4 benchmarked models
    assert len(res_a["temporal_holdout"]["models"]) == 4


def test_temporal_pairs_no_future_exposure_leakage() -> None:
    from dataclasses import replace

    from railguard_ml.sensitivity import _build_temporal_pairs

    pts = _make_synthetic_points(n_tracks=6, n_runs=5)
    base_pairs = _build_temporal_pairs(pts, allow_future_exposure=False)
    # Every pair must have delta_exposure == 0.0 when future exposure is disallowed
    assert all(p[3][3] == 0.0 for p in base_pairs)

    # Mutating future exposure on the latest run must NOT alter any pair features
    max_seq = max(p.run_sequence for p in pts)
    mutated = [
        replace(p, exposure_index=9999.0) if p.run_sequence == max_seq else p for p in pts
    ]
    mut_pairs = _build_temporal_pairs(mutated, allow_future_exposure=False)
    assert [p[3] for p in base_pairs] == [p[3] for p in mut_pairs]

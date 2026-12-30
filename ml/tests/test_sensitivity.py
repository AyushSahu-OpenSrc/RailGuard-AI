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

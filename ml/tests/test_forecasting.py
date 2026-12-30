"""Unit tests for Phase 10 reproducible ML forecasting & insufficient-data guards."""

from datetime import UTC, datetime, timedelta

from railguard_ml.forecasting import ForecastInputPoint, train_and_evaluate_suite


def _make_points(track_count: int, run_count: int) -> list[ForecastInputPoint]:
    pts: list[ForecastInputPoint] = []
    base = datetime(2025, 1, 1, 8, 0, tzinfo=UTC)
    for t in range(track_count):
        slope = 3.5 + (t % 4) * 1.2
        start = 15.0 + (t % 5) * 4.0
        for r in range(1, run_count + 1):
            pts.append(
                ForecastInputPoint(
                    obs_id=f"T{t}-R{r}",
                    track_key=f"TK-{t:02d}",
                    specimen_id=f"SP-{t:02d}",
                    specimen_code=f"VR-{t:02d}",
                    division_scope="NR",
                    zone_label="WELD_ZONE" if t % 2 == 0 else "HEAD",
                    defect_family="WELD_INCLUSION_SIM" if t % 2 == 0 else "TRANSVERSE_SIM",
                    run_sequence=r,
                    run_date=base + timedelta(days=(r - 1) * 90),
                    exposure_index=r * 15.0,
                    size_index=round(start + (r - 1) * slope, 3),
                    amplitude_index=round(40.0 + r * 3.0, 2),
                )
            )
    return pts


def test_insufficient_data_guard() -> None:
    pts = _make_points(track_count=2, run_count=3)  # only 4 step pairs
    res = train_and_evaluate_suite(pts, random_seed=42)
    assert res.status == "INSUFFICIENT_DATA"
    assert res.best_model_name is None
    assert len(res.models) == 0


def test_reproducible_grouped_split_and_models() -> None:
    pts = _make_points(track_count=10, run_count=5)  # 40 step pairs
    r1 = train_and_evaluate_suite(pts, random_seed=101, horizon_runs=2)
    r2 = train_and_evaluate_suite(pts, random_seed=101, horizon_runs=2)
    assert r1.status == "COMPLETED"
    assert r1.best_model_name == r2.best_model_name
    assert [m.model_name for m in r1.models] == [
        "NAIVE_PERSISTENCE",
        "LINEAR_REGRESSION",
        "RANDOM_FOREST",
        "GRADIENT_BOOSTING",
    ]
    assert r1.models[1].test_rmse == r2.models[1].test_rmse
    assert len(r1.forecasts) == 10
    assert all(f.horizon_runs == 2 for f in r1.forecasts)
    assert all(f.holt_smoothing_forecast is not None for f in r1.forecasts)

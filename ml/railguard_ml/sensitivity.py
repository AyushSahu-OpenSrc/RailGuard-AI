"""Reproducible ML Robustness & Sensitivity Experiments (Synthetic Data Only).

Computes real measured effects (zero hardcoded values) of:
- Missing observation rates: 0%, 5%, 10%, 20%, 30%
- Additive measurement noise (dimensionless std): 0.0, 1.5, 3.5, 6.0
- Outlier injection rates: 0%, 5%, 10%
- Duplicate observation rates: 0%, 5%, 10%
- Chronological temporal holdout (earliest runs train -> latest run test)
  reporting MAE, RMSE, R2, training_ms, inference_ms, and baseline comparison.
"""

from __future__ import annotations

import math
import time
from collections import defaultdict
from dataclasses import asdict, dataclass, replace
from typing import Any

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

from railguard_ml.forecasting import (
    ForecastInputPoint,
    train_and_evaluate_suite,
)


@dataclass(frozen=True)
class SensitivityPoint:
    """Single measured sensitivity condition result."""

    condition: str
    level_label: str
    level_value: float
    status: str
    usable_pairs: int
    unique_tracks: int
    best_model: str | None
    best_test_rmse: float | None
    best_test_mae: float | None
    baseline_test_rmse: float | None
    coverage_90_pct: float | None
    interval_half_width_90: float | None
    elapsed_ms: float


@dataclass(frozen=True)
class TemporalModelMetric:
    """Chronological temporal holdout result for one model."""

    model_name: str
    train_pairs: int
    test_pairs: int
    mae: float
    rmse: float
    r2: float
    vs_baseline_rmse_pct: float
    training_ms: float
    inference_ms: float


def _evaluate_perturbed(
    points: list[ForecastInputPoint],
    *,
    condition: str,
    level_label: str,
    level_value: float,
    seed: int,
    repeated_splits: int = 3,
) -> SensitivityPoint:
    t0 = time.perf_counter()
    res = train_and_evaluate_suite(
        points,
        random_seed=seed,
        horizon_runs=1,
        repeated_splits=repeated_splits,
    )
    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
    best_name = res.best_model_name
    best_row = next((m for m in res.models if m.model_name == best_name), None)
    base_row = next((m for m in res.models if m.model_name == "NAIVE_PERSISTENCE"), None)
    return SensitivityPoint(
        condition=condition,
        level_label=level_label,
        level_value=level_value,
        status=res.status,
        usable_pairs=res.total_step_pairs,
        unique_tracks=res.unique_tracks,
        best_model=best_name,
        best_test_rmse=round(best_row.test_rmse, 4) if best_row else None,
        best_test_mae=round(best_row.test_mae, 4) if best_row else None,
        baseline_test_rmse=round(base_row.test_rmse, 4) if base_row else None,
        coverage_90_pct=round(best_row.coverage_90_pct, 2) if best_row else None,
        interval_half_width_90=round(best_row.interval_half_width_90, 4) if best_row else None,
        elapsed_ms=elapsed_ms,
    )


def _build_temporal_pairs(
    points: list[ForecastInputPoint],
    *,
    allow_future_exposure: bool = False,
) -> list[tuple[int, int, float, list[float], float]]:
    """Build supervised pairs ordered by target observation timestamp with zero future leakage.

    By default `delta_exposure` is set to 0.0 so future exposure is NEVER leaked into
    chronological holdout or rolling-origin backtesting unless explicitly supplied as a
    hypothetical forecast input.
    """
    by_track: dict[str, list[ForecastInputPoint]] = defaultdict(list)
    for pt in points:
        if pt.is_duplicate_flag or pt.size_index is None:
            continue
        by_track[pt.track_key].append(pt)

    out: list[tuple[int, int, float, list[float], float]] = []
    for raw in by_track.values():
        ordered = sorted(raw, key=lambda p: (p.run_date, p.run_sequence, p.obs_id))
        for i in range(len(ordered) - 1):
            curr = ordered[i]
            nxt = ordered[i + 1]
            assert curr.size_index is not None and nxt.size_index is not None
            prev_delta = (
                (curr.size_index - (ordered[i - 1].size_index or curr.size_index)) if i > 0 else 0.0
            )
            if (
                allow_future_exposure
                and curr.exposure_index is not None
                and nxt.exposure_index is not None
            ):
                d_exp = max(0.0, nxt.exposure_index - curr.exposure_index)
            else:
                d_exp = 0.0
            curr_amp = curr.amplitude_index if curr.amplitude_index is not None else 50.0
            feats = [
                float(curr.size_index),
                float(curr_amp),
                float(prev_delta),
                float(d_exp),
                float(curr.run_sequence),
                1.0 if curr.zone_label == "WELD_ZONE" else 0.0,
                1.0 if curr.defect_family == "TRANSVERSE_SIM" else 0.0,
                1.0 if curr.defect_family == "WELD_INCLUSION_SIM" else 0.0,
            ]
            out.append(
                (
                    curr.run_sequence,
                    nxt.run_sequence,
                    nxt.run_date.timestamp(),
                    feats,
                    float(nxt.size_index),
                )
            )
    return out


def _run_temporal_holdout(
    points: list[ForecastInputPoint], seed: int
) -> tuple[list[TemporalModelMetric], int, int]:
    """Train strictly on target timestamps before cutoff and test on the latest target date."""
    pairs = _build_temporal_pairs(points, allow_future_exposure=False)
    if len(pairs) < 12:
        return [], 0, 0

    target_dates = sorted({p[2] for p in pairs})
    if len(target_dates) < 2:
        return [], 0, 0
    cutoff_ts = target_dates[-1]
    train_pairs = [(f, y) for _, _, t_ts, f, y in pairs if t_ts < cutoff_ts]
    test_pairs = [(f, y) for _, _, t_ts, f, y in pairs if t_ts == cutoff_ts]
    if len(train_pairs) < 6 or len(test_pairs) < 3:
        return [], len(train_pairs), len(test_pairs)

    x_train = np.array([f for f, _ in train_pairs], dtype=float)
    y_train = np.array([y for _, y in train_pairs], dtype=float)
    x_test = np.array([f for f, _ in test_pairs], dtype=float)
    y_test = np.array([y for _, y in test_pairs], dtype=float)

    base_pred = x_test[:, 0]
    base_rmse = float(math.sqrt(mean_squared_error(y_test, base_pred)))

    candidates: list[tuple[str, Any]] = [
        ("NAIVE_PERSISTENCE", None),
        ("LINEAR_REGRESSION", LinearRegression()),
        (
            "RANDOM_FOREST",
            RandomForestRegressor(n_estimators=40, max_depth=6, random_state=seed),
        ),
        (
            "GRADIENT_BOOSTING",
            GradientBoostingRegressor(n_estimators=40, max_depth=3, random_state=seed),
        ),
    ]

    metrics: list[TemporalModelMetric] = []
    for name, est in candidates:
        if est is None:
            t_fit = 0.0
            t_i0 = time.perf_counter()
            y_pred = base_pred
            t_inf = (time.perf_counter() - t_i0) * 1000.0
        else:
            t_f0 = time.perf_counter()
            est.fit(x_train, y_train)
            t_fit = (time.perf_counter() - t_f0) * 1000.0
            t_i0 = time.perf_counter()
            y_pred = est.predict(x_test)
            t_inf = (time.perf_counter() - t_i0) * 1000.0

        mae = float(mean_absolute_error(y_test, y_pred))
        rmse = float(math.sqrt(mean_squared_error(y_test, y_pred)))
        r2 = float(r2_score(y_test, y_pred)) if len(y_test) >= 2 else 0.0
        vs_base = ((base_rmse - rmse) / base_rmse * 100.0) if base_rmse > 1e-9 else 0.0
        metrics.append(
            TemporalModelMetric(
                model_name=name,
                train_pairs=len(train_pairs),
                test_pairs=len(test_pairs),
                mae=round(mae, 4),
                rmse=round(rmse, 4),
                r2=round(r2, 4),
                vs_baseline_rmse_pct=round(vs_base, 2),
                training_ms=round(t_fit, 2),
                inference_ms=round(t_inf, 2),
            )
        )

    return metrics, len(train_pairs), len(test_pairs)


def run_sensitivity_experiments(
    points: list[ForecastInputPoint],
    *,
    random_seed: int = 42,
    repeated_splits: int = 3,
) -> dict[str, Any]:
    """Execute seeded robustness sweeps and chronological temporal holdout."""
    rng = np.random.default_rng(random_seed)
    n_obs = len(points)
    independent_assets = len({p.track_key for p in points if not p.is_duplicate_flag})

    # 1. Missing observation rate sweep (0%, 5%, 10%, 20%, 30%)
    missing_sweep: list[SensitivityPoint] = []
    for rate in (0.0, 0.05, 0.10, 0.20, 0.30):
        local_rng = np.random.default_rng(random_seed + int(rate * 1000))
        perturbed: list[ForecastInputPoint] = []
        for p in points:
            if rate > 0.0 and local_rng.random() < rate:
                perturbed.append(replace(p, size_index=None))
            else:
                perturbed.append(p)
        missing_sweep.append(
            _evaluate_perturbed(
                perturbed,
                condition="missing_rate",
                level_label=f"{int(rate * 100)}%",
                level_value=rate,
                seed=random_seed,
                repeated_splits=repeated_splits,
            )
        )

    # 2. Additive measurement noise sweep (dimensionless std)
    noise_sweep: list[SensitivityPoint] = []
    for std in (0.0, 1.5, 3.5, 6.0):
        local_rng = np.random.default_rng(random_seed + 200 + int(std * 10))
        perturbed = []
        for p in points:
            if p.size_index is not None and std > 0.0:
                noisy = max(0.5, float(p.size_index + local_rng.normal(0.0, std)))
                perturbed.append(replace(p, size_index=noisy))
            else:
                perturbed.append(p)
        noise_sweep.append(
            _evaluate_perturbed(
                perturbed,
                condition="measurement_noise_std",
                level_label=f"σ={std:.1f}",
                level_value=std,
                seed=random_seed,
                repeated_splits=repeated_splits,
            )
        )

    # 3. Outlier injection sweep (0%, 5%, 10%)
    outlier_sweep: list[SensitivityPoint] = []
    for rate in (0.0, 0.05, 0.10):
        local_rng = np.random.default_rng(random_seed + 500 + int(rate * 100))
        perturbed = []
        for p in points:
            if p.size_index is not None and rate > 0.0 and local_rng.random() < rate:
                spike = max(0.5, float(p.size_index + local_rng.choice([-18.0, 22.0])))
                perturbed.append(replace(p, size_index=spike))
            else:
                perturbed.append(p)
        outlier_sweep.append(
            _evaluate_perturbed(
                perturbed,
                condition="outlier_rate",
                level_label=f"{int(rate * 100)}%",
                level_value=rate,
                seed=random_seed,
                repeated_splits=repeated_splits,
            )
        )

    # 4. Duplicate observation sweep (0%, 5%, 10%) — verifies duplicate exclusion safeguard
    duplicate_sweep: list[SensitivityPoint] = []
    for rate in (0.0, 0.05, 0.10):
        perturbed = list(points)
        if rate > 0.0 and n_obs > 0:
            k = max(1, int(round(n_obs * rate)))
            chosen = rng.choice(n_obs, size=min(k, n_obs), replace=False)
            for idx in chosen:
                src = points[int(idx)]
                perturbed.append(
                    replace(src, obs_id=f"{src.obs_id}-dup-{idx}", is_duplicate_flag=True)
                )
        duplicate_sweep.append(
            _evaluate_perturbed(
                perturbed,
                condition="duplicate_rate",
                level_label=f"{int(rate * 100)}%",
                level_value=rate,
                seed=random_seed,
                repeated_splits=repeated_splits,
            )
        )

    # 5. Chronological temporal holdout (earliest sequences -> latest sequence)
    temporal_metrics, temp_train_n, temp_test_n = _run_temporal_holdout(points, random_seed)

    # 6. Rolling-origin chronological backtesting (target timestamp, zero future exposure leakage)
    pairs_all = _build_temporal_pairs(points, allow_future_exposure=False)
    all_target_ts = sorted({p[2] for p in pairs_all})
    rolling_origin: list[dict[str, Any]] = []
    for idx_cut in range(2, len(all_target_ts)):
        cutoff_ts = all_target_ts[idx_cut]
        tr = [(f, y) for _, _, t_ts, f, y in pairs_all if t_ts < cutoff_ts]
        te = [(f, y) for _, _, t_ts, f, y in pairs_all if t_ts == cutoff_ts]
        if len(tr) < 8 or len(te) < 4:
            continue
        x_tr = np.array([f for f, _ in tr], dtype=float)
        y_tr = np.array([y for _, y in tr], dtype=float)
        x_te = np.array([f for f, _ in te], dtype=float)
        y_te = np.array([y for _, y in te], dtype=float)
        lr = LinearRegression().fit(x_tr, y_tr)
        lr_rmse = float(math.sqrt(mean_squared_error(y_te, lr.predict(x_te))))
        base_rmse = float(math.sqrt(mean_squared_error(y_te, x_te[:, 0])))
        cutoff_seq = max(t_seq for _, t_seq, t_ts, _, _ in pairs_all if t_ts == cutoff_ts)
        rolling_origin.append(
            {
                "cutoff_sequence": cutoff_seq,
                "train_pairs": len(tr),
                "test_pairs": len(te),
                "persistence_rmse": round(base_rmse, 4),
                "linear_regression_rmse": round(lr_rmse, 4),
                "winner": "NAIVE_PERSISTENCE" if base_rmse <= lr_rmse else "LINEAR_REGRESSION",
            }
        )

    # 7. Sparse history sweep (keep only last k observations per track)
    sparse_sweep: list[SensitivityPoint] = []
    for k in (3, 4, 5):
        by_t: dict[str, list[ForecastInputPoint]] = defaultdict(list)
        for p in points:
            if not p.is_duplicate_flag:
                by_t[p.track_key].append(p)
        kept: list[ForecastInputPoint] = []
        for plist in by_t.values():
            ordered = sorted(plist, key=lambda x: x.run_sequence)
            kept.extend(ordered[-k:])
        sparse_sweep.append(
            _evaluate_perturbed(
                kept,
                condition="sparse_history_k",
                level_label=f"Last {k} cycles",
                level_value=float(k),
                seed=random_seed,
                repeated_splits=repeated_splits,
            )
        )

    # Track irregular intervals summary
    by_track: dict[str, list[int]] = defaultdict(list)
    for p in points:
        if not p.is_duplicate_flag and p.size_index is not None:
            by_track[p.track_key].append(p.run_sequence)
    gaps = [
        b - a
        for seqs in by_track.values()
        for a, b in zip(sorted(seqs), sorted(seqs)[1:], strict=False)
        if b > a
    ]
    irregular_gap_rate = (
        round(sum(1 for g in gaps if g > 1) / len(gaps) * 100.0, 2) if gaps else 0.0
    )

    return {
        "data_source_type": "synthetic",
        "validated_for_field_use": False,
        "random_seed": random_seed,
        "repeated_splits": repeated_splits,
        "total_input_observations": n_obs,
        "independent_assets": independent_assets,
        "irregular_interval_rate_pct": irregular_gap_rate,
        "missing_sweep": [asdict(x) for x in missing_sweep],
        "noise_sweep": [asdict(x) for x in noise_sweep],
        "outlier_sweep": [asdict(x) for x in outlier_sweep],
        "duplicate_sweep": [asdict(x) for x in duplicate_sweep],
        "temporal_holdout": {
            "train_pairs": temp_train_n,
            "test_pairs": temp_test_n,
            "models": [asdict(m) for m in temporal_metrics],
        },
        "rolling_origin_backtest": rolling_origin,
        "sparse_history_sweep": [asdict(x) for x in sparse_sweep],
        "disclaimer": (
            "Computed strictly on dimensionless synthetic fixtures. "
            "No real-world railway validation or certified Remaining Service Life (RSL)."
        ),
    }

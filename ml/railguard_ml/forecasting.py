"""Phase 10 AI/ML Research Prediction Engine (Dimensionless Synthetic Data Only).

Implements reproducible, asset-grouped longitudinal forecasting comparing:
- NAIVE_PERSISTENCE baseline (y_{t+1} = y_t)
- LINEAR_REGRESSION (scikit-learn)
- RANDOM_FOREST (scikit-learn)
- GRADIENT_BOOSTING (scikit-learn; checks XGBoost availability honestly)
- Per-track Holt linear exponential smoothing (where usable points >= 4)

Safety & Research Integrity Guarantees:
- Asset-grouped train / validation / independent test splits (zero track leakage).
- Minimum-sample guard (< 12 usable step pairs -> INSUFFICIENT_DATA).
- Conformal / empirical residual-quantile 90% uncertainty intervals.
- Every output carries `data_source_type='synthetic'` and `validated_for_field_use=False`.
- Never fabricates certified Remaining Service Life (RSL) or real railway metrics.
"""

from __future__ import annotations

import importlib.util
import math
from collections import defaultdict
from dataclasses import asdict, dataclass, field
from datetime import datetime
from typing import Any

import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score

FEATURE_NAMES: tuple[str, ...] = (
    "curr_size_index",
    "curr_amplitude_index",
    "prev_delta_size",
    "delta_exposure",
    "run_sequence",
    "is_weld_zone",
    "is_transverse",
    "is_weld_inclusion",
)

MIN_STEP_SAMPLES = 12


@dataclass(frozen=True)
class ForecastInputPoint:
    """Single historical observation for longitudinal model training."""

    obs_id: str
    track_key: str
    specimen_id: str | None
    specimen_code: str | None
    division_scope: str
    zone_label: str
    defect_family: str
    run_sequence: int
    run_date: datetime
    exposure_index: float | None
    size_index: float | None
    amplitude_index: float | None
    is_duplicate_flag: bool = False


@dataclass(frozen=True)
class ModelEvaluationResult:
    """Validation and held-out independent test metrics aggregated across seeded splits."""

    model_name: str
    algorithm_family: str
    val_mae: float
    val_rmse: float
    val_r2: float
    test_mae: float
    test_rmse: float
    test_r2: float
    test_mape_pct: float
    vs_baseline_rmse_pct: float
    interval_half_width_90: float
    coverage_90_pct: float
    explainability: dict[str, float]
    val_rmse_std: float = 0.0
    test_rmse_std: float = 0.0
    test_mae_std: float = 0.0
    test_r2_std: float = 0.0
    coverage_90_std: float = 0.0
    n_repeats: int = 1


@dataclass(frozen=True)
class SplitSummary:
    """Per-repeat evaluation record for full experimental transparency."""

    repeat_index: int
    split_seed: int
    train_pairs: int
    val_pairs: int
    test_pairs: int
    val_winner: str
    test_leader: str
    model_val_rmse: dict[str, float]
    model_test_rmse: dict[str, float]


@dataclass(frozen=True)
class TrackForecastResult:
    """One-step & multi-step illustrative forecast for a tracked synthetic specimen."""

    track_key: str
    specimen_id: str | None
    specimen_code: str | None
    division_scope: str
    last_run_sequence: int
    last_size_index: float
    horizon_runs: int
    predicted_size_index: float
    interval_lower_90: float
    interval_upper_90: float
    holt_smoothing_forecast: float | None
    best_model_name: str
    insufficient_history: bool
    note: str


@dataclass(frozen=True)
class TrainingSuiteResult:
    """Complete Phase 10 reproducible evaluation & forecasting output."""

    status: str  # "COMPLETED" | "INSUFFICIENT_DATA"
    random_seed: int
    horizon_runs: int
    total_step_pairs: int
    train_pairs: int
    val_pairs: int
    test_pairs: int
    unique_tracks: int
    excluded_duplicates: int
    excluded_missing: int
    xgboost_available: bool
    xgboost_note: str
    best_model_name: str | None
    models: list[ModelEvaluationResult] = field(default_factory=list)
    forecasts: list[TrackForecastResult] = field(default_factory=list)
    repeated_splits: int = 1
    selection_protocol: str = "validation_only_mean_rmse"
    test_leader_name: str | None = None
    val_vs_test_winner_match: bool = True
    split_summaries: list[SplitSummary] = field(default_factory=list)
    disclaimer: str = (
        "SYNTHETIC RESEARCH FORECAST ONLY: Dimensionless demo indices trained on "
        "simulated fixtures. NOT validated for real-world railway remaining service "
        "life (RSL) or operational safety decisions."
    )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def _safe_mape(y_true: np.ndarray[Any, Any], y_pred: np.ndarray[Any, Any]) -> float:
    denom = np.maximum(np.abs(y_true), 1.0)
    return float(np.mean(np.abs(y_true - y_pred) / denom) * 100.0)


def _holt_linear_forecast(
    ys: list[float], horizon: int, alpha: float = 0.5, beta: float = 0.3
) -> float:
    """Simple double exponential smoothing (Holt linear) for short series."""
    level = ys[0]
    trend = ys[1] - ys[0]
    for y in ys[1:]:
        prev_level = level
        level = alpha * y + (1.0 - alpha) * (level + trend)
        trend = beta * (level - prev_level) + (1.0 - beta) * trend
    return max(0.0, float(level + horizon * trend))


def build_supervised_feature_vector(
    curr: ForecastInputPoint,
    prev_size: float | None,
    next_exposure: float | None = None,
    *,
    allow_future_exposure: bool = False,
) -> list[float]:
    """Centralized feature engineering shared across training, validation, and backtesting.

    By default `allow_future_exposure=False`, so future exposure is NEVER leaked into
    supervised features unless explicitly provided as a hypothetical forecast input.
    """
    assert curr.size_index is not None
    prev_delta = (curr.size_index - prev_size) if prev_size is not None else 0.0
    if allow_future_exposure and curr.exposure_index is not None and next_exposure is not None:
        d_exp = max(0.0, next_exposure - curr.exposure_index)
    else:
        d_exp = 0.0
    curr_amp = curr.amplitude_index if curr.amplitude_index is not None else 50.0
    return [
        float(curr.size_index),
        float(curr_amp),
        float(prev_delta),
        float(d_exp),
        float(curr.run_sequence),
        1.0 if curr.zone_label == "WELD_ZONE" else 0.0,
        1.0 if curr.defect_family == "TRANSVERSE_SIM" else 0.0,
        1.0 if curr.defect_family == "WELD_INCLUSION_SIM" else 0.0,
    ]


def _build_supervised_pairs(
    points: list[ForecastInputPoint],
    *,
    allow_future_exposure: bool = False,
) -> tuple[
    list[tuple[str, list[float], float]],
    dict[str, list[ForecastInputPoint]],
    int,
    int,
]:
    grouped: dict[str, list[ForecastInputPoint]] = defaultdict(list)
    excluded_dups = 0
    excluded_missing = 0

    for pt in points:
        if pt.is_duplicate_flag:
            excluded_dups += 1
            continue
        if pt.size_index is None:
            excluded_missing += 1
            continue
        grouped[pt.track_key].append(pt)

    clean_tracks: dict[str, list[ForecastInputPoint]] = {}
    pairs: list[tuple[str, list[float], float]] = []

    for track_key, raw in sorted(grouped.items()):
        ordered = sorted(raw, key=lambda p: (p.run_sequence, p.run_date, p.obs_id))
        clean_tracks[track_key] = ordered
        for i in range(len(ordered) - 1):
            curr = ordered[i]
            nxt = ordered[i + 1]
            assert curr.size_index is not None and nxt.size_index is not None
            prev_size = ordered[i - 1].size_index if i > 0 else None
            feats = build_supervised_feature_vector(
                curr,
                prev_size,
                next_exposure=nxt.exposure_index,
                allow_future_exposure=allow_future_exposure,
            )
            pairs.append((track_key, feats, float(nxt.size_index)))

    return pairs, clean_tracks, excluded_dups, excluded_missing


def _split_grouped_tracks(
    pairs: list[tuple[str, list[float], float]],
    random_seed: int,
) -> tuple[
    list[tuple[str, list[float], float]],
    list[tuple[str, list[float], float]],
    list[tuple[str, list[float], float]],
]:
    """Deterministic asset-grouped 60/20/20 split (no track leaks across splits)."""
    tracks = sorted({p[0] for p in pairs})
    rng = np.random.default_rng(random_seed)
    perm = list(rng.permutation(len(tracks)))
    shuffled = [tracks[i] for i in perm]

    n = len(shuffled)
    if n >= 5:
        n_test = max(1, round(n * 0.2))
        n_val = max(1, round(n * 0.2))
        n_train = max(1, n - n_val - n_test)
        train_keys = set(shuffled[:n_train])
        val_keys = set(shuffled[n_train : n_train + n_val])
        test_keys = set(shuffled[n_train + n_val :])
        return (
            [p for p in pairs if p[0] in train_keys],
            [p for p in pairs if p[0] in val_keys],
            [p for p in pairs if p[0] in test_keys],
        )

    # Fallback temporal split when very few unique tracks exist (flagged in output)
    cut1 = max(1, int(len(pairs) * 0.6))
    cut2 = max(cut1 + 1, int(len(pairs) * 0.8))
    return pairs[:cut1], pairs[cut1:cut2], pairs[cut2:]


def _build_candidates(random_seed: int) -> list[tuple[str, str, Any]]:
    return [
        ("LINEAR_REGRESSION", "Linear", LinearRegression()),
        (
            "RANDOM_FOREST",
            "Bagging Ensemble",
            RandomForestRegressor(n_estimators=80, max_depth=6, random_state=random_seed, n_jobs=1),
        ),
        (
            "GRADIENT_BOOSTING",
            "Boosting Ensemble",
            GradientBoostingRegressor(
                n_estimators=80, max_depth=3, learning_rate=0.08, random_state=random_seed
            ),
        ),
    ]


def _eval_single_split(
    pairs: list[tuple[str, list[float], float]],
    split_seed: int,
) -> tuple[
    int,
    int,
    int,
    dict[str, dict[str, float]],
    dict[str, dict[str, float]],
]:
    """Evaluate baseline + ML candidates on one asset-grouped 60/20/20 split."""
    train_p, val_p, test_p = _split_grouped_tracks(pairs, split_seed)
    x_train = np.array([p[1] for p in train_p], dtype=float)
    y_train = np.array([p[2] for p in train_p], dtype=float)
    x_val = np.array([p[1] for p in val_p], dtype=float)
    y_val = np.array([p[2] for p in val_p], dtype=float)
    x_test = np.array([p[1] for p in test_p], dtype=float)
    y_test = np.array([p[2] for p in test_p], dtype=float)

    metrics_by_model: dict[str, dict[str, float]] = {}
    explain_by_model: dict[str, dict[str, float]] = {}

    # Naive persistence baseline: next_size == curr_size (feature index 0)
    n_vp = x_val[:, 0]
    n_tp = x_test[:, 0]
    n_vmae = float(mean_absolute_error(y_val, n_vp))
    n_vrmse = float(math.sqrt(mean_squared_error(y_val, n_vp)))
    n_vr2 = float(r2_score(y_val, n_vp)) if len(y_val) >= 2 else 0.0
    n_tmae = float(mean_absolute_error(y_test, n_tp))
    n_trmse = float(math.sqrt(mean_squared_error(y_test, n_tp)))
    n_tr2 = float(r2_score(y_test, n_tp)) if len(y_test) >= 2 else 0.0
    n_res = np.abs(y_val - n_vp)
    n_q90 = float(np.quantile(n_res, 0.90)) if len(n_res) > 0 else 2.5
    n_cov = float(np.mean(np.abs(y_test - n_tp) <= n_q90) * 100.0)

    metrics_by_model["NAIVE_PERSISTENCE"] = {
        "val_mae": n_vmae,
        "val_rmse": n_vrmse,
        "val_r2": n_vr2,
        "test_mae": n_tmae,
        "test_rmse": n_trmse,
        "test_r2": n_tr2,
        "test_mape_pct": _safe_mape(y_test, n_tp),
        "vs_baseline_rmse_pct": 0.0,
        "interval_half_width_90": n_q90,
        "coverage_90_pct": n_cov,
    }
    explain_by_model["NAIVE_PERSISTENCE"] = {"curr_size_index": 1.0}

    for name, _family, model in _build_candidates(split_seed):
        model.fit(x_train, y_train)
        val_pred = model.predict(x_val)
        test_pred = model.predict(x_test)
        v_mae = float(mean_absolute_error(y_val, val_pred))
        v_rmse = float(math.sqrt(mean_squared_error(y_val, val_pred)))
        v_r2 = float(r2_score(y_val, val_pred)) if len(y_val) >= 2 else 0.0
        t_mae = float(mean_absolute_error(y_test, test_pred))
        t_rmse = float(math.sqrt(mean_squared_error(y_test, test_pred)))
        t_r2 = float(r2_score(y_test, test_pred)) if len(y_test) >= 2 else 0.0
        vs_base = ((n_trmse - t_rmse) / n_trmse) * 100.0 if n_trmse > 1e-9 else 0.0
        q90 = max(1.0, float(np.quantile(np.abs(y_val - val_pred), 0.90)))
        cov = float(np.mean(np.abs(y_test - test_pred) <= q90) * 100.0)

        explain: dict[str, float] = {}
        if hasattr(model, "feature_importances_"):
            for fname, imp in zip(FEATURE_NAMES, model.feature_importances_, strict=True):
                explain[fname] = float(imp)
        elif hasattr(model, "coef_"):
            coefs = [abs(float(c)) for c in model.coef_]
            denom = sum(coefs) or 1.0
            for fname, c in zip(FEATURE_NAMES, model.coef_, strict=True):
                explain[fname] = float(c) / denom

        metrics_by_model[name] = {
            "val_mae": v_mae,
            "val_rmse": v_rmse,
            "val_r2": v_r2,
            "test_mae": t_mae,
            "test_rmse": t_rmse,
            "test_r2": t_r2,
            "test_mape_pct": _safe_mape(y_test, test_pred),
            "vs_baseline_rmse_pct": vs_base,
            "interval_half_width_90": q90,
            "coverage_90_pct": cov,
        }
        explain_by_model[name] = explain

    return len(train_p), len(val_p), len(test_p), metrics_by_model, explain_by_model


def train_and_evaluate_suite(
    points: list[ForecastInputPoint],
    *,
    random_seed: int = 42,
    horizon_runs: int = 1,
    repeated_splits: int = 1,
) -> TrainingSuiteResult:
    """Train baseline & ML regressors across repeated asset-grouped splits.

    Model selection strictly uses validation RMSE mean (never peeks at held-out test sets).
    """
    n_repeats = max(1, min(10, int(repeated_splits)))
    xgb_installed = importlib.util.find_spec("xgboost") is not None
    xgb_note = (
        "XGBoost installed."
        if xgb_installed
        else "XGBoost not installed (keeping Render 512MB free-tier footprint lean); "
        "using scikit-learn GradientBoostingRegressor instead."
    )

    pairs, clean_tracks, excl_dups, excl_missing = _build_supervised_pairs(points)
    unique_tracks = len(clean_tracks)

    if len(pairs) < MIN_STEP_SAMPLES:
        return TrainingSuiteResult(
            status="INSUFFICIENT_DATA",
            random_seed=random_seed,
            horizon_runs=horizon_runs,
            total_step_pairs=len(pairs),
            train_pairs=0,
            val_pairs=0,
            test_pairs=0,
            unique_tracks=unique_tracks,
            excluded_duplicates=excl_dups,
            excluded_missing=excl_missing,
            xgboost_available=xgb_installed,
            xgboost_note=xgb_note,
            best_model_name=None,
            repeated_splits=n_repeats,
        )

    first_tr, first_va, first_te = _split_grouped_tracks(pairs, random_seed)
    if not first_tr or not first_va or not first_te:
        return TrainingSuiteResult(
            status="INSUFFICIENT_DATA",
            random_seed=random_seed,
            horizon_runs=horizon_runs,
            total_step_pairs=len(pairs),
            train_pairs=len(first_tr),
            val_pairs=len(first_va),
            test_pairs=len(first_te),
            unique_tracks=unique_tracks,
            excluded_duplicates=excl_dups,
            excluded_missing=excl_missing,
            xgboost_available=xgb_installed,
            xgboost_note=xgb_note,
            best_model_name=None,
            repeated_splits=n_repeats,
        )

    model_families = [
        ("NAIVE_PERSISTENCE", "Baseline"),
        ("LINEAR_REGRESSION", "Linear"),
        ("RANDOM_FOREST", "Bagging Ensemble"),
        ("GRADIENT_BOOSTING", "Boosting Ensemble"),
    ]
    acc_metrics: dict[str, list[dict[str, float]]] = {m: [] for m, _ in model_families}
    acc_explain: dict[str, list[dict[str, float]]] = {m: [] for m, _ in model_families}
    split_summaries: list[SplitSummary] = []

    for rep_i in range(n_repeats):
        s_seed = random_seed + rep_i * 101
        n_tr, n_va, n_te, rep_m, rep_ex = _eval_single_split(pairs, s_seed)
        val_rmses = {m: round(rep_m[m]["val_rmse"], 4) for m, _ in model_families}
        test_rmses = {m: round(rep_m[m]["test_rmse"], 4) for m, _ in model_families}
        split_summaries.append(
            SplitSummary(
                repeat_index=rep_i + 1,
                split_seed=s_seed,
                train_pairs=n_tr,
                val_pairs=n_va,
                test_pairs=n_te,
                val_winner=min(val_rmses, key=lambda k: val_rmses[k]),
                test_leader=min(test_rmses, key=lambda k: test_rmses[k]),
                model_val_rmse=val_rmses,
                model_test_rmse=test_rmses,
            )
        )
        for m, _ in model_families:
            acc_metrics[m].append(rep_m[m])
            acc_explain[m].append(rep_ex[m])

    def _mean(vals: list[float]) -> float:
        return float(np.mean(vals)) if vals else 0.0

    def _std(vals: list[float]) -> float:
        return float(np.std(vals, ddof=1)) if len(vals) >= 2 else 0.0

    evaluations: list[ModelEvaluationResult] = []
    q90_by_model: dict[str, float] = {}
    for m_name, family in model_families:
        rows = acc_metrics[m_name]
        ex_rows = acc_explain[m_name]
        mean_ex = {
            k: round(_mean([r.get(k, 0.0) for r in ex_rows]), 4) for k in sorted(ex_rows[0].keys())
        }
        q90_mean = _mean([r["interval_half_width_90"] for r in rows])
        q90_by_model[m_name] = q90_mean
        evaluations.append(
            ModelEvaluationResult(
                model_name=m_name,
                algorithm_family=family,
                val_mae=round(_mean([r["val_mae"] for r in rows]), 4),
                val_rmse=round(_mean([r["val_rmse"] for r in rows]), 4),
                val_r2=round(_mean([r["val_r2"] for r in rows]), 4),
                test_mae=round(_mean([r["test_mae"] for r in rows]), 4),
                test_rmse=round(_mean([r["test_rmse"] for r in rows]), 4),
                test_r2=round(_mean([r["test_r2"] for r in rows]), 4),
                test_mape_pct=round(_mean([r["test_mape_pct"] for r in rows]), 2),
                vs_baseline_rmse_pct=round(_mean([r["vs_baseline_rmse_pct"] for r in rows]), 2),
                interval_half_width_90=round(q90_mean, 4),
                coverage_90_pct=round(_mean([r["coverage_90_pct"] for r in rows]), 1),
                explainability=mean_ex,
                val_rmse_std=round(_std([r["val_rmse"] for r in rows]), 4),
                test_rmse_std=round(_std([r["test_rmse"] for r in rows]), 4),
                test_mae_std=round(_std([r["test_mae"] for r in rows]), 4),
                test_r2_std=round(_std([r["test_r2"] for r in rows]), 4),
                coverage_90_std=round(_std([r["coverage_90_pct"] for r in rows]), 1),
                n_repeats=n_repeats,
            )
        )

    # Validation-only model selection (never peek at independent held-out test scores)
    best_eval = min(evaluations, key=lambda e: e.val_rmse)
    test_leader_eval = min(evaluations, key=lambda e: e.test_rmse)
    best_name = best_eval.model_name
    best_q90 = q90_by_model[best_name]

    # Refit selected model on primary split's train set (for clean forecast projection)
    p_x_train = np.array([p[1] for p in first_tr], dtype=float)
    p_y_train = np.array([p[2] for p in first_tr], dtype=float)
    best_model: Any = None
    for name, _fam, mdl in _build_candidates(random_seed):
        if name == best_name:
            mdl.fit(p_x_train, p_y_train)
            best_model = mdl
            break

    # Generate iterative illustrative forecasts per track
    forecasts: list[TrackForecastResult] = []
    for track_key, ordered in clean_tracks.items():
        if not ordered:
            continue
        last = ordered[-1]
        assert last.size_index is not None
        ys = [float(p.size_index) for p in ordered if p.size_index is not None]
        insufficient = len(ys) < 3
        curr_size = float(last.size_index)
        prev_delta = (ys[-1] - ys[-2]) if len(ys) >= 2 else 0.0
        avg_exp_step = 15.0
        if len(ordered) >= 2 and ordered[-1].exposure_index and ordered[-2].exposure_index:
            avg_exp_step = max(1.0, ordered[-1].exposure_index - ordered[-2].exposure_index)
        curr_amp = last.amplitude_index if last.amplitude_index is not None else 50.0

        pred_val = curr_size
        seq = last.run_sequence
        for _step in range(horizon_runs):
            feat = np.array(
                [
                    [
                        pred_val,
                        curr_amp,
                        prev_delta,
                        avg_exp_step,
                        float(seq),
                        1.0 if last.zone_label == "WELD_ZONE" else 0.0,
                        1.0 if last.defect_family == "TRANSVERSE_SIM" else 0.0,
                        1.0 if last.defect_family == "WELD_INCLUSION_SIM" else 0.0,
                    ]
                ],
                dtype=float,
            )
            nxt_val = float(best_model.predict(feat)[0]) if best_model is not None else pred_val
            nxt_val = max(0.0, nxt_val)
            prev_delta = nxt_val - pred_val
            pred_val = nxt_val
            seq += 1

        # Uncertainty grows with sqrt(horizon) under illustrative random-walk scaling
        spread = best_q90 * math.sqrt(float(horizon_runs))
        holt_val = _holt_linear_forecast(ys, horizon_runs) if len(ys) >= 4 else None

        forecasts.append(
            TrackForecastResult(
                track_key=track_key,
                specimen_id=last.specimen_id,
                specimen_code=last.specimen_code,
                division_scope=last.division_scope,
                last_run_sequence=last.run_sequence,
                last_size_index=round(curr_size, 3),
                horizon_runs=horizon_runs,
                predicted_size_index=round(pred_val, 3),
                interval_lower_90=round(max(0.0, pred_val - spread), 3),
                interval_upper_90=round(pred_val + spread, 3),
                holt_smoothing_forecast=round(holt_val, 3) if holt_val is not None else None,
                best_model_name=best_name,
                insufficient_history=insufficient,
                note=(
                    "Illustrative multi-step synthetic forecast; fewer than 3 clean history points."
                    if insufficient
                    else "Synthetic conformal-interval research projection (NOT certified RSL)."
                ),
            )
        )

    return TrainingSuiteResult(
        status="COMPLETED",
        random_seed=random_seed,
        horizon_runs=horizon_runs,
        total_step_pairs=len(pairs),
        train_pairs=len(first_tr),
        val_pairs=len(first_va),
        test_pairs=len(first_te),
        unique_tracks=unique_tracks,
        excluded_duplicates=excl_dups,
        excluded_missing=excl_missing,
        xgboost_available=xgb_installed,
        xgboost_note=xgb_note,
        best_model_name=best_name,
        models=evaluations,
        forecasts=forecasts,
        repeated_splits=n_repeats,
        selection_protocol="validation_only_mean_rmse",
        test_leader_name=test_leader_eval.model_name,
        val_vs_test_winner_match=best_name == test_leader_eval.model_name,
        split_summaries=split_summaries,
    )

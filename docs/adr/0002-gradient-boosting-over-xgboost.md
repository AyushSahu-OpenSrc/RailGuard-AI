# ADR-0002: Using `GradientBoostingRegressor` Instead of `XGBoost` as Default Boosting Model

**Status:** Accepted  
**Date:** 2026-12-30  
**Scope:** Phase 10 AI/ML Research Prediction Engine ([forecasting.py](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/ml/railguard_ml/forecasting.py))

## Context
The PS 07 Phase 10 roadmap mentions evaluating `XGBoost` if suitable alongside Linear Regression and Random Forest baselines. RailGuard AI targets a **zero-paid-cost deployment** on Render's free web service tier (`512 MB RAM`, `~0.1 CPU`).

## Decision
Use **`scikit-learn`'s `GradientBoostingRegressor`** as the default deterministic boosting regressor, while keeping an explicit runtime capability probe (`importlib.util.find_spec("xgboost") is not None`) that reports `XGBoost` availability transparently in API responses and the UI.

## Rationale
1. **Memory & Wheel Footprint:** `XGBoost` adds ~100–250 MB of native compiled libraries and OpenMP runtime overhead, pushing free-tier build/runtime memory close to Render's 512 MB limit. `scikit-learn` is already required for `LinearRegression`, `RandomForestRegressor`, and evaluation metrics.
2. **Dataset Scale:** On synthetic longitudinal fixtures (typically 20–500 step pairs), `GradientBoostingRegressor` trains deterministically in `< 50 ms` with competitive accuracy and exact reproducibility via `random_state`.
3. **Cross-Platform Reliability:** Avoids OpenMP / `libgomp` wheel conflicts across Windows dev machines, Linux CI, and Render build images.
4. **Honest Reporting:** The platform never pretends `GradientBoostingRegressor` is `XGBoost`; the model name is recorded verbatim and the substitution rationale is shown directly in the ML Predictions dashboard.

## When to Revisit
Once authorized, large-scale Indian Railways USFD datasets (`> 50,000` observations) are available on dedicated compute with sufficient memory, `XGBoost` or `LightGBM` can be benchmarked cleanly via optional dependency group `ml[boost]`.

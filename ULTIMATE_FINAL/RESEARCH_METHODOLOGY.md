# RailGuard AI — Research Methodology & Limitations

## 1. Synthetic Data Generation Protocol
- Configurable **Small (`8×4`)**, **Medium (`20×6`)**, and **Large (`40×8`)** experiments with deterministic `random_seed`.
- Five fictional growth regimes: `LINEAR_STEADY`, `ACCELERATING_QUADRATIC`, `STEP_JUMP`, `PLATEAU_STABLE`, `NOISY_VOLATILE`.
- Controlled missing values (`NULL`, never fabricated), duplicate candidates, measurement noise (`noise_scale`), and simulated zone-label drift (`inconsistency_rate`).
- All units are **dimensionless synthetic indices** — never real railway measurements.

## 2. Successive Inspection Matching & Statistical Trends
- Compares **Exact ID**, **Greedy Proximity**, and **Optimal Hungarian** assignment with competing-candidate ambiguity flagging.
- Computes non-parametric **Theil-Sen slope**, **Mann-Kendall significance** (`alpha=0.05`), and **two-sided CUSUM** change-point detection.

## 3. Leakage-Free Repeated Asset-Grouped ML Evaluation
- Evaluates **Naive Persistence** (baseline), **Linear Regression**, **Random Forest**, and **Gradient Boosting** (`XGBoost` substituted for Render 512 MB free-tier reliability; see `docs/adr/0002-gradient-boosting-over-xgboost.md`).
- Uses `5×` repeated deterministic **asset-grouped `60/20/20` splits** (`seed_k = random_seed + k * 101`) so the same track never leaks across train/validation/test.
- **Model selection uses validation RMSE mean exclusively.** Held-out test splits are never used for tuning or selection.
- Reports `mean ± std` variability, R², baseline improvement (`vs_baseline_rmse_pct`), and conformal-style **90% empirical residual-quantile intervals**.

## 4. Explicit Limitations
- Synthetic fixtures only; **not** calibrated against authorized Indian Railways USFD datasets.
- **Not** certified remaining service life (RSL) or operational safety guidance.
- Deterministic local advisory agents (`llm_used=false`, `0` paid API calls); human review is mandatory.

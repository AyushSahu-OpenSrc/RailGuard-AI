# RailGuard AI — Final Release Test & Delivery Report (`v1.0.0`)

**Project:** RailGuard AI  
**Problem Statement:** PS 07 – Defect Growth Propagation Analysis in Rails and Welds  
**Date:** 2026-12-30  
**Delivery Archive:** `RailGuard_AI_Final.zip`  

> **Integrity Notice:** All records, benchmarks, 3D Digital Twin visuals, and PDF/CSV/JSON reports are generated from **clearly labelled synthetic research data**. Live Render deployment, GitHub remote push (`AyushSahu-OpenSrc`), and independent Indian Railways / RDSO validation are **not claimed** and remain pending external authorization/data.

---

## 1. Final Quality & Security Verification

| Suite | Scope / Command | Actual Result |
| :--- | :--- | :--- |
| Ruff Lint & Format (Backend) | `ruff check` / `ruff format --check` | **0 errors** (`59` files formatted; all `E501` fixed) |
| Ruff Lint & Format (ML) | `ruff check` / `ruff format --check` | **0 errors** (`8` files formatted) |
| `mypy --strict` (Backend + ML) | `app` (`41` files) + `railguard_ml` (`4` files) | **0 issues across `45` files** |
| Security SAST (`bandit`) | `bandit -r app -ll` | **0 Medium / 0 High** (`8,827` LOC; `1` Low info) |
| Combined Pytest (`ml` + `backend`) | `pytest ml backend -q` | **38 passed, 1 warning in 45.94s** |
| Alembic Migrations | `upgrade head` (`0001`→`0007`) → `downgrade 0006` → `upgrade head` | **Passed** |
| `render.yaml` Validation | YAML parse, free plan, `/healthz`, env invariants, security headers | **Passed** (`railguard-ai-api`, `railguard-ai-web`) |
| Frontend Lint & Types | `eslint . --max-warnings 0` / `tsc --noEmit` (`Node v22.24.0`) | **0 errors, 0 warnings** |
| Frontend Unit Tests | `vitest run` | **6 passed in 2.33s** |
| Frontend Prod Build | `tsc -b && vite build` | **Passed in 13.43s** (code-split) |
| Live Prod Preview UI Sweep | `vite preview` + FastAPI (`16` pages desktop & `390px` mobile) | **Passed** (`errors: []`, `overflowIssues: []`, `bodyLum: 0.972`, `asideLum: 1.000`) |

### Starlette / `httpx` Compatibility Warning Investigation
- Installed versions: `fastapi 0.170.4`, `starlette 1.11.2`, `httpx 0.29.0`.
- Cause: `starlette.testclient.TestClient` emits a **test-only** deprecation notice recommending `httpx2`.
- Decision: **No forced dependency upgrade** — FastAPI/uvicorn production runtime is unaffected, and keeping verified pinned versions prevents destabilization before final release.

### `GradientBoostingRegressor` vs `XGBoost` Decision
Documented formally in [ADR-0002](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/adr/0002-gradient-boosting-over-xgboost.md): avoids ~100–250 MB native OpenMP wheels to keep Render's 512 MB free tier reliable, runs deterministically in `< 50 ms` on research datasets, and preserves an honest runtime capability probe (`xgboost_available: false`).

---

## 2. Optimized Vite Code-Splitting Breakdown (`frontend/dist/`)

Initial app shell JS reduced by **~82%** (from `798.76 kB` down to `144.03 kB` + `138.90 kB` shared React vendor):

| Chunk | Raw Size | Gzip Size | Loading Strategy |
| :--- | ---: | ---: | :--- |
| `index.html` | `1.15 kB` | `0.64 kB` | Eager |
| `index-*.css` | `35.82 kB` | `6.97 kB` | Eager |
| `index-*.js` (app shell) | `144.03 kB` | `30.88 kB` | Eager |
| `vendor-react-*.js` | `138.90 kB` | `44.77 kB` | Eager (cached) |
| `rolldown-runtime-*.js` | `0.77 kB` | `0.44 kB` | Eager |
| `AgentsView-*.js` | `6.23 kB` | `2.41 kB` | Lazy |
| `ReportsView-*.js` | `6.64 kB` | `2.39 kB` | Lazy |
| `DigitalTwinView-*.js` | `10.08 kB` | `3.88 kB` | Lazy |
| `PredictionsView-*.js` | `11.41 kB` | `3.56 kB` | Lazy |
| `ComparisonDashboardView-*.js` | `18.07 kB` | `4.75 kB` | Lazy |
| `TrendAnalysisView-*.js` | `30.48 kB` | `7.41 kB` | Lazy |
| `vendor-recharts-*.js` | `467.55 kB` | `129.23 kB` | Lazy (analytics tabs only) |
| `vendor-three-*.js` | `594.94 kB` | `147.94 kB` | Lazy (Digital Twin 3D only) |

---

## 3. Re-Run Synthetic Model Benchmarks (`SYNTHETIC EVALUATION ONLY`)

### Phase 10 Forecasting (`12` virtual specimens × `6` runs = `60` pairs; `40/10/10` asset-grouped split; seed `42`)
| Model | Val MAE | Val RMSE | Test MAE | Test RMSE | Test R² | vs Baseline RMSE | 90% CI Coverage |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `NAIVE_PERSISTENCE` | `5.0800` | `5.5670` | `5.0800` | `5.2309` | `0.5219` | `0.00%` | `100.0%` |
| `LINEAR_REGRESSION` | `1.6199` | `1.9027` | `1.0975` | `1.3973` | `0.9659` | **`-73.29%`** | `100.0%` |
| `RANDOM_FOREST` | `1.9228` | `2.2901` | `1.7286` | `2.1414` | `0.9199` | `-59.06%` | `80.0%` |
| `GRADIENT_BOOSTING` | `1.5313` | `1.9373` | `2.0303` | `2.3029` | `0.9073` | `-55.97%` | `80.0%` |

### Phase 07 Spatial Matching (`8` pairs, shifted `+0.4` chainage, `2` missing specimen refs)
| Algorithm | Precision | Recall | F1 | False Match Rate | Unmatched Rate | TP / FN |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| `EXACT_ID` | `1.00` | `0.75` | `0.8571` | `0.00` | `0.40` | `6 / 2` |
| `GREEDY_PROXIMITY` | `1.00` | `1.00` | `1.0000` | `0.00` | `0.00` | `8 / 0` |
| `OPTIMAL_HUNGARIAN` | `1.00` | `1.00` | `1.0000` | `0.00` | `0.00` | `8 / 0` |

> **Warning:** Synthetic benchmarks verify algorithmic correctness and pipeline wiring only. They **do not** represent real-world railway USFD accuracy.

---

## 4. Screenshots & Remaining External Blockers
- Final verified production screenshots (`16` pages) are bundled directly inside `docs/screenshots/`.
- **GitHub Push Blocker:** Windows Credential Manager caches only `RajRai77`; authenticate `AyushSahu-OpenSrc` interactively to integrate `origin/main` (`3f6718dfbb8662adfa309cb92fae9a320259452c`) without force-push.
- **Render Deployment Blocker:** No Render CLI/API token configured locally; deploy via `render.yaml` inside Raj's authorized Render workspace.
- **Live PostgreSQL & Real Data:** Neon PostgreSQL live migration validation and authorized Indian Railways / RDSO USFD datasets remain pending.

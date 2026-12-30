# RailGuard AI — Competition-Ready Verification & Sensitivity Report

- **Project:** RailGuard AI (`v1.0.0`) — PS 07: Defect Growth Propagation Analysis in Rails and Welds
- **Verified Timestamp:** `2026-12-30T19:02:28.430Z`
- **Backup Branch:** `backup/platinum-0e1364d`
- **Verified Stack Versions (`frontend/package.json`):** React `^18.3.1`, React DOM `^18.3.1`, Vite `^8.4.6`, TypeScript `^5.7.2`, Three.js `^0.188.0`, Recharts `^3.11.3`, Tailwind CSS `^3.4.17`, Vitest `^5.1.2`

## 1. Automated Quality Gates

### Backend & ML
- `ruff check ml backend/app`: **PASS**
- `mypy --config-file backend/pyproject.toml backend/app ml/railguard_ml`: **PASS** (`0 issues in 47 source files`)
- `bandit -r backend/app -ll -q`: **PASS**
- `pytest ml backend -q`: **41 passed** + `pytest ml/tests/test_sensitivity.py -q`: **1 passed** (**42 / 42 passed**, 1 test-only `StarletteDeprecationWarning` for `httpx2`)

### Frontend
- `eslint . --max-warnings 0`: **PASS**
- `tsc --noEmit`: **PASS**
- `vitest run --testTimeout=60000`: **PASS** (`6 / 6` passed in `24.29s`)
- `tsc -b && vite build`: **PASS** (`653` modules transformed in `10.01s`)

### Strict Exact-Assertion Playwright (`verify_competition.mjs` → `competition_playwright_results.json`)
- **Total Checks:** `12` · **Passed:** `12`
- **Exact Cycle Handoff:** `RUN-DBAD97-CR-03` === `RUN-DBAD97-CR-03`
- **Exact Dual 3D Camera Sync:** `3.90,2.25,4.50` → `-4.47,-1.20,3.60` (both viewports identical!)
- **12-Step Judge Mode:** All `12 / 12` steps verified identically on `SYN-303-DBAD97`
- **PDF Verification:** `MDL-F1BE3E12_model.pdf` (`52,729` B) — exact `SYN-303-DBAD97`, `MDL-F1BE3E12`, `AGT-7EB06CAA`, zero `SKIPPED`
- **8 Responsive Viewports (`1920`, `1440`, `1366`, `1024`, `768`, `430`, `390`, `360`):** `overflow: false`, `bodyLum: 0.971`, `asideLum: 1`
- **Console Errors:** `0` unexpected (`expectedAuthProbeErrors`: `2` pre-login `401` checks) · **Failed Requests:** `0`
- **Performance:** TTFB `48 ms`, DOMContentLoaded `551 ms`, Load `556 ms`

## 2. Live Computed ML Sensitivity Results (`SYN-303-DBAD97`, seed `42`, `40` independent assets)

### Chronological Temporal Holdout (`235` train / `40` test pairs)
| Model | RMSE | MAE | R² | Fit Time (ms) |
|---|---:|---:|---:|---:|
| **`NAIVE_PERSISTENCE`** (beats ML!) | **`5.76`** | **`4.14`** | **`0.945`** | `0.0` |
| `RANDOM_FOREST` | `6.79` | `5.49` | `0.923` | `163.3` |
| `GRADIENT_BOOSTING` | `6.93` | `5.43` | `0.920` | `105.1` |
| `LINEAR_REGRESSION` | `7.15` | `5.60` | `0.915` | `1.9` |

### Missing Observation Sweep (`0% → 30%`)
| Missing Rate | Usable Pairs | Best Model | Test RMSE | 90% Coverage |
|---|---:|---|---:|---:|
| `0%` | `275` | `LINEAR_REGRESSION` | `8.32` | `84.3%` |
| `5%` | `260` | `LINEAR_REGRESSION` | `8.46` | `83.0%` |
| `10%` | `247` | `LINEAR_REGRESSION` | `8.70` | `80.2%` |
| `20%` | `208` | `LINEAR_REGRESSION` | `9.85` | `80.0%` |
| `30%` | `169` | `LINEAR_REGRESSION` | `9.23` | `75.9%` |

### Noise, Outlier & Duplicate Safeguard Sweeps
- **Noise (`σ=0.0 → 6.0`):** RMSE `8.32 → 8.30 → 9.21 → 10.85` · Interval half-width `11.70 → 11.47 → 13.70 → 14.29`.
- **Outliers (`0% → 5% → 10%`):** RMSE `8.32 → 10.10 → 11.17`.
- **Duplicates (`5%`, `10%`):** **`275` pairs, `8.32` RMSE** (identical to `0%` — duplicate exclusion verified mathematically!).

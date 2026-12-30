# RailGuard AI — Phase 08 Report

**Phase:** Phase 08 – Defect Growth Trend Analysis & Statistical Change Detection  
**Status:** Complete & Verified Locally (Awaiting Approval for Phase 09 & Remote Integration)  
**Date:** 2026-12-30  
**Backup Branch:** `backup/phase-07-d1aa345` (preserved intact at `d1aa345`)  
**Remote Push:** **NOT pushed** (awaiting local `AyushSahu-OpenSrc` authentication to integrate with `origin/main` `3f6718dfbb8662adfa309cb92fae9a320259452c`)  

## 1. Deliverables Completed

### Statistical Growth & Change-Detection Engine ([trends.py](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/ml/railguard_ml/trends.py))
- Pure-Python, zero-extra-dependency longitudinal analytics module implementing:
  - **Series hygiene & minimum-observation guard:** Excludes duplicate-flagged and missing-size records from regression while counting and reporting exclusions (`excluded_duplicates`, `excluded_missing`). Tracks with `< 3` usable points are strictly classified as `INSUFFICIENT_DATA`.
  - **Step-by-step growth rates:** `Δsize / run`, `Δsize / 90 days`, `Δsize / exposure_index`, and `Δamplitude / run`, each checked against a configurable dimensionless `noise_floor`.
  - **Robust trend estimation:** Ordinary Least Squares (OLS slope, intercept, `R²`, residual `σ`), non-parametric **Theil-Sen median pairwise slope**, and tie-corrected **Mann-Kendall monotonic trend test** (`S`, `Z`, two-sided `p`-value via `math.erfc`).
  - **Two complementary statistical change detectors:**
    1. Two-sided **CUSUM / Page-Hinkley** step detector (`POSITIVE_STEP_JUMP`, `NEGATIVE_STEP_DROP`).
    2. Acceleration-shift detector (`ACCELERATION_SHIFT`) and **MAD-based modified Z-score** outlier detector (`DELTA_OUTLIER`).
  - **Transparent trend classification:** `ACCELERATING_GROWTH`, `STEADY_GROWTH`, `POSSIBLE_GROWTH_NOISY`, `STABLE_WITHIN_NOISE`, `DECREASING_OR_ARTIFACT`, `VOLATILE_OR_ANOMALOUS`, and `INSUFFICIENT_DATA`.
  - **Illustrative Severity Transition Matrix:** Counts and row-normalized probabilities across `OBS_DEMO → REM_DEMO → IMR_DEMO → UNKNOWN_DEMO` (explicitly marked as illustrative bins, not statutory railway safety thresholds).
  - **Cohort Summaries:** Aggregated track counts, growth counts, change-event tracks, escalations, and mean/median Theil-Sen slopes by `defect_family`, `zone_label`, and `specimen_type`.

### Database Migration & APIs
- [0006_phase08_trends.py](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/backend/alembic/versions/0006_phase08_trends.py) & [trends.py (ORM)](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/backend/app/models/trends.py): `trend_analysis_runs` and `trend_track_results` (upgrade → downgrade `0005_phase07_comparison` → upgrade tested cleanly).
- [trends.py (API)](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/backend/app/api/trends.py):
  - `POST /api/v1/trends/run` (`analysis:read`, ABAC division scoped, audited)
  - `GET /api/v1/trends` & `GET /api/v1/trends/{run_id}` (filters: `classification`, `change_only`, `search`)
  - `POST /api/v1/trends/{run_id}/tracks/{track_id}/flag-review` (`review:write`, audited; creates `HumanReviewRecord` **without mutating raw observations**)
  - `GET /api/v1/trends/{run_id}/export` (formula-injection-safe CSV & structured JSON with mandatory `SYNTHETIC RESEARCH DATA ONLY` header)
- Platform metadata updated to `version: "0.8.0"`, `phase: "phase-08-growth-trends"`.

### Light Glassmorphism UI ([TrendAnalysisView.tsx](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/frontend/src/components/TrendAnalysisView.tsx))
- Added **Trend Analysis** navigation item (`analysis:read` gated) in [App.tsx](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/frontend/src/App.tsx) with `TrendIcon`.
- **4 interactive tabs:**
  1. `Overview & Tracks`: Batch/division/grouping controls, configurable `Noise Floor`, `Change Threshold`, `Alpha (α)`, CSV/JSON exports, 5 pastel KPI cards, searchable/filterable track classification table.
  2. `Track Time Series`: Recharts `ComposedChart` (`Size Index`, `Amplitude Index`, dashed lavender `OLS Trend Line`, shaded pastel blue `Noise Envelope` band), step-by-step delta table, statistical readout (`Theil-Sen`, `OLS R²`, `MK Z/p`, `Slope/Exp`, `Residual σ`, `Total Δ`), detected change-event cards, and Human Review Escalation form.
  3. `Transitions & Cohorts`: Pastel heatmap **Illustrative Demo Severity Transition Matrix** + Recharts cohort slope comparison `BarChart` (`defect_family`, `zone_label`, `specimen_type`).
  4. `Analysis History`: Traceable history of saved trend runs with one-click reload.

## 2. Visual QA Bugs Caught & Fixed

During live Playwright visual QA inspection, three polish defects were discovered and fixed before final verification:
1. **Mid-draw Recharts animation clipping (`02_trends_series_desktop.png`):** Lines stopped mid-animation on tab switch. Fixed by setting `isAnimationActive={false}` on `<Area>`, `<Line>`, and `<Bar>` for immediate, crisp rendering.
2. **Axis-label / Legend overlap (`03_trends_cohorts_desktop.png`):** Angled `WELD_INCLUSION` tick label overlapped the bottom legend. Fixed by moving `<Legend>` to `verticalAlign="top"` with clean horizontal labels.
3. **Uppercase Greek symbol rendering (`02_trends_series_desktop.png`):** Tailwind `uppercase` converted lowercase `σ` into `Σ` (`RESIDUAL Σ`). Fixed by wrapping `σ` in `<span className="normal-case">σ</span>`.

## 3. Verification Evidence

| Suite | Check | Result |
| :--- | :--- | :--- |
| ML (`railguard_ml`) | `ruff check` / `mypy --strict` / `pytest` | Passed (`10 passed` total across `test_matching`, `test_provenance`, `test_trends`) |
| Backend | `alembic` `upgrade head` → `downgrade 0005` → `upgrade head` | Passed |
| Backend | `ruff check` / `ruff format --check` | Passed (`52` files formatted) |
| Backend | `mypy app` (`strict = true`) | Passed (`0` issues across `36` source files) |
| Backend | `bandit -r app -ll` | Passed (`0` Medium/High issues across `7,457` LOC) |
| Backend | `pytest` (`9.2.0`) | Passed (`35 passed` combined ML + backend; 1 Starlette `httpx2` deprecation warning) |
| Frontend (`Node v22.24.0`) | `eslint --max-warnings 0` / `tsc --noEmit` | Passed |
| Frontend (`Node v22.24.0`) | `vitest run` | Passed (`6 passed`) |
| Frontend (`Node v22.24.0`) | `vite build` | Passed (`dist/` built cleanly; ~776 kB JS chunk notice noted for Phase 11/16 code-splitting) |
| Playwright E2E Visual QA | Desktop (`1440×900`), Tablet (`834×1194`), Mobile (`390×844`) | Passed (`errors: []`, `overflowIssues: []`, `bodyLum: 0.97`, `asideLum: 1.00`) |

## 4. Known Limitations & Remaining Items

- **Synthetic Evaluation Only:** All slopes, Mann-Kendall `p`-values, CUSUM jumps, and `OBS_DEMO → REM_DEMO → IMR_DEMO` transition matrices are computed on synthetic dimensionless fixtures — **not** validated real-world USFD defect propagation data.
- **Minor Visual Enhancement Noted:** Red `<ReferenceDot>` markers on the `ComposedChart` are subtle/hidden behind the `Size Index` line series; all change events remain prominently listed in the side panel and per-step noise table.
- **Bundle Size Notice:** Single JS chunk is ~776 kB (~209 kB gzipped) with Recharts included; lazy route code-splitting is planned alongside Three.js in Phase 11/16.
- **GitHub Remote Sync Pending:** Commits remain local until `AyushSahu-OpenSrc` is authenticated in Windows Credential Manager to safely integrate with `origin/main` (`3f6718dfbb8662adfa309cb92fae9a320259452c`).
- **Phase 08 Scope Boundary:** Phase 09 (Design System & Frontend Shell Consolidation), Phase 11 (3D Digital Twin), Phases 12–13 (ML forecasting & RSL), and Phase 14 (Agentic AI) have **not** been started.

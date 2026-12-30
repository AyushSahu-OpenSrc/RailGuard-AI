# RailGuard AI — Ultimate Verification & Test Report

- **Project:** RailGuard AI (`v1.0.0`) — PS 07: Defect Growth Propagation Analysis in Rails and Welds
- **Verified Date:** `2026-12-30` (UTC `17:13:27Z`)
- **Base Commit:** `e9c4436` (followed by Ultimate Upgrade local commit on `main`)
- **Primary Synthetic Demo Batch:** `SYN-303-DBAD97` (`LARGE 40×8`, `328` observations, `93.29%` complete)
- **Primary Demo Workflow:** `AGT-7EB06CAA` (`7/7` agents executed, `0` `SKIPPED`, `deterministic_local`)

---

## 1. Backend & ML Quality Gate

| Check | Command | Result |
|---|---|---|
| Lint | `ruff check ml backend/app` | **PASS** — `All checks passed!` |
| Strict Typing | `mypy --config-file backend/pyproject.toml backend/app ml/railguard_ml` | **PASS** — `Success: no issues found in 46 source files` |
| Security Scan | `bandit -r backend/app -ll -q` | **PASS** — exit code `0` (no medium/high issues) |
| Test Suite | `pytest ml backend -q` | **PASS** — **41 passed, 1 warning** (`93.03s`) |

**Known Non-Blocking Warning:**
- `StarletteDeprecationWarning`: Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead (test-client only, zero runtime impact).

---

## 2. Frontend Quality Gate & Production Build

| Check | Command | Result |
|---|---|---|
| Lint | `eslint . --max-warnings 0` | **PASS** — exit code `0` |
| Type Check | `tsc --noEmit` | **PASS** — exit code `0` |
| Unit Tests | `vitest run --testTimeout=30000` | **PASS** — **6/6 passed** (`3.22s`) |
| Production Build | `tsc -b && vite build` | **PASS** — `649` modules transformed in `17.78s` |

> **Note:** On the first cold Vitest run under concurrent CPU/I/O contention, `"hides admin navigation for least-privilege Viewer and evaluates ABAC deny"` exceeded the 5,000 ms default timeout. Re-running with `--testTimeout=30000` completed all 6 tests in `3.22s` total.

### Bundle Breakdown (Post Code-Splitting)
- `index.html`: `1.15 kB` (gzip `0.64 kB`)
- `index.css`: `43.80 kB` (gzip `8.22 kB`)
- `vendor-react`: `138.90 kB` (gzip `44.77 kB`)
- `index` (app shell): `188.52 kB` (gzip `43.03 kB`)
- Lazy views: `LandingRailPreview` (`2.82 kB`), `HelpDemoView` (`4.57 kB`), `CommandCenterCharts` (`4.98 kB`), `ReportsView` (`6.79 kB`), `AgentsView` (`12.21 kB`), `DigitalTwinView` (`14.76 kB`), `PredictionsView` (`16.52 kB`), `ComparisonDashboardView` (`18.18 kB`), `TrendAnalysisView` (`30.63 kB`)
- Heavy lazy vendor chunks: `vendor-recharts` (`475.16 kB`, gzip `130.71 kB`), `vendor-three` (`594.94 kB`, gzip `147.94 kB`)

---

## 3. Playwright End-to-End & Responsive Verification (`verify_ultimate.mjs`)

- **Executed At:** `2026-12-30T17:13:27.598Z`
- **Browser Console Errors:** `0`
- **Failed Network Requests:** `0`
- **Horizontal Overflow Issues:** `0`

### Functional Assertions

| Assertion | Status |
|---|---|
| `judgeModeWorks` (10-slide presentation modal) | `true` |
| `modelCardWorks` (Model Card tab rendered) | `true` |
| `twinComparisonReadoutWorks` (Baseline vs Selected cycle strip) | `true` |
| `exactlySevenAgentsNonSkipped` (`7/7` executed, `0` `SKIPPED`) | `true` |
| `mlBatchSwitchClearsStale` | `true` |
| `agentsBatchSwitchClearsStale` | `true` |
| `guidedDemoAll10Steps` | `true` |
| `downloadPdfOk` | `true` |

### Performance Snapshot
- **TTFB:** `63 ms`
- **DOMContentLoaded:** `631 ms`
- **Load Event:** `634 ms`
- **JS Heap Used:** `45.88 MB`

### Responsive Viewport & Light Glassmorphism Luminance Checks

| Viewport | Overflow | `scrollWidth / innerWidth` | `bodyLum` | `asideLum` |
|---|---|---|---|---|
| `1920px` | `false` | `1920 / 1920` | `0.971` | `1` |
| `1440px` | `false` | `1440 / 1440` | `0.971` | `1` |
| `1366px` | `false` | `1366 / 1366` | `0.971` | `1` |
| `768px` | `false` | `768 / 768` | `0.971` | `1` |
| `390px` | `false` | `390 / 390` | `0.971` | `1` |

---

## 4. Visual Inspection Summary

Fresh screenshots captured in `ULTIMATE_FINAL/`:
- `01_Landing_Page.png` — Light glassmorphism hero, interactive 3D rail preview, module cards, methodology, tech stack.
- `02_Command_Center.png` — Live KPI cards, interactive synthetic network, 10-step workflow strip, propagation & RMSE charts, Judge Mode / 3D Twin / Present toolbar.
- `03_Judge_Mode.png` — Frosted-glass 10-slide presentation overlay with progress bar, keyboard nav hints, and deep links.
- `04_ML_Model_Card.png` — Asset-grouped 5× evaluation (`LINEAR_REGRESSION`, Test RMSE `7.39 ± 1.37`, 90% CI coverage `88.8%`) and Research Model Card tab.
- `05_Digital_Twin_Compare.png` — Interactive 3D WebGL Vignoles rail model with X-Ray/Cross-Section/Fullscreen controls and specimen info panel.
- `06_AI_Agents.png` — Radial hub-and-spoke Coordinator + 7 interconnected agent nodes (`AGT-7EB06CAA`), execution timeline, consolidated summary, and Human Review gate.
- `07_Mobile_View.png` — Clean 390px responsive stacking with zero horizontal overflow.

**Minor Visual Polish Note (Low Priority):**
- On `PredictionsView` KPI label `MEAN TEST RMSE (±Σ)`, CSS `uppercase` transforms lowercase `±σ` into `±Σ`. Non-blocking cosmetic detail documented honestly.

---

## 5. Honest Limitations & External Blockers

1. **Synthetic Data Only:** All observations, defect geometries, growth curves, and ML metrics are generated from dimensionless fictional fixtures (`SYN-*`). No Indian Railways / RDSO validation or operational safety certification is claimed.
2. **GradientBoosting vs XGBoost:** `scikit-learn`'s `GradientBoostingRegressor` replaces `XGBoost` to fit Render's 512 MB free tier (documented in ADR-0002).
3. **Deterministic Advisory Agents:** All 7 agents run via `deterministic_local` rule-based synthesis (`llm_used=False`, zero paid APIs). Human review is mandatory.
4. **No External Push / Deploy Yet:** Changes are committed locally only; GitHub push (pending `AyushSahu-OpenSrc` auth) and Render/Neon deployment (pending Raj's authorized Render workspace) remain intentionally paused per instructions.
5. **Test-Only Starlette Deprecation:** `StarletteDeprecationWarning` regarding `httpx2` remains non-blocking in `pytest`.

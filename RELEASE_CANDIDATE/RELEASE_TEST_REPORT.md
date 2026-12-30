# RailGuard AI — Fresh Release Candidate Test Report

**Release Date / Timestamp:** `2026-12-30T16:10+05:30`  
**Base Commit:** `b3b17d5` (plus strict batch-sync & Phase-label cleanup commit)  
**Environment:** Local Windows (`Python 3.12.10`, `Node.js v22.24.0 LTS`, `SQLite` migrated `0001`→`0007`)  
**Live Local URLs:** Frontend `http://127.0.0.1:5173` | Backend `http://127.0.0.1:8000`  

> **Integrity Notice:** This is a freshly executed report — it does not reuse prior test reports. All data, ML metrics, 3D Digital Twin visuals, agent outputs, and PDF reports use **synthetic, dimensionless research fixtures only**. No Indian Railways / RDSO certification or external deployment is claimed.

---

## 1. Automated Quality & Regression Suites

| Suite | Command / Scope | Actual Result |
| :--- | :--- | :--- |
| Ruff Lint (`ml` + `backend/app`) | `ruff check ml backend/app` | **0 errors** |
| `mypy --strict` | `backend/app` + `ml/railguard_ml` (`46` files) | **0 issues across 46 files** |
| Bandit SAST | `bandit -r backend/app -ll -q` | **0 Medium / 0 High issues** |
| Backend + ML Pytest | `pytest ml backend -q` | **41 passed, 1 warning in 19.39s** (`test_reports_pdf.py` included; test-only `StarletteDeprecationWarning: httpx2`) |
| Frontend ESLint | `eslint . --max-warnings 0` | **0 errors, 0 warnings** |
| TypeScript Check | `tsc --noEmit` | **0 errors** |
| Frontend Vitest | `vitest run` | **6 passed (6) in 2.31s** |
| Frontend Production Build | `tsc -b && vite build` | **Passed in 952ms** (`index 179.14 kB`, lazy `LandingRailPreview 2.82 kB`, `CommandCenterCharts 4.98 kB`) |

---

## 2. Fresh Playwright End-to-End & Synchronization Verification

Executed against live running `http://127.0.0.1:5173` & `http://127.0.0.1:8000` (`verify_rc.mjs`, exit code **`0`**):

| Check | Result |
| :--- | :---: |
| `noPhase09LabelOnLogin` (removed `"Phase 09"` from login UI) | **PASS (`true`)** |
| `noPhase07LabelOnImports` (removed `"Phase 07"` from import UI) | **PASS (`true`)** |
| `analystHidesAdminTabs` (`analyst` least-privilege check) | **PASS (`true`)** |
| `reviewerHidesAdminTabs` (`reviewer` least-privilege check) | **PASS (`true`)** |
| `adminSeesAllTabs` (`security_admin` access check) | **PASS (`true`)** |
| `mlBatchSwitchClearsStaleModel` (`LARGE` → `SMALL` clears `MDL-F1BE3E12` & dropdown) | **PASS (`true`)** |
| `agentsBatchSwitchClearsStaleWorkflow` (`LARGE` → `SMALL` clears `AGT-5C3016B4` & dropdown) | **PASS (`true`)** |
| `guidedDemoAll10Steps` (`Step 1 / 10` → `Step 10 / 10` → `Finish Tour`) | **PASS (`true`)** |
| `downloadPdfOk` (live browser PDF download `> 20 kB`) | **PASS (`true`)** |
| Console Errors / Failed Requests (`>= 400`) | **`0` / `0`** |

### Responsive & Light-Glassmorphism Sweep

| Viewport | `innerWidth` | `scrollWidth` | Overflow? | `bodyLum` | `asideLum` |
| :---: | ---: | ---: | :---: | ---: | ---: |
| `1920×1080` | `1920` | `1920` | **No** | `0.971` | `1.000` |
| `1440×900` | `1440` | `1440` | **No** | `0.971` | `1.000` |
| `1366×768` | `1366` | `1366` | **No** | `0.971` | `1.000` |
| `768×1024` | `768` | `768` | **No** | `0.971` | `1.000` |
| `390×844` | `390` | `390` | **No** | `0.971` | `1.000` |

---

## 3. PDF Report Verification
- `sample_model_report.pdf` (`52,940 bytes`, 2 pages): Verified `%PDF-`..`%%EOF`, embedded Unicode TTF (`μ±σ`, `R²`), vector bar chart with `±std` error bars, vector growth trajectory line chart, `Linear Reg.` KPI, clean running header, zero raw JSON, zero `?` artifacts, zero overflow.
- `sample_provenance_report.pdf` (`51,378 bytes`): Verified `%PDF-`..`%%EOF` and structured data-quality table.

---

## 4. Known Remaining Limitations & Warnings
- **Test-Only Deprecation Warning:** `StarletteDeprecationWarning: Using httpx with starlette.testclient is deprecated; install httpx2 instead.` Zero production impact; pinned intentionally.
- **Synthetic Data Only:** Fictional dimensionless values; no Indian Railways / RDSO USFD calibration, remaining-service-life certification, or autonomous control.
- **Deterministic Local Agents:** `provider_mode="deterministic_local"`, `llm_used=false`, zero paid APIs.
- **XGBoost Substitution:** `GradientBoostingRegressor` substitutes `XGBoost` for Render 512 MB free-tier reliability.
- **External Deployment Pending:** GitHub push (`AyushSahu-OpenSrc`), remote Neon PostgreSQL testing, and Render deployment are deferred until local approval.

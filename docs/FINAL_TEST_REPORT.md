# RailGuard AI — Final Test & Local QA Report (`v1.0.0`)

**Project:** RailGuard AI  
**Problem Statement:** PS 07 – Defect Growth Propagation Analysis in Rails and Welds  
**Test Environment:** Local QA (`Windows`, `Python 3.12.10`, `Node.js v22.24.0 LTS`, `SQLite` migrated `0001`→`0007`)  
**Git Base Commit:** `1fbc088` (`main`)  
**Live Local URLs:** Frontend `http://127.0.0.1:5173` | Backend `http://127.0.0.1:8000`  

> **Integrity Notice:** All records, benchmarks, 3D Digital Twin visuals, advisory agent runs, and PDF/CSV/JSON exports are generated from **clearly labelled, dimensionless synthetic research data**. Live Render deployment, remote GitHub push (`AyushSahu-OpenSrc`), Neon PostgreSQL migration testing, and independent Indian Railways / RDSO validation are **not claimed**.

---

## 1. Automated Suite Summary (Verified Execution Evidence)

| Suite | Command / Scope | Actual Result |
| :--- | :--- | :--- |
| Ruff Lint & Format (Backend) | `ruff check` / `ruff format --check` | **0 errors** (`61` backend files) |
| Ruff Lint & Format (ML) | `ruff check` / `ruff format --check` | **0 errors** (`8` ML files) |
| `mypy --strict` | `app` (`42` files) + `railguard_ml` (`4` files) | **0 issues across `46` files** |
| Bandit SAST | `bandit -r app -ll` | **0 Medium / 0 High** (`9,054` LOC; `1` Low informational) |
| Combined Pytest (`ml` + `backend`) | `pytest ml backend -q` | **40 passed** (`39` bulk + `1` `test_dashboard.py`; `1` test-only `StarletteDeprecationWarning: httpx2`) |
| Alembic Migrations | `0001`→`0007`→`0006`→`0007` | **Passed** |
| `render.yaml` Validation | YAML parse, free plan, `./ml` install, `alembic`, headers | **Passed** |
| Frontend Lint & Types | `eslint . --max-warnings 0` / `tsc --noEmit` | **0 errors, 0 warnings** |
| Frontend Dependency Audit | `npm audit --audit-level=high` | **0 vulnerabilities** |
| Frontend Unit Tests | `vitest run` | **6 passed in 7.43s** |
| Frontend Prod Build | `tsc -b && vite build` | **Passed in 3.51s** (`index 147.47 kB` + lazy chunks) |
| Live Local E2E (Playwright) | All `16` tabs, `4` viewports, PDF download, Digital Twin 3D/2D, Logout | **Passed (exit 0, 0 errors, 0 failed requests, 0 overflow)** |

### Starlette / `httpx` Warning & XGBoost Decision
- `fastapi 0.170.4` / `starlette 1.11.2` / `httpx 0.29.0`: emits a test-only `StarletteDeprecationWarning` (`httpx2`). Production runtime unaffected; intentionally left pinned.
- `GradientBoostingRegressor` substitutes `XGBoost` to keep Render 512 MB free-tier memory lean ([ADR-0002](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/adr/0002-gradient-boosting-over-xgboost.md)); `xgboost_available: false` is reported transparently.

---

## 2. Structured Test Case Matrix (`TC-001`–`TC-020`)

| ID | Module | Test Description | Expected Result | Actual Result | Status | Severity | Resolution |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `TC-001` | Core API | `GET /healthz`, `GET /readyz`, `GET /api/v1/meta` | HTTP 200, `advisory_only: true`, `autonomous_control_enabled: false` | All 200 (`8.56 ms`, `3.87 ms`, `2.34 ms`); flags verified | **PASS** | High | Verified |
| `TC-002` | AuthN | Unauthenticated access to `/api/v1/dashboard/summary` | HTTP 401 Unauthorized | HTTP `401` | **PASS** | Critical | Verified |
| `TC-003` | AuthN | Invalid password login attempt | HTTP 401 Unauthorized | HTTP `401` | **PASS** | Critical | Verified |
| `TC-004` | AuthN | Valid admin login + cookie/CSRF issuance | HTTP 200, `rg_csrf` cookie issued | HTTP `200` (`71.96 ms`), `csrf_cookie_present: true` | **PASS** | Critical | Verified |
| `TC-005` | CSRF | Mutating `POST /api/v1/assets/seed-virtual` without `X-CSRF-Token` | HTTP 403 Forbidden | HTTP `403` | **PASS** | Critical | Verified |
| `TC-006` | RBAC | `analyst` calls `/api/v1/admin/audit-events` & `/api/v1/admin/users` | HTTP 403 Forbidden | HTTP `403` on both | **PASS** | Critical | Verified |
| `TC-007` | ABAC | `POST /api/v1/security/scope-check` for `reviewer` (`NR/CR`) & `analyst` (`NR`) | Allowed only within assigned division scope | `reviewer`: `NR=true, CR=true, SR=false`; `analyst`: `NR=true, CR=false` | **PASS** | Critical | Verified |
| `TC-008` | Headers | Inspect security headers on `/healthz` | `nosniff`, `DENY`, `Referrer-Policy`, `Permissions-Policy`, `CSP`, `X-Request-ID` | All 6 security headers present | **PASS** | High | Verified |
| `TC-009` | Assets | Seed virtual hierarchy & assets (`POST /api/v1/assets/seed-virtual`) | Virtual locations & rail/weld assets persisted | `10` virtual locations, `6` assets (`23.75 ms`) | **PASS** | High | Verified |
| `TC-010` | Datasets | Generate reproducible synthetic batch (`10×5`, seed `202607`, missing=2, dup=2) | HTTP 201, exact missing/dup counts flagged honestly | HTTP `201` (`24.9 ms`), `52` obs, `48` complete (`92.31%`), `missing=2`, `dup=2` | **PASS** | High | Verified |
| `TC-011` | Imports | Preview `sample_synthetic_usfd.csv` and `sample_synthetic_usfd.xlsx` | HTTP 201, schema & field mapping generated | CSV `201` (`15.17 ms`), XLSX `201` (`15.95 ms`) | **PASS** | High | Verified |
| `TC-012` | Comparisons | Run `OPTIMAL_HUNGARIAN` comparison on successive runs | HTTP 201, match summary & evaluation JSON returned | HTTP `201` (`139.89 ms`), `CMP-*` created | **PASS** | High | Verified |
| `TC-013` | Trends | Run statistical trend analysis (`Theil-Sen` / `Mann-Kendall` / `CUSUM`) | HTTP 201, tracks & transition matrix persisted | HTTP `201` (`71.44 ms`), `10` tracks, `22` change events | **PASS** | High | Verified |
| `TC-014` | ML Engine | Train forecasting suite (`seed=42`, `horizon_runs=1`) | Reproducible split, no test leakage, `xgboost_available: false` | HTTP `201` (`113.25 ms`), `39` pairs (`23/8/8`), `GRADIENT_BOOSTING` selected by val RMSE (`1.8149`) | **PASS** | High | Verified |
| `TC-015` | Digital Twin | Load 3D canvas, click `Reset View`, toggle `2D Schematic` SVG fallback | WebGL canvas renders, reset works, 2D SVG renders cleanly | `canvasCount: 1`, `resetViewClicked: true`, `fallback2dSvgWorked: true` (`522 ms`) | **PASS** | Medium | Verified |
| `TC-016` | AI Agents | Execute 7 bounded advisory agents workflow | All 7 agents run; `Data Validation Agent` flags QA issues | `7/7` executed (`26.78 ms`); `Data Validation Agent=WARNING`, others `COMPLETED` | **PASS** | High | Verified |
| `TC-017` | Reports | Export all `4` report types × `3` formats (`pdf`, `csv`, `json` = `12` exports) | HTTP 200; PDF `%PDF-`..`%%EOF`; CSV/JSON contain `SYNTHETIC` notice | All `12/12` HTTP `200`; `13.5–14.9 ms` PDF, `3.5–8.1 ms` CSV/JSON | **PASS** | High | Verified |
| `TC-018` | Browser DL | Click PDF export button in `Reports & Reviews` UI | Valid PDF file downloaded by Chrome | Downloaded `MDL-79A7A826_model.pdf` (`2,267 bytes`) | **PASS** | Medium | Verified |
| `TC-019` | Audit Chain | `GET /api/v1/admin/audit-events/verify` | Hash chain intact (`valid: true`) | `valid: true`, `total_events: 13`, `broken_at_event_id: null` (`8.76 ms`) | **PASS** | Critical | Verified |
| `TC-020` | Responsive/UI | All `16` tabs + `1920/1440/1366/768/390` viewports + Logout | `0` console errors, `0` failed requests, `0` overflow, light theme, clean logout | `errors: []`, `failedRequests: []`, `overflowIssues: []`, `bodyLum: 0.971`, `asideLum: 1.0`, Logout `ok: true` | **PASS** | High | Verified |

---

## 3. Live Local QA ML Metrics (`SYNTHETIC EVALUATION ONLY`)

### Active Local QA Batch (`10` specimens × `5` runs, `seed=202607`, `39` valid pairs: `23` train / `8` val / `8` test)
- **Excluded during leakage-free prep:** `2` duplicate candidates, `1` missing size observation.
- **Model selection discipline:** Chosen strictly by lowest **Validation RMSE** (zero test peeking).

| Model | Algorithm Family | Val MAE | Val RMSE | Test MAE | Test RMSE | Test R² |
| :--- | :--- | ---: | ---: | ---: | ---: | ---: |
| `NAIVE_PERSISTENCE` | Baseline | `7.7025` | `7.7477` | `7.6413` | `7.8823` | `0.3482` |
| `LINEAR_REGRESSION` | Linear | `1.5042` | `2.0343` | `1.9603` | `2.3848` | `0.9403` |
| `RANDOM_FOREST` | Bagging Ensemble | `1.9037` | `2.1959` | `3.8579` | `4.8677` | `0.7514` |
| `GRADIENT_BOOSTING` | Boosting Ensemble | `1.6182` | **`1.8149`** | `4.1176` | `4.8545` | `0.7528` |

> **Honest Research Observation:** Because the test split holds only `8` synthetic step pairs, `GRADIENT_BOOSTING` won validation RMSE (`1.8149`) while `LINEAR_REGRESSION` achieved lower test RMSE (`2.3848`). Small-sample split variance is expected and clearly surfaced in the UI — this is **not** a calibrated real-world accuracy claim.

### Prior Larger Controlled Synthetic Benchmark (`12×6 = 60` pairs, `40/10/10` split, `seed=42`)
- `NAIVE_PERSISTENCE` Test RMSE `5.2309` (`R² 0.5219`) vs `LINEAR_REGRESSION` `1.3973` (`-73.29%`, `R² 0.9659`), `RANDOM_FOREST` `2.1414` (`-59.06%`), `GRADIENT_BOOSTING` `2.3029` (`-55.97%`).
- Spatial Matching (`8` shifted pairs, `2` missing refs): `EXACT_ID` `F1=0.8571`; `GREEDY_PROXIMITY` & `OPTIMAL_HUNGARIAN` `F1=1.0000`.

---

## 4. Measured Local Performance Results

### Browser Navigation & Memory (Chrome Headless, Vite Dev Server)
- **TTFB:** `17 ms` | **DOMContentLoaded:** `159 ms` | **Load Event:** `160 ms` | **JS Heap Used:** `35.86 MB / 50.68 MB`
- **Tab Render Timings (click → content visible):**
  - `login_to_overview`: `399 ms`
  - `overview`: `263 ms`, `hierarchy`: `261 ms`, `assets`: `258 ms`, `datasets`: `261 ms`, `imports`: `245 ms`, `history`: `241 ms`
  - `comparisons`: `229 ms`, `trends`: `261 ms`, `predictions`: `285 ms`, `digital_twin`: `522 ms`, `agents`: `333 ms`, `reports`: `241 ms`
  - `help_demo`: `266 ms`, `account`: `259 ms`, `access`: `230 ms`, `audit`: `259 ms`

### Backend Endpoint Latencies (`127.0.0.1:8000`, SQLite local QA)
- Fast reads: `/api/v1/meta` `2.34 ms`, `/readyz` `3.87 ms`, `/datasets/{id}/quality` `4.05 ms`, `/locations/hierarchy` `6.16 ms`, `/assets` `7.85 ms`, `/dashboard/summary` `9.98 ms`, `/audit-events/verify` `8.76 ms`.
- Compute/ML endpoints: `/datasets/generate-synthetic` `24.90 ms`, `/agents/workflows/run` `26.78 ms`, `/trends/run` `71.44 ms`, `/predictions/train` `113.25 ms`, `/comparisons/run` `139.89 ms`.
- Exports: PDF `13.54–14.89 ms`, CSV `7.34–8.08 ms`, JSON `5.54–6.61 ms`.

---

## 5. Remaining Known Limitations & External Blockers
- **Synthetic Data Only:** All USFD observations use fictional dimensionless units. Real Indian Railways / RDSO validation datasets are not yet supplied.
- **Small-Sample Variance:** Live demo batches (`10×5`) produce small validation/test splits (`8` pairs each); users should inspect uncertainty intervals and disclaimers rather than raw rank alone.
- **Deterministic Local Agents:** The 7 advisory agents run bounded deterministic local logic (`ai_provider: deterministic_local`); no external LLM API key is configured.
- **External Auth Pending (Not Executed Here):**
  - GitHub push under `AyushSahu-OpenSrc` (only `RajRai77` is cached locally; do not overwrite).
  - Live Render free-tier deployment inside Raj's authorized workspace (`render.yaml` verified locally only).
  - Live Neon PostgreSQL migration validation against a remote branch.

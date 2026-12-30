# RailGuard AI — Final Submission Report

**Executed At:** `2026-12-30T17:02:39Z`  
**Base Commit:** `e25a7fd` (final release blocker fixes in latest `main` commit)  
**Environment:** Local Windows (`Python 3.12.10`, `Node.js v22.24.0 LTS`, `SQLite` migrated `0001`→`0007`)  
**Live Local URLs:** Frontend `http://127.0.0.1:5173` | Backend `http://127.0.0.1:8000`

> **Integrity Notice:** Synthetic, dimensionless research data only. No Indian Railways / RDSO approval, operational safety claim, external Render deployment, or GitHub push is claimed.

## 1. Release Blockers Resolved
1. **PDF Report Consistency:** Both `sample_model_report.pdf` (`52,723 bytes`) and `sample_provenance_report.pdf` (`51,138 bytes`) were freshly regenerated from complete batch `SYN-303-DBAD97` and reference **`AGT-7EB06CAA`** with all `7/7` agents executed (Agent #2 `Historical Comparison` = **`COMPLETED`**, referencing `CMP-25AC0472`, `MDL-F1BE3E12`, `TRD-9DDFB7CD`).
2. **Render Root Migration Path (`backend/alembic.ini`):** Updated `script_location = %(here)s/alembic` and `prepend_sys_path = %(here)s`. Verified exact Render root command `alembic -c backend/alembic.ini upgrade head` (`0001`→`0007`) + `app.main:app` import from repository root against an isolated temp DB (**PASSED**).
3. **Explicit `batch_id` Filtering (`reports.py`, `api.ts`, `ReportsView.tsx`, `App.tsx`):** Added explicit `batch_id` query parameter filtering to `GET /api/v1/reports/catalog` (verified `count=4`, zero cross-batch leaks) and wired it into `ReportsView` without relying solely on text search.
4. **Strengthened Dynamic Playwright Verification (`FINAL_SUBMISSION/verify_rc.mjs`):** Zero hard-coded historical workflow/model IDs, env-driven credentials, dynamically asserts all **7 expected agent nodes**, **`0` `SKIPPED`**, multi-batch stale-data clearing, 3-role RBAC, 10-step Guided Demo continuity, PDF download (`> 20 kB`), and 5 viewports (`1920`, `1440`, `1366`, `768`, `390`).

## 2. Actual Verified Results
- **Backend & ML:** `ruff check` (`0` errors), `mypy --strict` (`0` issues across `46` files), `pytest ml backend -q` (**`41 passed`**, `1` test-only `StarletteDeprecationWarning: httpx2`, `32.94s`).
- **Frontend:** `eslint --max-warnings 0` (`0` warnings), `tsc --noEmit` (`0` errors), `vitest run` (**`6/6 passed`**, `4.94s`), `vite build` (**`1.91s`**).
- **Render Root Startup Smoke:** `ALEMBIC_ROOT_MIGRATION=PASSED`, `UVICORN_APP_IMPORT=PASSED`.
- **Report Catalog `batch_id` Filter:** `BATCH_CATALOG_FILTER=OK count=4 batch=SYN-303-DBAD97`.
- **Playwright E2E (`playwright_results.json`):** `detected_model_code=MDL-F1BE3E12`, `detected_workflow_code=AGT-7EB06CAA`, `matched_agents_count=7`, **11/11 checks `true`**, **`0` errors**, **`0` failed requests**, **`0` overflow** across all `5` viewports (`bodyLum: 0.971`, `asideLum: 1.000`).

## 3. Known Limitations
- Synthetic dimensionless research data only (not calibrated railway USFD measurements or certified RSL).
- Deterministic local rule-based advisory agents (`llm_used=false`, zero external LLM APIs or paid services).
- `GradientBoostingRegressor` replaces `XGBoost` for 512 MB free-tier reliability.
- `StarletteDeprecationWarning` (`httpx2`) is test-only and does not affect production runtime.
- External GitHub push (`AyushSahu-OpenSrc`), Neon PostgreSQL check, and Render deployment await user approval.

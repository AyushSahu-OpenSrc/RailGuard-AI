# RailGuard AI — Phase 04 Report

**Phase:** Phase 04 – Data Schema, Database Migrations & Provenance-Tagged Synthetic USFD Dataset Generator  
**Status:** Complete & Verified Locally (Awaiting Approval for Phase 05 & Remote Integration)  
**Date:** 2026-12-30  
**Backup Branch:** `backup/phase-03-5da8354` (preserved intact at `5da8354`)  
**Remote Push:** **NOT pushed** (awaiting local `AyushSahu-OpenSrc` authentication to integrate with `origin/main` `3f6718dfbb8662adfa309cb92fae9a320259452c`)  

## 1. Database Schema & ER Diagram (SQLite Dev + Neon PostgreSQL Compatible)

Alembic revisions (`backend/alembic/versions/`):
- `0001_phase03_security`: `users`, `refresh_sessions`, `audit_events`
- `0002_phase04_research`: `dataset_batches`, `research_specimens`, `inspection_runs`, `defect_observations`, `historical_inspection_records`, `maintenance_records`, `model_versions`, `prediction_records`, `human_review_records`

Portable types (`String`, `Text`, `Integer`, `Float`, `Boolean`, `JSON`, `DateTime(timezone=True)`), `render_as_batch=True` for SQLite, `psycopg[binary]` installed for Neon PostgreSQL.

```mermaid
erDiagram
    users ||--o{ refresh_sessions : owns
    users ||--o{ dataset_batches : creates
    users ||--o{ human_review_records : reviews
    dataset_batches ||--o{ research_specimens : contains
    dataset_batches ||--o{ inspection_runs : contains
    dataset_batches ||--o{ defect_observations : groups
    dataset_batches ||--o{ historical_inspection_records : archives
    dataset_batches ||--o{ maintenance_records : groups
    dataset_batches ||--o{ model_versions : trains
    inspection_runs ||--o{ defect_observations : records
    inspection_runs ||--o{ historical_inspection_records : snapshots
    research_specimens ||--o{ defect_observations : observed_on
    research_specimens ||--o{ maintenance_records : maintained
    research_specimens ||--o{ prediction_records : forecast_for
    research_specimens ||--o{ human_review_records : reviewed
    defect_observations ||--o{ human_review_records : annotated
    model_versions ||--o{ prediction_records : produces
```

### Database-Level Safety Constraints
- `data_source_type IN ('synthetic', 'authorized')` across all research tables.
- `NOT (data_source_type = 'synthetic' AND validated_for_field_use = true)` on `model_versions` (blocks claiming real-world validation for synthetic models at the DB engine level!).
- Non-negative checks on `size_index`, `amplitude_index`, and `exposure_index` when non-null.
- `review_status IN ('PENDING_REVIEW','UNDER_REVIEW','ACKNOWLEDGED','DISMISSED_ARTIFACT')` on `human_review_records`.

## 2. Provenance-Tagged Synthetic USFD Generator

- Implemented in `backend/app/services/synthetic_generator.py` using `random.Random(seed)` for **100% deterministic reproducibility**.
- Uses **virtual specimen codes** (`VR-...`), **dimensionless demo indices** (`size_index`, `amplitude_index`, `exposure_index`), and illustrative tags (`OBS_DEMO`, `REM_DEMO`, `IMR_DEMO`, `UNKNOWN_DEMO`) — never real railway measurements or statutory limits.
- Supports configurable successive inspection runs (`run_sequence = 1..N`), controlled **missing data** (null `size_index`, null `amplitude_index`, or unlinked `specimen_id`), and controlled **duplicate candidate records** archived in `historical_inspection_records`.
- Formula-injection-safe CSV export (`sanitize_csv_cell` prefixing `'`, `=`, `+`, `-`, `@`, `\t`, `\r`) and provenance-stamped JSON export.

## 3. Data Management API & Light Glassmorphism UI

- **API (`backend/app/api/datasets.py`):** Least-privilege RBAC (`analysis:read` for read/export; new `datasets:generate` for `engineer_reviewer` and `security_admin`; `admin:users:write` for delete) + strict **ABAC division scoping** across every query, run, specimen history, and export.
- **UI (`frontend/src/components/DatasetsView.tsx`, `InspectionHistoryView.tsx`):**
  - Strictly light glassmorphism (white, pastel blue, lavender, mint — zero dark theme/sidebar).
  - Synthetic Dataset Generator form, Dataset Batches list, Dataset Provenance panel, Data Quality Validation bar/counters, CSV/JSON Export buttons.
  - Inspection History viewer with batch/quality/demo-tag filters, successive run strip, QA issue badges (`Missing`, `Duplicate`, `Clean`), and Specimen Longitudinal & Maintenance History modal.

## 4. Actual Verification Evidence

| Suite | Check | Result |
| :--- | :--- | :--- |
| Backend | `ruff check` / `ruff format --check` | Passed (`31 files already formatted`) |
| Backend | `mypy app` (`strict = true`) | Passed (`0` issues in `23` source files) |
| Backend | `bandit -r app -ll` | Passed (`0` Medium/High issues across `3,307` LOC) |
| Backend | `pip_audit` (installed venv) | Passed (`No known vulnerabilities found`; local editable `railguard-ml` skipped) |
| Backend | `pytest` (`9.2.0`) | Passed (`17 passed` — incl. full Alembic `head → 0001 → base → head` rollback test) |
| ML | `ruff check` / `mypy --strict` / `pytest` | Passed (`3 passed`) |
| Frontend (`Node v22.24.0`) | `npm audit` | Passed (`found 0 vulnerabilities`) |
| Frontend (`Node v22.24.0`) | `eslint --max-warnings 0` / `tsc --noEmit` | Passed |
| Frontend (`Node v22.24.0`) | `vitest run` | Passed (`5 passed`) |
| Frontend (`Node v22.24.0`) | `vite build` | Passed (`dist/` built cleanly) |
| Playwright E2E Visual QA | Desktop, Tablet (`834×1194`), Mobile (`390×844`) | Passed (`errors: []`, `overflowIssues: []`, `bodyLum: 0.97`, `asideLum: 1.00`) |

## 5. Known Limitations & Remaining Tasks

- **GitHub Remote Sync Pending:** Commits remain local on `main` until `AyushSahu-OpenSrc` is authenticated locally to integrate with `origin/main` (`3f6718dfbb8662adfa309cb92fae9a320259452c`) without force-pushing.
- **Neon PostgreSQL Live Test:** Migrations use PostgreSQL-compatible types and `psycopg[binary]` is installed, but migration execution against a live Neon PostgreSQL instance has not yet been run (pending DB credentials/approval).
- **No Real USFD Data Yet:** All fixtures are strictly synthetic, virtual, and dimensionless.
- **Phase 04 Scope Boundary:** Authorized location/rail registry CRUD (Phase 05), real CSV upload ingestion (Phase 06), Hungarian run-on-run matching (Phase 07), and ML/RSL/3D Twin (Phases 11–13) have **not** been started.

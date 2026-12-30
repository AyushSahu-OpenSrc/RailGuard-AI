# RailGuard AI — Phase 05 Report

**Phase:** Phase 05 – Authorized Location, Track Hierarchy & Rail/Weld Asset Registry  
**Status:** Complete & Verified Locally (Awaiting Approval for Phase 06 & Remote Integration)  
**Date:** 2026-12-30  
**Backup Branch:** `backup/phase-04-d599187` (preserved intact at `d599187`)  
**Remote Push:** **NOT pushed** (awaiting local `AyushSahu-OpenSrc` authentication to integrate with `origin/main` `3f6718dfbb8662adfa309cb92fae9a320259452c`)  

## 1. Deliverables Completed

### Database Schema & Alembic Migration (`0003_phase05_assets`)
- [0003_phase05_asset_registry.py](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/backend/alembic/versions/0003_phase05_asset_registry.py) & [assets.py](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/backend/app/models/assets.py):
  - `track_locations`: self-referencing hierarchical registry (`ZONE → DIVISION → SECTION → BLOCK`), `track_line`, `sensitivity_tag`, `is_restricted`, `required_clearance` (`1..3`), `is_archived`, `data_source_type`.
  - `rail_weld_assets`: unique `asset_code`, `asset_class` (`PLAIN_RAIL`, `AT_WELD`, `FB_WELD`, `SWITCH_CROSSING_VIRTUAL`), `rail_side`, dimensionless `chainage_index`, `profile_label`, `lifecycle_status`, `verification_status`, `is_restricted`, `required_clearance`, optional `linked_specimen_id` FK to `research_specimens`, soft-archive timestamp (`archived_at`).
  - `asset_maintenance_events`: append-only lifecycle & maintenance timeline linked to each asset.

### RBAC / ABAC & API (`backend/app/api/assets.py`)
- Added least-privilege permissions: `assets:read` (`analyst`, `engineer_reviewer`, `security_admin`) and `assets:write` (`engineer_reviewer`, `security_admin`).
- Strict server-side **division-scope + clearance-level + restricted-flag filtering** on every hierarchy, list, search, profile, maintenance, edit, archive, and seeding endpoint. Unauthenticated calls return `401`; unauthorized/restricted lookups return `403` and emit `DENY` audit events.
- Soft-archive preserves full historical lineage (`POST /api/v1/assets/{id}/archive`).
- Idempotent fictional hierarchy & asset seeder (`POST /api/v1/assets/seed-virtual`) creating virtual `NR`/`CR` zones, divisions, corridors, blocks (including restricted `L2` bridge approaches), and linked rail/weld assets.

### Light Glassmorphism UI (`frontend/`)
- [LocationHierarchyView.tsx](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/frontend/src/components/LocationHierarchyView.tsx): Interactive expandable tree (`ZONE → DIVISION → SECTION → BLOCK`), sensitivity & `Restricted · L2` badges, virtual demo seeder, Create Location modal, and jump-to-assets action.
- [AssetRegistryView.tsx](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/frontend/src/components/AssetRegistryView.tsx): KPI cards, search & multi-facet filters, pagination, Register Asset modal, and full **Rail / Weld Profile** view with location breadcrumb, human verification / lifecycle / archive controls, Maintenance History form & timeline, and linked USFD Inspection Observations.

## 2. Verification Evidence

| Suite | Check | Result |
| :--- | :--- | :--- |
| Backend | `ruff check` / `ruff format --check` | Passed (`36` files formatted) |
| Backend | `mypy app` (`strict = true`) | Passed (`0` issues across `26` source files) |
| Backend | `bandit -r app -ll` | Passed (`0` Medium/High issues across `4,527` LOC) |
| Backend | `pytest` (`9.2.0`) | Passed (`19 passed` — incl. Alembic `0003` upgrade/rollback & restricted-clearance ABAC tests) |
| ML | `ruff check` / `mypy --strict` / `pytest` | Passed (`3 passed`) |
| Frontend (`Node v22.24.0`) | `npm audit` | Passed (`found 0 vulnerabilities`) |
| Frontend (`Node v22.24.0`) | `eslint --max-warnings 0` / `tsc --noEmit` | Passed |
| Frontend (`Node v22.24.0`) | `vitest run` | Passed (`5 passed`) |
| Frontend (`Node v22.24.0`) | `vite build` | Passed (`dist/` built cleanly) |
| Playwright E2E Visual QA | Desktop (`1440×900`), Tablet (`834×1194`), Mobile (`390×844`) | Passed (`errors: []`, `overflowIssues: []`, `bodyLum: 0.97`, `asideLum: 1.00`) |

## 3. Known Limitations & Remaining Tasks

- **GitHub Remote Sync Pending:** Commits remain local until `AyushSahu-OpenSrc` is authenticated in Windows Credential Manager to safely integrate with `origin/main` (`3f6718dfbb8662adfa309cb92fae9a320259452c`).
- **Neon PostgreSQL Live Run Pending:** Migrations remain PostgreSQL-compatible, awaiting live DB credentials.
- **Virtual Research Locations Only:** Public demonstration exposes exclusively fictional zones/corridors/blocks and dimensionless chainage indices.
- **Phase 05 Scope Boundary:** Real CSV/JSON USFD upload ingestion (Phase 06), Hungarian run-on-run defect matching (Phase 07), growth trend analysis (Phase 08), 3D Digital Twin (Phase 11), and ML/RSL (Phases 12–13) have **not** been started.

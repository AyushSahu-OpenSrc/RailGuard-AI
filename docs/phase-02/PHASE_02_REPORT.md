# RailGuard AI — Phase 02 Report

**Phase:** Phase 02 – Repo Baseline, Tooling & CI Foundation  
**Status:** Complete & Verified Locally (Awaiting Approval for Phase 03)  
**Date:** 2026-12-30  

## 1. Deliverables Completed

- **Local Git Repository:** Initialized `main` branch at `c:/Users/Ayush Sahu/OneDrive/Desktop/railway` (no remote pushed yet — awaiting GitHub `RailGuard-AI` access/URL confirmation).
- **Monorepo Layout:** `backend/`, `frontend/`, `ml/`, `docs/` (`phase-01/`, `phase-02/`, `adr/`), `.github/workflows/`.
- **Root Config & Governance:** `.gitignore`, `.editorconfig`, `.env.example` (zero real secrets), `README.md`, `render.yaml` (`plan: free` web + static site, `$0` paid services), `docs/adr/0001-baseline-architecture.md`, and archived `docs/phase-01/PHASE_01_REPORT.md`.
- **Backend Baseline (`backend/`):** FastAPI + Pydantic v2 + `pydantic-settings` with `/healthz`, `/readyz`, `/api/v1/meta`, security headers middleware (`nosniff`, `DENY`, `strict-origin-when-cross-origin`, `Permissions-Policy`, `no-store`), restrictive CORS, hidden OpenAPI docs in production, and hard `advisory_only=True` invariant validator.
- **ML Package Baseline (`ml/`):** Installable `railguard-ml` package with immutable `ModelProvenance` guard preventing synthetic models from claiming field validation.
- **Frontend Baseline (`frontend/`):** React 18.3.1 + TypeScript (strict) + Vite 8.4.6 + Tailwind CSS 3.4.17 strict light glassmorphism shell (white, pastel blue, lavender, mint — zero dark theme, zero dark sidebar, zero non-functional buttons), live `/api/v1/meta` connection indicator, and persistent `SYNTHETIC RESEARCH DATA` + `ADVISORY ONLY` banners.
- **CI Workflow (`.github/workflows/ci.yml`):** Automated jobs for Backend (`ruff`, `ruff format`, `mypy --strict`, `bandit`, `pip-audit`, `pytest`), ML (`ruff`, `mypy --strict`, `pytest`), and Frontend (`eslint`, `tsc --noEmit`, `vitest`, `vite build`, `npm audit --audit-level=high`).

## 2. Actual Bugs Found & Fixed During Phase 02 Verification

1. **Frontend dev dependency vulnerabilities (`npm audit`):** Initial install surfaced 8 vulnerabilities (`3 moderate`, `2 high`, `3 critical`) in `vitest@2`/`tinypool`, `jsdom@25`/`parse5`, and `vite@6`/`esbuild`. **Fix:** Upgraded to `vitest@5.1.2`, `jsdom@31.3.0`, `vite@8.4.6`, and `@vitejs/plugin-react@latest`. Re-audit reported **`0 vulnerabilities`**.
2. **Backend DI override bug in `create_app()`:** `test_readyz_reports_baseline_state` failed (`'development' != 'test'`) because `create_app(settings)` did not bind `app.dependency_overrides[get_settings]`. **Fix:** Added explicit dependency override when `settings` is passed.
3. **Ruff `B008` & import sorting:** Switched FastAPI routes to `Annotated[Settings, Depends(get_settings)]` and added `known-first-party = ["app"]` in `backend/pyproject.toml`.

## 3. Verification Evidence (Actual Local Run Outputs)

| Target | Check | Result |
| :--- | :--- | :--- |
| Backend | `ruff check app tests` | Passed (`All checks passed!`) |
| Backend | `ruff format --check app tests` | Passed (`8 files already formatted`) |
| Backend | `mypy app` (`strict = true`) | Passed (`Success: no issues found in 6 source files`) |
| Backend | `bandit -r app -ll` | Passed (`0` Low/Medium/High issues across 138 LOC) |
| Backend | `pip-audit -r requirements.txt` | Passed (`No known vulnerabilities found`) |
| Backend | `pytest` | Passed (`5 passed, 1 warning` — Starlette `httpx2` deprecation notice) |
| ML | `ruff check` & `ruff format --check` | Passed (`All checks passed!`, `2 files already formatted`) |
| ML | `mypy railguard_ml` (`strict = true`) | Passed (`Success: no issues found in 1 source file`) |
| ML | `pytest` | Passed (`3 passed in 0.03s`) |
| Frontend | `npm audit` | Passed (`found 0 vulnerabilities`) |
| Frontend | `npm run lint` (`--max-warnings 0`) | Passed |
| Frontend | `npm run typecheck` (`tsc --noEmit`) | Passed |
| Frontend | `npm test` (`vitest run`) | Passed (`2 passed`) |
| Frontend | `npm run build` (`tsc -b && vite build`) | Passed (`dist/` built in `2.39s`) |

## 4. Remaining Limitations & Open Items

- **GitHub Remote Not Linked:** `https://github.com/AyushSahu-OpenSrc/RailGuard-AI` returned `404` during Phase 01; commits are local only until access/repo URL is confirmed.
- **Render Postgres Persistence:** Not yet provisioned in `render.yaml` due to Render's 30-day free Postgres expiration; will be finalized with user input prior to Phase 04/16.
- **Visual Browser Screenshot QA:** Full multi-viewport Playwright screenshot inspection is scheduled in Phase 09 (Design System) & Phase 16 (Full QA); Phase 02 frontend has unit + build verification only.
- **Local Node Engine Notice:** Local Node is `v25.6.1` (non-LTS), triggering `EBADENGINE` warnings for `jsdom@31`/`vitest@5` (CI uses Node 22 LTS).
- **No Database / Auth Yet:** `/readyz` reports `database_configured: false`. Zero Trust AuthN/RBAC/ABAC begins in Phase 03, DB schema & synthetic generator in Phase 04.

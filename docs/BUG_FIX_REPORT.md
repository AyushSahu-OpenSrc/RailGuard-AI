# RailGuard AI — Bug Fix Report (`Phases 01–16` + Release QA)

This report lists all confirmed bugs discovered during development, code review, security audits, and automated/browser QA, along with their severity, root cause, fix location, and verified resolution status.

---

## Summary by Severity

| Severity | Found | Fixed | Open |
| :--- | :---: | :---: | :---: |
| **Critical** | `2` | `2` | `0` |
| **High** | `6` | `6` | `0` |
| **Medium** | `7` | `7` | `0` |
| **Low / Hygiene** | `3` | `3` | `0` |
| **Total** | **`18`** | **`18`** | **`0`** |

---

## Complete Bug & Fix Log

| Bug ID | Phase / Stage | Severity | Area / File | Issue Description | Fix Implemented | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `BUG-001` | Release Audit | **Critical** | `backend/app/api/predictions.py`, `agents.py`, `reports.py` | Missing explicit ABAC division-scope guards on select research/export endpoints | Added division-scope authorization checks on all prediction, agent, and report endpoints; verified via `pytest` and live ABAC checks | **Fixed** |
| `BUG-002` | Release Audit | **Critical** | `render.yaml` | Backend deploy config omitted sibling `./ml` package install, `alembic upgrade head`, `DATABASE_URL`, and `COOKIE_SAMESITE=none` for cross-origin sessions | Updated `render.yaml` root build/start commands, env vars, HTTPS cookie invariants (`config.py`), and security headers | **Fixed** |
| `BUG-003` | Phase 07 | **High** | `ml/railguard_ml/matching.py` | Duplicate-competitor candidates within chainage tolerance were not flagged as ambiguous before greedy/Hungarian linkage | Updated matching engine to detect competing candidates and route ambiguous pairs to human review | **Fixed** |
| `BUG-004` | Phase 13 | **High** | `backend/app/api/reports.py` | `fpdf2` threw `Not enough horizontal space to render a single character` on long provenance values | Switched PDF rows to stacked bold label + full-width `multi_cell` with explicit `set_x(l_margin)` | **Fixed** |
| `BUG-005` | Phase 14 E2E | **High** | `frontend/` API client | Frontend called `/api/v1/admin/audit/verify` instead of the registered backend route `/api/v1/admin/audit-events/verify` | Aligned client path with backend OpenAPI route; verified `Audit Log` verify button returns `valid: true` | **Fixed** |
| `BUG-006` | Master Exec | **High** | `backend/app/api/dashboard.py` | `AuditEvent.created_at` could be serialized as string or datetime depending on DB row state, causing dashboard summary errors | Added defensive normalization for `created_at` timestamps; added `backend/tests/test_dashboard.py` | **Fixed** |
| `BUG-007` | Phase 11 | **High** | `frontend/src/components/DigitalTwinView.tsx` | Reusing wrapper DOM node when toggling between 3D WebGL canvas and 2D SVG fallback caused stale WebGL context glitches | Added distinct React keys (`key="twin-3d-wrap"` / `key="twin-2d-wrap"`) and verified toggle in Playwright | **Fixed** |
| `BUG-008` | Master Exec | **High** | `frontend/src/components/DigitalTwinView.tsx` | Duplicate closing `<div>` JSX syntax error introduced during `Reset View` toolbar update | Removed duplicate tag; `tsc --noEmit` and `vite build` passed cleanly | **Fixed** |
| `BUG-009` | Phase 08 | **Medium** | `frontend/src/components/TrendAnalysisView.tsx` | Recharts animation clipped lines during instant render; legend overlapped axis ticks; CSS uppercase converted `σ` to `Σ` | Disabled animation for deterministic rendering (`isAnimationActive={false}`), moved legend to top, wrapped sigma in `<span className="normal-case">σ</span>` | **Fixed** |
| `BUG-010` | Phase 09 | **Medium** | `frontend/src/App.tsx` | TypeScript `TS18047` possible null inside `renderSidebar`, and mobile header buttons wrapped awkwardly on `390px` | Passed narrowed `activeUser` argument and enforced `flex-nowrap` with responsive truncation | **Fixed** |
| `BUG-011` | Phase 11 | **Medium** | `frontend/src/components/DigitalTwinView.tsx` | Opaque rail foot geometry occluded embedded synthetic defect marker from lower viewing angles | Switched rail mesh to translucent (`opacity: 0.38`, `depthWrite: false`), added `EdgesGeometry`, set flaw marker `renderOrder = 10` | **Fixed** |
| `BUG-012` | Phase 14 | **Medium** | `frontend/src/components/PredictionsView.tsx` | ESLint `react-hooks/exhaustive-deps` warning in chart memoization | Wrapped derived data array cleanly in `useMemo` | **Fixed** |
| `BUG-013` | Phase 14 | **Medium** | `backend/app/api/digital_twin.py` | `mypy --strict` narrowing failure on optional prediction record (`pr_rec`) | Added explicit `None` guard before attribute access | **Fixed** |
| `BUG-014` | Release Audit | **Medium** | `.github/workflows/ci.yml` | CI did not install sibling `../ml` editable package or run migration upgrade check | Added `pip install -e ../ml` and Alembic upgrade verification step | **Fixed** |
| `BUG-015` | Master Exec | **Medium** | `frontend/src/components/SecurityOverview.tsx` | Missing defensive optional chaining on live summary response sub-objects | Added safe optional chaining (`?.`) and empty-state fallbacks | **Fixed** |
| `BUG-016` | Release Opt | **Low** | `backend/` (`14` files) | Ruff `E501` line-length formatting violations | Reformatted all lines cleanly (`ruff format --check` = `0` issues) | **Fixed** |
| `BUG-017` | Release Opt | **Low** | `frontend/vite.config.ts` | Single initial JS bundle (`798.76 kB`) triggered Vite chunk-size warning | Configured `manualChunks` + `React.lazy()` (`-82%` initial shell JS) | **Fixed** |
| `BUG-018` | Master Exec | **Low** | `frontend/src/App.test.tsx` | Default `waitFor` timeout raced lazy-loaded `TrendAnalysisView` chunk in Vitest | Increased `waitFor` timeout to `10000ms`; `6/6` Vitest tests pass | **Fixed** |

---

## Non-Blocking External Advisories (Documented, Not Bugs)
- **`StarletteDeprecationWarning` (`httpx2`):** Emitted only by `starlette.testclient.TestClient` during pytest runs. Zero runtime impact on FastAPI/Uvicorn; dependency versions intentionally left pinned to prevent churn.
- **No `XGBoost` Wheel Installed:** Intentionally substituted by `scikit-learn` `GradientBoostingRegressor` for Render 512 MB free-tier reliability ([ADR-0002](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/adr/0002-gradient-boosting-over-xgboost.md)).

# RailGuard AI — Phase 07 Report

**Phase:** Phase 07 – Successive Inspection Comparison & Spatial Defect Matching Research Engine  
**Status:** Complete & Verified Locally (Awaiting Approval for Phase 08 & Remote Integration)  
**Date:** 2026-12-30  
**Backup Branch:** `backup/phase-06-66fecd2` (preserved intact at `66fecd2`)  
**Remote Push:** **NOT pushed** (awaiting local `AyushSahu-OpenSrc` authentication to integrate with `origin/main` `3f6718dfbb8662adfa309cb92fae9a320259452c`)  

## 1. Deliverables Completed

### Defect Matching Research Engine ([matching.py](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/ml/railguard_ml/matching.py))
- Pure-Python, zero-extra-dependency deterministic matching engine comparing **3 transparent approaches**:
  1. `EXACT_ID` — strict identical `specimen_code` + `zone_label` baseline.
  2. `GREEDY_PROXIMITY` — sorted composite similarity greedy one-to-one assignment.
  3. `OPTIMAL_HUNGARIAN` — exact Kuhn-Munkres rectangular minimum-cost assignment.
- Transparent composite confidence (`0..1`) weighting dimensionless `Δch`, specimen consistency, zone, and defect family with penalties for duplicates, missing values, and conflicting specimen references.
- **Safety Guarantee (never silently merges uncertain matches):** Flags `AMBIGUOUS_REVIEW_REQUIRED` whenever confidence `< 0.62`, a runner-up candidate is within `ambiguity_margin`, a duplicate record competes inside tolerance, or specimen references conflict.
- **Bug Found & Fixed During Phase 07 Unit Testing:** Initially, a competing duplicate observation (`dup=True`) penalized below `ambiguity_margin` left the clean pair marked `MATCHED`. Fixed to explicitly detect **any competing duplicate candidate within tolerance** and route the pair to human review.
- **Synthetic Benchmark Evaluator:** Computes `Precision`, `Recall`, `F1-score`, `False Match Rate`, and `Unmatched Record Rate` against generated `track_defect_uid` labels — stamped **`SYNTHETIC EVALUATION ONLY`**.

### Database Migration & APIs
- [0005_phase07_comparison.py](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/backend/alembic/versions/0005_phase07_comparison.py) & [comparisons.py](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/backend/app/models/comparisons.py): `comparison_runs` and `comparison_match_items`.
- [comparisons.py](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/backend/app/api/comparisons.py): `/run`, `/benchmark`, `/`, `/{id}`, `/{id}/items/{item_id}/review` (`review:write`, audited, **never mutates original observations**), and `/{id}/export` (formula-injection-safe CSV/JSON).

### Light Glassmorphism UI ([ComparisonDashboardView.tsx](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/frontend/src/components/ComparisonDashboardView.tsx))
- Run selector + algorithm + dimensionless chainage tolerance + CSV/JSON exports.
- Side-by-side results table with KPI cards (`Matched`, `Ambiguous`, `New`, `Missing`), confidence %, `Δ Size`, and match reason.
- Interactive **Recharts** pastel bar charts: Baseline vs Target Size Index and 3-Algorithm Synthetic Benchmark (`Precision`, `Recall`, `F1`, `FalseMatch`).
- **Human Review Queue** with required rationale + Confirm/Reject buttons (`review:write`).
- Traceable Comparison History table.

## 2. Verification Evidence

| Suite | Check | Result |
| :--- | :--- | :--- |
| ML (`railguard_ml`) | `ruff check` / `mypy --strict` / `pytest` | Passed (`6 passed`, incl. duplicate-competitor ambiguity & Exact vs Hungarian tests) |
| Backend | `ruff check` / `ruff format --check` | Passed (`47` files formatted) |
| Backend | `mypy app` (`strict = true`) | Passed (`0` issues across `33` source files) |
| Backend | `bandit -r app -ll` | Passed (`0` Medium/High issues across `6,685` LOC) |
| Backend | `pytest` (`9.2.0`) | Passed (`23 passed` — incl. comparison run, 3-algo benchmark, review immutability, RBAC/ABAC, Alembic `0005` rollback) |
| Frontend (`Node v22.24.0`) | `npm audit` | Passed (`found 0 vulnerabilities` after adding `recharts`) |
| Frontend (`Node v22.24.0`) | `eslint --max-warnings 0` / `tsc --noEmit` | Passed |
| Frontend (`Node v22.24.0`) | `vitest run` | Passed (`5 passed`) |
| Frontend (`Node v22.24.0`) | `vite build` | Passed (`dist/` built cleanly; bundle chunk-size notice noted for Phase 11/16 code-splitting) |
| Playwright E2E Visual QA | Desktop (`1440×900`) & Mobile (`390×844`) | Passed (`errors: []`, `overflowIssues: []`, `bodyLum: 0.97`, `asideLum: 1.00`) |

## 3. Known Limitations & Next Gate

- **Synthetic Evaluation Only:** Benchmark scores (often near 100% on clean synthetic fixtures) **do not** represent real-world railway USFD accuracy where noise, drift, coupling loss, and unlabeled flaws occur.
- **Bundle Size Notice:** Adding `recharts` raised the single JS chunk to ~706 kB (194 kB gzipped); lazy route code-splitting is planned alongside Three.js in Phase 11/16.
- **GitHub Remote Sync Pending:** Commits remain local until `AyushSahu-OpenSrc` is authenticated in Windows Credential Manager to safely integrate with `origin/main` (`3f6718dfbb8662adfa309cb92fae9a320259452c`).
- **Phase 07 Scope Boundary:** Growth trend rates & statistical change detection (Phase 08), 3D Digital Twin (Phase 11), ML forecasting/RSL (Phases 12–13), and Agentic AI (Phase 14) have **not** been started.

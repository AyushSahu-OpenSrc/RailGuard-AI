# RailGuard AI — Gold Release Verification Report

- **Project:** RailGuard AI (`v1.0.0`) — PS 07: Defect Growth Propagation Analysis in Rails and Welds
- **Verified Timestamp:** `2026-12-30T17:30:27.766Z`
- **Base Commit:** `1a36aff` (followed by Gold Release local commit on `main`)
- **Verified Stack Versions (from `frontend/package.json`):**
  - React `^18.3.1` · React DOM `^18.3.1` · Vite `^8.4.6` · TypeScript `^5.7.2`
  - Three.js `^0.188.0` · Recharts `^3.11.3` · Tailwind CSS `^3.4.17` · Vitest `^5.1.2`
- **Primary Synthetic Demo Batch:** `SYN-303-DBAD97` (`LARGE 40×8`)
- **Primary Demo Model & Workflow:** `MDL-F1BE3E12` · `AGT-7EB06CAA` (`7/7` agents, `0` `SKIPPED`, `deterministic_local`)

---

## 1. Evidence-Based Deficiencies Resolved

| # | Deficiency (87/100 Review) | Resolution |
|---|---|---|
| 1 | Single 3D viewport with static baseline readout | Upgraded [DigitalTwinView.tsx](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/frontend/src/components/DigitalTwinView.tsx) to **two separate synchronized Three.js WebGL viewports** (Baseline vs Selected) with `RoomEnvironment` studio reflections, `MeshPhysicalMaterial` steel shading, soft PCF shadows, bidirectional `OrbitControls` camera sync, fullscreen comparison, smooth playback, and interactive observation details. |
| 2 | Text-only modal Judge Mode | Rebuilt [JudgeDemoMode.tsx](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/frontend/src/components/JudgeDemoMode.tsx) as a **live floating frosted-glass presenter dock** mounted in `App.tsx`. Navigates the real application across all 10 steps with highlight rings, keyboard shortcuts, and preserved dataset context. |
| 3 | Stale `selectedBatchCode` alongside explicit `batch_id` | Added centralized `syncSelectedBatch()` in `App.tsx` so switching dataset batches clears incompatible specimen IDs, specimen codes, and stale `selectedBatchCode`. Updated `ReportsView.tsx` to clear stale search text when `initialBatchId` changes. |
| 4 | Incomplete Playwright test assertions | Created [verify_gold.mjs](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/GOLD_RELEASE/verify_gold.mjs) checking **12/12** assertions: all 10 live Judge Mode slides, dual 3D `<canvas>` presence, batch switching, `± std` label, Model Card tab, **7 distinct agent nodes** via `data-agent-node`/`data-agent-status`, clean report filtering, **actual PDF extracted text** via per-font `ToUnicode` CMap decoder, all 10 Guided Demo steps, zero unexpected console errors, and 5 responsive viewports. |
| 5 | Documentation version & check-count mismatches | Fixed `"React 19"` → `"React 18"` in `LandingPage.tsx`. Reconciled check counts so this report matches `gold_playwright_results.json` exactly (`12 / 12`). Fixed `±Σ` uppercase CSS rendering → `± std` in `PredictionsView.tsx`. |

---

## 2. Automated Quality Gate Results

### Frontend
- `eslint . --max-warnings 0`: **PASS** (`0` errors, `0` warnings)
- `tsc --noEmit`: **PASS**
- `vitest run --testTimeout=30000`: **PASS** (`6/6` passed in `6.98s`)
- `tsc -b && vite build`: **PASS** (`650` modules transformed in `3.18s`)

### Backend & ML (unchanged since `1a36aff`)
- `ruff check ml backend/app`: **PASS**
- `mypy --strict`: **PASS** (`0` issues in `46` source files)
- `bandit -r backend/app -ll -q`: **PASS**
- `pytest ml backend -q`: **PASS** (`41 passed, 1 warning` — test-only `StarletteDeprecationWarning` for `httpx2`)

### Playwright E2E Verification (`gold_playwright_results.json`)
- **Total Checks:** `12` · **Passed:** `12`
- **Unexpected Console Errors:** `0` (`expectedAuthProbeErrors`: `2` pre-login `401` probes to `/api/v1/auth/me`)
- **Failed Requests (post-login):** `0`
- **Overflow Issues (`1920`, `1440`, `1366`, `768`, `390`):** `0`
- **Light Glassmorphism Luminance:** `bodyLum = 0.971`, `asideLum = 1`
- **Performance:** TTFB `11 ms`, DOMContentLoaded `128 ms`, Load `129 ms`, JS Heap `57.51 MB`

| Check Key | Result |
|---|---|
| `landingShowsReact18` | `true` |
| `judgeAll10StepsVerified` | `true` |
| `dualSynced3dViewportsOk` | `true` |
| `batchSwitchClearsStaleOk` | `true` |
| `mlRmseLabelFixed` | `true` |
| `modelCardOk` | `true` |
| `sevenDistinctAgentsNonSkipped` | `true` |
| `reportsNoStaleSearchWithBatchId` | `true` |
| `pdfTextVerified` (`MDL-F1BE3E12_model.pdf`, `52,723` B) | `true` |
| `guidedAll10` | `true` |
| `noConsoleErrors` | `true` |
| `noOverflowAcross5Viewports` | `true` |

### Agent Nodes Verified (`AGT-7EB06CAA`)
1. Data Validation Agent — `WARNING`
2. Historical Comparison Agent — `COMPLETED`
3. Prediction Analysis Agent — `COMPLETED`
4. Digital Twin Research Agent — `COMPLETED`
5. Uncertainty Assessment Agent — `COMPLETED`
6. Human Review Coordination Agent — `WARNING`
7. Technical Reporting Agent — `COMPLETED`

---

## 3. Honest Remaining Limitations (No Artificial 100/100 Claim)

1. **Synthetic Data Only:** All USFD observations, defect geometries, growth curves, and ML benchmarks are dimensionless fictional fixtures. No Indian Railways / RDSO validation or operational safety certification is claimed.
2. **GradientBoosting vs XGBoost:** Uses `scikit-learn` `GradientBoostingRegressor` instead of `XGBoost` to fit Render's 512 MB free tier (ADR-0002).
3. **Deterministic Local Agents:** All 7 advisory agents execute rule-based `deterministic_local` synthesis (`llm_used=False`, zero paid APIs). Human review is mandatory.
4. **No External Push / Deploy Yet:** Changes are committed locally on `main` only; GitHub push and Render/Neon deployment remain paused pending approval/authorization.
5. **Test-Only Starlette Deprecation:** `StarletteDeprecationWarning` for `httpx2` remains non-blocking in `pytest`.

# RailGuard AI — Phase 16 Final Railway Research Proposal Package

> **Integrity Notice:** This proposal package presents an **advisory research prototype** built on **clearly labelled synthetic datasets**. It makes **no claim of Indian Railways / RDSO approval, operational readiness, or validated field predictive accuracy**. All citations listed below are established, verifiable public standards/methods — no fabricated paper citations or invented railway metrics are included.

## 1. Executive Summary
RailGuard AI is a full-stack, Zero Trust, light-glassmorphism research platform designed for **PS 07 – Defect Growth Propagation Analysis in Rails and Welds**. Across 16 structured phases, it delivers provenance-tagged synthetic USFD data management, virtual track hierarchy and rail/weld asset registries, secure CSV/XLSX/JSON ingestion with rollback QA, run-on-run spatial defect matching (Exact, Greedy, Optimal Hungarian), longitudinal trend and change-point analytics (Theil-Sen, Mann-Kendall, two-sided CUSUM), reproducible ML forecasting benchmarks with conformal 90% uncertainty intervals, an interactive Three.js 3D virtual rail/weld Digital Twin lab (with 2D SVG fallback), bounded 7-agent deterministic research orchestration with human approval gates, and watermarked PDF/CSV/JSON reporting.

## 2. Official Problem Statement
**PS 07 – Defect Growth Propagation Analysis in Rails and Welds**  
*Objective:* Support run-on-run Ultrasonic Flaw Detection (USFD) inspection comparison, longitudinal defect evolution analysis, uncertainty-aware forecasting research, and human-reviewed maintenance decision support — strictly without autonomous control of railway infrastructure.

## 3. Research Objectives
1. Establish traceable, provenance-tagged longitudinal inspection history linking observations across successive USFD cycles.
2. Benchmark transparent spatial record-linkage methods (Exact ID vs Greedy vs Kuhn-Munkres Hungarian) while routing ambiguous/duplicate observations to human reviewers.
3. Quantify growth trends and abrupt step changes using robust non-parametric statistics (Theil-Sen, Mann-Kendall, CUSUM, MAD) with minimum-observation guards.
4. Evaluate interpretable baseline and ML forecasting models under strict **asset-grouped splits** to prevent track leakage, surfacing 90% residual uncertainty intervals.
5. Provide a conceptual 3D virtual Digital Twin and bounded advisory multi-agent workflow under Zero Trust cybersecurity controls.

## 4. Literature & Standards Foundations (Verified References Only)
- **Kuhn, H. W. (1955):** *The Hungarian Method for the assignment problem*, Naval Research Logistics Quarterly — mathematical foundation for Phase 07 `OPTIMAL_HUNGARIAN` linkage.
- **Theil, H. (1950) & Sen, P. K. (1968):** Non-parametric median pairwise slope estimator — robust longitudinal trend rate in Phase 08.
- **Mann, H. B. (1945) & Kendall, M. G. (1975):** Non-parametric monotonic trend test — Phase 08 trend significance testing.
- **Page, E. S. (1954):** Continuous inspection schemes (CUSUM) — Phase 08 abrupt step-change detection.
- **Holt, C. C. (1957):** Linear exponential smoothing — Phase 10 short-series benchmark.
- **Breiman, L. (2001):** *Random Forests*, Machine Learning — Phase 10 ensemble regressor.
- **Friedman, J. H. (2001):** *Greedy Function Approximation: A Gradient Boosting Machine* — Phase 10 boosting regressor.
- **NIST SP 800-207:** *Zero Trust Architecture* — Phase 03/14 access-control design baseline.
- **OWASP ASVS v4.0:** Application security verification guidance (Argon2id, HttpOnly cookies, CSRF, audit hash chaining, CSV formula sanitization).
- **RDSO USFD Context (Reference Pending):** *Official edition of Indian Railways / RDSO Manual for Ultrasonic Testing of Rails and Welds was not supplied in workspace; all thresholds in this prototype (`OBS_DEMO`, `REM_DEMO`, `IMR_DEMO`) are illustrative dimensionless bins only.*

## 5. Existing Technology Comparison & Research Gap
| Dimension | Manual Spreadsheet / Single-Run Review | RailGuard AI Research Prototype |
| :--- | :--- | :--- |
| Run-on-Run Linkage | Manual matching, prone to silent merges | Exact / Greedy / Hungarian + ambiguity review queue |
| Data Quality | Silent overwrites or missing values | NULL preservation, duplicate flags, atomic rollback |
| Trend Statistics | Visual inspection | Theil-Sen, Mann-Kendall, CUSUM, MAD + `<3`-pt guard |
| ML Integrity | Ad-hoc splits risking data leakage | Asset-grouped 60/20/20 splits + 90% conformal bands |
| AI Governance | Unbounded chatbot claims | 7 read-only deterministic agents + human approval gate |
| Security | Shared files | Argon2id, MFA, RBAC/ABAC, SHA-256 audit hash chain |

## 6. Proposed System Architecture & Data Flow
```mermaid
flowchart LR
  UI["React 18 + Light Glass UI\n(Lazy 3D Twin & Recharts)"] --> API["FastAPI Zero Trust API\n(RBAC / ABAC / CSRF / Audit)"]
  API --> ML["railguard_ml Engine\n(Matching / Trends / Forecasting)"]
  API --> AGT["7 Bounded Read-Only Agents\n(deterministic_local)"]
  API --> PDF["PDF / CSV / JSON Reports\n(Watermarked Synthetic)"]
  API --> DB[("SQLAlchemy + Alembic 0001-0007\nSQLite Dev / Neon PostgreSQL")]
```

## 7. Security Architecture Summary
- **Authentication:** Argon2id password hashing, short-lived `HttpOnly` JWT access cookies, rotating refresh token families with replay detection, double-submit CSRF tokens, optional TOTP MFA (`pyotp` + offline SVG QR via `segno` + Fernet-encrypted secrets + 8 single-use recovery codes), sliding-window rate limiting, and account lockout.
- **Authorization:** Least-privilege RBAC (`viewer`, `analyst`, `engineer_reviewer`, `security_admin`) + ABAC (`division_scopes` + `clearance_level`).
- **Integrity & Audit:** Append-only SHA-256 hash-chained `audit_events` with automatic secret scrubbing; formula-injection neutralization on all CSV exports; DB CHECK constraints preventing synthetic models from setting `validated_for_field_use = true`.

## 8. Development Budget & Timeline
- **Infrastructure Spend:** **`$0` (Free Tier Only)** — local Python/Node 22 development, `render.yaml` free-tier Blueprint, open-source libraries (`FastAPI`, `SQLAlchemy`, `scikit-learn`, `Recharts`, `Three.js`, `fpdf2`).
- **Future Validation Phase Budget:** Depends on authorized RDSO/Zonal Railway dataset curation, dedicated hosting tier (if moving beyond free-tier 512 MB sleep limits), and independent NDT expert engineering audit.

## 9. Indian Railways Data & Engineering Validation Requirements
Before any real-world evaluation can begin, the platform requires:
1. Official, written dataset authorization & anonymization policy from Indian Railways / RDSO.
2. Representative longitudinal USFD records with calibrated physical units, probe angles, steel grades, rail profiles, weld types, axle-load / GMT exposure, and documented maintenance resets.
3. Qualified NDT Level-III / Track Engineering review of real defect-matching tolerances, severity classes, and action rules.
4. Independent blind validation against held-out railway divisions and seasons before claiming operational predictive accuracy.

## 10. Key Limitations
- All current demonstrations use **dimensionless synthetic fixtures**.
- Virtual 3D Digital Twin is conceptual geometry — not calibrated to physical ultrasonic wave propagation.
- `XGBoost` is detected gracefully when installed; lightweight `scikit-learn GradientBoostingRegressor` is used by default to fit Render's 512 MB free-tier memory envelope.
- GitHub remote push (`AyushSahu-OpenSrc`) and live Render/Neon deployment await user-interactive authentication.

## 11. Prototype Demonstration Script (5–7 Minutes)
1. **Sign-In & Overview:** Show light glassmorphism login, mandatory synthetic/advisory banners, Research Modules launchpad, and live ABAC policy tester.
2. **Datasets & Import:** Generate a seeded synthetic batch (10 specimens × 5 runs), inspect provenance & QA completeness, and show the secure CSV/XLSX/JSON drag-and-drop validator.
3. **Run Comparison (Phase 07):** Execute `OPTIMAL_HUNGARIAN` + 3-algorithm benchmark chart + accessible table toggle + human review queue.
4. **Trend Analysis (Phase 08):** Show Track Time Series (`Size`, `Amplitude`, `OLS`, `Noise Envelope`, `Residual σ`), CUSUM step jumps, and Severity Transition Matrix.
5. **ML Forecasting (Phase 10):** Train reproducible 4-model suite (Naive, Linear, RF, GB), inspect 90% conformal uncertainty intervals and explainability chart.
6. **Digital Twin 3D (Phase 11):** Rotate/zoom conceptual Vignoles rail/weld specimen, scrub progression timeline slider, switch scenarios (`Observed` → `Upper 90%`), toggle 2D schematic fallback.
7. **Agents & Reports (Phases 12–13):** Run the 7 bounded read-only agents, approve through the human gate, and export a watermarked **PDF** report.
8. **Audit Log (Phase 14):** Verify the intact SHA-256 hash chain.

## 12. Repository & Deployment Links
- **GitHub Repository:** https://github.com/AyushSahu-OpenSrc/RailGuard-AI (local integration commit pending `AyushSahu-OpenSrc` GCM sign-in)
- **Live Deployment URL:** *Pending authorized Render workspace setup using `render.yaml` (not yet deployed).*

# RailGuard AI — Demo Scripts & 30 Judge Q&A

## 3-Minute Demonstration Script
- **0:00–0:25:** Landing page & problem introduction (`PS 07`), light glassmorphism architecture, synthetic disclaimer.
- **0:25–0:55:** Command Center live KPIs, click a virtual specimen on the synthetic network schematic, launch **Live Judge Mode**.
- **0:55–1:30:** Walk through Comparison (`OPTIMAL_HUNGARIAN`), Growth Trends (Theil-Sen / Mann-Kendall / CUSUM), and ML Forecasting (`MDL-F1BE3E12`, `5×` asset-grouped, Model Card).
- **1:30–2:15:** **Dual Synchronized 3D Digital Twin** — drag one viewport to demonstrate real-time camera sync between Baseline and Selected cycles, toggle Cross-Section / Play.
- **2:15–2:45:** **Seven-Agent Radial Studio** (`AGT-7EB06CAA`, `deterministic_local`, zero paid APIs) and **Research Evidence Explorer** (Lineage + PS 07 Traceability + Replay).
- **2:45–3:00:** Download Unicode vector-charted PDF report from Reports Console and summarize honest future validation roadmap.

## 5-Minute Demonstration Script
Follow the **11-step Live Judge Mode walkthrough** (`1 / 11` → `11 / 11`):
1. Problem Statement (`overview`, ~25s)
2. Existing Research Gap (`datasets`, ~25s)
3. Synthetic Dataset (`history`, ~25s)
4. Historical Comparison (`comparisons`, ~30s)
5. Growth Visualization (`trends`, ~25s)
6. Forecasting & Uncertainty (`predictions` + `Model Card`, ~35s)
7. Dual 3D Digital Twin (`digital_twin`, drag/zoom/play, ~40s)
8. Seven-Agent Review (`agents`, inspect conflict reconciliation, ~30s)
9. Evidence Explorer (`evidence`, Lineage → Traceability → Replay, ~30s)
10. Downloadable Report (`reports`, export `MDL-F1BE3E12_model.pdf`, ~25s)
11. Innovation & Roadmap (`help_demo`, limitations & next steps, ~10s)

## 30 Potential Judge Questions & Concise Answers
1. **Is this real railway data?** No — clearly labeled synthetic dimensionless fixtures (`SYN-*`) until authorized railway data is provided.
2. **Are you claiming RDSO certification?** No. All outputs are advisory research projections requiring qualified human engineering review.
3. **Why not use XGBoost?** `scikit-learn` `GradientBoostingRegressor` keeps deployment lean inside Render's 512 MB free tier (ADR-0002).
4. **How do you prevent ML data leakage?** `5×` repeated asset-grouped 60/20/20 splits keep all runs of a virtual specimen in a single partition.
5. **How is the best model selected?** Strictly by validation RMSE mean; independent test splits are preserved for final reporting only.
6. **What is the current benchmark result on `SYN-303-DBAD97`?** `MDL-F1BE3E12` selects `LINEAR_REGRESSION` with Test RMSE `7.39 ± 1.37` and `88.8%` 90% residual-quantile interval coverage.
7. **Are the 7 AI agents calling OpenAI/Gemini?** No. They run honest `deterministic_local` rule-based synthesis (`llm_used=False`, zero paid APIs).
8. **Why use deterministic agents?** Reproducibility, auditability, zero hallucinated citations, and zero paid API risk for research prototypes.
9. **What happens to missing observations?** Preserved as `NULL` and flagged — never silently imputed.
10. **How are duplicate records handled?** Detected via signature matching, flagged, and excluded from trend slopes until reviewed.
11. **What matching algorithms are implemented?** Exact ID, Greedy Proximity, and Optimal Hungarian (`scipy`/cost-matrix linkage).
12. **What happens with ambiguous spatial matches?** Flagged `AMBIGUOUS` and routed to the human review queue; never silently merged.
13. **Which statistical tests detect defect growth?** Non-parametric Theil-Sen slope, Mann-Kendall significance, and two-sided CUSUM shift detection.
14. **Are both 3D Digital Twin viewports real WebGL scenes?** Yes — two independent Three.js canvases with bidirectional `OrbitControls` camera sync.
15. **What if WebGL is unavailable?** Automatic graceful fallback to a 2D SVG cross-section schematic.
16. **How is authentication secured?** Argon2id password hashing, HttpOnly session cookies, CSRF tokens, and optional TOTP MFA with recovery codes.
17. **How is authorization enforced?** Least-privilege RBAC plus division/clearance ABAC evaluated server-side on every endpoint.
18. **How do you protect audit integrity?** SHA-256 hash-chained audit events with an integrity verification endpoint.
19. **Does switching datasets leave stale data?** No — centralized `syncSelectedBatch()` clears incompatible specimens, batch codes, and stale search filters.
20. **How are PDF reports verified?** Automated Playwright test downloads `MDL-F1BE3E12_model.pdf` and checks extracted text via per-font `ToUnicode` CMap decoding.
21. **Can RailGuard AI control live railway switches or signals?** No. Zero autonomous control capability by design.
22. **What database is supported?** Local SQLite for zero-config QA and Neon PostgreSQL via SQLAlchemy 2 + Alembic (`0001–0007`).
23. **How is CSV export secured?** Formula-injection neutralization prevents spreadsheet macro execution.
24. **What UI framework versions are used?** React `^18.3.1`, Vite `^8.4.6`, TypeScript `^5.7.2`, Three.js `^0.188.0`, Recharts `^3.11.3`, Tailwind CSS `^3.4.17`.
25. **Does it work on mobile devices?** Yes — verified zero horizontal overflow across `1920`, `1440`, `1366`, `768`, and `390` px.
26. **Why light glassmorphism only?** High legibility for engineering inspection reviews, consistent accessibility contrast, zero dark sidebar clutter.
27. **How can evaluators verify the entire pipeline quickly?** Click **Judge Mode** (11-step live walkthrough) or **Start Guided Demo** (10-step tour).
28. **What happens if a user refreshes the browser?** Authenticated session cookies restore cleanly without losing access.
29. **What is the biggest remaining limitation?** Lack of authorized real-world USFD + GMT + metallurgical field data for calibrated RSL validation.
30. **What is the next step after this prototype?** Authorized data onboarding, physics-informed degradation modeling, and independent railway engineering validation.

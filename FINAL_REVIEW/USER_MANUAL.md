# RailGuard AI (`v1.0.0`) — User Manual

> **Safety Notice:** RailGuard AI is an **advisory research prototype** operating exclusively on **synthetic, dimensionless USFD fixtures**. It does not certify rail safety or control live railway infrastructure.

## 1. Roles & Permissions
| Role | Access |
| :--- | :--- |
| `viewer` | Lowest-privilege default on self-registration. Access to Overview, Account & MFA, and ABAC Policy Check only. |
| `analyst` | Read datasets, assets, imports, comparisons, trends, ML predictions, Digital Twin, agents, and reports inside assigned `division_scopes`. |
| `engineer_reviewer` | All `analyst` permissions plus human review decisions (`review:write`) on ambiguous matches, trend escalations, agent workflows, and report reviews. |
| `security_admin` | Global access (`*`), user role/scope/clearance management, and SHA-256 audit log hash-chain verification. |

## 2. Navigation Overview
- **Collapsible Sidebar:** Click the `<` / `>` button on desktop to toggle between labeled and icon-only rail. On tablet/mobile, tap the menu button to open the light glass slide-over drawer.
- **Quick Search (`Jump to module…`):** Type any module name and press `Enter` to jump immediately.
- **Notifications Bell:** Shows synthetic provenance notices, advisory-only boundary, MFA enrollment prompt, and API status.
- **Profile Menu:** Displays role, clearance level, Account & MFA settings shortcut, and Sign Out.

## 3. Core Workflows
1. **Generate Synthetic Data (`Datasets & Provenance`):** Pick divisions, random seed, specimen count (`>= 10`), and successive runs (`>= 5`). Inspect completeness %, duplicates, missing-value flags, and export CSV/JSON.
2. **Manage Locations & Assets (`Track Hierarchy` / `Asset Registry`):** Browse virtual Zones → Divisions → Sections → Blocks, filter rail/weld profiles, inspect lifecycle timelines, and log maintenance notes (`assets:write`).
3. **Import Historical Data (`Import & Validation`):** Drag and drop `.csv`, `.xlsx`, or `.json` files (max 2 MB / 2,000 rows). Sensitive GPS/PII columns are automatically blocked, missing values remain `NULL`, and invalid batches roll back atomically.
4. **Compare Successive Runs (`Run Comparison`):** Select baseline and target runs, pick `EXACT_ID`, `GREEDY_PROXIMITY`, or `OPTIMAL_HUNGARIAN`, run the 3-algorithm synthetic benchmark (with Chart/Table toggle), and review ambiguous links in the Human Review Queue.
5. **Analyze Growth Trends (`Trend Analysis`):** Adjust Noise Floor, Change Threshold, and Alpha (`α`). Inspect Theil-Sen slope, Mann-Kendall `p`-value, OLS `R²`, `Residual σ`, CUSUM step events, Severity Transition Matrix, and Cohort Slopes. Flag concerning tracks for human review.
6. **Train ML Forecasting (`ML Predictions`):** Set seed and horizon (`+1`–`+3` cycles), compare Naive, Linear Regression, Random Forest, and Gradient Boosting on asset-grouped 60/20/20 splits, view 90% conformal intervals, and inspect feature explainability.
7. **Explore Digital Twin (`Digital Twin 3D`):** Drag to rotate and scroll to zoom the translucent Vignoles rail/weld specimen. Scrub the progression timeline slider, switch scenarios (`Observed` → `Upper 90%`), or toggle `2D Schematic` fallback.
8. **Run Advisory Agents (`AI Research Agents`):** Execute all 7 bounded read-only deterministic agents (`deterministic_local`). Inspect tool scopes, grounded DB citations, and approve/reject through the Human Approval Gate.
9. **Export Reports (`Reports & Reviews`):** Search/filter all provenance, comparison, trend, and ML artifacts and export watermarked **PDF**, formula-safe **CSV**, or **JSON** reports. Process flagged review records with rationale (`DEMO REVIEW ONLY — NOT ENGINEERING CERTIFICATION`).
10. **Security & Audit (`Account & MFA` / `Access Management` / `Audit Log`):** Enroll TOTP MFA with offline SVG QR code, manage single-use recovery codes, revoke active sessions, adjust user scopes, and click **Verify Hash Chain** to verify append-only SHA-256 audit integrity.

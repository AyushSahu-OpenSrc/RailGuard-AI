# RailGuard AI — Platinum Submission Dossier

## Abstract
**RailGuard AI** is a Zero Trust full-stack engineering research platform developed for **PS 07: Defect Growth Propagation Analysis in Rails and Welds**. It unifies synthetic run-on-run USFD ingestion, transparent spatial defect matching, non-parametric growth trend analysis, leakage-free asset-grouped ML forecasting with conformal uncertainty intervals, a dual synchronized 3D Digital Twin laboratory, seven deterministic read-only advisory agents, an interactive Research Evidence Explorer & Replay engine, and publication-grade PDF reporting — all under strict human-in-the-loop governance.

## Problem Statement
Repeated Ultrasonic Flaw Detection (USFD) inspections across rail lengths and welds produce longitudinal logs that are difficult to compare accurately when records contain missing entries, duplicates, or ambiguous locations. Without rigorous provenance, leakage-free evaluation, and explainable uncertainty bounds, research teams cannot systematically analyze synthetic or authorized defect progression.

## Proposed Solution
RailGuard AI delivers an end-to-end research pipeline backed by SQLAlchemy + Alembic migrations (`0001–0007`), FastAPI with RBAC/ABAC/MFA/CSRF/SHA-256 hash-chained audit logs, a sibling `railguard_ml` Python package, and a responsive React 18 + Vite 8 + TypeScript light glassmorphism interface featuring dual synchronized Three.js WebGL viewports.

## Innovation & Differentiation
1. **End-to-End Evidence Lineage & Research Replay:** Evaluators can trace every synthetic finding back to its seed, SHA-256 batch hash, comparison run, trend test, model version, and deterministic agent evidence chain, then replay specimen evolution cycle by cycle.
2. **Dual Synchronized 3D Digital Twin:** Two separate metallic studio WebGL viewports render Baseline vs Selected cycles side by side with bidirectional camera sync, `RoomEnvironment` reflections, soft shadows, X-Ray/Solid toggle, and Cross-Section presets.
3. **Honest Zero-Paid-API Agentic Orchestration:** Seven bounded read-only agents run `deterministic_local` rule-based synthesis (`llm_used=False`, zero paid APIs) with explicit conflict reconciliation and a mandatory human approval gate.
4. **Leakage-Free Conformal ML Benchmarking:** `5×` repeated asset-grouped 60/20/20 splits prevent track-identity leakage; selection uses validation RMSE exclusively; independent test splits remain untouched.

## ML Methodology, Sensitivity & Documented Failure Cases
- **Algorithms Benchmarked:** Naive Persistence baseline, Linear Regression, Random Forest, and `scikit-learn` `GradientBoostingRegressor` (ADR-0002: chosen over `XGBoost` to fit Render's 512 MB free-tier memory envelope).
- **Uncertainty Quantification:** Empirical 90% residual-quantile conformal intervals (`88.8%` observed coverage on `MDL-F1BE3E12`).
- **Missing-Data Sensitivity:** Missing synthetic records remain `NULL` (never silently imputed). Duplicate candidates are flagged and excluded from trend slopes until reviewed.
- **Documented Failure Cases:**
  1. Noisy-volatile fictional tracks inflate single-split variance across small datasets.
  2. Step-jump patterns challenge linear extrapolation beyond `+1` cycle.
  3. High chainage drift triggers `AMBIGUOUS` flags in proximity matching, requiring human adjudication.

## Future Research & Validation Roadmap
1. Integrate authorized Indian Railways USFD + Gross Million Tonnes (GMT) + axle load datasets under strict access controls.
2. Calibrate physics-informed fatigue/crack-propagation models against verified metallurgical ground truth.
3. Conduct independent RDSO/qualified railway engineering review before any field-level research claims.
4. Enable optional immutable WORM audit storage and external LLM providers only with explicit governance approval.

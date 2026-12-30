# RailGuard AI — PS 07 Requirement Traceability & Gap Analysis

**Problem Statement:** PS 07 — Defect Growth Propagation Analysis in Rails and Welds  
**Data Mode:** Synthetic, dimensionless research fixtures only  
**Certification Claim:** None (NOT certified or approved by Indian Railways or RDSO)

| # | PS 07 Requirement | Status | Implementation Evidence | Notes / Remaining Gap |
| :---: | :--- | :--- | :--- | :--- |
| 1 | Historical USFD record comparison | **Implemented** | `backend/app/api/comparisons.py`, `ComparisonDashboardView.tsx` | Side-by-side baseline vs target inspection cycles on synthetic data |
| 2 | Successive inspection analysis | **Implemented** | `ml/railguard_ml/matching.py`, `trends.py`, `TrendAnalysisView.tsx` | Exact, Greedy & Optimal Hungarian linkage; Theil-Sen, Mann-Kendall, CUSUM |
| 3 | Virtual location referencing | **Implemented** | `locations`, `SyntheticNetworkMap.tsx`, `LocationHierarchyView.tsx` | Fictional `ZONE → DIVISION → SECTION → BLOCK` hierarchy; zero real GPS |
| 4 | Rail and weld identification | **Implemented** | `backend/app/api/assets.py`, `AssetRegistryView.tsx`, `DigitalTwinView.tsx` | Plain rail, AT weld & FB weld virtual classes with lifecycle metadata |
| 5 | Observation growth analysis | **Implemented** | `ml/railguard_ml/trends.py`, `CommandCenterCharts.tsx` | 5 synthetic growth profiles (`LINEAR_STEADY`, `ACCELERATING_QUADRATIC`, `STEP_JUMP`, `PLATEAU_STABLE`, `NOISY_VOLATILE`) |
| 6 | Synthetic traffic loading history | **Partially implemented** | `InspectionRun.exposure_index` (dimensionless synthetic delta) | Placeholder index only; requires authorized Indian Railways GMT loading records |
| 7 | Synthetic maintenance history | **Implemented** | `MaintenanceRecord`, `AssetMaintenanceEvent`, `AssetRegistryView.tsx` | Illustrative simulated entries linked to virtual specimens |
| 8 | Predictive research modelling | **Implemented** | `ml/railguard_ml/forecasting.py`, `PredictionsView.tsx` | Naive, Linear, Random Forest, Gradient Boosting across `5×` repeated asset-grouped splits |
| 9 | Remaining-service-life (RSL) research limitations | **Requires authorized real-world validation** | Conformal 90% intervals + explicit disclaimers across UI & PDF | Outputs are dimensionless synthetic indices, **NOT** calibrated physical RSL |
| 10 | Human-reviewed decision support | **Implemented** | `AgentsView.tsx`, `ReportsView.tsx`, `HumanReviewRecord` | Mandatory approval gates on ambiguous matches, agents, and reports; zero autonomous control |
| 11 | Real-world field USFD calibration & RDSO approval | **Missing (External Data Dependency)** | Blocked pending authorized dataset access | Requires signed data agreement and independent railway metallurgical validation |

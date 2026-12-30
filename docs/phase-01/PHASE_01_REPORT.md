# RailGuard AI — Phase 01 Report
**Project:** RailGuard AI  
**Problem Statement:** PS 07 – Defect Growth Propagation Analysis in Rails and Welds  
**Target Repository:** `https://github.com/AyushSahu-OpenSrc/RailGuard-AI`  
**Phase Status:** Phase 01 Complete — **Awaiting Explicit Approval to Start Phase 02**  
**Date:** 2026-12-30  

> [!IMPORTANT]
> **Hard Gate Compliance:** Only Phase 01 (discovery, specification analysis, architecture, roadmap, standards, and risk documentation) has been executed. No application code has been scaffolded, no workspace files have been modified, and Phase 02 has **not** started. All engineering models referenced in this document are advisory research concepts; **no autonomous control of railway infrastructure** is permitted in any phase.

---

## 1. Existing Repository & Environment Inspection

### 1.1 Workspace Inspection
- **Active workspace:** `c:/Users/Ayush Sahu/OneDrive/Desktop/railway`
- **State:** Empty directory. No files, no `.git` folder, no existing codebase, no PS 07 specification documents or sample datasets present locally.

### 1.2 GitHub Repository Inspection
- **Target URL:** `https://github.com/AyushSahu-OpenSrc/RailGuard-AI`
- **REST API check (`api.github.com/repos/AyushSahu-OpenSrc/RailGuard-AI`):** `HTTP 404 Not Found`
- **Git remote check (`git ls-remote`):** `fatal: repository 'https://github.com/AyushSahu-OpenSrc/RailGuard-AI.git/' not found`
- **Account public repository listing (`AyushSahu-OpenSrc`):** 12 public repositories were returned (`ai-stock-league`, `codesage-extension`, `documind-ai`, `langchain`, `Myportfolio`, `Palm-Pay`, `PalmPay---ML-Model`, `palmpay-frontend-S`, `Resolve-AI`, `TCS_NQT_MOCK_TEST_Website`, `visionquery-rag`, `WebIntentOS`). **`RailGuard-AI` is not publicly visible.**
- **CLI auth check:** `gh` CLI is not installed in this environment.

> [!WARNING]
> **Repository Access Blocker:** Because `RailGuard-AI` returned `404`, it is either **private**, **not yet created**, **under a different repository name/organization**, or **requires authenticated access**. In compliance with repository preservation rules, no new `git init` or code scaffolding was performed. Please clarify access before Phase 02 begins.

### 1.3 Local Development Toolchain (Verified)
| Tool | Status | Verified Path / Version |
| :--- | :--- | :--- |
| `git` | Installed | `git version 2.51.0.windows.1` (`C:\Program Files\Git\cmd\git.exe`) |
| `node` | Installed | `v25.6.1` (`C:\Program Files\nodejs\node.exe`) |
| `npm` | Installed | `C:\Program Files\nodejs\npm.ps1` |
| `python` | Installed | `Python 3.12.10` (`...\WindowsApps\python.exe`) |
| `pip` | Installed | `...\WindowsApps\pip.exe` |
| `docker` | **Not Found** | Local dev & CI plan will not assume Docker locally |
| `gh` | **Not Found** | GitHub PR/auth workflows require `gh` or browser/PAT |
| `py` launcher | **Not Found** | Use `python -m venv` / `python` directly |

---

## 2. Detailed Railway PS 07 Specification Analysis

### 2.1 Specification Provenance Notice
The official, authoritative **PS 07 specification document** (governing organization, exact grading rubric, prescribed file schemas, statutory thresholds, and data-exchange formats) was **not provided** in the workspace and was **not located** as a public canonical document. This analysis therefore cleanly separates:
1. **Explicit User Prompt Requirements** (binding).
2. **Verified General Railway USFD Domain Context** (standard engineering terminology used to structure schemas safely; *not* claimed to be verbatim PS 07 statutory rules).
3. **Missing / Unverified Specifics** (flagged in Section 5; zero fabricated references or constants).

### 2.2 Core Engineering Problem Decomposition
PS 07 targets **defect growth propagation analysis in rails and welds** — distinct from single-pass flaw detection:

| Stage | Engineering Question | Key Technical Challenge |
| :--- | :--- | :--- |
| **1. Historical Ingestion** | What flaws were recorded across past USFD cycles, and on which exact rail/weld asset? | Mixed manual/vehicle-based formats, missing metadata, inconsistent chainage units, spelling/code variants. |
| **2. Run-on-Run Alignment** | Is flaw $j$ in Run $t$ the **same physical flaw** as flaw $i$ in Run $t-1$? | Chainage drift, GPS jitter, odometer slip, rail replacement/cropping events, closely spaced weld clusters. |
| **3. Growth Quantification** | How much has the flaw grown in dimension, severity amplitude, or classification vs. time and traffic load? | Operator/probe variability, sizing noise, non-uniform inspection intervals, missing GMT exposure logs. |
| **4. Propagation Modelling** | What is the plausible trajectory of flaw progression under cyclic traffic and track sensitivity? | Small/censored longitudinal samples, difference between parent rail vs. weld metallurgy, unmeasured thermal/residual stresses. |
| **5. Predictive / RSL Research** | What is the estimated time or GMT band before a tracked defect approaches a critical review threshold? | Avoiding point-estimate overconfidence; expressing uncertainty bands and distinguishing statistical fit from validated fracture mechanics. |
| **6. Human-Reviewed Support** | How should findings be prioritized for **qualified railway engineer review**? | Transparent evidence trails, Zero Trust scoping, sensitivity flags, zero automation bias, zero autonomous track control. |

### 2.3 General Railway USFD Domain Context (For Schema Readiness)
Standard ultrasonic flaw detection (USFD) practice (e.g., RDSO-aligned terminology common in Indian Railways) provides the baseline vocabulary that our platform should support as **configurable lookup tables** (not hard-coded statutory rules until the authoritative manual edition is supplied):

- **Asset categories:** Plain rail (parent rail), **Alumino-Thermic (`AT`) welds**, **Flash Butt (`FB`) welds**, and rail-end/fish-plated zones.
- **Common classification codes (configurable):**
  - `IMR` — Immediate Removal (Rail; critical)
  - `IMRW` — Immediate Removal (Weld; critical)
  - `DFWR` — Defective Weld Removable (critical weld threshold)
  - `REM` — Early Removal / scheduled replacement (moderate)
  - `OBS` — Observe (Rail; monitor across subsequent cycles)
  - `OBSW` — Observe (Weld; monitor across subsequent cycles)
- **Sensitivity / consequence context:** Track sections near **bridges, tunnels, curves, rail ends / fish-plate bolt holes, or turnouts** carry elevated failure consequence and are commonly subject to stricter monitoring/escalation policies (exact statutory escalation distances must be loaded from the authorized manual, not guessed).
- **Inspection modalities:** Manual hand-cart / push-trolley USFD and high-speed vehicle-based USFD.
- **Exposure metric:** Cumulative **Gross Million Tonnes (`GMT` / `MGT`)** alongside calendar time.
- **Representative defect families:** Transverse fissures/defects, longitudinal vertical/horizontal head-web flaws, bolt-hole cracks, rolling contact fatigue (squats, shelling, head checks), and weld discontinuities (porosity, slag inclusions, lack of fusion).
- **Fracture mechanics conceptual framing:** Cyclic fatigue crack growth is classically framed using Paris' Law:

$$\frac{da}{dN} = C (\Delta K)^m$$

where $a$ is crack size, $N$ is load cycles, $\Delta K$ is stress intensity factor range, and $C, m$ are **material- and environment-specific constants**.

> [!CAUTION]
> **No Fabricated Engineering Constants:** This platform must **not** hard-code unverified statutory cut-out limits, bridge escalation distances, or Paris' Law $C, m$ values as authoritative railway standards. All illustrative values used with synthetic data must be stored in configuration marked `SYNTHETIC_ILLUSTRATIVE` and replaced only after authorized engineering validation.

---

## 3. Functional & Non-Functional Requirements

### 3.1 Functional Requirements (FR)

#### A. Historical USFD Data Management
- **FR-01:** Ingest historical USFD inspection records via validated CSV/JSON upload and structured API endpoints, with dry-run schema preview before commit.
- **FR-02:** Maintain mandatory provenance tags (`data_source_type`: `synthetic` | `authorized`, dataset batch ID, ingest timestamp, uploader identity, schema version) on every record.
- **FR-03:** Validate records for physical/domain sanity (valid date ordering, non-negative dimensions, recognized configurable defect codes, valid rail/line references, duplicate detection, CSV formula-injection neutralization).
- **FR-04:** Preserve immutable raw ingested payload snapshots alongside normalized records to support reproducibility and auditability.
- **FR-05:** Support filtered search, pagination, record lineage inspection, and soft-deprecation (no silent destructive deletion of historical inspection runs).

#### B. Successive Inspection Comparison
- **FR-06:** Compare any two (or $N$ sequential) USFD runs on the same corridor/line/track segment.
- **FR-07:** Perform deterministic spatial defect matching using configurable tolerance windows (chainage offset, rail side left/right, asset type rail vs. weld, defect family) via optimal one-to-one assignment (e.g., Hungarian / linear sum assignment) to prevent ambiguous double-matching.
- **FR-08:** Classify each comparison item into explicit states: `PERSISTENT_MATCHED`, `NEW_OBSERVATION`, `NO_LONGER_OBSERVED` (e.g., rail replaced/cropped or missed detection), `AMBIGUOUS_CANDIDATE`, or `REPLACED_ASSET_CONTEXT`.
- **FR-09:** Allow authorized railway reviewers to manually confirm, reject, or re-link ambiguous matches, recording rationale in the audit log (human-in-the-loop alignment).

#### C. Defect Growth Trend Analysis
- **FR-10:** Compute per-defect and cohort-level growth deltas ($\Delta \text{size}$, $\Delta \text{amplitude}$, severity code transitions such as `OBS → REM` or `OBSW → IMRW`, rate per day and rate per GMT when traffic data exists).
- **FR-11:** Detect statistically notable trend states (accelerating, linear/steady, stable/noise-band, oscillating/measurement-variance) with explicit minimum-observation guards (e.g., flag `< 3` points as insufficient for curvature inference).
- **FR-12:** Compare defect growth cohorts by asset type (`Plain Rail` vs. `AT Weld` vs. `FB Weld`), defect family, location sensitivity tag, and corridor.
- **FR-13:** Visualize historical trajectories with explicit uncertainty/noise envelopes and inspection-date markers (no misleadingly smooth extrapolation over sparse observations).

#### D. Authorized Location & Rail Record Management
- **FR-14:** Manage hierarchical track location records (Zone → Division → Section/Corridor → Block/Station-to-Station → Track Line/Direction → Kilometre/Chainage Post → Rail Side).
- **FR-15:** Maintain rail and weld asset registries (asset ID, rail/weld type, steel grade [nullable if unknown], weld process `AT`/`FB`, install/weld date, sensitivity zone flags, replacement history linked to defect closure).
- **FR-16:** Enforce **authorization scoping (ABAC)** so users only view, upload, or review location/rail records assigned to their authorized division/section scope.

#### E. Machine Learning & Predictive Modelling
- **FR-17:** Provide a modular forecasting pipeline supporting classical baselines (linear/log-linear growth, exponential smoothing) alongside lightweight ML models (e.g., Ridge/ElasticNet, Random Forest / Gradient Boosting Regressor) suitable for low-memory research deployment.
- **FR-18:** Enforce **group-aware / temporal validation splits** (split by physical rail/asset ID and strictly forward-in-time) to prevent data leakage across runs of the same defect.
- **FR-19:** Track model artifacts, training dataset provenance (`synthetic` vs. `authorized`), feature sets, hyperparameters, and evaluation metrics (MAE, RMSE, pinball/interval coverage, baseline delta) in a lightweight model registry.
- **FR-20:** Output **probabilistic prediction intervals** (e.g., quantile / conformal / bootstrap intervals) alongside point estimates, and clearly label whether predictions come from synthetic-trained models.

#### F. Remaining Service Life (RSL) Research
- **FR-21:** Provide an **RSL research calculator** comparing threshold-crossing projections under both calendar time and cumulative GMT exposure (when GMT is available).
- **FR-22:** Support parametric sensitivity ("what-if") analysis (e.g., varying traffic load rate, measurement noise margin, configurable review threshold) for **research exploration**, never as an automated maintenance order.
- **FR-23:** Support survival/time-to-event research framing that explicitly records right-censored defects (defects still unfailed or replaced prior to failure) and warns when data cannot support statistically defensible RSL claims.

#### G. Interactive 3D Digital Twin
- **FR-24:** Render an interactive 3D rail and weld segment Digital Twin (rail head, web, foot cross-section, weld collar marker, fasteners/sleepers reference context) using WebGL (`Three.js` / React Three Fiber).
- **FR-25:** Plot mapped defects at their spatial coordinates (chainage, rail side, head/web/foot zone, relative depth/orientation indicator) with pastel light-theme severity encoding and interactive selection synchronized with 2D trend charts.
- **FR-26:** Provide a timeline scrubber / run-selector allowing users to step through successive USFD inspection runs and visually observe recorded defect evolution over time.
- **FR-27:** Provide an accessible 2D schematic / SVG fallback view when WebGL is unavailable, disabled, or viewed on constrained mobile devices.

#### H. Agentic AI-Assisted Analysis
- **FR-28:** Provide a bounded, **read-only** agentic analysis assistant equipped strictly with allow-listed analytical tools (query authorized defects, inspect run comparisons, summarize growth anomalies, retrieve model metrics/uncertainty, draft human-reviewable briefs).
- **FR-29:** Ground every AI-generated claim in cited record IDs, run IDs, and numerical tool outputs; reject unsupported extrapolations and clearly display provenance (`synthetic` vs. `authorized`) and uncertainty caveats.
- **FR-30:** Include a **deterministic local template/rule-based analysis mode** so the assistant functions without paid external LLM APIs, plus prompt-injection defenses treating all ingested text/notes/CSV fields as untrusted data.

#### I. Technical Report Generation
- **FR-31:** Generate structured, human-reviewable technical reports (HTML preview + printable PDF export + structured JSON/CSV data export) covering scope, run comparison summary, growth hotspots, predictive/RSL caveats, data provenance, and reviewer sign-off block.
- **FR-32:** Stamp every generated report with prominent watermarks/headers for `SYNTHETIC RESEARCH DATA` (when applicable), model version ID, timestamp, and `ADVISORY ONLY — NOT FOR AUTONOMOUS FIELD ACTION`.
- **FR-33:** Sanitize all exported strings against CSV/formula injection and HTML/XSS injection.

#### J. Human Review Workflow & Governance
- **FR-34:** Support explicit review states (`PENDING_REVIEW`, `UNDER_ENGINEERING_REVIEW`, `ACKNOWLEDGED_MONITOR`, `ESCALATED_FOR_FIELD_CHECK`, `DISMISSED_ARTIFACT`) requiring authenticated reviewer identity and written rationale.
- **FR-35:** Maintain an immutable, append-only audit log capturing authentication events, data uploads, schema validations, scope-denied access attempts, match overrides, model runs, AI tool calls, report exports, and review decisions.
- **FR-36:** Enforce zero outbound integration with railway signalling, interlocking, SCADA, or autonomous maintenance dispatch systems.

### 3.2 Non-Functional Requirements (NFR)
| ID | Category | Requirement |
| :--- | :--- | :--- |
| **NFR-01** | Security (Zero Trust) | Authenticate every non-public route; deny-by-default authorization; short-lived access tokens (`HttpOnly; Secure; SameSite=Lax/Strict` cookies or scoped Bearer) with refresh rotation & server-side revocation. |
| **NFR-02** | Security (RBAC/ABAC) | Enforce server-side role (`Viewer`, `Analyst`, `Engineer Reviewer`, `Security Admin`) + division/section scope checks on every query, export, Digital Twin fetch, and AI tool invocation. |
| **NFR-03** | Security (Crypto & Secrets) | Password hashing via Argon2id; zero hard-coded secrets; env-based secret injection; TLS enforced in deployment; hash-chained audit logs for tamper evidence. |
| **NFR-04** | Security (AppSec) | Strict Pydantic input validation, parameterized ORM queries, CSRF protection, restrictive CORS & CSP headers, rate limiting on auth/upload/AI routes, file-size & MIME checks, CSV formula neutralization. |
| **NFR-05** | Security (Supply Chain) | Pinned dependencies with vulnerability audits (`pip-audit` / `npm audit`) and static checks (e.g., `ruff` / `bandit` / TypeScript strict mode) in CI. |
| **NFR-06** | Safety & Autonomy | Hard architectural invariant: **zero autonomous control**, zero operational interlocking APIs, mandatory human sign-off disclaimer on every decision-support view. |
| **NFR-07** | Scientific Integrity | Clear visual and DB-level distinction between `synthetic` and `authorized` data; deterministic random seeds; no fabricated references, constants, or unverified accuracy claims. |
| **NFR-08** | UI/UX (Theme Mandate) | **Strict Light Glassmorphism** using white, pastel blue, lavender, and mint palette. **Zero dark theme, zero dark sidebar.** Clean typography, uniform spacing, zero decorative clutter, zero dead/non-functional buttons. |
| **NFR-09** | Accessibility | Target WCAG 2.1 AA contrast (`≥ 4.5:1` body text, `≥ 3:1` large text/UI controls), keyboard navigation, focus indicators, semantic ARIA labels, reduced-motion support. |
| **NFR-10** | Responsiveness | Usable, overflow-free layouts on Desktop (`≥ 1280px`), Tablet (`768–1279px`), and Mobile (`360–767px`). |
| **NFR-11** | Performance & Cloud Envelope | Operate within Render free-tier web-service envelope (`512 MB RAM`, `~0.1 CPU`, `15 min` idle spin-down). Keep ML models lightweight and lazy-loaded; paginate large tables (`≤ 100` rows/page default). |
| **NFR-12** | Reliability & Recovery | Transactional DB writes for ingestion/matching; idempotent seed & migration scripts; graceful empty, loading, cold-start, and error states across every view. |
| **NFR-13** | Maintainability | Modular monorepo separation (`frontend/`, `backend/`, `ml/`, `docs/`), typed API contracts (OpenAPI ↔ TypeScript), documented ADRs. |
| **NFR-14** | Testability | Automated unit, integration, and Playwright E2E coverage across APIs, UI controls, RBAC boundaries, and visual screenshots at 3 viewport classes. |
| **NFR-15** | Budget Discipline | **$0 paid external services** without explicit user approval. Local/open-source stack + free-tier hosting assumptions only. |
| **NFR-16** | Data Privacy & Export | Never expose credentials, tokens, or PII in logs, reports, or AI prompts; enforce authorized scope filtering before aggregation or export. |
| **NFR-17** | Observability | Structured JSON logging with correlation/request IDs, `/healthz` and `/readyz` probes, error boundary telemetry (local, non-paid). |
| **NFR-18** | Deployment Target | Final verified prototype deployable cleanly to **Raj's Render workspace** via reproducible blueprint (`render.yaml`) and documented environment variables. |

---

## 4. Requirement Traceability Matrix (RTM)

| Req ID(s) | Requirement Area | Primary Component(s) | Implementation Phase(s) | Verification Method | Acceptance Criteria |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `FR-01`–`FR-05` | Historical USFD Data Management | Ingestion Service, Validator, Raw Store, Data UI | Phases 04, 06, 10 | Unit + API Integration + E2E upload test | `QA-02`, `QA-04`, `QA-06` |
| `FR-06`–`FR-09` | Successive Inspection Comparison | Spatial Matcher (Hungarian), Alignment API, Comparison UI | Phases 07, 10 | Unit math tests + Ambiguity E2E + Audit check | `QA-01`, `QA-03`, `QA-06` |
| `FR-10`–`FR-13` | Defect Growth Trend Analysis | Growth Analytics Engine, Trend Charts | Phases 08, 10 | Unit stats tests + Sparse-data edge tests + Visual QA | `QA-01`, `QA-08`, `QA-09` |
| `FR-14`–`FR-16` | Authorized Locations & Rail Records | Location/Asset Registry, ABAC Policy Engine | Phases 03, 05, 10 | Negative RBAC/ABAC tests + CRUD E2E | `QA-04`, `QA-05`, `QA-06` |
| `FR-17`–`FR-20` | ML & Predictive Modelling | ML Pipeline, Model Registry, Evaluation API | Phase 12 | Leakage-prevention tests + Baseline comparison + Interval check | `QA-01`, `QA-10` |
| `FR-21`–`FR-23` | Remaining Service Life Research | RSL Module, Sensitivity Simulator | Phase 13 | Monotonicity/censoring unit tests + UI disclaimer check | `QA-01`, `QA-10` |
| `FR-24`–`FR-27` | Interactive 3D Digital Twin | Three.js/R3F Twin Canvas, 2D SVG Fallback | Phase 11 | Component test + Sync E2E + WebGL/mobile visual check | `QA-06`, `QA-08`, `QA-09` |
| `FR-28`–`FR-30` | Agentic AI-Assisted Analysis | Read-Only Tool Router, Grounding Guard, Deterministic Mode | Phase 14 | Prompt-injection test + Citation check + Zero-paid-API test | `QA-05`, `QA-11` |
| `FR-31`–`FR-33` | Technical Report Generation | Report Renderer (HTML/PDF/CSV/JSON), Watermarker | Phase 15 | Export content test + Formula-injection test + Visual check | `QA-05`, `QA-08`, `QA-12` |
| `FR-34`–`FR-36` | Review Workflow & Audit | Review API, Hash-Chained Audit Log | Phases 03, 15 | Immutability test + Non-autonomous static check | `QA-04`, `QA-05`, `QA-12` |
| `NFR-01`–`NFR-05` | Zero Trust Cybersecurity | Auth Middleware, Policy Engine, Headers, CI Scanners | Phases 02, 03, 16 | Security integration tests + `pip-audit`/`npm audit`/`bandit` | `QA-05` |
| `NFR-06`–`NFR-07` | Safety & Scientific Integrity | Provenance Schema, Disclaimers, Deterministic Seeds | Phases 04, 09, 12–16 | Schema check + Banner presence E2E + Report watermark test | `QA-07`, `QA-10` |
| `NFR-08`–`NFR-10` | Light Glassmorphism, A11y, Responsive | Design Tokens, Tailwind Theme, Shell, Layout | Phases 09, 10, 11, 16 | Color/theme audit + Axe/contrast check + 3-viewport screenshots | `QA-08`, `QA-09` |
| `NFR-11`–`NFR-14` | Performance, Reliability, QA | FastAPI, Pagination, Alembic, CI/Playwright | Phases 02, 04, 16 | Memory smoke check + Migration up/down + Full E2E suite | `QA-02`, `QA-06`, `QA-12` |
| `NFR-15`–`NFR-18` | $0 Budget, Privacy, Render Deploy | `render.yaml`, Env Docs, Local Fallbacks | Phases 01, 02, 16 | Paid-dep audit + Clean-room deploy smoke test | `QA-12` |

---

## 5. Required Datasets & Missing Information Audit

### 5.1 Minimum Viable Relational Data Schema
| Entity / Table | Key Fields | Purpose |
| :--- | :--- | :--- |
| `authorized_locations` | `location_id`, `zone`, `division`, `section_code`, `corridor_name`, `track_line`, `km_start`, `km_end`, `sensitivity_tags` | Track hierarchy & ABAC access boundary |
| `rail_weld_assets` | `asset_id`, `location_id`, `asset_type` (`PLAIN_RAIL`/`AT_WELD`/`FB_WELD`), `rail_side` (`LH`/`RH`), `km_post`, `chainage_m`, `steel_grade` (nullable), `installed_at`, `replaced_at`, `data_source_type` | Persistent physical identity of rails and welds |
| `usfd_inspection_runs` | `run_id`, `location_id`, `run_date`, `inspection_mode` (`HAND_CART`/`VEHICLE`), `equipment_id`, `operator_ref`, `calibration_ref`, `data_source_type`, `batch_id` | Run-level metadata & lineage |
| `defect_observations` | `obs_id`, `run_id`, `asset_id` (nullable until matched), `km_post`, `chainage_m`, `rail_side`, `zone_position` (`HEAD`/`WEB`/`FOOT`/`WELD_COLLAR`), `defect_family`, `classification_code`, `length_mm`, `depth_mm`, `echo_amplitude_pct`, `raw_payload_hash`, `data_source_type` | Individual USFD observations per run |
| `defect_matches` | `match_id`, `track_defect_uid`, `prev_obs_id`, `curr_obs_id`, `match_state`, `spatial_delta_m`, `confidence_score`, `match_method` (`AUTO_HUNGARIAN`/`MANUAL_REVIEW`), `reviewed_by`, `reviewed_at` | Longitudinal defect thread linking runs |
| `traffic_exposure_logs` | `location_id`, `period_start`, `period_end`, `gmt_increment`, `cumulative_gmt`, `data_source_type` | Exposure normalization for growth & RSL |
| `maintenance_reviews` | `review_id`, `track_defect_uid`, `status`, `rationale`, `reviewer_id`, `created_at` | Human-in-the-loop review decisions |
| `audit_events` | `event_id`, `actor_id`, `action`, `resource_type`, `resource_id`, `scope_result`, `prev_hash`, `event_hash`, `created_at` | Tamper-evident append-only audit trail |

### 5.2 Missing Information & External Dependencies
| Item | Status | Impact if Missing | Mitigation Until Supplied |
| :--- | :--- | :--- | :--- |
| Official PS 07 specification PDF / evaluation rubric | **Missing** | Exact grading criteria, required outputs, or custom CSV fields may differ | Design modular, configurable schemas & clearly flag assumptions |
| Authoritative USFD manual edition & statutory limits | **Missing** | Exact defect-code thresholds, bridge/tunnel escalation rules cannot be asserted | Store defect rules in editable YAML/DB config; mark defaults illustrative |
| Authorized multi-year real USFD run-on-run datasets | **Missing** | Real-world predictive accuracy cannot be claimed or validated | Build deterministic, clearly labelled `SYNTHETIC_DEMO` dataset generator |
| Actual chainage/odometer drift distributions & probe calibration tolerances | **Missing** | Real-world matching thresholds may need tuning | Expose tolerance parameters as configurable settings with sensitivity UI |
| Traffic `GMT`, axle-load, speed, curvature & thermal stress records | **Missing** | Growth rate normalization & environmental confounding remain incomplete | Include optional GMT fields; support calendar-time fallback with warning |
| Rail metallurgy & fracture toughness / Paris' Law constants (`C`, `m`, `K_IC`) | **Missing** | Physics-based crack growth calibration cannot be claimed | Restrict RSL to empirical/illustrative scenario research |
| Real failure/cut-out outcome ground truth (right-censoring records) | **Missing** | Survival/RSL models cannot be empirically calibrated | Label RSL explicitly as research simulation |
| GitHub repository access (`RailGuard-AI` returned `404`) | **Blocked** | Cannot inspect/preserve existing commits or push Phase 02+ code | Wait for user confirmation (private repo access vs. new repo) |
| LLM provider policy ($0 budget rule) | **Open** | Paid LLM APIs cannot be used without approval | Ship bounded **deterministic local analyst mode**; optional BYO-key/free-tier adapter |
| Raj's Render workspace access & DB persistence plan | **Open** | Free Render Postgres expires after **30 days** (verified in Section 6.4) | Document deployment blueprint + seed/export scripts; flag persistence choice |

### 5.3 Synthetic Data Governance Rules
1. Every synthetic record carries `data_source_type = 'synthetic'` and `synthetic_profile_version`.
2. Synthetic generation uses a **fixed documented seed** (reproducible across tests and demos) with physically *plausible, illustrative* trajectories (plain rail vs. AT weld vs. FB weld, simulated chainage jitter, simulated `OBS → REM → IMR` escalations, occasional missed detections, rail replacement events, noise).
3. All synthetic UI charts, KPIs, model metrics, and exported reports display a persistent **`SYNTHETIC RESEARCH DATA — NOT VALIDATED FOR FIELD USE`** badge/watermark.
4. No synthetic-data R², RMSE, or precision score may ever be presented as real-world railway accuracy.

---

## 6. Proposed System Architecture

### 6.1 High-Level Architecture Diagram

```mermaid
flowchart TD
    subgraph Client["Presentation Layer (Light Glassmorphism Web App)"]
        UI["React + TypeScript + Vite + Tailwind"]
        DT["Interactive 3D Digital Twin (Three.js / R3F + 2D SVG Fallback)"]
        CH["Growth & Uncertainty Charts (Recharts)"]
        UI --- DT
        UI --- CH
    end

    subgraph Edge["Zero Trust API Gateway & FastAPI Backend (Python 3.12)"]
        MW["AuthN + RBAC/ABAC + Rate Limit + Security Headers"]
        ING["USFD Ingestion & Validator"]
        REG["Location / Rail / Weld Registry"]
        CMP["Run-on-Run Matcher (Hungarian)"]
        GRW["Growth Trend Engine"]
        ML["ML Forecasting & Model Registry"]
        RSL["RSL Research & Scenario Engine"]
        AGT["Bounded Read-Only Agentic Assistant"]
        RPT["Technical Report Generator (HTML/PDF/CSV/JSON)"]
        AUD["Append-Only Hash-Chained Audit Log"]
    end

    subgraph Data["Persistence Layer"]
        DB[("PostgreSQL (Deploy) / SQLite WAL (Local)")]
        RAW["Immutable Raw Upload Snapshots"]
        MOD["Versioned Lightweight Model Artifacts"]
    end

    subgraph Safety["Hard Safety Boundary"]
        NO["NO Outbound Interfaces to Signalling / SCADA / Track Control"]
    end

    Client -->|"HTTPS + HttpOnly Cookie / Bearer + CSRF"| MW
    MW --> ING & REG & CMP & GRW & ML & RSL & AGT & RPT
    ING & REG & CMP & GRW & ML & RSL & RPT --> DB
    ING --> RAW
    ML --> MOD
    AGT -->|"Read-Only Allow-Listed Tools"| CMP & GRW & ML & RSL
    MW & ING & CMP & AGT & RPT --> AUD
    AUD --> DB
    Edge -.->|"Explicitly Prohibited"| NO
```

### 6.2 Technology Stack Selection (Zero-Cost, Lightweight, Render-Ready)
| Layer | Technology | Rationale |
| :--- | :--- | :--- |
| **Frontend** | React + TypeScript (strict) + Vite + Tailwind CSS | Fast SPA build, static asset serving, strict type safety, crisp light glassmorphism tokens |
| **3D Digital Twin** | Three.js / React Three Fiber + 2D SVG fallback | Interactive rail/weld geometry inspection with low bundle bloat & accessible fallback |
| **Charts** | Recharts (SVG) | Clean light-theme styling, responsive, uncertainty bands, easy print/export |
| **Backend API** | FastAPI + Pydantic v2 + SQLAlchemy 2.0 + Alembic | Typed OpenAPI contracts, strict validation, clean migrations, fast Python ML integration |
| **Analytics & ML** | NumPy, Pandas, SciPy (`linear_sum_assignment`), scikit-learn | Deterministic matching, lightweight regressors/ensembles that fit within 512 MB RAM |
| **Reports** | Jinja2 HTML print view + structured JSON/CSV (and lightweight PDF if RAM-safe) | Reliable, watermarked technical reports without heavy headless-Chromium overhead on free tier |
| **Auth & Crypto** | Argon2id (`argon2-cffi`), short-lived JWT + rotating refresh tokens, CSRF | Industry-standard Zero Trust primitives with zero paid auth vendor dependency |
| **Testing** | `pytest` + `httpx` (backend), `Vitest` + React Testing Library, `Playwright` (E2E + visual screenshots) | Full unit, integration, E2E, and multi-viewport visual QA |

### 6.3 Zero Trust Security Architecture (STRIDE-Lite)
| Threat | Surface | Primary Controls |
| :--- | :--- | :--- |
| **Spoofing** | Login / API sessions | Argon2id password hashing, account lockout/rate limiting, short-lived access tokens + refresh rotation + server revocation |
| **Tampering** | Uploads, audit logs, match overrides | Raw payload SHA-256 hashing, transactional DB updates, append-only **hash-chained audit log**, CSRF tokens |
| **Repudiation** | Review sign-offs, match overrides, exports | Mandatory actor ID, timestamp, rationale, and audit hash chain on every state-changing action |
| **Info Disclosure** | Multi-division rail locations & reports | Server-side ABAC scope filter on **every** query/chart/3D twin/AI tool/export; redacted error messages; no secrets in logs |
| **Denial of Service** | Large CSV uploads, 3D queries, AI calls | Max upload size & row caps, pagination, request timeouts, per-route rate limits, lazy ML loading |
| **Elevation of Privilege** | Role escalation, AI tool misuse | Deny-by-default RBAC matrix, **zero write/shell/network tools** exposed to Agentic AI, prompt-injection delimiting |
| **Client-Side Injection** | Imported notes, CSV exports, reports | Output escaping, strict CSP header (no unsafe inline scripts), CSV formula-injection neutralization (`'`, `=`, `+`, `-`, `@` prefix guard) |

```mermaid
sequenceDiagram
    participant U as "User (Browser)"
    participant GW as "Zero Trust API Gateway"
    participant POL as "RBAC/ABAC Policy Engine"
    participant AGT as "Read-Only AI Analyst"
    participant DB as "Scoped Repository Layer"
    participant AUD as "Hash-Chained Audit Log"

    U->>GW: "POST /api/v1/assistant/analyze (cookie + CSRF)"
    GW->>GW: "Verify token, expiry, CSRF, rate limit"
    GW->>POL: "Authorize(user, action='assistant:read', location_scope)"
    POL-->>GW: "ALLOW (scoped to assigned divisions)"
    GW->>AGT: "Invoke bounded analysis (untrusted text isolated)"
    AGT->>DB: "Call allow-listed read-only tool with enforced scope"
    DB-->>AGT: "Scoped data + provenance='synthetic'"
    AGT-->>GW: "Grounded summary + citations + caveats"
    GW->>AUD: "Append hashed audit event"
    GW-->>U: "200 OK (advisory output + human-review badge)"
```

### 6.4 Render Deployment Architecture & Free-Tier Constraints (Verified)
Based on current Render free-tier limits:
- **Free Web Service:** `~0.1 CPU`, `512 MB RAM`, `750 free instance hours/month` per workspace, **spins down after 15 min idle** with ~30–60 s cold start.
  - *Design response:* Build React SPA into static assets served efficiently (either separate Render Static Site + Free Web Service, or unified FastAPI serving built SPA static files to conserve instance hours), keep ML dependencies lightweight (avoid PyTorch/TensorFlow on free tier), add a clean cold-start loading state, and expose `/healthz`.
- **Free Render Postgres:** `1 GB storage`, `256 MB RAM`, **expires 30 days after creation** (no automatic backups/PITR).
  - *Design response:* Flag this explicitly! For a persistent research prototype, recommend either: (a) keeping automated idempotent schema + synthetic seed scripts so the demo DB can be cleanly re-provisioned, or (b) discussing an approved external free-tier persistent Postgres option (only with explicit user approval). **No paid Render upgrades will be initiated.**

---

## 7. Revised 16-Phase Implementation Roadmap

Each phase is independent, independently tested, and gated before the next phase starts.

| Phase | Title | Core Deliverables | Key Dependencies | Exit Gate / Verification |
| :---: | :--- | :--- | :--- | :--- |
| **01** | **Discovery, Spec & Architecture** *(Done)* | Repo audit, PS 07 analysis, FR/NFR, RTM, data audit, architecture, roadmap, UI/QA standards | None | User approval of Phase 01 report + repo/DB decisions |
| **02** | **Repo Baseline, Tooling & CI Foundation** | Monorepo layout (`frontend/`, `backend/`, `ml/`, `docs/`), linters, formatters, type checking, test runners, security scanners, `/healthz`, baseline `render.yaml` | Phase 01 + Repo Access | CI checks green locally; zero secret leaks |
| **03** | **Zero Trust Security Core** | Argon2id auth, JWT/cookie sessions + refresh rotation, RBAC/ABAC policy engine, CSRF, CSP/CORS, rate limiter, hash-chained audit log | Phase 02 | Auth + negative RBAC/ABAC + audit tamper tests green |
| **04** | **Data Schema, Migrations & Synthetic Generator** | SQLAlchemy models, Alembic migrations, provenance flags, deterministic `SYNTHETIC_DEMO` USFD longitudinal generator (plain rail, AT/FB welds, drift, censoring) | Phase 02–03 | Clean migrate up/down + reproducible seed verification |
| **05** | **Authorized Locations & Rail/Weld Registry** | Hierarchy CRUD, asset registry, replacement lineage, ABAC division scoping, audit trails | Phase 03–04 | Full API integration tests + cross-scope denial tests |
| **06** | **Historical USFD Data Management** | CSV/JSON dry-run & commit ingest, raw snapshot hashing, schema/domain validator, CSV-injection sanitizer, soft-deprecation, lineage API | Phase 04–05 | Malformed/duplicate/injection ingest tests green |
| **07** | **Successive Inspection Comparison Engine** | Run-to-run alignment API, Hungarian spatial matcher, ambiguity/new/disappeared classification, human manual re-link override API | Phase 06 | Deterministic matching unit tests + drift sensitivity tests |
| **08** | **Defect Growth Trend Analysis** | Per-defect & cohort growth rates (time & GMT), transition matrices (`OBS→REM/IMR`), statistical trend classification, noise/sparsity guards | Phase 07 | Math unit tests + sparse-series edge-case tests |
| **09** | **Light Glassmorphism Design System & Shell** | Design tokens (white/pastel blue/lavender/mint), typography/spacing, strictly-light sidebar/header shell, synthetic & advisory banners, responsive breakpoints, auth UI | Phase 02–03 | Contrast check + 3-viewport screenshot audit (0 dark chrome) |
| **10** | **Dashboards, Comparison & Asset Drill-Down UI** | Executive overview, USFD run explorer, import wizard, side-by-side comparison & match-override UI, growth charts, location/rail manager | Phase 05–09 | Every button/form/filter E2E tested + visual inspection |
| **11** | **Interactive 3D Rail & Weld Digital Twin** | Three.js/R3F rail cross-section + weld collar Twin, spatial defect markers, timeline run scrubber, synced 2D chart selection, 2D SVG fallback | Phase 08–10 | Sync E2E + WebGL fallback test + mobile/tablet visual audit |
| **12** | **ML Predictive Modelling & Model Registry** | Classical baselines + lightweight ML regressors, asset-grouped temporal splits, uncertainty intervals, model registry & metrics comparison UI | Phase 08, 10 | Leakage-prevention tests + baseline delta + interval checks |
| **13** | **Remaining Service Life (RSL) Research** | Time & GMT threshold-crossing projections, right-censored survival framing, interactive sensitivity simulator, research-only disclaimers | Phase 12 | Monotonicity/boundary tests + UI disclaimer verification |
| **14** | **Agentic AI-Assisted Analysis** | Bounded read-only tool router, grounded citations, prompt-injection isolation, deterministic local mode (+ optional BYO free-tier adapter), chat/brief UI | Phase 08, 12–13 | Injection red-team tests + citation accuracy + $0 API mode |
| **15** | **Technical Reports & Human Review Workflow** | Review state machine with rationale, printable HTML/PDF & sanitized CSV/JSON exports, synthetic watermarks, reviewer sign-off block | Phase 03, 10, 12–14 | Export sanitization + watermark + audit trail tests |
| **16** | **Full QA, Security Audit, Visual QA & Render Deploy** | Full regression (unit/integration/E2E), all-page visual inspection, Critical/High bug closure, dependency audit, deploy to **Raj's Render workspace**, final evidence report | Phases 02–15 | Live Render smoke test + verified test evidence report |

---

## 8. UI/UX Standards & Testing Acceptance Criteria

### 8.1 Mandatory Light Glassmorphism Design System
- **Theme Rule:** **100% Light Mode Only.** Absolutely **no dark theme, no dark sidebar, no dark hero card, no neon accents**.
- **Color Palette Tokens (Starting Specification):**

| Token | Hex | Usage |
| :--- | :--- | :--- |
| `--rg-bg-canvas` | `#F6F8FC` | Primary page canvas (soft airy off-white) |
| `--rg-bg-gradient` | Soft radial wash (`#EEF4FF` → `#F4F0FF` → `#ECFBF5`) | Subtle atmospheric canvas depth for frosted glass |
| `--rg-surface-glass` | `rgba(255, 255, 255, 0.72)` + `backdrop-filter: blur(14px)` | Cards, sidebar, modals, toolbar panels |
| `--rg-surface-solid` | `#FFFFFF` | High-density data tables & print reports |
| `--rg-border-glass` | `rgba(148, 163, 184, 0.28)` | Crisp 1px frosted card edges |
| `--rg-pastel-blue` | `#DBEAFE` (accent `#2563EB`) | Primary active nav, links, interactive actions |
| `--rg-pastel-lavender` | `#EDE9FE` (accent `#6D28D9`) | ML/AI research, predictive & Digital Twin accents |
| `--rg-pastel-mint` | `#D1FAE5` (accent `#047857`) | Healthy/stable status, verified states, positive deltas |
| `--rg-text-primary` | `#0F172A` | Primary headings & data values (high contrast on white/pastel) |
| `--rg-text-secondary` | `#475569` | Labels, captions, helper text (WCAG AA checked) |
| `--rg-severity-critical` | Bg `#FFE4E6`, Text `#9F1239` | `IMR` / `IMRW` / `DFWR` (accessible soft rose, no harsh neon red) |
| `--rg-severity-moderate` | Bg `#FEF3C7`, Text `#92400E` | `REM` / accelerating trend warning |
| `--rg-severity-observe` | Bg `#FEF9C3`, Text `#854D0E` | `OBS` / `OBSW` |

- **Typography:** Clean geometric sans-serif (`Inter` or system UI stack fallback with zero broken external font failures) + tabular numerals (`font-variant-numeric: tabular-nums`) for chainage, dimensions, GMT, and metrics; monospace (`JetBrains Mono` / system mono) strictly for asset IDs, run IDs, and hashes.
- **Spacing & Density:** 4px/8px grid, generous card padding (`20–24px`), consistent border radii (`16px` cards, `10px` controls, `999px` badges).
- **Functional Honesty Rule:** Zero decorative clutter, zero placeholder cards, **zero non-functional buttons or dead links**. If a feature is deferred to a later phase, it is not rendered as a clickable stub.
- **Persistent Context Banners:** Compact, tasteful top strip displaying active data source (`SYNTHETIC RESEARCH DATA`) and advisory boundary (`ADVISORY ONLY — HUMAN REVIEW REQUIRED`).
- **Responsive Layout Rules:**
  - Desktop (`≥ 1280px`): Persistent light-glass left sidebar + multi-column analytical grid + full interactive 3D Twin.
  - Tablet (`768–1279px`): Collapsible light-glass drawer + 2-column grid + stacked 3D Twin/charts.
  - Mobile (`360–767px`): Top header + slide-over light drawer + single-column cards + horizontally scrollable tables with sticky key column + touch-safe 3D Twin / 2D SVG toggle.

### 8.2 Testing & Quality Acceptance Criteria
| Gate ID | Category | Verification Standard |
| :--- | :--- | :--- |
| **QA-01** | Unit Testing | Pure-function tests for spatial matching, growth rate deltas, statistical trend flags, ML leakage guards, RSL censoring/monotonicity, and hashing. |
| **QA-02** | Integration Testing | Automated `pytest` + `httpx` suite covering FastAPI routes, DB transactions, Alembic migrate up/down, pagination, rollback on invalid ingest. |
| **QA-03** | Domain Edge Cases | Verified handling of empty runs, 1-point defects, negative/noisy deltas, missing GMT, closely spaced welds, replaced rails, ambiguous matches. |
| **QA-04** | Auth & Audit Tests | Unauthenticated access → `401`; cross-role / cross-division access → `403`; audit log hash-chain verification passes and detects tampering. |
| **QA-05** | Security Checks | CSRF, XSS, SQLi, CSV formula injection, oversized file upload, AI prompt-injection tests + `pip-audit`, `npm audit`, `bandit` / static analysis clean of unresolved Critical/High issues. |
| **QA-06** | End-to-End UI | Playwright tests clicking **every button**, submitting **every form**, testing **every nav link, filter, modal, and API failure state** with zero console/page errors. |
| **QA-07** | Provenance & Safety | Automated assertions confirming synthetic badge, advisory disclaimer, report watermark, and zero autonomous-control outbound clients. |
| **QA-08** | Visual Inspection | Screenshot capture and visual review of **every rendered page** at Desktop (`1440×900`), Tablet (`834×1194`), and Mobile (`390×844`) for overflow, clipping, overlap, legibility, and glassmorphism balance. |
| **QA-09** | Theme & A11y Audit | Automated check confirming zero dark sidebar/dark theme, WCAG 2.1 AA contrast on text/badges, keyboard tab order, and focus visibility. |
| **QA-10** | Scientific Rigor | Every ML/RSL output includes baseline comparison, uncertainty interval, split method, dataset provenance, and explicit limitation note. |
| **QA-11** | Agentic AI Guard | Tool calls strictly read-only & scoped; every numerical statement traces to tool output; works with $0 paid APIs. |
| **QA-12** | Bug Gate & Evidence | **0 Critical** and **0 High** open defects at phase sign-off. Final report cites actual command outputs, test counts, screenshots, known Medium/Low issues, and limitations — **never claiming guaranteed zero bugs**. |

---

## 9. Research Limitations, Risks & Validation Dependencies

### 9.1 Scientific & Engineering Limitations
1. **Synthetic Data Non-Representativeness:** Synthetic defect curves cannot replicate real ultrasonic echo physics, steel microstructure variance, residual weld stress distributions, wheel-rail dynamic impacts, or environmental thermal cycles.
2. **Matching Ambiguity & Chainage Drift:** Without verified kilometre-post markers or GPS/track-geometry registration, longitudinal alignment may confuse adjacent flaws (especially in weld clusters or after rail cropping).
3. **Inspection Noise & Operator Variability:** Manual USFD sizing varies by probe angle, couplant, surface condition, and operator skill; apparent negative growth between runs is often measurement noise rather than "healing."
4. **Censored Failure Outcomes:** Proactive replacement of `IMR`/`REM` rails removes critical flaws *before* fracture, creating strong right-censoring that biases naive regression models if not modeled properly.
5. **Metallurgical Heterogeneity:** Plain rail, `AT` welds, and `FB` welds exhibit distinct flaw initiation and propagation mechanisms; pooling them indiscriminately degrades validity.

### 9.2 AI/ML & Agentic Risks
- **Small-Sample Overfitting & Leakage:** Splitting rows randomly across runs of the same defect leaks future trajectories and inflates metrics — mitigated by strict asset-grouped temporal validation.
- **Automation Bias:** Confident-looking point estimates or AI prose can mislead reviewers — mitigated by prediction intervals, sparse-data warnings, source citations, and human-review workflows.
- **Prompt Injection:** Malicious text inside uploaded inspection notes or CSV remarks could attempt to steer the AI assistant — mitigated by treating record text as untrusted data and enforcing strictly read-only allow-listed tools.

### 9.3 Independent Validation Pathway (Required Before Any Real-World Claim)
Before any output from RailGuard AI could ever be cited for real-world railway predictive accuracy, **all** of the following external validations are required (outside the scope of this synthetic research prototype):
1. **Authorized multi-year historical USFD dataset** with verified GMT, asset replacement logs, and official defect classifications.
2. **Retrospective blind holdout evaluation** comparing predicted growth bands and threshold crossings against actual subsequent USFD runs.
3. **Independent engineering review** by certified P-Way / USFD / railway research engineers (including comparison against established manual procedures).
4. **Physical/metallographic verification** where applicable to calibrate defect sizing errors and weld crack-growth parameters.
5. **Formal railway safety assurance & governance approval** (note: even after validation, this platform remains advisory only).

---

## 10. Phase 01 Verification Checklist & Approval Gate

### 10.1 Phase 01 Deliverables Completed
- [x] **1. Inspect existing repository** — Local workspace & GitHub URL checked; `404`/empty findings logged honestly.
- [x] **2. Analyse PS 07 specification** — Core propagation challenge & verified general USFD domain context analyzed; missing official spec PDF flagged.
- [x] **3. Functional & non-functional requirements** — `FR-01`–`FR-36` and `NFR-01`–`NFR-18` specified.
- [x] **4. Requirement traceability matrix** — Complete `Req → Component → Phase → Verification → QA Gate` mapping created.
- [x] **5. Datasets & missing information audit** — Minimum schema, 10 missing dependencies/blockers, and synthetic governance rules documented.
- [x] **6. Proposed architecture** — Layered diagram, lightweight Render-ready stack, Zero Trust STRIDE-lite controls, non-autonomous boundary defined.
- [x] **7. Revised 16-phase roadmap** — Independent gated Phases `01`–`16` defined.
- [x] **8. UI/UX standards & testing acceptance criteria** — Light glassmorphism tokens, responsive rules, and `QA-01`–`QA-12` gates specified.
- [x] **9. Research limitations & validation dependencies** — Scientific, AI/ML, infrastructure, and external validation pathway documented.
- [x] **10. Phase 01 report presented** — Saved as this artifact.

### 10.2 Decisions Required Before Starting Phase 02
Please confirm your preferences on these items and explicitly approve starting **Phase 02**:
1. **GitHub Repository (`RailGuard-AI`):** The URL returned `404` publicly. Is it a **private repo** (and should you clone/provide access locally first), a **different repo name**, or should we **create/initialize a fresh repo** in `c:/Users/Ayush Sahu/OneDrive/Desktop/railway`?
2. **Official PS 07 Document / Sample Data:** Do you have the official PS 07 PDF, RDSO defect-code table, or authorized sample dataset to share now, or should we proceed with clearly labelled synthetic illustrative defaults?
3. **Agentic AI Mode:** Confirm whether Phase 14 should default to the **$0 deterministic local analyst mode** (with an optional pluggable adapter for a free-tier/user-supplied key later).
4. **Render Persistence Strategy:** Free Render Postgres expires after **30 days**. Confirm whether you prefer an idempotent auto-reseeded demo DB on Render, or want to select an approved external free-tier persistent Postgres later.
5. **Phase 02 Approval:** Reply explicitly approving Phase 02 once the above are decided.

# RailGuard AI (`v1.0.0`)

**Problem Statement:** PS 07 – Defect Growth Propagation Analysis in Rails and Welds  
**Data Mode:** `SYNTHETIC RESEARCH DATA` (dimensionless demo indices; not real railway measurements)  
**Safety Boundary:** **ADVISORY ONLY — HUMAN REVIEW REQUIRED.** Zero autonomous control of railway infrastructure.

> [!IMPORTANT]
> RailGuard AI is an advisory research prototype completed locally across **Phases 01–16**. Real-world predictive accuracy **cannot** be claimed until independent engineering validation is completed using authorized Indian Railways / RDSO USFD datasets.

## Highlights
- **Zero Trust Security Core:** Argon2id password hashing, short-lived `HttpOnly` JWT + rotating refresh sessions with replay detection, double-submit CSRF, optional TOTP MFA (`pyotp` + offline SVG QR via `segno` + Fernet-encrypted secrets + 8 single-use recovery codes), least-privilege RBAC + ABAC (`division_scopes` + `clearance_level`), rate limiting, and SHA-256 hash-chained tamper-evident audit logging.
- **Data, Asset Registry & Secure Import:** Alembic migrations `0001`–`0007` (SQLite dev / Neon PostgreSQL ready), provenance-tagged synthetic USFD generator, virtual track hierarchy & rail/weld asset registry, and CSV/XLSX/JSON drag-and-drop import pipeline with NULL preservation, PII/GPS blocking, and atomic rollback.
- **Comparison & Trend Engines (`ml/railguard_ml/`):** Deterministic run-on-run spatial defect matching (`EXACT_ID`, `GREEDY_PROXIMITY`, Kuhn-Munkres `OPTIMAL_HUNGARIAN`) with ambiguity review queue; longitudinal trend analysis (`Theil-Sen`, `Mann-Kendall`, two-sided `CUSUM`, `MAD` outliers, `< 3`-point guard, demo severity transition matrix).
- **ML Forecasting, 3D Digital Twin & 7 Advisory Agents:** Asset-grouped 60/20/20 forecasting benchmark (`Naive`, `Linear Regression`, `Random Forest`, `Gradient Boosting` — see [ADR-0002](docs/adr/0002-gradient-boosting-over-xgboost.md)) with 90% conformal residual intervals; lazy-loaded **Three.js** translucent Vignoles rail/weld Digital Twin with automatic 2D SVG fallback; 7 bounded deterministic read-only agents with mandatory human approval gate.
- **Watermarked Reports & Premium Light Glassmorphism UI:** Centralized report catalog with `fpdf2` **PDF**, formula-neutralized **CSV**, and **JSON** exports; responsive `#F5F8FF` / `#2563EB` / `#FFFFFF` / `#BFDBFE` / `#DDD6FE` / `#CCFBF1` light glassmorphism shell with collapsible sidebar, breadcrumbs, quick module search, notifications, and accessible Chart/Table toggles (`-82%` initial app shell JS via Vite code splitting).

## Quick Start (Local Development)

### Backend & ML (`Python 3.12`)
```powershell
python -m venv backend\.venv
backend\.venv\Scripts\pip install -r backend\requirements-dev.txt
backend\.venv\Scripts\pip install -e ml
$env:DATABASE_URL="sqlite:///./railguard_dev.db"
backend\.venv\Scripts\alembic -c backend\alembic.ini upgrade head
backend\.venv\Scripts\uvicorn app.main:app --app-dir backend --reload --port 8000
```
Health endpoints: `http://127.0.0.1:8000/healthz` · `http://127.0.0.1:8000/readyz` · `http://127.0.0.1:8000/api/v1/meta`

### Optional Demo Accounts Setup (Never hard-coded passwords)
```powershell
$env:PYTHONPATH="backend"
backend\.venv\Scripts\python.exe backend\scripts\bootstrap_demo_users.py
```
Creates `@railguard.example.com` demo users (`security_admin`, `engineer_reviewer`, `analyst`) using env vars (`RG_DEMO_ADMIN_PASSWORD`, `RG_DEMO_REVIEWER_PASSWORD`, `RG_DEMO_ANALYST_PASSWORD`) or prints freshly generated one-time passwords.

### Frontend (`Node.js 22 LTS`)
```powershell
cd frontend
npm ci
npm run dev
```
Local UI: `http://localhost:5173`

## Documentation & Submission Package
- [User Manual](docs/USER_MANUAL.md)
- [Final Test & Delivery Report](docs/FINAL_TEST_REPORT.md)
- [Final Railway Proposal Package](docs/phase-16/RAILWAY_PROPOSAL_PACKAGE.md)
- [Deployment & Recovery Runbook](docs/phase-15/DEPLOYMENT_AND_RECOVERY_RUNBOOK.md)
- [ADR-0002: GradientBoostingRegressor vs XGBoost](docs/adr/0002-gradient-boosting-over-xgboost.md)
- [Verified UI Screenshots](docs/screenshots/)

## Deployment & Repository Status
- **GitHub Repository:** `https://github.com/AyushSahu-OpenSrc/RailGuard-AI` *(exclusively `AyushSahu-OpenSrc`; local push pending interactive GCM authentication).*
- **Deployment Target:** Raj's authorized Render workspace via free-tier Blueprint [render.yaml](render.yaml) (installs sibling `./ml`, runs `alembic upgrade head`, uses `COOKIE_SAMESITE=none` + `COOKIE_SECURE=true` for HTTPS cross-origin sessions). *Live Render deployment & Neon PostgreSQL credentials are pending authorization.*

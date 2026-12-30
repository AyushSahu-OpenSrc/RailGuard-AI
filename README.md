# RailGuard AI

**Problem Statement:** PS 07 – Defect Growth Propagation Analysis in Rails and Welds  
**Status:** Phase 02 Baseline (`Repo Baseline, Tooling & CI Foundation`)  
**Data Mode:** `SYNTHETIC RESEARCH DATA` (clearly labelled; not validated for real-world field use)  
**Safety Boundary:** **ADVISORY ONLY — HUMAN REVIEW REQUIRED.** Zero autonomous control of railway infrastructure.

> [!IMPORTANT]
> This repository contains a research prototype built in 16 gated phases. Real-world predictive accuracy **cannot** be claimed until independent engineering validation is completed using authorized multi-year USFD data.

## Repository Structure

```text
RailGuard-AI/
├── backend/              # FastAPI REST API, Pydantic v2, security middleware, tests
├── frontend/             # React + TypeScript + Vite + Tailwind (light glassmorphism)
├── ml/                   # Deterministic matching, growth analysis & lightweight ML baseline
├── docs/                 # Phase reports & Architecture Decision Records (ADRs)
│   ├── phase-01/
│   ├── phase-02/
│   └── adr/
├── .github/workflows/    # CI pipeline (lint, typecheck, test, security audit)
├── .env.example          # Safe environment variable template (zero secrets)
└── render.yaml           # Free-tier Render deployment blueprint ($0 paid services)
```

## Quick Start (Local Development)

### Backend (`Python 3.12+`)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements-dev.txt
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```
Health check: `http://127.0.0.1:8000/healthz`

### Frontend (`Node 20+`)
```powershell
cd frontend
npm install
npm run dev
```
Local UI: `http://localhost:5173`

### ML Baseline Package
```powershell
cd ml
python -m pip install -e ".[dev]"
pytest
```

## Verification & Quality Gates

Every phase runs automated lint, type-check, test, build, and dependency audit checks. See [docs/phase-01/PHASE_01_REPORT.md](docs/phase-01/PHASE_01_REPORT.md) for the full 16-phase roadmap, requirements traceability matrix, UI/UX standards, and research limitations.

## GitHub Remote Setup

During Phase 01, `https://github.com/AyushSahu-OpenSrc/RailGuard-AI` returned `HTTP 404` (private, not yet created, or under a different name). To link this local repository once access is confirmed:

```powershell
git remote add origin https://github.com/AyushSahu-OpenSrc/RailGuard-AI.git
git push -u origin main
```

## Deployment Target

Final verified prototype targets **Raj's Render workspace** using the free-tier blueprint in `render.yaml` (zero paid services without explicit approval).

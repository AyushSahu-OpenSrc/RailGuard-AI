# ADR-0001: Baseline Monorepo, Stack & Safety Architecture

- **Status:** Accepted (Phase 01 approved 2026-12-30)
- **Context:** RailGuard AI (PS 07) requires longitudinal USFD inspection analysis, Zero Trust security, light glassmorphism UI with an interactive 3D Digital Twin, bounded Agentic AI, technical report exports, and free-tier Render deployment (`$0` paid services).

## Decision
1. **Monorepo layout:** `backend/` (FastAPI, Python 3.12), `frontend/` (React + TypeScript + Vite + Tailwind), `ml/` (installable Python analytics/ML package), `docs/`.
2. **Safety invariant:** Hard architectural prohibition on any outbound railway signalling, interlocking, SCADA, or autonomous control interface.
3. **Provenance invariant:** All non-authorized datasets are tagged `synthetic` end-to-end (API, DB, UI, reports).
4. **Budget invariant:** Default to `$0` deterministic local AI analyst mode and Render free-tier resources (no paid services without explicit user approval).
5. **UI invariant:** Strict light glassmorphism (white, pastel blue, lavender, mint). No dark theme or dark sidebar.

## Consequences
- Lightweight ML stack (`NumPy`, `Pandas`, `SciPy`, `scikit-learn`) fits inside Render's 512 MB RAM ceiling.
- Free Render Postgres 30-day expiration requires explicit persistence/reseeding decision before Phase 16 deployment.
- Local SQLite WAL mode supports Docker-free development on Windows.

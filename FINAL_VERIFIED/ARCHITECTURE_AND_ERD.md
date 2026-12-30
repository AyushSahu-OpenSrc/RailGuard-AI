# RailGuard AI — Architecture & Database Relationship Diagrams

## System Architecture

```mermaid
flowchart LR
  subgraph UI["Frontend (React 18.3 · Vite 8.4 · TypeScript 5.7 · Light Glassmorphism)"]
    CC["Command Center & Network Map"]
    EV["Evidence Explorer & Replay"]
    DT["Dual Synced 3D Digital Twin"]
    AG["7-Agent Radial Studio"]
    JM["Live 11-Step Judge Mode"]
  end

  subgraph API["Backend (FastAPI · Python 3.12 · Zero Trust)"]
    AUTH["Argon2id · TOTP MFA · CSRF · RBAC/ABAC"]
    ING["Validated CSV/XLSX/JSON Import"]
    CMP["Comparison & Trend APIs"]
    MLAPI["ML Forecasting & Model Cards"]
    REP["Unicode fpdf2 Reports & Audit Chain"]
  end

  subgraph ML["ML Research Package (railguard_ml)"]
    MATCH["Exact / Greedy / Hungarian Matching"]
    STATS["Theil-Sen · Mann-Kendall · CUSUM"]
    FC["5× Asset-Grouped Naive / LR / RF / GB"]
  end

  subgraph DB["Persistence (SQLAlchemy 2 · Alembic 0001–0007)"]
    SQL["SQLite (Local QA) / Neon PostgreSQL (Prod)"]
  end

  UI -->|"HTTPS JSON + Session/CSRF"| API
  CMP --> MATCH
  CMP --> STATS
  MLAPI --> FC
  API --> DB
```

## Database Entity-Relationship Diagram

```mermaid
erDiagram
  USERS ||--o{ SESSIONS : holds
  USERS ||--o{ AUDIT_EVENTS : generates
  TRACK_LOCATIONS ||--o{ ASSETS : contains
  ASSETS ||--o{ MAINTENANCE_RECORDS : tracks
  DATASET_BATCHES ||--o{ VIRTUAL_SPECIMENS : defines
  DATASET_BATCHES ||--o{ INSPECTION_RUNS : groups
  INSPECTION_RUNS ||--o{ OBSERVATIONS : records
  VIRTUAL_SPECIMENS ||--o{ OBSERVATIONS : observed_in
  DATASET_BATCHES ||--o{ COMPARISON_RUNS : evaluated_by
  DATASET_BATCHES ||--o{ TREND_RUNS : analyzed_by
  DATASET_BATCHES ||--o{ MODEL_VERSIONS : trains
  DATASET_BATCHES ||--o{ AGENT_WORKFLOWS : reconciled_by
  COMPARISON_RUNS ||--o{ HUMAN_REVIEWS : reviewed_via
```

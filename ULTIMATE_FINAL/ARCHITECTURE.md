# RailGuard AI — System Architecture

```mermaid
flowchart LR
  subgraph UI["Frontend (React 19 · Vite · TypeScript · Light Glassmorphism)"]
    L["Landing Page + 3D Preview"]
    CC["Command Center + Synthetic Network"]
    DA["Defect Growth Analytics (Compare · Trends · ML)"]
    DT["3D Digital Twin (Three.js + 2D Fallback)"]
    AG["7-Agent Orchestration Studio"]
    RP["Reports & Human Review"]
    JM["Judge Mode & 10-Step Guided Demo"]
  end

  subgraph API["Backend (FastAPI · Zero Trust RBAC/ABAC · Argon2id · MFA)"]
    AUTH["/api/v1/auth & /security"]
    DATA["/api/v1/datasets & /imports & /assets"]
    ANL["/api/v1/comparisons & /trends & /predictions"]
    TWN["/api/v1/digital-twin & /dashboard"]
    AGT["/api/v1/agents (deterministic_local)"]
    REP["/api/v1/reports (fpdf2 Unicode Vector PDF)"]
  end

  subgraph ML["ML Research Package (railguard_ml)"]
    MAT["Exact / Greedy / Hungarian Matcher"]
    TRD["Theil-Sen / Mann-Kendall / CUSUM"]
    FC["Naive / Linear / RF / GradientBoosting (5x Grouped)"]
  end

  subgraph DB["Database (SQLAlchemy 2 + Alembic 0001-0007)"]
    SQL["SQLite (Local QA) / Neon PostgreSQL (Cloud)"]
    AUD["SHA-256 Hash-Chained Audit Log"]
  end

  UI --> API
  ANL --> ML
  API --> DB
```

## Security & Provenance Layers
- **Authentication:** Argon2id password hashing, HttpOnly session cookies, CSRF double-submit token, TOTP MFA, session revocation.
- **Authorization:** Least-privilege RBAC (`viewer`, `analyst`, `engineer_reviewer`, `security_admin`) + division-scope & clearance-level ABAC.
- **Integrity:** Append-only SHA-256 hash-chained `audit_events`, payload SHA-256 on imported observations, DB `CHECK` preventing synthetic models from claiming `validated_for_field_use=True`.

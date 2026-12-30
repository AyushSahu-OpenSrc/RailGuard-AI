# RailGuard AI — Manual Testing Guide (Local QA)

Use this step-by-step guide to personally verify every RailGuard AI module while the local frontend and backend servers remain running.

---

## 1. Running Local Services

| Service | Local URL | Status Check |
| :--- | :--- | :--- |
| **Frontend (React + Vite)** | `http://127.0.0.1:5173` | Open in Chrome / Edge / Firefox |
| **Backend (FastAPI)** | `http://127.0.0.1:8000` | `http://127.0.0.1:8000/healthz` |
| **Interactive API Docs** | `http://127.0.0.1:8000/docs` | Swagger UI (OpenAPI schema) |
| **Local QA Database** | `railguard_local_qa.db` (SQLite, gitignored) | Migrated `0001`→`0007` and pre-seeded |

---

## 2. Local Demo Accounts (RBAC & ABAC Testing)

> **Security Note:** Actual passwords for local QA testing are provided directly in your session output (never committed to Git). Passwords should be rotated or removed before any public hosting.

| Role | Email | Division Scope | Clearance | Intended Test Purpose |
| :--- | :--- | :--- | :---: | :--- |
| `security_admin` | `admin@railguard.example.com` | `["*"]` (all) | `L3` | Full walkthrough, user access management, audit chain verification |
| `engineer_reviewer` | `reviewer@railguard.example.com` | `["NR", "CR"]` | `L2` | Multi-division analysis, human review queues, scoped exports |
| `analyst` | `analyst@railguard.example.com` | `["NR"]` | `L1` | Verify least-privilege boundaries (`CR` scope denied, Admin tabs blocked) |

---

## 3. Ready-to-Use Sample Import Files

Both files contain clearly labelled **synthetic, dimensionless** sample observations for upload testing on **Import & Validation**:

- CSV: [sample_synthetic_usfd.csv](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/sample_data/sample_synthetic_usfd.csv)
- Excel: [sample_synthetic_usfd.xlsx](file:///c:/Users/Ayush%20Sahu/OneDrive/Desktop/railway/docs/sample_data/sample_synthetic_usfd.xlsx)

---

## 4. End-to-End Manual Test Walkthrough

| Step | Navigation Tab / Action | What to Do | Expected Result |
| :---: | :--- | :--- | :--- |
| **1** | **Login Screen** | Enter `admin@railguard.example.com` + local password → click **Sign In Securely** | Redirects to **Research Overview**; light glassmorphism theme (`#F4F8FF` bg, white sidebar) |
| **2** | **Research Overview** | Inspect **Live Workspace Summary** KPI cards & recent activity | Displays live DB counts (`1` batch, `10` specimens, `10` runs, `52` obs, `6` assets, `92.3%` completeness) |
| **3** | **Help & Guided Demo** | Review the 10-step evaluator tour (optionally click **Load Synthetic Demo Pack** to add another batch) | Shows clear research-only badges and generates reproducible `SYN-*` synthetic batch on click |
| **4** | **Track Hierarchy** | Expand virtual `ZONE → DIVISION → SECTION → BLOCK` tree | Shows `10` fictional virtual locations (`NR`/`CR` scopes) |
| **5** | **Asset Registry** | Search/filter rails & welds; open a virtual asset profile | Lists `6` virtual assets with provenance badges and lifecycle status |
| **6** | **Datasets & Provenance** | Inspect `Local QA Synthetic Demo (NR/CR)` batch | Shows `seed: 202607`, missing (`2`), duplicate (`2`), and synthetic disclaimers |
| **7** | **Import & Validation** | Upload `sample_synthetic_usfd.csv` or `.xlsx` → inspect preview | Preview parses columns, auto-maps fields, and displays validation summary before commit |
| **8** | **Inspection History** | Browse specimen timelines across successive inspection runs | Displays chronological synthetic observations with dimensionless indices |
| **9** | **Run Comparison** | View pre-run `OPTIMAL_HUNGARIAN` comparison (or run a new pair) | Shows matched/unmatched/ambiguous pairs, confidence scores, and review controls |
| **10** | **Trend Analysis** | Inspect **Theil-Sen / Mann-Kendall / CUSUM** charts & cohort table | Shows `10` tracks (`2` accelerating, `8` steady growth, `22` change events); no label clipping |
| **11** | **ML Predictions** | Review `MDL-79A7A826` metrics table & uncertainty chart | Compares `NAIVE_PERSISTENCE`, `LINEAR_REGRESSION`, `RANDOM_FOREST`, `GRADIENT_BOOSTING`; notes `xgboost_available: false` |
| **12** | **Digital Twin 3D** | Drag to rotate, scroll to zoom, click **Reset View**, toggle **2D Schematic** | Translucent rail/weld mesh renders defect marker; **Reset View** restores camera; **2D Schematic** SVG fallback renders cleanly |
| **13** | **AI Research Agents** | Inspect all `7` advisory agent outputs | `Data Validation Agent` reports `WARNING` for missing/dup rows; remaining 6 report `COMPLETED`; all marked advisory-only |
| **14** | **Reports & Reviews** | Click **PDF**, **CSV**, and **JSON** export buttons | Downloads valid watermarked PDF (`MDL-*.pdf`), formula-safe CSV, and structured JSON containing `SYNTHETIC` notices |
| **15** | **Account & MFA** | View active session info and MFA setup flow | Shows current session and TOTP MFA enrollment controls |
| **16** | **Access Management** | Inspect role & division scope list (Admin only) | Lists `admin`, `reviewer`, and `analyst` with least-privilege scopes |
| **17** | **Audit Log** | Click **Verify Chain** button | Reports `valid: true`, unbroken SHA-256 hash chain across recorded events |
| **18** | **RBAC/ABAC Check** | Sign out → sign in as `analyst@railguard.example.com` | Only `NR`-scoped views accessible; Admin tabs hidden/blocked; `CR` denied |
| **19** | **Responsive Check** | Resize browser to `390px` (mobile), `768px` (tablet), `1366px`, `1920px` | No horizontal scrollbar, readable headings, collapsible sidebar drawer on mobile |

---

## 5. Negative / Error-Handling Checks
- Try signing in with a wrong password → should display a clear error without exposing stack traces.
- Try uploading an unsupported file extension (e.g., `.txt` or `.exe`) on **Import & Validation** → should reject cleanly with validation feedback.
- Try refreshing the browser (`F5`) on any authenticated view → session persists cleanly via HttpOnly cookie.

---

## 6. How to Report an Issue Found During Manual Testing
Please include:
1. **Tab / Route Name** and **User Role** (`admin`, `reviewer`, or `analyst`).
2. **Viewport Size** (e.g., `1440×900` desktop or `390×844` mobile).
3. **Steps to Reproduce** (exact clicks/inputs).
4. **Expected vs. Actual Behavior**.
5. **Browser Console / Network Error** (if any — press `F12` → Console / Network tab).
6. **Screenshot** (optional, very helpful for layout defects).

---

## 7. Restarting Servers Later (If Stopped)
- **Backend** (from `backend/`):
  `APP_ENV=development DATABASE_URL="sqlite:///.../railguard_local_qa.db" SECRET_KEY="<min-32-char-local-key>" .venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000`
- **Frontend** (from `frontend/` with Node 22 LTS on `PATH`):
  `VITE_API_BASE_URL=http://127.0.0.1:8000 npm run dev -- --host 127.0.0.1 --port 5173 --strictPort`

# RailGuard AI — Phase 03 Report

**Phase:** Phase 03 – Zero Trust Security Core  
**Status:** Complete & Verified Locally (Awaiting Approval for Phase 04 & Remote Integration)  
**Date:** 2026-12-30  
**Backup Branch:** `backup/phase-02-785cc6a` (preserved untouched at `785cc6a`)  
**Remote Push:** **NOT pushed** (awaiting local `AyushSahu-OpenSrc` authentication to safely integrate with `origin/main` `3f6718dfbb8662adfa309cb92fae9a320259452c`)  

## 1. Deliverables Completed

### Backend Zero Trust Security Core (`backend/`)
- **Persistence (`app/core/db.py`, `app/models/security.py`):** SQLAlchemy 2.0 models (`users`, `refresh_sessions`, `audit_events`) with SQLite WAL mode + foreign keys enabled; `/readyz` now verifies live DB connectivity via `SELECT 1`.
- **Authentication & Sessions (`app/core/security.py`, `app/api/auth.py`):**
  - Argon2id password hashing + strength policy (12+ chars, upper/lower/digit/symbol, common-weak blocklist).
  - Self-registration strictly assigns lowest-privilege `viewer` role, empty `division_scopes`, and `clearance_level=1`; `extra="forbid"` blocks mass-assignment escalation.
  - Short-lived signed JWT access cookie (`HttpOnly`, `SameSite=Lax`, `Secure` in prod) + rotating opaque refresh cookie (SHA-256 hashed in DB) with **automatic session-family revocation on reuse/replay**.
  - Double-submit CSRF protection (`X-CSRF-Token` matched against `rg_csrf` in constant time) on all cookie-authenticated mutations.
  - Account lockout (5 consecutive failures → `423 Locked` for 15 min) + thread-safe sliding-window rate limiter (`429 Too Many Requests` + `Retry-After`).
  - Active session listing and self-only session revocation (`DELETE /api/v1/auth/sessions/{id}`, `POST /api/v1/auth/logout-all`).
- **Multi-Factor Authentication (TOTP RFC 6238):** Setup generates Fernet-encrypted pending secret (derived via domain-separated SHA-256 from `SECRET_KEY`) + offline inline SVG QR code (`segno`); confirm activates MFA and issues **8 single-use Argon2id-hashed recovery codes**; login issues scoped `mfa_challenge` JWT before setting session cookies; disable requires password + valid TOTP/recovery code.
- **RBAC & ABAC (`app/core/rbac.py`, `app/api/deps.py`, `app/api/security_admin.py`):**
  - Least-privilege roles: `viewer`, `analyst`, `engineer_reviewer`, `security_admin` with deny-by-default `require_permission(...)`.
  - ABAC evaluator enforcing `is_active` + `role permission` + `clearance_level` + `division_scopes` (global `*` restricted exclusively to `security_admin`).
  - Admin endpoints prevent self-demotion/self-deactivation and removing the last active `security_admin` (`409 Conflict`).
- **Tamper-Evident Audit Logging (`app/services/audit.py`):** Append-only SHA-256 hash-chained events (`prev_hash` → `event_hash`) with recursive secret/token/password scrubbing (`[REDACTED]`) and full-chain verification endpoint (`GET /api/v1/admin/audit-events/verify`).
- **Defensive Hardening (`app/main.py`, `app/core/config.py`):** Fail-fast production secret validation (`SECRET_KEY` ≥ 32 non-placeholder chars, `APP_DEBUG=false`), CSP, HSTS in production, `X-Request-ID` correlation header, centralized safe exception handlers (zero stack traces leaked).
- **Local Bootstrap Utility:** `backend/scripts/bootstrap_demo_users.py` (reads passwords from env or generates random ones at runtime; zero hard-coded production credentials).

### Light Glassmorphism UI (`frontend/`)
- **100% Light Theme** (white `#F6F8FC`, pastel blue `#DBEAFE`, soft lavender `#EDE9FE`, soft mint `#D1FAE5` — zero dark theme, zero dark sidebar).
- **Views built & wired to live APIs:** Sign In, Create Account (live password checklist), MFA Challenge, Security Overview + live ABAC Policy Evaluator, Account & MFA (offline QR enrollment, recovery codes, disable form, active sessions manager), Admin Access Management (table + policy editor modal), and Admin Audit Log (filters + live hash-chain verifier).
- **Responsive Shell:** Persistent light-glass left sidebar on Desktop (`1440×900`), slide-over glass drawer on Tablet (`834×1194`) and Mobile (`390×844`).

## 2. Bugs & Vulnerabilities Discovered and Fixed

1. **9 CVEs in Python dependencies (`pip-audit`):** Flagged `cryptography 46.0.7` (7 advisories) and `pytest 8.4.2` (2 advisories). **Fix:** Upgraded to `cryptography 51.0.1` and `pytest 9.2.0`; re-audit reports **`No known vulnerabilities found`**.
2. **`EmailStr` rejection of `.test`/`.local` domains:** Updated tests and demo bootstrap defaults to `@railguard-demo.org` / `@railguard.example.com`.
3. **Ruff `S106` & Starlette `422` deprecation:** Replaced string literals with `TokenType(StrEnum)` and updated handler to `HTTP_422_UNPROCESSABLE_CONTENT`.
4. **Playwright console `404` & `403`:** Added inline pastel SVG favicon in `frontend/index.html`; checked missing refresh cookie before CSRF enforcement in `/api/v1/auth/refresh`; avoided firing `/refresh` on initial unauthenticated `/auth/me` probe when no CSRF cookie exists.
5. **Visual defect (`04_account_mfa_desktop.png`):** Truncated `Enter 6-digit code` placeholder in MFA enrollment row. **Fix:** Full-width labeled input with button row neatly below.
6. **Audit timestamp mismatch (`06_admin_audit_desktop.png`):** Header said `TIMESTAMP (UTC)` while displaying local time. **Fix:** Formatted explicitly as UTC ISO (`YYYY-MM-DD HH:MM:SSZ`).

## 3. Actual Verification Evidence

| Suite | Check | Result |
| :--- | :--- | :--- |
| Backend | `ruff check app tests scripts` | Passed (`All checks passed!`) |
| Backend | `ruff format --check app tests scripts` | Passed (`23 files already formatted`) |
| Backend | `mypy app` (`strict = true`) | Passed (`Success: no issues found in 19 source files`) |
| Backend | `bandit -r app -ll` | Passed (`0` Medium/High issues across 2,123 LOC) |
| Backend | `pip_audit` (installed venv) | Passed (`No known vulnerabilities found`; local editable `railguard-ml` skipped as non-PyPI) |
| Backend | `pytest` (`9.2.0`) | Passed (`12 passed, 1 warning` — Starlette `httpx2` notice) |
| ML | `ruff check` / `mypy --strict` / `pytest` | Passed (`3 passed`) |
| Frontend (`Node v22.24.0`) | `npm audit` | Passed (`found 0 vulnerabilities`) |
| Frontend (`Node v22.24.0`) | `eslint --max-warnings 0` / `tsc --noEmit` | Passed |
| Frontend (`Node v22.24.0`) | `vitest run` (`5.1.2`) | Passed (`4 passed`) |
| Frontend (`Node v22.24.0`) | `vite build` (`8.4.6`) | Passed (`dist/` built cleanly) |
| Visual E2E (`Playwright + Chrome`) | 8 live-API screens (Desktop `1440×900`, Tablet `834×1194`, Mobile `390×844`) | Passed (`errors: []`, `overflowIssues: []`, `bodyLum: 0.97`, `asideLum: 1.00`) |

## 4. Known Limitations & Remaining Items

- **GitHub Remote Integration Pending:** Local `AyushSahu-OpenSrc` credentials are not yet stored in Windows Credential Manager (`github list` shows only `RajRai77`). No push was performed; integrate safely with `origin/main` (`3f6718dfbb8662adfa309cb92fae9a320259452c`) once authenticated.
- **In-Memory Rate Limiter:** Suitable for single-worker free-tier Render deployment; resets on spin-down/restart.
- **Database Schema Migrations:** Phase 03 uses `Base.metadata.create_all` for the 3 security tables; full Alembic migrations arrive in Phase 04.
- **Local Node Default PATH:** System-wide Node remains `v25.6.1`; verified builds use isolated portable Node `v22.24.0` LTS in `%LOCALAPPDATA%\railguard-tools\`.
- **Minor Notices (Low/Info):** Starlette deprecation notice (`httpx` → `httpx2` in TestClient); ESLint 9 EOL warning noted by npm (zero lint errors).
- **Phase 03 Scope Boundary:** No USFD domain schema, synthetic defect generator, 3D Twin, ML training, or Phase 04 code has been started.

"""Phase 06 tests: CSV/XLSX/JSON imports, validation, sensitive-data guard, rollback & history."""

import io
import json
from pathlib import Path

import openpyxl
import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

ADMIN_EMAIL = "admin@railguard-demo.org"
ADMIN_PW = "AdminGuard!2026#Root"
USER_PW = "RailGuard!2026#Safe"


def _csrf(client: TestClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies.get("rg_csrf", "")}


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    db_path = tmp_path / "phase06_imports.db"
    app = create_app(
        Settings(
            app_env="test",
            database_url=f"sqlite:///{db_path.as_posix()}",
            secret_key="I" * 48,
            auth_rate_limit_per_minute=300,
            bootstrap_admin_email=ADMIN_EMAIL,
            bootstrap_admin_password=ADMIN_PW,
        )
    )
    return TestClient(app)


def test_csv_xlsx_json_preview_validate_commit_and_historical_summary(client: TestClient) -> None:
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})

    # 1. Valid CSV with missing value + duplicate + timestamp inversion warnings
    csv_bytes = (
        b"obs_code,division_scope,run_code,run_sequence,run_date,specimen_code,"
        b"chainage_index,zone_label,defect_family,severity_label,size_index,"
        b"amplitude_index,unit_system,data_source_type\n"
        b"C1,NR,RC-1,1,2025-05-01,VR-IMP-01,100.1,HEAD,TRANSVERSE_SIM,OBS_DEMO,20.0,35.0,dimensionless,synthetic\n"
        b"C2,NR,RC-2,2,2025-04-01,VR-IMP-01,100.2,HEAD,TRANSVERSE_SIM,REM_DEMO,,48.0,dimensionless,synthetic\n"
        b"C2,NR,RC-2,2,2025-04-01,VR-IMP-01,100.2,HEAD,TRANSVERSE_SIM,REM_DEMO,28.0,48.0,dimensionless,synthetic\n"
    )

    prev = client.post(
        "/api/v1/imports/preview?division_scope=NR",
        files={"file": ("valid_fixture.csv", csv_bytes, "text/csv")},
        headers=_csrf(client),
    )
    assert prev.status_code == 201, prev.text
    job_id = prev.json()["id"]
    assert prev.json()["total_rows"] == 3
    assert prev.json()["duplicate_rows"] == 1
    assert prev.json()["missing_rows"] == 1
    codes = {e["error_code"] for e in prev.json()["errors"]}
    assert {"DUPLICATE_RECORD", "MISSING_VALUE", "INVALID_TIMESTAMP"}.issubset(codes)

    # Download sanitized error report CSV
    rep = client.get(f"/api/v1/imports/jobs/{job_id}/error-report")
    assert rep.status_code == 200
    assert "DUPLICATE_RECORD" in rep.text

    # Commit atomically (warnings allowed)
    commit = client.post(
        f"/api/v1/imports/{job_id}/commit",
        json={"batch_name": "Committed CSV Test", "allow_warnings": True},
        headers=_csrf(client),
    )
    assert commit.status_code == 200, commit.text
    assert commit.json()["record_count"] == 3

    # Missing value must stay NULL (never fabricated!)
    batch_id = commit.json()["id"]
    missing = client.get(f"/api/v1/datasets/{batch_id}/observations?issue_filter=missing").json()
    assert len(missing) == 1
    assert missing[0]["size_index"] is None

    # Historical comparison foundation flags VR-IMP-01 timestamp inversion
    hist = client.get("/api/v1/imports/historical-summary").json()
    vr = next(h for h in hist if h["tracking_key"] == "VR-IMP-01")
    assert vr["readiness_status"] == "TIMESTAMP_INVERSION"

    # 2. Valid XLSX upload generated in memory
    wb = openpyxl.Workbook()
    ws = wb.active
    assert ws is not None
    ws.append(
        [
            "obs_code",
            "division_scope",
            "run_code",
            "run_sequence",
            "run_date",
            "specimen_code",
            "chainage_index",
            "size_index",
            "amplitude_index",
        ]
    )
    ws.append(["X1", "NR", "RX-1", 1, "2025-01-15", "VR-XLSX-01", 50.0, 18.0, 32.0])
    ws.append(["X2", "NR", "RX-2", 2, "2025-04-15", "VR-XLSX-01", 50.1, 26.0, 41.0])
    buf = io.BytesIO()
    wb.save(buf)
    wb.close()
    xprev = client.post(
        "/api/v1/imports/preview?division_scope=NR",
        files={
            "file": (
                "fixture.xlsx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
        headers=_csrf(client),
    )
    assert xprev.status_code == 201, xprev.text
    assert xprev.json()["file_format"] == "xlsx"
    assert xprev.json()["error_rows"] == 0

    # 3. Valid JSON upload + commit
    json_bytes = json.dumps(
        [
            {
                "obs_code": "J1",
                "division_scope": "NR",
                "run_code": "RJ-1",
                "run_sequence": 1,
                "run_date": "2025-02-01",
                "specimen_code": "VR-JSON-01",
                "chainage_index": 70.0,
                "size_index": 15.0,
                "amplitude_index": 29.0,
            }
        ]
    ).encode("utf-8")
    jprev = client.post(
        "/api/v1/imports/preview?division_scope=NR",
        files={"file": ("fixture.json", json_bytes, "application/json")},
        headers=_csrf(client),
    )
    assert jprev.status_code == 201
    assert jprev.json()["error_rows"] == 0


def test_import_security_guards_sensitive_data_rollback_and_abac(client: TestClient) -> None:
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})

    # Unsupported extension rejected
    bad_ext = client.post(
        "/api/v1/imports/preview?division_scope=NR",
        files={"file": ("malware.exe", b"MZ", "application/octet-stream")},
        headers=_csrf(client),
    )
    assert bad_ext.status_code == 400

    # Oversized upload rejected (413)
    big = b"a" * (2 * 1024 * 1024 + 10)
    too_big = client.post(
        "/api/v1/imports/preview?division_scope=NR",
        files={"file": ("huge.csv", big, "text/csv")},
        headers=_csrf(client),
    )
    assert too_big.status_code == 413

    # Sensitive GPS column blocked + negative numeric rejected
    sens_csv = (
        b"obs_code,division_scope,run_code,run_sequence,run_date,gps_lat,chainage_index,size_index\n"
        b"S1,NR,RS-1,1,2025-01-01,28.6139,10.0,-5.0\n"
    )
    sens = client.post(
        "/api/v1/imports/preview?division_scope=NR",
        files={"file": ("sensitive.csv", sens_csv, "text/csv")},
        headers=_csrf(client),
    )
    assert sens.status_code == 201
    assert sens.json()["status"] == "REJECTED"
    err_codes = {e["error_code"] for e in sens.json()["errors"]}
    assert "SENSITIVE_DATA_BLOCKED" in err_codes
    assert "NEGATIVE_VALUE" in err_codes

    # Attempt to commit rejected job fails cleanly with ZERO dataset batch created
    bad_commit = client.post(
        f"/api/v1/imports/{sens.json()['id']}/commit",
        json={"batch_name": "Should Fail"},
        headers=_csrf(client),
    )
    assert bad_commit.status_code == 400
    assert client.get("/api/v1/datasets").json() == []

    # Manual entry works cleanly
    man = client.post(
        "/api/v1/imports/manual-entry",
        json={
            "obs_code": "MAN-OBS-01",
            "division_scope": "NR",
            "run_code": "RUN-MAN-01",
            "run_sequence": 1,
            "run_date": "2025-03-01",
            "specimen_code": "VR-MAN-01",
            "chainage_index": 42.0,
            "size_index": 19.5,
            "amplitude_index": 34.0,
        },
        headers=_csrf(client),
    )
    assert man.status_code == 201
    assert man.json()["record_count"] == 1

    # Viewer denied from imports (403)
    client.post("/api/v1/auth/logout", headers=_csrf(client))
    client.post(
        "/api/v1/auth/register",
        json={"email": "viewer6@railguard-demo.org", "full_name": "Viewer 6", "password": USER_PW},
    )
    client.post(
        "/api/v1/auth/login", json={"email": "viewer6@railguard-demo.org", "password": USER_PW}
    )
    assert client.get("/api/v1/imports/jobs").status_code == 403
    assert (
        client.post(
            "/api/v1/imports/preview?division_scope=NR",
            files={"file": ("x.csv", b"a,b\n1,2\n", "text/csv")},
            headers=_csrf(client),
        ).status_code
        == 403
    )

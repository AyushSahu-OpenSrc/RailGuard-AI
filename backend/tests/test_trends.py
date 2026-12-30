"""Phase 08 integration tests: trend analysis, change detection, review flagging, RBAC/ABAC."""

from pathlib import Path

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
    db_path = tmp_path / "phase08_trends.db"
    app = create_app(
        Settings(
            app_env="test",
            database_url=f"sqlite:///{db_path.as_posix()}",
            secret_key="T" * 48,
            auth_rate_limit_per_minute=300,
            bootstrap_admin_email=ADMIN_EMAIL,
            bootstrap_admin_password=ADMIN_PW,
        )
    )
    return TestClient(app)


def test_trend_run_filters_review_flag_and_exports(client: TestClient) -> None:
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})

    ds = client.post(
        "/api/v1/datasets/generate-synthetic",
        json={
            "name": "Phase 08 Trend Fixture",
            "random_seed": 808,
            "division_scopes": ["NR"],
            "specimen_count": 8,
            "run_count": 5,
            "missing_value_count": 2,
            "duplicate_record_count": 2,
        },
        headers=_csrf(client),
    )
    assert ds.status_code == 201
    batch_id = ds.json()["id"]

    res = client.post(
        "/api/v1/trends/run",
        json={
            "dataset_batch_id": batch_id,
            "division_scope": "NR",
            "grouping_mode": "TRACK_DEFECT_UID",
            "noise_floor": 2.5,
            "significance_alpha": 0.05,
            "change_threshold": 8.0,
        },
        headers=_csrf(client),
    )
    assert res.status_code == 201, res.text
    body = res.json()
    run_id = body["id"]
    assert body["summary_json"]["total_tracks"] >= 8
    assert "SYNTHETIC STATISTICAL EVALUATION ONLY" in body["summary_json"]["provenance_note"]
    assert len(body["cohorts"]) > 0
    assert body["transition_matrix"]["total_transitions"] > 0

    # List endpoint includes the run
    listed = client.get("/api/v1/trends")
    assert listed.status_code == 200
    assert any(r["id"] == run_id for r in listed.json())

    # Search filter works
    first_track = body["tracks"][0]
    filtered = client.get(f"/api/v1/trends/{run_id}?search={first_track['track_key']}")
    assert filtered.status_code == 200
    assert any(t["id"] == first_track["id"] for t in filtered.json()["tracks"])

    # Flag track for human review (must have specimen_id)
    linked = next((t for t in body["tracks"] if t["specimen_id"] is not None), None)
    assert linked is not None
    flagged = client.post(
        f"/api/v1/trends/{run_id}/tracks/{linked['id']}/flag-review",
        json={"rationale": "Escalated synthetic growth pattern for engineer review."},
        headers=_csrf(client),
    )
    assert flagged.status_code == 200, flagged.text
    assert flagged.json()["flagged_review_id"] is not None

    # CSV and JSON exports contain synthetic provenance disclaimer
    csv_exp = client.get(f"/api/v1/trends/{run_id}/export?format=csv")
    assert csv_exp.status_code == 200
    assert "SYNTHETIC RESEARCH DATA ONLY" in csv_exp.text
    json_exp = client.get(f"/api/v1/trends/{run_id}/export?format=json")
    assert json_exp.status_code == 200
    assert json_exp.json()["analysis_code"] == body["analysis_code"]


def test_trend_rbac_and_abac_enforcement(client: TestClient) -> None:
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    ds_cr = client.post(
        "/api/v1/datasets/generate-synthetic",
        json={
            "name": "CR Restricted Trend Data",
            "random_seed": 809,
            "division_scopes": ["CR"],
            "specimen_count": 4,
            "run_count": 4,
            "missing_value_count": 0,
            "duplicate_record_count": 0,
        },
        headers=_csrf(client),
    ).json()
    cr_run = client.post(
        "/api/v1/trends/run",
        json={"dataset_batch_id": ds_cr["id"], "division_scope": "CR"},
        headers=_csrf(client),
    ).json()
    client.post("/api/v1/auth/logout", headers=_csrf(client))

    # Viewer denied
    client.post(
        "/api/v1/auth/register",
        json={"email": "viewer8@railguard-demo.org", "full_name": "Viewer 8", "password": USER_PW},
    )
    client.post(
        "/api/v1/auth/login", json={"email": "viewer8@railguard-demo.org", "password": USER_PW}
    )
    vid = client.get("/api/v1/auth/me").json()["id"]
    assert client.get("/api/v1/trends").status_code == 403
    client.post("/api/v1/auth/logout", headers=_csrf(client))

    # Promote to NR-only analyst -> denied running or reading CR trends
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    client.patch(
        f"/api/v1/admin/users/{vid}/access",
        json={
            "role": "analyst",
            "division_scopes": ["NR"],
            "clearance_level": 2,
            "is_active": True,
        },
        headers=_csrf(client),
    )
    client.post("/api/v1/auth/logout", headers=_csrf(client))

    client.post(
        "/api/v1/auth/login", json={"email": "viewer8@railguard-demo.org", "password": USER_PW}
    )
    assert client.get(f"/api/v1/trends/{cr_run['id']}").status_code == 403
    assert (
        client.post(
            "/api/v1/trends/run",
            json={"dataset_batch_id": ds_cr["id"], "division_scope": "CR"},
            headers=_csrf(client),
        ).status_code
        == 403
    )

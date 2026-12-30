"""Integration test for live dashboard summary endpoint (RBAC & real DB counts)."""

from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

ADMIN_EMAIL = "admin@railguard-demo.org"
ADMIN_PW = "AdminGuard!2026#Root"


def _csrf(client: TestClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies.get("rg_csrf", "")}


def test_dashboard_summary_reflects_live_persisted_data(tmp_path: Path) -> None:
    db_path = tmp_path / "dash_test.db"
    app = create_app(
        Settings(
            app_env="test",
            database_url=f"sqlite:///{db_path.as_posix()}",
            secret_key="D" * 48,
            auth_rate_limit_per_minute=300,
            bootstrap_admin_email=ADMIN_EMAIL,
            bootstrap_admin_password=ADMIN_PW,
        )
    )
    client = TestClient(app)

    # Unauthenticated rejected
    assert client.get("/api/v1/dashboard/summary").status_code == 401

    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    empty_sum = client.get("/api/v1/dashboard/summary")
    assert empty_sum.status_code == 200
    assert empty_sum.json()["metrics"]["dataset_batches"] == 0

    # Generate real synthetic batch -> counts immediately reflect it
    gen = client.post(
        "/api/v1/datasets/generate-synthetic",
        json={
            "name": "Dashboard Live Fixture",
            "random_seed": 2026,
            "division_scopes": ["NR"],
            "specimen_count": 6,
            "run_count": 3,
            "missing_value_count": 1,
            "duplicate_record_count": 1,
        },
        headers=_csrf(client),
    )
    assert gen.status_code == 201

    live = client.get("/api/v1/dashboard/summary")
    assert live.status_code == 200
    body = live.json()
    assert body["metrics"]["dataset_batches"] == 1
    assert body["metrics"]["virtual_specimens"] == 6
    assert body["metrics"]["inspection_runs"] == 3
    assert body["metrics"]["observations"] >= 18
    assert body["advisory_only"] is True
    assert len(body["recent_activity"]) >= 1

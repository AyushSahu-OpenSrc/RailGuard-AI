"""Phase 10-13 end-to-end API integration tests (ML, Twin, 7 Agents, PDF/CSV Reports)."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings
from app.main import create_app

ADMIN_EMAIL = "admin@railguard-demo.org"
ADMIN_PW = "AdminGuard!2026#Root"


def _csrf(client: TestClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies.get("rg_csrf", "")}


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    db_path = tmp_path / "phase10_13.db"
    app = create_app(
        Settings(
            app_env="test",
            database_url=f"sqlite:///{db_path.as_posix()}",
            secret_key="M" * 48,
            auth_rate_limit_per_minute=300,
            bootstrap_admin_email=ADMIN_EMAIL,
            bootstrap_admin_password=ADMIN_PW,
        )
    )
    return TestClient(app)


def test_full_phases_10_to_13_end_to_end(client: TestClient) -> None:
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})

    # Seed synthetic batch with enough observations for ML training
    ds = client.post(
        "/api/v1/datasets/generate-synthetic",
        json={
            "name": "Master E2E Fixture",
            "random_seed": 1013,
            "division_scopes": ["NR"],
            "specimen_count": 10,
            "run_count": 5,
            "missing_value_count": 1,
            "duplicate_record_count": 1,
        },
        headers=_csrf(client),
    )
    assert ds.status_code == 201
    batch_id = ds.json()["id"]

    # Phase 10: Train ML forecasting suite
    tr = client.post(
        "/api/v1/predictions/train",
        json={"dataset_batch_id": batch_id, "random_seed": 42, "horizon_runs": 1},
        headers=_csrf(client),
    )
    assert tr.status_code == 201, tr.text
    model_body = tr.json()
    assert model_body["validated_for_field_use"] is False
    assert model_body["metrics_json"]["status"] == "COMPLETED"
    assert len(model_body["metrics_json"]["models"]) == 4

    csv_m = client.get(f"/api/v1/predictions/models/{model_body['id']}/export?format=csv")
    assert csv_m.status_code == 200
    assert "SYNTHETIC RESEARCH DATA ONLY" in csv_m.text

    # Phase 11: Digital Twin virtual specimens
    twin = client.get(f"/api/v1/digital-twin/specimens?dataset_batch_id={batch_id}")
    assert twin.status_code == 200
    assert len(twin.json()["specimens"]) == 10
    assert "NOT A VALIDATED PHYSICAL DIGITAL TWIN" in twin.json()["disclaimer"]

    # Phase 12: Bounded 7-agent deterministic workflow + human approval gate
    wf = client.post(
        "/api/v1/agents/workflows/run",
        json={"dataset_batch_id": batch_id, "objective": "Advisory synthesis test."},
        headers=_csrf(client),
    )
    assert wf.status_code == 201, wf.text
    wf_body = wf.json()
    assert wf_body["provider_mode"] == "deterministic_local"
    assert wf_body["approval_status"] == "AWAITING_HUMAN_APPROVAL"
    assert len(wf_body["steps"]) == 7

    appr = client.post(
        f"/api/v1/agents/workflows/{wf_body['id']}/approve",
        json={"decision": "APPROVED_ADVISORY", "rationale": "Reviewed synthetic outputs."},
        headers=_csrf(client),
    )
    assert appr.status_code == 200
    assert appr.json()["approval_status"] == "APPROVED_ADVISORY"

    # Phase 13: Centralized Report Catalog & REAL PDF/CSV/JSON export
    cat = client.get("/api/v1/reports/catalog")
    assert cat.status_code == 200
    assert cat.json()["total"] >= 2

    pdf_res = client.get(f"/api/v1/reports/export/model/{model_body['id']}?format=pdf")
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content.startswith(b"%PDF")

    json_res = client.get(f"/api/v1/reports/export/provenance/{batch_id}?format=json")
    assert json_res.status_code == 200
    assert "SYNTHETIC RESEARCH DATA ONLY" in json_res.json()["disclaimer"]

    # Verify audit hash chain stays completely valid across all new actions
    verify = client.get("/api/v1/admin/audit-events/verify")
    assert verify.status_code == 200
    assert verify.json()["valid"] is True

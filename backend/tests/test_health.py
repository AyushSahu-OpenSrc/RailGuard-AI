"""Baseline tests for health, metadata, headers, and safety invariants."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app


@pytest.fixture()
def client() -> TestClient:
    app = create_app(Settings(app_env="test", data_source_mode="synthetic"))
    return TestClient(app)


def test_healthz_returns_ok_and_security_headers(client: TestClient) -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "railguard-ai-api",
        "version": "0.2.0",
    }
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert response.headers["cache-control"] == "no-store"


def test_readyz_reports_baseline_state(client: TestClient) -> None:
    response = client.get("/readyz")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["environment"] == "test"
    assert body["database_configured"] is False


def test_platform_meta_exposes_safety_and_provenance(client: TestClient) -> None:
    response = client.get("/api/v1/meta")
    assert response.status_code == 200
    body = response.json()
    assert body["data_source_mode"] == "synthetic"
    assert body["advisory_only"] is True
    assert body["autonomous_control_enabled"] is False
    assert body["ai_provider"] == "deterministic_local"


def test_advisory_only_cannot_be_disabled() -> None:
    with pytest.raises(ValidationError):
        Settings(advisory_only=False)


def test_production_hides_openapi_docs() -> None:
    prod_app = create_app(Settings(app_env="production"))
    prod_client = TestClient(prod_app)
    assert prod_client.get("/docs").status_code == 404
    assert prod_client.get("/openapi.json").status_code == 404
    assert prod_client.get("/healthz").status_code == 200

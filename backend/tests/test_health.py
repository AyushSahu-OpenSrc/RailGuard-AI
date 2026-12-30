"""Baseline tests for health, metadata, headers, and safety invariants."""

from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import Settings
from app.main import create_app


@pytest.fixture()
def client(tmp_path: Path) -> TestClient:
    db_path = tmp_path / "health_test.db"
    app = create_app(
        Settings(
            app_env="test",
            data_source_mode="synthetic",
            database_url=f"sqlite:///{db_path.as_posix()}",
            secret_key="T" * 48,
        )
    )
    return TestClient(app)


def test_healthz_returns_ok_and_security_headers(client: TestClient) -> None:
    response = client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "railguard-ai-api",
        "version": "1.0.0",
    }
    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["x-frame-options"] == "DENY"
    assert response.headers["referrer-policy"] == "strict-origin-when-cross-origin"
    assert response.headers["cache-control"] == "no-store"
    assert "content-security-policy" in response.headers
    assert "x-request-id" in response.headers


def test_readyz_reports_connected_database(client: TestClient) -> None:
    response = client.get("/readyz")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ready"
    assert body["environment"] == "test"
    assert body["database_configured"] is True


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


def test_cookie_samesite_none_requires_secure_https() -> None:
    with pytest.raises(ValidationError):
        Settings(app_env="development", cookie_secure=False, cookie_samesite="none")
    prod_ok = Settings(
        app_env="production",
        secret_key="S" * 48,
        cookie_secure=True,
        cookie_samesite="none",
    )
    assert prod_ok.cookie_samesite == "none"
    assert prod_ok.effective_cookie_secure is True


def test_production_hides_openapi_docs_and_sets_hsts(tmp_path: Path) -> None:
    db_path = tmp_path / "prod_test.db"
    prod_app = create_app(
        Settings(
            app_env="production",
            database_url=f"sqlite:///{db_path.as_posix()}",
            secret_key="Z" * 48,
        )
    )
    prod_client = TestClient(prod_app)
    assert prod_client.get("/docs").status_code == 404
    assert prod_client.get("/openapi.json").status_code == 404
    health = prod_client.get("/healthz")
    assert health.status_code == 200
    assert "strict-transport-security" in health.headers

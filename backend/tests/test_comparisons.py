"""Phase 07 integration tests: run-on-run comparison, benchmark, human review & RBAC/ABAC."""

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
    db_path = tmp_path / "phase07_comp.db"
    app = create_app(
        Settings(
            app_env="test",
            database_url=f"sqlite:///{db_path.as_posix()}",
            secret_key="C" * 48,
            auth_rate_limit_per_minute=300,
            bootstrap_admin_email=ADMIN_EMAIL,
            bootstrap_admin_password=ADMIN_PW,
        )
    )
    return TestClient(app)


def test_run_comparison_benchmark_review_and_export(client: TestClient) -> None:
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})

    ds = client.post(
        "/api/v1/datasets/generate-synthetic",
        json={
            "name": "Phase 07 Benchmark Fixture",
            "random_seed": 707,
            "division_scopes": ["NR"],
            "specimen_count": 8,
            "run_count": 3,
            "missing_value_count": 2,
            "duplicate_record_count": 2,
        },
        headers=_csrf(client),
    )
    assert ds.status_code == 201
    batch_id = ds.json()["id"]
    runs = client.get(f"/api/v1/datasets/{batch_id}/runs").json()
    r1_id, r2_id = runs[0]["id"], runs[1]["id"]

    # Run 3-algorithm benchmark
    bench = client.post(
        "/api/v1/comparisons/benchmark",
        json={"baseline_run_id": r1_id, "target_run_id": r2_id, "chainage_tolerance": 1.5},
        headers=_csrf(client),
    )
    assert bench.status_code == 200, bench.text
    algos = [e["algorithm"] for e in bench.json()["entries"]]
    assert algos == ["EXACT_ID", "GREEDY_PROXIMITY", "OPTIMAL_HUNGARIAN"]
    assert "SYNTHETIC EVALUATION ONLY" in bench.json()["provenance_note"]

    # Execute persistent comparison run
    comp = client.post(
        "/api/v1/comparisons/run",
        json={
            "baseline_run_id": r1_id,
            "target_run_id": r2_id,
            "algorithm": "OPTIMAL_HUNGARIAN",
            "chainage_tolerance": 1.5,
        },
        headers=_csrf(client),
    )
    assert comp.status_code == 201, comp.text
    comp_id = comp.json()["id"]
    items = comp.json()["items"]
    assert len(items) >= 8

    # Record human review decision on first item without mutating original observation
    first_item = items[0]
    orig_obs_before = first_item["baseline_obs"] or first_item["target_obs"]
    review = client.post(
        f"/api/v1/comparisons/{comp_id}/items/{first_item['id']}/review",
        json={"decision": "CONFIRMED", "rationale": "Confirmed by human reviewer for research."},
        headers=_csrf(client),
    )
    assert review.status_code == 200
    updated_item = next(i for i in review.json()["items"] if i["id"] == first_item["id"])
    assert updated_item["review_decision"] == "CONFIRMED"
    assert updated_item["match_status"] == "CONFIRMED_MANUAL"
    after_obs = updated_item["baseline_obs"] or updated_item["target_obs"]
    assert after_obs == orig_obs_before  # originals completely untouched

    # Export CSV & JSON reports
    csv_exp = client.get(f"/api/v1/comparisons/{comp_id}/export?format=csv")
    assert csv_exp.status_code == 200
    assert "SYNTHETIC RESEARCH DATA ONLY" in csv_exp.text
    json_exp = client.get(f"/api/v1/comparisons/{comp_id}/export?format=json")
    assert json_exp.status_code == 200
    assert json_exp.json()["evaluation_json"]["precision"] >= 0.0

    # Same run rejected cleanly
    same = client.post(
        "/api/v1/comparisons/run",
        json={"baseline_run_id": r1_id, "target_run_id": r1_id},
        headers=_csrf(client),
    )
    assert same.status_code == 400


def test_comparison_rbac_and_abac_enforcement(client: TestClient) -> None:
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    ds_cr = client.post(
        "/api/v1/datasets/generate-synthetic",
        json={
            "name": "CR Restricted Runs",
            "random_seed": 708,
            "division_scopes": ["CR"],
            "specimen_count": 4,
            "run_count": 2,
            "missing_value_count": 0,
            "duplicate_record_count": 0,
        },
        headers=_csrf(client),
    ).json()
    cr_runs = client.get(f"/api/v1/datasets/{ds_cr['id']}/runs").json()
    client.post("/api/v1/auth/logout", headers=_csrf(client))

    # Viewer denied
    client.post(
        "/api/v1/auth/register",
        json={"email": "viewer7@railguard-demo.org", "full_name": "Viewer 7", "password": USER_PW},
    )
    client.post(
        "/api/v1/auth/login", json={"email": "viewer7@railguard-demo.org", "password": USER_PW}
    )
    vid = client.get("/api/v1/auth/me").json()["id"]
    assert client.get("/api/v1/comparisons").status_code == 403
    client.post("/api/v1/auth/logout", headers=_csrf(client))

    # Promote to NR-only analyst -> denied comparing CR runs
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
        "/api/v1/auth/login", json={"email": "viewer7@railguard-demo.org", "password": USER_PW}
    )
    assert (
        client.post(
            "/api/v1/comparisons/run",
            json={"baseline_run_id": cr_runs[0]["id"], "target_run_id": cr_runs[1]["id"]},
            headers=_csrf(client),
        ).status_code
        == 403
    )

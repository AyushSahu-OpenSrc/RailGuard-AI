"""Phase 05 tests: track hierarchy, rail/weld asset CRUD, archive, RBAC/ABAC & clearance."""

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
    db_path = tmp_path / "phase05_assets.db"
    app = create_app(
        Settings(
            app_env="test",
            database_url=f"sqlite:///{db_path.as_posix()}",
            secret_key="A" * 48,
            auth_rate_limit_per_minute=300,
            bootstrap_admin_email=ADMIN_EMAIL,
            bootstrap_admin_password=ADMIN_PW,
        )
    )
    return TestClient(app)


def test_asset_registry_lifecycle_hierarchy_and_linked_history(client: TestClient) -> None:
    # Sign in as admin and seed synthetic dataset + virtual hierarchy
    assert (
        client.post(
            "/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW}
        ).status_code
        == 200
    )
    ds = client.post(
        "/api/v1/datasets/generate-synthetic",
        json={
            "name": "Phase 05 Link Fixture",
            "random_seed": 505,
            "division_scopes": ["NR", "CR"],
            "specimen_count": 6,
            "run_count": 3,
            "missing_value_count": 0,
            "duplicate_record_count": 0,
        },
        headers=_csrf(client),
    )
    assert ds.status_code == 201

    seed = client.post("/api/v1/assets/seed-virtual", headers=_csrf(client))
    assert seed.status_code == 200
    assert seed.json()["created_locations"] == 10
    assert seed.json()["created_assets"] == 6

    # Re-seeding is idempotent
    seed2 = client.post("/api/v1/assets/seed-virtual", headers=_csrf(client))
    assert seed2.json()["created_locations"] == 0
    assert seed2.json()["created_assets"] == 0

    # Verify nested hierarchy tree
    tree = client.get("/api/v1/locations/hierarchy").json()
    assert len(tree) == 2
    assert tree[0]["hierarchy_level"] == "ZONE"
    assert len(tree[0]["children"]) == 1

    # Search, filter & pagination
    listed = client.get("/api/v1/assets?division_scope=NR&limit=2&offset=0").json()
    assert listed["total"] == 3
    assert len(listed["items"]) == 2
    assert listed["summary_counts"]["total"] == 3

    # Duplicate location & asset code validation
    locs = client.get("/api/v1/locations").json()
    nr_block = next(x for x in locs if x["location_code"] == "BLK-V-NR-A01")
    dup_loc = client.post(
        "/api/v1/locations",
        json={
            "location_code": "BLK-V-NR-A01",
            "parent_id": nr_block["parent_id"],
            "hierarchy_level": "BLOCK",
            "division_scope": "NR",
            "name": "Dup",
        },
        headers=_csrf(client),
    )
    assert dup_loc.status_code == 409

    # Create asset, verify linked profile, edit, log maintenance, and archive
    created = client.post(
        "/api/v1/assets",
        json={
            "asset_code": "AST-NR-CUSTOM-99",
            "location_id": nr_block["id"],
            "asset_class": "AT_WELD",
            "rail_side": "RH",
            "chainage_index": 118.5,
            "profile_label": "VIRTUAL-60KG-SIM",
            "notes": "Custom virtual test weld.",
        },
        headers=_csrf(client),
    )
    assert created.status_code == 201
    aid = created.json()["id"]
    assert len(created.json()["location_breadcrumb"]) == 4

    upd = client.patch(
        f"/api/v1/assets/{aid}",
        json={"lifecycle_status": "MONITORED", "verification_status": "ENGINEER_VERIFIED"},
        headers=_csrf(client),
    )
    assert upd.status_code == 200
    assert upd.json()["verification_status"] == "ENGINEER_VERIFIED"

    mnt = client.post(
        f"/api/v1/assets/{aid}/maintenance",
        json={"event_type": "PREVENTIVE_CHECK", "summary": "Routine virtual review logged."},
        headers=_csrf(client),
    )
    assert mnt.status_code == 201

    arch = client.post(f"/api/v1/assets/{aid}/archive", headers=_csrf(client))
    assert arch.status_code == 200
    assert arch.json()["lifecycle_status"] == "ARCHIVED"

    # Archived asset excluded by default, visible when include_archived=true
    default_list = client.get("/api/v1/assets?q=AST-NR-CUSTOM-99").json()
    assert default_list["total"] == 0
    with_arch = client.get("/api/v1/assets?q=AST-NR-CUSTOM-99&include_archived=true").json()
    assert with_arch["total"] == 1


def test_asset_rbac_abac_and_restricted_clearance_isolation(client: TestClient) -> None:
    # Unauthenticated -> 401
    assert client.get("/api/v1/assets").status_code == 401
    assert client.get("/api/v1/locations/hierarchy").status_code == 401

    # Admin seeds NR + CR with restricted clearance-2 assets (AST-*-003)
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    client.post("/api/v1/assets/seed-virtual", headers=_csrf(client))
    all_assets = client.get("/api/v1/assets").json()["items"]
    nr_restricted = next(a for a in all_assets if a["asset_code"] == "AST-NR-003")
    cr_normal = next(a for a in all_assets if a["asset_code"] == "AST-CR-001")
    client.post("/api/v1/auth/logout", headers=_csrf(client))

    # Viewer -> 403 everywhere
    client.post(
        "/api/v1/auth/register",
        json={"email": "viewer5@railguard-demo.org", "full_name": "Viewer 5", "password": USER_PW},
    )
    client.post(
        "/api/v1/auth/login", json={"email": "viewer5@railguard-demo.org", "password": USER_PW}
    )
    viewer_id = client.get("/api/v1/auth/me").json()["id"]
    assert client.get("/api/v1/assets").status_code == 403
    assert client.get("/api/v1/locations/hierarchy").status_code == 403
    client.post("/api/v1/auth/logout", headers=_csrf(client))

    # Promote to Analyst scoped ONLY to NR at clearance Level 1
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    client.patch(
        f"/api/v1/admin/users/{viewer_id}/access",
        json={
            "role": "analyst",
            "division_scopes": ["NR"],
            "clearance_level": 1,
            "is_active": True,
        },
        headers=_csrf(client),
    )
    client.post("/api/v1/auth/logout", headers=_csrf(client))

    client.post(
        "/api/v1/auth/login", json={"email": "viewer5@railguard-demo.org", "password": USER_PW}
    )
    scoped = client.get("/api/v1/assets").json()
    codes = {a["asset_code"] for a in scoped["items"]}
    # Sees only NR clearance-1 assets (AST-NR-001, AST-NR-002); NO CR, NO restricted clearance-2!
    assert codes == {"AST-NR-001", "AST-NR-002"}
    assert client.get(f"/api/v1/assets/{nr_restricted['id']}").status_code == 403
    assert client.get(f"/api/v1/assets/{cr_normal['id']}").status_code == 403
    # Analyst cannot create/archive assets
    assert client.post("/api/v1/assets/seed-virtual", headers=_csrf(client)).status_code == 403
    assert (
        client.post(
            f"/api/v1/assets/{nr_restricted['id']}/archive", headers=_csrf(client)
        ).status_code
        == 403
    )

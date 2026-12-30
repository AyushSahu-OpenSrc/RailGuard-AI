"""Phase 04 tests: Alembic migrations, constraints, synthetic generator, RBAC/ABAC & export."""

from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, inspect
from sqlalchemy.exc import IntegrityError

from app.core.config import Settings
from app.core.db import build_engine, build_session_factory, init_database
from app.main import create_app
from app.models.research import ModelVersion
from app.services.synthetic_generator import generate_synthetic_batch, sanitize_csv_cell

ADMIN_EMAIL = "admin@railguard-demo.org"
ADMIN_PW = "AdminGuard!2026#Root"
USER_PW = "RailGuard!2026#Safe"


def _csrf_headers(client: TestClient) -> dict[str, str]:
    return {"X-CSRF-Token": client.cookies.get("rg_csrf", "")}


@pytest.fixture()
def app_client(tmp_path: Path) -> tuple[object, TestClient]:
    db_path = tmp_path / "phase04_test.db"
    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_path.as_posix()}",
        secret_key="P" * 48,
        auth_rate_limit_per_minute=300,
        bootstrap_admin_email=ADMIN_EMAIL,
        bootstrap_admin_password=ADMIN_PW,
    )
    app = create_app(settings)
    return app, TestClient(app)


def test_alembic_upgrade_downgrade_cycle(tmp_path: Path) -> None:
    db_path = tmp_path / "migration_cycle.db"
    url = f"sqlite:///{db_path.as_posix()}"
    ini_path = Path(__file__).resolve().parent.parent / "alembic.ini"
    cfg = Config(str(ini_path))
    cfg.set_main_option("script_location", str(ini_path.parent / "alembic"))
    cfg.set_main_option("sqlalchemy.url", url)

    command.upgrade(cfg, "head")
    engine = create_engine(url)
    tables_head = set(inspect(engine).get_table_names())
    expected_tables = {
        "users",
        "refresh_sessions",
        "audit_events",
        "dataset_batches",
        "research_specimens",
        "inspection_runs",
        "defect_observations",
        "historical_inspection_records",
        "maintenance_records",
        "model_versions",
        "prediction_records",
        "human_review_records",
        "track_locations",
        "rail_weld_assets",
        "asset_maintenance_events",
        "import_jobs",
        "import_row_errors",
        "comparison_runs",
        "comparison_match_items",
    }
    assert expected_tables.issubset(tables_head)

    # Downgrade one revision to Phase 03 security baseline
    command.downgrade(cfg, "0001_phase03_security")
    tables_p3 = set(inspect(engine).get_table_names())
    assert {"users", "refresh_sessions", "audit_events"}.issubset(tables_p3)
    assert "dataset_batches" not in tables_p3
    assert "defect_observations" not in tables_p3

    # Full rollback to empty base, then re-upgrade cleanly to head
    command.downgrade(cfg, "base")
    tables_base = set(inspect(engine).get_table_names()) - {"alembic_version"}
    assert tables_base == set()

    command.upgrade(cfg, "head")
    assert expected_tables.issubset(set(inspect(engine).get_table_names()))
    engine.dispose()


def test_model_version_constraint_blocks_synthetic_field_claim(tmp_path: Path) -> None:
    db_path = tmp_path / "constraints.db"
    engine = build_engine(f"sqlite:///{db_path.as_posix()}")
    init_database(engine)
    sf = build_session_factory(engine)
    with sf() as db:
        db.add(
            ModelVersion(
                model_code="BAD-MODEL-001",
                algorithm_name="test",
                version_tag="0.1",
                data_source_type="synthetic",
                validated_for_field_use=True,
            )
        )
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
    engine.dispose()


def test_synthetic_generator_is_reproducible_and_tracks_qa_issues(tmp_path: Path) -> None:
    db_path = tmp_path / "repro.db"
    engine = build_engine(f"sqlite:///{db_path.as_posix()}")
    init_database(engine)
    sf = build_session_factory(engine)
    with sf() as db:
        b1 = generate_synthetic_batch(
            db,
            name="Repro A",
            random_seed=4242,
            division_scopes=["NR", "CR"],
            specimen_count=6,
            run_count=3,
            missing_value_count=3,
            duplicate_record_count=2,
            created_by_user_id=None,
        )
        b2 = generate_synthetic_batch(
            db,
            name="Repro B",
            random_seed=4242,
            division_scopes=["NR", "CR"],
            specimen_count=6,
            run_count=3,
            missing_value_count=3,
            duplicate_record_count=2,
            created_by_user_id=None,
        )
        db.commit()
        assert b1.data_source_type == "synthetic"
        assert b1.record_count == 6 * 3 + 2
        assert b1.quality_summary_json == b2.quality_summary_json
        assert b1.quality_summary_json["duplicate_candidate_count"] == 2
        assert b1.quality_summary_json["missing_size_count"] == 1
        assert b1.quality_summary_json["missing_amplitude_count"] == 1
        assert b1.quality_summary_json["unlinked_specimen_count"] == 1
        assert b1.quality_summary_json["historical_snapshots_count"] == 20
        assert b1.quality_summary_json["issues_present"] is True
    engine.dispose()


def test_csv_formula_injection_sanitizer() -> None:
    assert sanitize_csv_cell("=CMD|' /C calc'!A0") == "'=CMD|' /C calc'!A0"
    assert sanitize_csv_cell("+1+1") == "'+1+1"
    assert sanitize_csv_cell("-2") == "'-2"
    assert sanitize_csv_cell("@SUM(A1)") == "'@SUM(A1)"
    assert sanitize_csv_cell("OBS-123") == "OBS-123"
    assert sanitize_csv_cell(None) == ""


def test_dataset_apis_enforce_rbac_abac_and_exports(
    app_client: tuple[object, TestClient],
) -> None:
    _, client = app_client

    # Register lowest-privilege viewer -> denied from dataset APIs
    client.post(
        "/api/v1/auth/register",
        json={"email": "viewer4@railguard-demo.org", "full_name": "Viewer", "password": USER_PW},
    )
    client.post(
        "/api/v1/auth/login",
        json={"email": "viewer4@railguard-demo.org", "password": USER_PW},
    )
    viewer_id = client.get("/api/v1/auth/me").json()["id"]
    assert client.get("/api/v1/datasets").status_code == 403
    assert (
        client.post(
            "/api/v1/datasets/generate-synthetic",
            json={"name": "Nope", "division_scopes": ["NR"]},
            headers=_csrf_headers(client),
        ).status_code
        == 403
    )
    client.post("/api/v1/auth/logout", headers=_csrf_headers(client))

    # Admin generates one NR+CR batch and one CR-only batch
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    batch_nr_cr = client.post(
        "/api/v1/datasets/generate-synthetic",
        json={
            "name": "Mixed NR CR Fixture",
            "random_seed": 777,
            "division_scopes": ["NR", "CR"],
            "specimen_count": 6,
            "run_count": 3,
            "missing_value_count": 2,
            "duplicate_record_count": 1,
        },
        headers=_csrf_headers(client),
    )
    assert batch_nr_cr.status_code == 201, batch_nr_cr.text
    b_mixed_id = batch_nr_cr.json()["id"]

    batch_cr = client.post(
        "/api/v1/datasets/generate-synthetic",
        json={
            "name": "CR Only Fixture",
            "random_seed": 888,
            "division_scopes": ["CR"],
            "specimen_count": 4,
            "run_count": 2,
            "missing_value_count": 0,
            "duplicate_record_count": 0,
        },
        headers=_csrf_headers(client),
    )
    assert batch_cr.status_code == 201
    b_cr_id = batch_cr.json()["id"]

    # Check CSV & JSON export provenance watermarks
    csv_resp = client.get(f"/api/v1/datasets/{b_mixed_id}/export?format=csv")
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    assert "SYNTHETIC RESEARCH DATA ONLY" in csv_resp.text
    assert "size_index_dimensionless" in csv_resp.text

    json_resp = client.get(f"/api/v1/datasets/{b_mixed_id}/export?format=json")
    assert json_resp.status_code == 200
    jbody = json_resp.json()
    assert jbody["provenance"]["data_source_type"] == "synthetic"
    assert jbody["provenance"]["random_seed"] == 777

    # Check filtered observations and specimen history
    dups = client.get(f"/api/v1/datasets/{b_mixed_id}/observations?issue_filter=duplicate").json()
    assert len(dups) == 1
    assert dups[0]["is_duplicate_flag"] is True

    specimens = client.get(f"/api/v1/datasets/{b_mixed_id}/specimens").json()
    assert len(specimens) == 6
    hist = client.get(f"/api/v1/datasets/specimens/{specimens[0]['id']}/history")
    assert hist.status_code == 200
    assert len(hist.json()["maintenance_records"]) == 1

    # Promote user to analyst scoped ONLY to NR
    client.patch(
        f"/api/v1/admin/users/{viewer_id}/access",
        json={
            "role": "analyst",
            "division_scopes": ["NR"],
            "clearance_level": 2,
            "is_active": True,
        },
        headers=_csrf_headers(client),
    )
    client.post("/api/v1/auth/logout", headers=_csrf_headers(client))

    # Analyst sees ONLY mixed batch (and ONLY NR observations inside it!), denied on CR-only
    client.post(
        "/api/v1/auth/login",
        json={"email": "viewer4@railguard-demo.org", "password": USER_PW},
    )
    visible = client.get("/api/v1/datasets").json()
    assert [b["id"] for b in visible] == [b_mixed_id]
    obs_scoped = client.get(f"/api/v1/datasets/{b_mixed_id}/observations").json()
    assert all(o["division_scope"] == "NR" for o in obs_scoped)
    assert client.get(f"/api/v1/datasets/{b_cr_id}").status_code == 403
    assert (
        client.post(
            "/api/v1/datasets/generate-synthetic",
            json={"name": "Unauthorized Gen", "division_scopes": ["NR"]},
            headers=_csrf_headers(client),
        ).status_code
        == 403
    )

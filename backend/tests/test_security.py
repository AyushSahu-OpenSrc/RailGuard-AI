"""Defensive security tests covering AuthN, MFA, CSRF, RBAC, ABAC, and Audit integrity."""

from pathlib import Path

import pyotp
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import text

from app.core.config import Settings
from app.main import create_app
from app.services.audit import append_audit_event

STRONG_PW = "RailGuard!2026#Safe"
ADMIN_EMAIL = "admin@railguard-demo.org"
ADMIN_PW = "AdminGuard!2026#Root"


@pytest.fixture()
def app_and_client(tmp_path: Path) -> tuple[object, TestClient]:
    db_path = tmp_path / "security_test.db"
    settings = Settings(
        app_env="test",
        database_url=f"sqlite:///{db_path.as_posix()}",
        secret_key="S" * 48,
        auth_rate_limit_per_minute=200,
        max_failed_login_attempts=5,
        bootstrap_admin_email=ADMIN_EMAIL,
        bootstrap_admin_password=ADMIN_PW,
    )
    app = create_app(settings)
    return app, TestClient(app)


def _csrf_headers(client: TestClient) -> dict[str, str]:
    token = client.cookies.get("rg_csrf", "")
    return {"X-CSRF-Token": token}


def _register_and_login(
    client: TestClient,
    email: str,
    password: str = STRONG_PW,
    full_name: str = "Test User",
) -> None:
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "full_name": full_name, "password": password},
    )
    assert r.status_code == 201, r.text
    login = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200, login.text


def test_production_config_rejects_weak_secrets() -> None:
    with pytest.raises(ValidationError):
        Settings(app_env="production", secret_key="short")
    with pytest.raises(ValidationError):
        Settings(app_env="production", secret_key="CHANGE_ME_LOCAL_DEV_ONLY_MIN_32_CHARS")
    with pytest.raises(ValidationError):
        Settings(app_env="production", secret_key="A" * 48, app_debug=True)


def test_register_enforces_lowest_privilege_and_blocks_mass_assignment(
    app_and_client: tuple[object, TestClient],
) -> None:
    _, client = app_and_client

    # Attempt privilege escalation via extra field
    esc = client.post(
        "/api/v1/auth/register",
        json={
            "email": "attacker@railguard-demo.org",
            "full_name": "Escalator",
            "password": STRONG_PW,
            "role": "security_admin",
        },
    )
    assert esc.status_code == 422
    assert "request_id" in esc.json()

    # Weak password rejected
    weak = client.post(
        "/api/v1/auth/register",
        json={"email": "weak@railguard-demo.org", "full_name": "Weak", "password": "password"},
    )
    assert weak.status_code == 400

    # Valid registration assigns viewer, empty scopes, clearance 1
    ok = client.post(
        "/api/v1/auth/register",
        json={
            "email": "Viewer@RailGuard-Demo.org",
            "full_name": "Alice Viewer",
            "password": STRONG_PW,
        },
    )
    assert ok.status_code == 201
    body = ok.json()
    assert body["email"] == "viewer@railguard-demo.org"
    assert body["role"] == "viewer"
    assert body["division_scopes"] == []
    assert body["clearance_level"] == 1

    # Duplicate email returns 409
    dup = client.post(
        "/api/v1/auth/register",
        json={"email": "viewer@railguard-demo.org", "full_name": "Dup", "password": STRONG_PW},
    )
    assert dup.status_code == 409


def test_unauthenticated_and_csrf_protection(app_and_client: tuple[object, TestClient]) -> None:
    _, client = app_and_client
    assert client.get("/api/v1/auth/me").status_code == 401
    assert client.get("/api/v1/admin/users").status_code == 401
    assert client.get("/api/v1/admin/audit-events").status_code == 401

    _register_and_login(client, "csrf@railguard-demo.org")
    assert client.get("/api/v1/auth/me").status_code == 200

    # Mutating cookie-auth request WITHOUT X-CSRF-Token is denied
    no_csrf = client.post(
        "/api/v1/security/scope-check",
        json={"target_division": "NR", "required_permission": "analysis:read"},
    )
    assert no_csrf.status_code == 403

    # Wrong CSRF token is denied
    bad_csrf = client.post(
        "/api/v1/security/scope-check",
        json={"target_division": "NR", "required_permission": "analysis:read"},
        headers={"X-CSRF-Token": "wrong-token"},
    )
    assert bad_csrf.status_code == 403

    # Valid CSRF token succeeds
    good_csrf = client.post(
        "/api/v1/security/scope-check",
        json={"target_division": "NR", "required_permission": "analysis:read"},
        headers=_csrf_headers(client),
    )
    assert good_csrf.status_code == 200
    assert good_csrf.json()["allowed"] is False


def test_account_lockout_and_rate_limiting(tmp_path: Path) -> None:
    db_path = tmp_path / "lockout.db"
    app = create_app(
        Settings(
            app_env="test",
            database_url=f"sqlite:///{db_path.as_posix()}",
            secret_key="L" * 48,
            auth_rate_limit_per_minute=30,
            max_failed_login_attempts=5,
            lockout_minutes=15,
        )
    )
    client = TestClient(app)
    client.post(
        "/api/v1/auth/register",
        json={"email": "lock@railguard-demo.org", "full_name": "Lock User", "password": STRONG_PW},
    )
    for _ in range(5):
        r = client.post(
            "/api/v1/auth/login",
            json={"email": "lock@railguard-demo.org", "password": "WrongPassword!99"},
        )
        assert r.status_code == 401

    locked = client.post(
        "/api/v1/auth/login",
        json={"email": "lock@railguard-demo.org", "password": STRONG_PW},
    )
    assert locked.status_code == 423

    # Tight rate limit triggers 429
    rl_db = tmp_path / "rl.db"
    rl_app = create_app(
        Settings(
            app_env="test",
            database_url=f"sqlite:///{rl_db.as_posix()}",
            secret_key="R" * 48,
            auth_rate_limit_per_minute=5,
        )
    )
    rl_client = TestClient(rl_app)
    statuses = [
        rl_client.post(
            "/api/v1/auth/login",
            json={"email": "nobody@railguard-demo.org", "password": "WrongPassword!99"},
        ).status_code
        for _ in range(6)
    ]
    assert 429 in statuses


def test_mfa_totp_enrollment_challenge_recovery_and_disable(
    app_and_client: tuple[object, TestClient],
) -> None:
    _, client = app_and_client
    _register_and_login(client, "mfa@railguard-demo.org")

    # Setup MFA -> offline SVG QR code + secret
    setup = client.post("/api/v1/auth/mfa/setup", headers=_csrf_headers(client))
    assert setup.status_code == 200
    secret = setup.json()["secret"]
    assert setup.json()["qr_svg_data_uri"].startswith("data:image/svg+xml;base64,")

    # Reject wrong TOTP
    bad = client.post(
        "/api/v1/auth/mfa/confirm",
        json={"code": "000000"},
        headers=_csrf_headers(client),
    )
    assert bad.status_code == 400

    # Confirm valid TOTP
    totp = pyotp.TOTP(secret)
    confirm = client.post(
        "/api/v1/auth/mfa/confirm",
        json={"code": totp.now()},
        headers=_csrf_headers(client),
    )
    assert confirm.status_code == 200
    recovery_codes = confirm.json()["recovery_codes"]
    assert len(recovery_codes) == 8

    # Logout and login again -> MFA challenge issued, no access session yet
    client.post("/api/v1/auth/logout", headers=_csrf_headers(client))
    challenge_resp = client.post(
        "/api/v1/auth/login",
        json={"email": "mfa@railguard-demo.org", "password": STRONG_PW},
    )
    assert challenge_resp.status_code == 200
    assert challenge_resp.json()["mfa_required"] is True
    challenge_token = challenge_resp.json()["mfa_challenge_token"]
    assert client.get("/api/v1/auth/me").status_code == 401

    # Single-use recovery code works once, fails second time
    first_code = recovery_codes[0]
    mfa_ok = client.post(
        "/api/v1/auth/mfa/verify-login",
        json={"mfa_challenge_token": challenge_token, "code": first_code},
    )
    assert mfa_ok.status_code == 200
    assert mfa_ok.json()["user"]["recovery_codes_remaining"] == 7

    # Replay of same recovery code fails
    client.post("/api/v1/auth/logout", headers=_csrf_headers(client))
    ch2 = client.post(
        "/api/v1/auth/login",
        json={"email": "mfa@railguard-demo.org", "password": STRONG_PW},
    ).json()["mfa_challenge_token"]
    replay = client.post(
        "/api/v1/auth/mfa/verify-login",
        json={"mfa_challenge_token": ch2, "code": first_code},
    )
    assert replay.status_code == 401

    # Complete with live TOTP, then disable requires password + TOTP
    mfa_totp = client.post(
        "/api/v1/auth/mfa/verify-login",
        json={"mfa_challenge_token": ch2, "code": totp.now()},
    )
    assert mfa_totp.status_code == 200

    bad_disable = client.post(
        "/api/v1/auth/mfa/disable",
        json={"password": "WrongPassword!99", "code": totp.now()},
        headers=_csrf_headers(client),
    )
    assert bad_disable.status_code == 401

    ok_disable = client.post(
        "/api/v1/auth/mfa/disable",
        json={"password": STRONG_PW, "code": totp.now()},
        headers=_csrf_headers(client),
    )
    assert ok_disable.status_code == 200


def test_refresh_token_rotation_and_reuse_revocation(
    app_and_client: tuple[object, TestClient],
) -> None:
    _, client = app_and_client
    _register_and_login(client, "refresh@railguard-demo.org")

    old_refresh = client.cookies.get("rg_refresh")
    assert old_refresh

    rotated = client.post("/api/v1/auth/refresh", headers=_csrf_headers(client))
    assert rotated.status_code == 200
    new_refresh = client.cookies.get("rg_refresh")
    assert new_refresh and new_refresh != old_refresh

    # Simulate stolen/replayed old refresh token -> triggers family revocation
    client.cookies.set("rg_refresh", old_refresh, path="/api/v1/auth")
    reuse = client.post("/api/v1/auth/refresh", headers=_csrf_headers(client))
    assert reuse.status_code == 401

    # New token from the same family is now revoked as well
    client.cookies.set("rg_refresh", new_refresh, path="/api/v1/auth")
    revoked_new = client.post("/api/v1/auth/refresh", headers=_csrf_headers(client))
    assert revoked_new.status_code == 401


def test_rbac_abac_admin_guards_and_audit_chain_tamper_detection(
    app_and_client: tuple[object, TestClient],
) -> None:
    app, client = app_and_client

    # Register regular user -> verify denied from admin endpoints
    _register_and_login(client, "analyst@railguard-demo.org")
    user_id = client.get("/api/v1/auth/me").json()["id"]
    assert client.get("/api/v1/admin/users").status_code == 403
    assert client.get("/api/v1/admin/audit-events").status_code == 403
    assert client.get("/api/v1/admin/audit-events/verify").status_code == 403
    client.post("/api/v1/auth/logout", headers=_csrf_headers(client))

    # Sign in as bootstrapped security_admin
    admin_login = client.post(
        "/api/v1/auth/login",
        json={"email": ADMIN_EMAIL, "password": ADMIN_PW},
    )
    assert admin_login.status_code == 200
    admin_id = admin_login.json()["user"]["id"]

    # Admin cannot self-demote or deactivate last admin
    self_demote = client.patch(
        f"/api/v1/admin/users/{admin_id}/access",
        json={
            "role": "viewer",
            "division_scopes": ["NR"],
            "clearance_level": 1,
            "is_active": True,
        },
        headers=_csrf_headers(client),
    )
    assert self_demote.status_code == 409

    # Global '*' scope rejected for non-admin
    bad_scope = client.patch(
        f"/api/v1/admin/users/{user_id}/access",
        json={
            "role": "analyst",
            "division_scopes": ["*"],
            "clearance_level": 2,
            "is_active": True,
        },
        headers=_csrf_headers(client),
    )
    assert bad_scope.status_code == 400

    # Assign analyst role scoped ONLY to NR at clearance 2
    grant = client.patch(
        f"/api/v1/admin/users/{user_id}/access",
        json={
            "role": "analyst",
            "division_scopes": ["NR"],
            "clearance_level": 2,
            "is_active": True,
        },
        headers=_csrf_headers(client),
    )
    assert grant.status_code == 200

    # Verify audit secret scrubbing directly
    session_factory = app.state.session_factory  # type: ignore[attr-defined]
    with session_factory() as db:
        append_audit_event(
            db,
            action="test.scrub_check",
            resource_type="test",
            decision="INFO",
            details={"password": "do-not-store", "api_key": "secret-123", "ok": "visible"},
            commit=True,
        )

    # Verify intact hash chain
    verify_ok = client.get("/api/v1/admin/audit-events/verify")
    assert verify_ok.status_code == 200
    assert verify_ok.json()["valid"] is True

    # Confirm secret keys were redacted in stored audit log
    events = client.get("/api/v1/admin/audit-events?action=scrub_check").json()
    assert len(events) == 1
    assert "do-not-store" not in events[0]["detail_json"]
    assert "secret-123" not in events[0]["detail_json"]
    assert "[REDACTED]" in events[0]["detail_json"]

    # Switch to analyst and verify ABAC scope enforcement
    client.post("/api/v1/auth/logout", headers=_csrf_headers(client))
    client.post(
        "/api/v1/auth/login", json={"email": "analyst@railguard-demo.org", "password": STRONG_PW}
    )

    allow_nr = client.post(
        "/api/v1/security/scope-check",
        json={
            "target_division": "NR",
            "required_permission": "analysis:read",
            "required_clearance": 2,
        },
        headers=_csrf_headers(client),
    ).json()
    assert allow_nr["allowed"] is True

    deny_cr = client.post(
        "/api/v1/security/scope-check",
        json={
            "target_division": "CR",
            "required_permission": "analysis:read",
            "required_clearance": 1,
        },
        headers=_csrf_headers(client),
    ).json()
    assert deny_cr["allowed"] is False

    deny_clear = client.post(
        "/api/v1/security/scope-check",
        json={
            "target_division": "NR",
            "required_permission": "analysis:read",
            "required_clearance": 3,
        },
        headers=_csrf_headers(client),
    ).json()
    assert deny_clear["allowed"] is False

    deny_perm = client.post(
        "/api/v1/security/scope-check",
        json={
            "target_division": "NR",
            "required_permission": "review:write",
            "required_clearance": 1,
        },
        headers=_csrf_headers(client),
    ).json()
    assert deny_perm["allowed"] is False

    # Tamper directly with DB row and verify audit chain catches it immediately
    with session_factory() as db:
        db.execute(text("UPDATE audit_events SET action = 'tampered.action' WHERE id = 2"))
        db.commit()

    client.post("/api/v1/auth/logout", headers=_csrf_headers(client))
    client.post("/api/v1/auth/login", json={"email": ADMIN_EMAIL, "password": ADMIN_PW})
    verify_broken = client.get("/api/v1/admin/audit-events/verify").json()
    assert verify_broken["valid"] is False
    assert verify_broken["broken_at_event_id"] == 2

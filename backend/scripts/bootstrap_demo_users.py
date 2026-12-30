"""Idempotent local demo-user bootstrap script (passwords supplied via env or generated)."""

import os
import secrets

from sqlalchemy import select

from app.core.config import get_settings
from app.core.db import build_engine, build_session_factory, init_database
from app.core.rbac import Role
from app.core.security import hash_password
from app.models.security import User
from app.services.audit import append_audit_event


def _ensure_user(
    *,
    email: str,
    full_name: str,
    role: Role,
    scopes: list[str],
    clearance: int,
    env_password_var: str,
) -> tuple[str, bool, str | None]:
    settings = get_settings()
    engine = build_engine(settings.database_url)
    init_database(engine)
    session_factory = build_session_factory(engine)
    with session_factory() as db:
        existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
        if existing is not None:
            return email, False, None
        pw = os.environ.get(env_password_var) or f"Rg!{secrets.token_urlsafe(12)}9A"
        user = User(
            email=email,
            full_name=full_name,
            password_hash=hash_password(pw),
            role=role.value,
            division_scopes=scopes,
            clearance_level=clearance,
            is_active=True,
        )
        db.add(user)
        db.flush()
        append_audit_event(
            db,
            action="system.demo_user_bootstrapped",
            resource_type="user",
            resource_id=user.id,
            decision="INFO",
            actor_email=email,
            details={"role": role.value, "data_mode": "synthetic_demo"},
            commit=True,
        )
        return email, True, (None if env_password_var in os.environ else pw)


def main() -> None:
    specs = [
        (
            "admin@railguard.example.com",
            "Security Admin (Demo)",
            Role.SECURITY_ADMIN,
            ["*"],
            3,
            "RG_DEMO_ADMIN_PASSWORD",
        ),
        (
            "reviewer@railguard.example.com",
            "P-Way Reviewer (Demo)",
            Role.ENGINEER_REVIEWER,
            ["NR", "CR"],
            2,
            "RG_DEMO_REVIEWER_PASSWORD",
        ),
        (
            "analyst@railguard.example.com",
            "USFD Analyst (Demo)",
            Role.ANALYST,
            ["NR"],
            1,
            "RG_DEMO_ANALYST_PASSWORD",
        ),
    ]
    for email, name, role, scopes, clearance, env_var in specs:
        addr, created, generated = _ensure_user(
            email=email,
            full_name=name,
            role=role,
            scopes=scopes,
            clearance=clearance,
            env_password_var=env_var,
        )
        if created:
            if generated:
                print(f"CREATED {addr} ({role.value}) generated_password={generated}")
            else:
                print(f"CREATED {addr} ({role.value}) from ${env_var}")
        else:
            print(f"EXISTS  {addr}")


if __name__ == "__main__":
    main()

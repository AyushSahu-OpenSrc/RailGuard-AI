"""Append-only SHA-256 hash-chained audit logging with secret scrubbing."""

import hashlib
import json
from datetime import UTC, datetime
from typing import Any, Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.security import AuditEvent

GENESIS_HASH = "0" * 64
_REDACTED_KEY_MARKERS = (
    "password",
    "secret",
    "token",
    "authorization",
    "cookie",
    "csrf",
    "recovery",
    "api_key",
    "apikey",
)


def scrub_sensitive_fields(value: Any) -> Any:
    """Recursively redact sensitive keys before writing to audit storage."""
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for k, v in value.items():
            key_str = str(k)
            if any(marker in key_str.lower() for marker in _REDACTED_KEY_MARKERS):
                cleaned[key_str] = "[REDACTED]"
            else:
                cleaned[key_str] = scrub_sensitive_fields(v)
        return cleaned
    if isinstance(value, list):
        return [scrub_sensitive_fields(item) for item in value]
    if isinstance(value, str) and len(value) > 500:
        return value[:500] + "…"
    return value


def compute_event_hash(
    *,
    prev_hash: str,
    created_at: str,
    actor_user_id: str | None,
    actor_email: str | None,
    action: str,
    resource_type: str,
    resource_id: str | None,
    decision: str,
    detail_json: str,
    ip_address: str,
    request_id: str,
) -> str:
    """Compute canonical SHA-256 hash binding an audit entry to its predecessor."""
    canonical = json.dumps(
        {
            "prev_hash": prev_hash,
            "created_at": created_at,
            "actor_user_id": actor_user_id,
            "actor_email": actor_email,
            "action": action,
            "resource_type": resource_type,
            "resource_id": resource_id,
            "decision": decision,
            "detail_json": detail_json,
            "ip_address": ip_address,
            "request_id": request_id,
        },
        sort_keys=True,
        separators=(",", ":"),
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def append_audit_event(
    db: Session,
    *,
    action: str,
    resource_type: str,
    decision: Literal["ALLOW", "DENY", "INFO"],
    actor_user_id: str | None = None,
    actor_email: str | None = None,
    resource_id: str | None = None,
    details: dict[str, Any] | None = None,
    ip_address: str = "unknown",
    request_id: str = "n/a",
    commit: bool = False,
) -> AuditEvent:
    """Append a tamper-evident audit event chained to the previous event hash."""
    latest = db.execute(
        select(AuditEvent).order_by(AuditEvent.id.desc()).limit(1)
    ).scalar_one_or_none()
    prev_hash = latest.event_hash if latest is not None else GENESIS_HASH
    created_at = datetime.now(UTC).isoformat()
    safe_details = scrub_sensitive_fields(details or {})
    detail_json = json.dumps(safe_details, sort_keys=True, separators=(",", ":"))
    safe_email = actor_email[:254] if actor_email else None

    event_hash = compute_event_hash(
        prev_hash=prev_hash,
        created_at=created_at,
        actor_user_id=actor_user_id,
        actor_email=safe_email,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        decision=decision,
        detail_json=detail_json,
        ip_address=ip_address[:64],
        request_id=request_id[:64],
    )

    event = AuditEvent(
        actor_user_id=actor_user_id,
        actor_email=safe_email,
        action=action,
        resource_type=resource_type,
        resource_id=resource_id,
        decision=decision,
        detail_json=detail_json,
        ip_address=ip_address[:64],
        request_id=request_id[:64],
        prev_hash=prev_hash,
        event_hash=event_hash,
        created_at=created_at,
    )
    db.add(event)
    if commit:
        db.commit()
        db.refresh(event)
    else:
        db.flush()
    return event


def verify_audit_chain(db: Session) -> dict[str, Any]:
    """Recompute the full audit hash chain from genesis to detect tampering."""
    events = db.execute(select(AuditEvent).order_by(AuditEvent.id.asc())).scalars().all()
    expected_prev = GENESIS_HASH
    head_hash = GENESIS_HASH

    for evt in events:
        if evt.prev_hash != expected_prev:
            return {
                "valid": False,
                "total_events": len(events),
                "broken_at_event_id": evt.id,
                "reason": "prev_hash linkage mismatch",
                "head_hash": head_hash,
            }
        recomputed = compute_event_hash(
            prev_hash=evt.prev_hash,
            created_at=evt.created_at,
            actor_user_id=evt.actor_user_id,
            actor_email=evt.actor_email,
            action=evt.action,
            resource_type=evt.resource_type,
            resource_id=evt.resource_id,
            decision=evt.decision,
            detail_json=evt.detail_json,
            ip_address=evt.ip_address,
            request_id=evt.request_id,
        )
        if recomputed != evt.event_hash:
            return {
                "valid": False,
                "total_events": len(events),
                "broken_at_event_id": evt.id,
                "reason": "event_hash content mismatch",
                "head_hash": head_hash,
            }
        expected_prev = evt.event_hash
        head_hash = evt.event_hash

    return {
        "valid": True,
        "total_events": len(events),
        "broken_at_event_id": None,
        "reason": None,
        "head_hash": head_hash,
    }

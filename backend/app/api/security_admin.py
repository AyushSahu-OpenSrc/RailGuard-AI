"""RBAC/ABAC policy verification and Security Admin management endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, select

from app.api.auth import _to_user_profile
from app.api.deps import (
    CurrentUserDep,
    DbDep,
    get_client_ip,
    get_request_id,
    require_permission,
)
from app.core.rbac import (
    KNOWN_DIVISION_CODES,
    Permission,
    Role,
    evaluate_abac_access,
    normalize_division_scopes,
)
from app.models.security import AuditEvent, User
from app.schemas.security import (
    AdminUpdateAccessRequest,
    AuditEventResponse,
    AuditVerifyResponse,
    ScopeCheckRequest,
    ScopeCheckResponse,
    UserProfileResponse,
)
from app.services.audit import append_audit_event, verify_audit_chain

router = APIRouter(prefix="/api/v1", tags=["security"])

UsersReadAdminDep = Annotated[User, Depends(require_permission(Permission.ADMIN_USERS_READ))]
UsersWriteAdminDep = Annotated[User, Depends(require_permission(Permission.ADMIN_USERS_WRITE))]
AuditReadAdminDep = Annotated[User, Depends(require_permission(Permission.ADMIN_AUDIT_READ))]
AuditVerifyAdminDep = Annotated[User, Depends(require_permission(Permission.ADMIN_AUDIT_VERIFY))]


@router.get("/security/divisions", response_model=list[str])
def list_reference_divisions(_user: CurrentUserDep) -> list[str]:
    """Return configurable placeholder division codes for Phase 03 ABAC policy testing."""
    return sorted(KNOWN_DIVISION_CODES)


@router.post("/security/scope-check", response_model=ScopeCheckResponse)
def check_abac_scope(
    payload: ScopeCheckRequest,
    request: Request,
    user: CurrentUserDep,
    db: DbDep,
) -> ScopeCheckResponse:
    """Evaluate and audit RBAC + ABAC access decision for the signed-in user."""
    allowed, reason = evaluate_abac_access(
        role_value=user.role,
        user_scopes=list(user.division_scopes or []),
        user_clearance=user.clearance_level,
        target_division=payload.target_division,
        required_permission=payload.required_permission,
        required_clearance=payload.required_clearance,
        is_active=user.is_active,
    )
    append_audit_event(
        db,
        action="authz.scope_check",
        resource_type="division_scope",
        resource_id=payload.target_division.strip().upper(),
        decision="ALLOW" if allowed else "DENY",
        actor_user_id=user.id,
        actor_email=user.email,
        details={
            "required_permission": payload.required_permission.value,
            "required_clearance": payload.required_clearance,
            "reason": reason,
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return ScopeCheckResponse(
        allowed=allowed,
        reason=reason,
        evaluated_role=user.role,
        evaluated_division=payload.target_division.strip().upper(),
        required_permission=payload.required_permission.value,
        required_clearance=payload.required_clearance,
        user_clearance=user.clearance_level,
        user_scopes=list(user.division_scopes or []),
    )


@router.get("/admin/users", response_model=list[UserProfileResponse])
def admin_list_users(
    _admin: UsersReadAdminDep,
    db: DbDep,
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
) -> list[UserProfileResponse]:
    """Return paginated users without exposing password hashes or MFA secrets."""
    users = (
        db.execute(select(User).order_by(User.created_at.desc()).offset(offset).limit(limit))
        .scalars()
        .all()
    )
    return [_to_user_profile(u) for u in users]


@router.patch("/admin/users/{user_id}/access", response_model=UserProfileResponse)
def admin_update_user_access(
    user_id: str,
    payload: AdminUpdateAccessRequest,
    request: Request,
    admin: UsersWriteAdminDep,
    db: DbDep,
) -> UserProfileResponse:
    """Update user role, ABAC division scopes, clearance, and active status."""
    target = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if target.id == admin.id and (not payload.is_active or payload.role != Role.SECURITY_ADMIN):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You cannot deactivate or demote your own security admin account.",
        )

    if target.role == Role.SECURITY_ADMIN.value and (
        not payload.is_active or payload.role != Role.SECURITY_ADMIN
    ):
        other_admins = db.execute(
            select(func.count(User.id)).where(
                User.role == Role.SECURITY_ADMIN.value,
                User.is_active.is_(True),
                User.id != target.id,
            )
        ).scalar_one()
        if other_admins == 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Cannot remove the last active security administrator.",
            )

    cleaned_scopes = normalize_division_scopes(payload.division_scopes)
    if "*" in cleaned_scopes and payload.role != Role.SECURITY_ADMIN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Global '*' division scope is restricted to security_admin.",
        )

    before = {
        "role": target.role,
        "division_scopes": list(target.division_scopes or []),
        "clearance_level": target.clearance_level,
        "is_active": target.is_active,
    }
    target.role = payload.role.value
    target.division_scopes = cleaned_scopes
    target.clearance_level = payload.clearance_level
    target.is_active = payload.is_active

    append_audit_event(
        db,
        action="admin.user_access_updated",
        resource_type="user",
        resource_id=target.id,
        decision="ALLOW",
        actor_user_id=admin.id,
        actor_email=admin.email,
        details={
            "before": before,
            "after": {
                "role": target.role,
                "division_scopes": cleaned_scopes,
                "clearance_level": target.clearance_level,
                "is_active": target.is_active,
            },
        },
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return _to_user_profile(target)


@router.get("/admin/audit-events", response_model=list[AuditEventResponse])
def admin_list_audit_events(
    _admin: AuditReadAdminDep,
    db: DbDep,
    decision: str | None = Query(default=None, pattern="^(ALLOW|DENY|INFO)$"),
    action: str | None = Query(default=None, max_length=80),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> list[AuditEventResponse]:
    """List append-only audit events with optional filtering."""
    stmt = select(AuditEvent)
    if decision:
        stmt = stmt.where(AuditEvent.decision == decision)
    if action:
        stmt = stmt.where(AuditEvent.action.contains(action.strip()))
    rows = (
        db.execute(stmt.order_by(AuditEvent.id.desc()).offset(offset).limit(limit)).scalars().all()
    )
    return [
        AuditEventResponse(
            id=r.id,
            event_uid=r.event_uid,
            actor_user_id=r.actor_user_id,
            actor_email=r.actor_email,
            action=r.action,
            resource_type=r.resource_type,
            resource_id=r.resource_id,
            decision=r.decision,
            detail_json=r.detail_json,
            ip_address=r.ip_address,
            request_id=r.request_id,
            prev_hash=r.prev_hash,
            event_hash=r.event_hash,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.get("/admin/audit-events/verify", response_model=AuditVerifyResponse)
def admin_verify_audit_chain(
    request: Request,
    admin: AuditVerifyAdminDep,
    db: DbDep,
) -> AuditVerifyResponse:
    """Recompute the entire SHA-256 hash chain to verify audit tamper-evidence."""
    result = verify_audit_chain(db)
    append_audit_event(
        db,
        action="admin.audit_chain_verified",
        resource_type="audit_chain",
        decision="ALLOW" if result["valid"] else "DENY",
        actor_user_id=admin.id,
        actor_email=admin.email,
        details={"valid": result["valid"], "total_events": result["total_events"]},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return AuditVerifyResponse(**result)

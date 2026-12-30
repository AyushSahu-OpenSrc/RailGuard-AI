"""Authentication, MFA (TOTP + recovery codes), and rotating session endpoints."""

import uuid
from datetime import timedelta
from typing import cast

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy import select, update

from app.api.deps import (
    CurrentUserDep,
    DbDep,
    SettingsDep,
    enforce_csrf_if_cookie,
    enforce_rate_limit,
    get_client_ip,
    get_request_id,
)
from app.core.config import Settings
from app.core.rbac import Role, permissions_for_role
from app.core.security import (
    TokenType,
    build_totp_uri,
    consume_recovery_code,
    create_signed_token,
    decode_signed_token,
    decrypt_secret,
    encrypt_secret,
    generate_csrf_token,
    generate_recovery_codes,
    generate_refresh_token,
    generate_totp_secret,
    hash_opaque_token,
    hash_password,
    render_qr_svg_data_uri,
    utc_now,
    validate_password_strength,
    verify_password,
    verify_totp_code,
)
from app.models.security import RefreshSession, User
from app.schemas.security import (
    ActionMessageResponse,
    AuthSessionResponse,
    LoginRequest,
    MfaConfirmRequest,
    MfaConfirmResponse,
    MfaDisableRequest,
    MfaLoginVerifyRequest,
    MfaSetupResponse,
    RegisterRequest,
    SessionItemResponse,
    UserProfileResponse,
)
from app.services.audit import append_audit_event

router = APIRouter(prefix="/api/v1/auth", tags=["auth"])


def _to_user_profile(user: User) -> UserProfileResponse:
    return UserProfileResponse(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=Role(user.role),
        permissions=sorted(p.value for p in permissions_for_role(user.role)),
        division_scopes=list(user.division_scopes or []),
        clearance_level=user.clearance_level,
        is_active=user.is_active,
        mfa_enabled=user.mfa_enabled,
        recovery_codes_remaining=len(user.mfa_recovery_codes_hashes or []),
        created_at=user.created_at,
    )


def _issue_session_cookies(
    *,
    response: Response,
    request: Request,
    settings: Settings,
    db: DbDep,
    user: User,
    family_id: str | None = None,
    previous_session: RefreshSession | None = None,
) -> str:
    """Create access JWT + rotating opaque refresh session + CSRF cookie."""
    now = utc_now()
    fam = family_id or str(uuid.uuid4())
    refresh_raw = generate_refresh_token()
    session_row = RefreshSession(
        family_id=fam,
        user_id=user.id,
        token_hash=hash_opaque_token(refresh_raw),
        user_agent=(request.headers.get("user-agent") or "unknown")[:256],
        ip_address=get_client_ip(request)[:64],
        expires_at=now + timedelta(days=settings.refresh_token_days),
    )
    db.add(session_row)
    db.flush()

    if previous_session is not None:
        previous_session.revoked_at = now
        previous_session.replaced_by_id = session_row.id

    access_token = create_signed_token(
        subject=user.id,
        token_type=TokenType.ACCESS,
        secret_key=settings.secret_key,
        expires_minutes=settings.access_token_minutes,
        extra_claims={"role": user.role, "fam": fam},
    )
    csrf_token = generate_csrf_token()
    secure_flag = settings.effective_cookie_secure

    response.set_cookie(
        key=settings.access_cookie_name,
        value=access_token,
        max_age=settings.access_token_minutes * 60,
        httponly=True,
        secure=secure_flag,
        samesite=settings.cookie_samesite,
        path="/",
    )
    response.set_cookie(
        key=settings.refresh_cookie_name,
        value=refresh_raw,
        max_age=settings.refresh_token_days * 86400,
        httponly=True,
        secure=secure_flag,
        samesite=settings.cookie_samesite,
        path="/api/v1/auth",
    )
    response.set_cookie(
        key=settings.csrf_cookie_name,
        value=csrf_token,
        max_age=settings.refresh_token_days * 86400,
        httponly=False,
        secure=secure_flag,
        samesite=settings.cookie_samesite,
        path="/",
    )
    return csrf_token


def _clear_auth_cookies(response: Response, settings: Settings) -> None:
    response.delete_cookie(settings.access_cookie_name, path="/")
    response.delete_cookie(settings.refresh_cookie_name, path="/api/v1/auth")
    response.delete_cookie(settings.csrf_cookie_name, path="/")


def _as_utc(dt: object) -> object:
    """Normalize naive SQLite datetimes to UTC for safe comparison."""
    from datetime import UTC, datetime

    if isinstance(dt, datetime) and dt.tzinfo is None:
        return dt.replace(tzinfo=UTC)
    return dt


@router.post("/register", response_model=UserProfileResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: RegisterRequest,
    request: Request,
    settings: SettingsDep,
    db: DbDep,
) -> UserProfileResponse:
    """Self-register a new lowest-privilege viewer account (no role escalation allowed)."""
    enforce_rate_limit(request, "auth_register")
    normalized_email = str(payload.email).strip().lower()
    pw_errors = validate_password_strength(payload.password)
    if pw_errors:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=" ".join(pw_errors),
        )

    existing = db.execute(select(User).where(User.email == normalized_email)).scalar_one_or_none()
    if existing is not None:
        append_audit_event(
            db,
            action="auth.register_duplicate",
            resource_type="user",
            decision="DENY",
            actor_email=normalized_email,
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=normalized_email,
        full_name=payload.full_name.strip(),
        password_hash=hash_password(payload.password),
        role=Role.VIEWER.value,
        division_scopes=[],
        clearance_level=1,
        is_active=True,
    )
    db.add(user)
    db.flush()
    append_audit_event(
        db,
        action="auth.register",
        resource_type="user",
        resource_id=user.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={"assigned_role": user.role, "division_scopes": []},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return _to_user_profile(user)


@router.post("/login", response_model=AuthSessionResponse)
def login(
    payload: LoginRequest,
    request: Request,
    response: Response,
    settings: SettingsDep,
    db: DbDep,
) -> AuthSessionResponse:
    """Authenticate with Argon2id, lockout protection, and optional MFA challenge."""
    enforce_rate_limit(request, "auth_login")
    normalized_email = str(payload.email).strip().lower()
    user = db.execute(select(User).where(User.email == normalized_email)).scalar_one_or_none()
    now = utc_now()

    if user is None:
        # Constant-ish dummy hash work reduces timing-based email enumeration
        hash_password("dummy-timing-shield-not-stored")
        append_audit_event(
            db,
            action="auth.login_failed",
            resource_type="user",
            decision="DENY",
            actor_email=normalized_email,
            details={"reason": "invalid_credentials"},
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    locked_until = _as_utc(user.locked_until)
    if locked_until is not None and locked_until > now:  # type: ignore[operator]
        append_audit_event(
            db,
            action="auth.login_blocked_locked",
            resource_type="user",
            resource_id=user.id,
            decision="DENY",
            actor_user_id=user.id,
            actor_email=user.email,
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_423_LOCKED,
            detail="Account temporarily locked due to repeated failed attempts.",
        )

    if not user.is_active:
        append_audit_event(
            db,
            action="auth.login_blocked_inactive",
            resource_type="user",
            resource_id=user.id,
            decision="DENY",
            actor_user_id=user.id,
            actor_email=user.email,
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact a security administrator.",
        )

    if not verify_password(payload.password, user.password_hash):
        user.failed_login_attempts += 1
        if user.failed_login_attempts >= settings.max_failed_login_attempts:
            user.locked_until = now + timedelta(minutes=settings.lockout_minutes)
        append_audit_event(
            db,
            action="auth.login_failed",
            resource_type="user",
            resource_id=user.id,
            decision="DENY",
            actor_user_id=user.id,
            actor_email=user.email,
            details={"failed_attempts": user.failed_login_attempts},
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    user.failed_login_attempts = 0
    user.locked_until = None

    if user.mfa_enabled:
        challenge = create_signed_token(
            subject=user.id,
            token_type=TokenType.MFA_CHALLENGE,
            secret_key=settings.secret_key,
            expires_minutes=settings.mfa_challenge_minutes,
        )
        append_audit_event(
            db,
            action="auth.mfa_challenge_issued",
            resource_type="user",
            resource_id=user.id,
            decision="INFO",
            actor_user_id=user.id,
            actor_email=user.email,
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        return AuthSessionResponse(
            mfa_required=True,
            mfa_challenge_token=challenge,
            message="Multi-factor verification code required.",
        )

    csrf_token = _issue_session_cookies(
        response=response,
        request=request,
        settings=settings,
        db=db,
        user=user,
    )
    append_audit_event(
        db,
        action="auth.login_success",
        resource_type="user",
        resource_id=user.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={"mfa": False},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return AuthSessionResponse(
        mfa_required=False,
        csrf_token=csrf_token,
        user=_to_user_profile(user),
        message="Signed in successfully.",
    )


def _verify_mfa_or_recovery(user: User, code: str, settings: Settings) -> tuple[bool, str]:
    """Validate TOTP code or single-use recovery code."""
    if user.mfa_secret_encrypted:
        secret = decrypt_secret(user.mfa_secret_encrypted, settings.secret_key)
        if secret and verify_totp_code(secret, code):
            return True, "totp"
    hashes = list(user.mfa_recovery_codes_hashes or [])
    ok, remaining = consume_recovery_code(code, hashes)
    if ok:
        user.mfa_recovery_codes_hashes = remaining
        return True, "recovery_code"
    return False, "invalid"


@router.post("/mfa/verify-login", response_model=AuthSessionResponse)
def verify_mfa_login(
    payload: MfaLoginVerifyRequest,
    request: Request,
    response: Response,
    settings: SettingsDep,
    db: DbDep,
) -> AuthSessionResponse:
    """Complete MFA-protected sign-in using a TOTP code or single-use recovery code."""
    enforce_rate_limit(request, "auth_mfa")
    claims = decode_signed_token(
        token=payload.mfa_challenge_token,
        expected_type=TokenType.MFA_CHALLENGE,
        secret_key=settings.secret_key,
    )
    if not claims:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired MFA challenge token.",
        )
    user = db.execute(select(User).where(User.id == str(claims["sub"]))).scalar_one_or_none()
    if user is None or not user.is_active or not user.mfa_enabled:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="MFA verification cannot be completed for this account.",
        )

    ok, method = _verify_mfa_or_recovery(user, payload.code, settings)
    if not ok:
        append_audit_event(
            db,
            action="auth.mfa_login_failed",
            resource_type="user",
            resource_id=user.id,
            decision="DENY",
            actor_user_id=user.id,
            actor_email=user.email,
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid verification or recovery code.",
        )

    csrf_token = _issue_session_cookies(
        response=response,
        request=request,
        settings=settings,
        db=db,
        user=user,
    )
    append_audit_event(
        db,
        action="auth.login_success",
        resource_type="user",
        resource_id=user.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        details={"mfa": True, "method": method},
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return AuthSessionResponse(
        mfa_required=False,
        csrf_token=csrf_token,
        user=_to_user_profile(user),
        message="Signed in with multi-factor verification.",
    )


@router.post("/refresh", response_model=AuthSessionResponse)
def refresh_session(
    request: Request,
    response: Response,
    settings: SettingsDep,
    db: DbDep,
) -> AuthSessionResponse:
    """Rotate refresh token cookie with automatic reuse/replay family revocation."""
    enforce_rate_limit(request, "auth_refresh")
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    if not raw_refresh:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token missing.",
        )
    enforce_csrf_if_cookie(request, settings)

    token_hash = hash_opaque_token(raw_refresh)
    session_row = db.execute(
        select(RefreshSession).where(RefreshSession.token_hash == token_hash)
    ).scalar_one_or_none()
    if session_row is None:
        _clear_auth_cookies(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token.",
        )

    now = utc_now()
    if session_row.revoked_at is not None:
        # Refresh token reuse detected! Revoke entire session family immediately.
        db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.family_id == session_row.family_id,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        append_audit_event(
            db,
            action="auth.refresh_reuse_detected",
            resource_type="session_family",
            resource_id=session_row.family_id,
            decision="DENY",
            actor_user_id=session_row.user_id,
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        _clear_auth_cookies(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session revoked due to suspicious token reuse. Please sign in again.",
        )

    expires_at = _as_utc(session_row.expires_at)
    if expires_at is None or expires_at <= now:  # type: ignore[operator]
        session_row.revoked_at = now
        db.commit()
        _clear_auth_cookies(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh session expired.",
        )

    user = db.execute(select(User).where(User.id == session_row.user_id)).scalar_one_or_none()
    if user is None or not user.is_active:
        session_row.revoked_at = now
        db.commit()
        _clear_auth_cookies(response, settings)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is inactive.",
        )

    csrf_token = _issue_session_cookies(
        response=response,
        request=request,
        settings=settings,
        db=db,
        user=user,
        family_id=session_row.family_id,
        previous_session=session_row,
    )
    append_audit_event(
        db,
        action="auth.session_refreshed",
        resource_type="session_family",
        resource_id=session_row.family_id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return AuthSessionResponse(
        csrf_token=csrf_token,
        user=_to_user_profile(user),
        message="Session refreshed.",
    )


@router.post("/logout", response_model=ActionMessageResponse)
def logout(
    request: Request,
    response: Response,
    settings: SettingsDep,
    db: DbDep,
) -> ActionMessageResponse:
    """Revoke current refresh session (if present) and clear auth cookies."""
    raw_refresh = request.cookies.get(settings.refresh_cookie_name)
    actor_id: str | None = None
    if raw_refresh:
        enforce_csrf_if_cookie(request, settings)
        token_hash = hash_opaque_token(raw_refresh)
        session_row = db.execute(
            select(RefreshSession).where(RefreshSession.token_hash == token_hash)
        ).scalar_one_or_none()
        if session_row is not None and session_row.revoked_at is None:
            session_row.revoked_at = utc_now()
            actor_id = session_row.user_id
    append_audit_event(
        db,
        action="auth.logout",
        resource_type="session",
        decision="INFO",
        actor_user_id=actor_id,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    _clear_auth_cookies(response, settings)
    return ActionMessageResponse(status="ok", message="Signed out cleanly.")


@router.post("/logout-all", response_model=ActionMessageResponse)
def logout_all_sessions(
    request: Request,
    response: Response,
    settings: SettingsDep,
    user: CurrentUserDep,
    db: DbDep,
) -> ActionMessageResponse:
    """Revoke every active refresh session belonging to the current user."""
    now = utc_now()
    db.execute(
        update(RefreshSession)
        .where(RefreshSession.user_id == user.id, RefreshSession.revoked_at.is_(None))
        .values(revoked_at=now)
    )
    append_audit_event(
        db,
        action="auth.logout_all",
        resource_type="user",
        resource_id=user.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    _clear_auth_cookies(response, settings)
    return ActionMessageResponse(status="ok", message="All active sessions revoked.")


@router.get("/me", response_model=UserProfileResponse)
def get_me(user: CurrentUserDep) -> UserProfileResponse:
    """Return authenticated user profile, role permissions, and ABAC scopes."""
    return _to_user_profile(user)


@router.get("/sessions", response_model=list[SessionItemResponse])
def list_sessions(
    request: Request,
    user: CurrentUserDep,
    db: DbDep,
) -> list[SessionItemResponse]:
    """List active non-revoked sessions for the authenticated user."""
    current_family = str(getattr(request.state, "current_session_family", ""))
    rows = (
        db.execute(
            select(RefreshSession)
            .where(
                RefreshSession.user_id == user.id,
                RefreshSession.revoked_at.is_(None),
            )
            .order_by(RefreshSession.created_at.desc())
        )
        .scalars()
        .all()
    )
    return [
        SessionItemResponse(
            id=row.id,
            family_id=row.family_id,
            user_agent=row.user_agent,
            ip_address=row.ip_address,
            created_at=row.created_at,
            expires_at=row.expires_at,
            is_current=bool(current_family and row.family_id == current_family),
        )
        for row in rows
    ]


@router.delete("/sessions/{session_id}", response_model=ActionMessageResponse)
def revoke_session(
    session_id: str,
    request: Request,
    user: CurrentUserDep,
    db: DbDep,
) -> ActionMessageResponse:
    """Revoke a specific session belonging strictly to the current user."""
    row = db.execute(
        select(RefreshSession).where(
            RefreshSession.id == session_id,
            RefreshSession.user_id == user.id,
        )
    ).scalar_one_or_none()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Session not found.")
    if row.revoked_at is None:
        row.revoked_at = utc_now()
    append_audit_event(
        db,
        action="auth.session_revoked",
        resource_type="session",
        resource_id=row.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return ActionMessageResponse(status="ok", message="Session revoked.")


@router.post("/mfa/setup", response_model=MfaSetupResponse)
def setup_mfa(
    request: Request,
    settings: SettingsDep,
    user: CurrentUserDep,
    db: DbDep,
) -> MfaSetupResponse:
    """Generate a pending encrypted TOTP secret and offline SVG QR code."""
    if user.mfa_enabled:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="MFA is already enabled. Disable it first to reconfigure.",
        )
    secret = generate_totp_secret()
    user.mfa_pending_secret_encrypted = encrypt_secret(secret, settings.secret_key)
    uri = build_totp_uri(secret, user.email)
    qr_uri = render_qr_svg_data_uri(uri)
    append_audit_event(
        db,
        action="auth.mfa_setup_initiated",
        resource_type="user",
        resource_id=user.id,
        decision="INFO",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return MfaSetupResponse(secret=secret, provisioning_uri=uri, qr_svg_data_uri=qr_uri)


@router.post("/mfa/confirm", response_model=MfaConfirmResponse)
def confirm_mfa(
    payload: MfaConfirmRequest,
    request: Request,
    settings: SettingsDep,
    user: CurrentUserDep,
    db: DbDep,
) -> MfaConfirmResponse:
    """Verify pending TOTP code, activate MFA, and issue single-use recovery codes."""
    if not user.mfa_pending_secret_encrypted:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No pending MFA setup found. Start MFA setup first.",
        )
    pending_secret = decrypt_secret(user.mfa_pending_secret_encrypted, settings.secret_key)
    if not pending_secret or not verify_totp_code(pending_secret, payload.code):
        append_audit_event(
            db,
            action="auth.mfa_confirm_failed",
            resource_type="user",
            resource_id=user.id,
            decision="DENY",
            actor_user_id=user.id,
            actor_email=user.email,
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid 6-digit authenticator code.",
        )

    plain_codes, hashed_codes = generate_recovery_codes(8)
    user.mfa_secret_encrypted = user.mfa_pending_secret_encrypted
    user.mfa_pending_secret_encrypted = None
    user.mfa_recovery_codes_hashes = hashed_codes
    user.mfa_enabled = True

    append_audit_event(
        db,
        action="auth.mfa_enabled",
        resource_type="user",
        resource_id=user.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return MfaConfirmResponse(
        mfa_enabled=True,
        recovery_codes=plain_codes,
        message="MFA enabled. Store these single-use recovery codes securely.",
    )


@router.post("/mfa/disable", response_model=ActionMessageResponse)
def disable_mfa(
    payload: MfaDisableRequest,
    request: Request,
    settings: SettingsDep,
    user: CurrentUserDep,
    db: DbDep,
) -> ActionMessageResponse:
    """Disable MFA only after confirming current password AND valid TOTP/recovery code."""
    if not user.mfa_enabled:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="MFA is not currently enabled.",
        )
    if not verify_password(payload.password, user.password_hash):
        append_audit_event(
            db,
            action="auth.mfa_disable_denied",
            resource_type="user",
            resource_id=user.id,
            decision="DENY",
            actor_user_id=user.id,
            actor_email=user.email,
            details={"reason": "invalid_password"},
            ip_address=get_client_ip(request),
            request_id=get_request_id(request),
            commit=True,
        )
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Current password is incorrect.",
        )
    ok, _method = _verify_mfa_or_recovery(user, payload.code, settings)
    if not ok:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid verification or recovery code.",
        )

    user.mfa_enabled = False
    user.mfa_secret_encrypted = None
    user.mfa_pending_secret_encrypted = None
    user.mfa_recovery_codes_hashes = cast(list[str], [])
    append_audit_event(
        db,
        action="auth.mfa_disabled",
        resource_type="user",
        resource_id=user.id,
        decision="ALLOW",
        actor_user_id=user.id,
        actor_email=user.email,
        ip_address=get_client_ip(request),
        request_id=get_request_id(request),
        commit=True,
    )
    return ActionMessageResponse(status="ok", message="MFA has been disabled.")

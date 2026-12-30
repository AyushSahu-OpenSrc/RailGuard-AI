"""FastAPI dependencies for Zero Trust AuthN, CSRF, RBAC, and rate limiting."""

from collections.abc import Callable
from typing import Annotated

from fastapi import Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.db import get_db
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.rbac import Permission, has_permission
from app.core.security import TokenType, constant_time_equals, decode_signed_token
from app.models.security import User
from app.services.audit import append_audit_event

SettingsDep = Annotated[Settings, Depends(get_settings)]
DbDep = Annotated[Session, Depends(get_db)]

_MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})


def get_request_id(request: Request) -> str:
    """Return correlation request ID assigned by middleware."""
    return str(getattr(request.state, "request_id", "n/a"))


def get_client_ip(request: Request) -> str:
    """Return best-effort client IP without blindly trusting spoofed headers."""
    return request.client.host if request.client else "unknown"


def get_rate_limiter(request: Request) -> SlidingWindowRateLimiter:
    """Fetch per-app rate limiter from application state."""
    limiter: SlidingWindowRateLimiter = request.app.state.rate_limiter
    return limiter


def enforce_rate_limit(request: Request, bucket_name: str) -> None:
    """Enforce sliding-window rate limit per IP and bucket."""
    limiter = get_rate_limiter(request)
    ip = get_client_ip(request)
    allowed, retry_after = limiter.allow(f"{bucket_name}:{ip}")
    if not allowed:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please wait before trying again.",
            headers={"Retry-After": str(retry_after)},
        )


def _extract_access_token(request: Request, settings: Settings) -> tuple[str | None, bool]:
    """Return (token, used_cookie_auth)."""
    auth_header = request.headers.get("authorization", "")
    if auth_header.lower().startswith("bearer "):
        return auth_header[7:].strip(), False
    cookie_token = request.cookies.get(settings.access_cookie_name)
    if cookie_token:
        return cookie_token, True
    return None, False


def enforce_csrf_if_cookie(request: Request, settings: Settings) -> None:
    """Require double-submit CSRF token on cookie-authenticated mutations."""
    if request.method not in _MUTATING_METHODS:
        return
    cookie_csrf = request.cookies.get(settings.csrf_cookie_name)
    header_csrf = request.headers.get("x-csrf-token")
    if not cookie_csrf or not header_csrf or not constant_time_equals(cookie_csrf, header_csrf):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="CSRF validation failed.",
        )


def get_current_user(
    request: Request,
    settings: SettingsDep,
    db: DbDep,
) -> User:
    """Authenticate current user via signed short-lived access token."""
    token, used_cookie = _extract_access_token(request, settings)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )
    if used_cookie:
        enforce_csrf_if_cookie(request, settings)

    claims = decode_signed_token(
        token=token,
        expected_type=TokenType.ACCESS,
        secret_key=settings.secret_key,
    )
    if not claims:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
        )
    user_id = str(claims["sub"])
    user = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if user is None or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Account is inactive or unavailable.",
        )
    request.state.current_session_family = str(claims.get("fam", ""))
    return user


CurrentUserDep = Annotated[User, Depends(get_current_user)]


def require_permission(permission: Permission) -> Callable[..., User]:
    """Dependency factory enforcing deny-by-default RBAC permission checks."""

    def _checker(
        request: Request,
        user: CurrentUserDep,
        db: DbDep,
    ) -> User:
        if not has_permission(user.role, permission):
            append_audit_event(
                db,
                action="authz.permission_denied",
                resource_type="endpoint",
                resource_id=request.url.path,
                decision="DENY",
                actor_user_id=user.id,
                actor_email=user.email,
                details={"required_permission": permission.value, "role": user.role},
                ip_address=get_client_ip(request),
                request_id=get_request_id(request),
                commit=True,
            )
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )
        return user

    return _checker

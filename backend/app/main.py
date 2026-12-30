"""FastAPI application factory with Zero Trust security middleware and safe errors."""

import logging
import uuid
from collections.abc import Awaitable, Callable, Generator

from fastapi import FastAPI, HTTPException, Request, Response, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.agents import router as agents_router
from app.api.assets import router as assets_router
from app.api.auth import router as auth_router
from app.api.comparisons import router as comparisons_router
from app.api.dashboard import router as dashboard_router
from app.api.datasets import router as datasets_router
from app.api.digital_twin import router as digital_twin_router
from app.api.health import router as health_router
from app.api.imports import router as imports_router
from app.api.predictions import router as predictions_router
from app.api.reports import router as reports_router
from app.api.security_admin import router as security_admin_router
from app.api.trends import router as trends_router
from app.core.config import Settings, get_settings
from app.core.db import build_engine, build_session_factory, get_db, init_database
from app.core.rate_limit import SlidingWindowRateLimiter
from app.core.rbac import Role
from app.core.security import hash_password, validate_password_strength
from app.models.security import User
from app.services.audit import append_audit_event

logger = logging.getLogger("railguard.api")


def _bootstrap_admin_from_env(session_factory: Callable[[], Session], settings: Settings) -> None:
    """Optionally create initial security_admin strictly from environment variables."""
    if not settings.bootstrap_admin_email or not settings.bootstrap_admin_password:
        return
    email = settings.bootstrap_admin_email.strip().lower()
    pw_errors = validate_password_strength(settings.bootstrap_admin_password)
    if pw_errors:
        logger.warning("Skipping bootstrap admin creation: password policy not satisfied.")
        return

    with session_factory() as db:
        existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
        if existing is not None:
            return
        admin = User(
            email=email,
            full_name=settings.bootstrap_admin_name.strip(),
            password_hash=hash_password(settings.bootstrap_admin_password),
            role=Role.SECURITY_ADMIN.value,
            division_scopes=["*"],
            clearance_level=3,
            is_active=True,
        )
        db.add(admin)
        db.flush()
        append_audit_event(
            db,
            action="system.bootstrap_admin_created",
            resource_type="user",
            resource_id=admin.id,
            decision="INFO",
            actor_email=email,
            details={"source": "env_bootstrap"},
            commit=True,
        )


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the RailGuard AI FastAPI application."""
    cfg = settings or get_settings()
    engine = build_engine(cfg.database_url)
    session_factory = build_session_factory(engine)
    init_database(engine)
    _bootstrap_admin_from_env(session_factory, cfg)

    app = FastAPI(
        title=f"{cfg.app_name} API",
        version=cfg.app_version,
        debug=False,
        description=(
            "PS 07 – Defect Growth Propagation Analysis in Rails and Welds. "
            "Advisory research platform only; zero autonomous railway control."
        ),
        openapi_url="/openapi.json" if cfg.app_env != "production" else None,
        docs_url="/docs" if cfg.app_env != "production" else None,
        redoc_url=None,
    )
    app.state.engine = engine
    app.state.session_factory = session_factory
    app.state.rate_limiter = SlidingWindowRateLimiter(
        max_requests=cfg.auth_rate_limit_per_minute,
        window_seconds=60,
    )

    def _override_get_db() -> Generator[Session, None, None]:
        db = session_factory()
        try:
            yield db
            db.commit()
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    if settings is not None:
        app.dependency_overrides[get_settings] = lambda: cfg

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Request-ID"],
        expose_headers=["X-Request-ID"],
    )

    @app.middleware("http")
    async def security_and_request_id_middleware(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        incoming_id = request.headers.get("x-request-id", "")
        request_id = incoming_id[:64] if incoming_id.isalnum() else uuid.uuid4().hex
        request.state.request_id = request_id
        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Cache-Control"] = "no-store"
        response.headers["Content-Security-Policy"] = (
            "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
        )
        if cfg.app_env == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    @app.exception_handler(HTTPException)
    async def safe_http_exception_handler(request: Request, exc: HTTPException) -> JSONResponse:
        request_id = str(getattr(request.state, "request_id", "n/a"))
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail, "request_id": request_id},
            headers=exc.headers,
        )

    @app.exception_handler(RequestValidationError)
    async def safe_validation_handler(
        request: Request, _exc: RequestValidationError
    ) -> JSONResponse:
        request_id = str(getattr(request.state, "request_id", "n/a"))
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content={
                "detail": "Invalid request payload. Please verify all fields.",
                "request_id": request_id,
            },
        )

    @app.exception_handler(Exception)
    async def safe_unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        request_id = str(getattr(request.state, "request_id", "n/a"))
        logger.exception("Unhandled error request_id=%s type=%s", request_id, type(exc).__name__)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An unexpected internal error occurred.", "request_id": request_id},
        )

    app.include_router(health_router)
    app.include_router(auth_router)
    app.include_router(dashboard_router)
    app.include_router(security_admin_router)
    app.include_router(datasets_router)
    app.include_router(assets_router)
    app.include_router(imports_router)
    app.include_router(comparisons_router)
    app.include_router(trends_router)
    app.include_router(predictions_router)
    app.include_router(digital_twin_router)
    app.include_router(agents_router)
    app.include_router(reports_router)
    return app


app = create_app()

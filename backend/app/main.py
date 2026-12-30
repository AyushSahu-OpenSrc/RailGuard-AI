"""FastAPI application factory with baseline security headers."""

from collections.abc import Awaitable, Callable

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware

from app.api.health import router as health_router
from app.core.config import Settings, get_settings


def create_app(settings: Settings | None = None) -> FastAPI:
    """Create and configure the RailGuard AI FastAPI application."""
    cfg = settings or get_settings()

    app = FastAPI(
        title=f"{cfg.app_name} API",
        version=cfg.app_version,
        debug=cfg.app_debug,
        description=(
            "PS 07 – Defect Growth Propagation Analysis in Rails and Welds. "
            "Advisory research platform only; zero autonomous railway control."
        ),
        openapi_url="/openapi.json" if cfg.app_env != "production" else None,
        docs_url="/docs" if cfg.app_env != "production" else None,
        redoc_url=None,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-CSRF-Token", "X-Request-ID"],
    )

    @app.middleware("http")
    async def add_security_headers(
        request: Request,
        call_next: Callable[[Request], Awaitable[Response]],
    ) -> Response:
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Cache-Control"] = "no-store"
        return response

    if settings is not None:
        app.dependency_overrides[get_settings] = lambda: cfg

    app.include_router(health_router)
    return app


app = create_app()

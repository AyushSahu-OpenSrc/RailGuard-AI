"""Application configuration backed by environment variables."""

import secrets
from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_WEAK_SECRET_MARKERS = ("change_me", "dev_only", "placeholder", "example", "secret")


class Settings(BaseSettings):
    """Typed runtime settings. Never stores real production secrets in source code."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "RailGuard AI"
    app_version: str = "1.0.0"
    app_env: Literal["development", "test", "production"] = "development"
    app_debug: bool = False
    data_source_mode: Literal["synthetic", "authorized"] = "synthetic"
    advisory_only: bool = True
    autonomous_control_enabled: Literal[False] = False

    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    ai_provider: Literal["deterministic_local", "external_optional"] = "deterministic_local"

    # Persistence (Phase 03 security store; full domain schema begins in Phase 04)
    database_url: str = "sqlite:///./railguard_dev.db"

    # Security / Session config
    secret_key: str = Field(default_factory=lambda: secrets.token_urlsafe(48))
    access_token_minutes: int = Field(default=15, ge=1, le=60)
    mfa_challenge_minutes: int = Field(default=5, ge=1, le=15)
    refresh_token_days: int = Field(default=7, ge=1, le=30)
    max_failed_login_attempts: int = Field(default=5, ge=3, le=20)
    lockout_minutes: int = Field(default=15, ge=1, le=120)
    cookie_secure: bool | None = None
    cookie_samesite: Literal["lax", "strict", "none"] = "lax"
    auth_rate_limit_per_minute: int = Field(default=30, ge=5, le=300)

    # Cookie names
    access_cookie_name: str = "rg_access"
    refresh_cookie_name: str = "rg_refresh"
    csrf_cookie_name: str = "rg_csrf"

    # Optional explicit bootstrap admin (only via env vars, never hard-coded)
    bootstrap_admin_email: str | None = None
    bootstrap_admin_password: str | None = None
    bootstrap_admin_name: str = "Security Administrator"

    @field_validator("advisory_only")
    @classmethod
    def enforce_advisory_only(cls, value: bool) -> bool:
        """Hard safety invariant: platform is strictly advisory."""
        if not value:
            raise ValueError("ADVISORY_ONLY must remain true; autonomous action is prohibited.")
        return value

    @model_validator(mode="after")
    def validate_production_secrets(self) -> "Settings":
        """Fail fast when weak or missing secrets are supplied in production."""
        if self.app_env == "production":
            lowered = self.secret_key.lower()
            if len(self.secret_key) < 32 or any(m in lowered for m in _WEAK_SECRET_MARKERS):
                raise ValueError(
                    "SECRET_KEY must be at least 32 non-placeholder characters in production."
                )
            if self.app_debug:
                raise ValueError("APP_DEBUG must be false in production.")
        if self.cookie_samesite == "none" and not self.effective_cookie_secure:
            raise ValueError("COOKIE_SAMESITE='none' requires COOKIE_SECURE=true (HTTPS only).")
        if self.cookie_samesite == "none" and not self.effective_cookie_secure:
            raise ValueError(
                "COOKIE_SAMESITE='none' requires COOKIE_SECURE=true (HTTPS only)."
            )
        return self

    @property
    def effective_cookie_secure(self) -> bool:
        if self.cookie_secure is not None:
            return self.cookie_secure
        return self.app_env == "production"

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins cleanly."""
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached runtime settings instance."""
    return Settings()

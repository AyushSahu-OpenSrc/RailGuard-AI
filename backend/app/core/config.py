"""Application configuration backed by environment variables."""

from functools import lru_cache
from typing import Literal

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime settings. Never stores real secrets in source code."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "RailGuard AI"
    app_version: str = "0.2.0"
    app_env: Literal["development", "test", "production"] = "development"
    app_debug: bool = False
    data_source_mode: Literal["synthetic", "authorized"] = "synthetic"
    advisory_only: bool = True
    autonomous_control_enabled: Literal[False] = False

    allowed_origins: str = "http://localhost:5173,http://127.0.0.1:5173"
    ai_provider: Literal["deterministic_local", "external_optional"] = "deterministic_local"

    @field_validator("advisory_only")
    @classmethod
    def enforce_advisory_only(cls, value: bool) -> bool:
        """Hard safety invariant: platform is strictly advisory."""
        if not value:
            raise ValueError("ADVISORY_ONLY must remain true; autonomous action is prohibited.")
        return value

    @property
    def cors_origins(self) -> list[str]:
        """Parse comma-separated CORS origins cleanly."""
        return [origin.strip() for origin in self.allowed_origins.split(",") if origin.strip()]


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return cached runtime settings instance."""
    return Settings()
